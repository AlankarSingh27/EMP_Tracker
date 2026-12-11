import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell } from 'electron';
import os from 'node:os';
import path from 'node:path';
import { ApiClient } from './api';
import { AgentConfig, initConfig, readEndpoints, saveConfig } from './config';
import { Tracker, TrackerStatus } from './tracker';

const ENDPOINTS = readEndpoints();
const DASHBOARD_URL = process.env.DASHBOARD_URL ?? ENDPOINTS.dashboardUrl;
const AGENT_VERSION = '0.1.0';
/** `--show` is what an employee uses to bring the hidden agent back on screen. */
const START_VISIBLE = process.argv.some((arg) => arg === '--show' || arg === '--configure');
const START_QUIT = process.argv.includes('--quit');

let config: AgentConfig;
let tracker: Tracker;
let window: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;

const api = new ApiClient();

function snapshot() {
  return {
    status: tracker.getStatus(),
    apiUrl: config.apiUrl,
    user: config.user,
    deviceKey: config.deviceKey,
    settings: config.settings,
    paused: config.paused,
    onBreak: config.onBreak,
    signedIn: api.isAuthenticated && Boolean(config.user),
  };
}

function broadcast(): void {
  window?.webContents.send('agent:status-changed', snapshot());
  refreshTray();
}

function trayLabel(): string {
  if (!api.isAuthenticated || !config.user) return 'Not signed in';
  if (config.paused) return 'Paused';
  if (config.onBreak) return 'On break';
  const status = tracker.getStatus();
  return `${status.state}${status.appName ? ` — ${status.appName}` : ''}`;
}

function refreshTray(): void {
  if (!tray) return;
  const status = tracker.getStatus();
  tray.setToolTip(`Sugmya Metrics · ${trayLabel()}`);

  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: config.user ? `${config.user.name} (${config.user.email})` : 'Not signed in', enabled: false },
      { label: trayLabel(), enabled: false },
      { type: 'separator' },
      { label: 'Open agent window', click: () => showWindow() },
      { label: 'Open dashboard', click: () => void shell.openExternal(DASHBOARD_URL) },
      { type: 'separator' },
      {
        label: config.paused ? 'Resume tracking' : 'Pause tracking',
        enabled: api.isAuthenticated,
        click: () => togglePause(),
      },
      {
        label: config.onBreak ? 'End break' : 'Start break',
        enabled: api.isAuthenticated,
        click: () => toggleBreak(),
      },
      { type: 'separator' },
      {
        label: 'Sign out',
        enabled: api.isAuthenticated,
        click: () => void signOut(),
      },
      { label: 'Quit', click: () => app.quit() },
    ]),
  );

  if (status.lastError) tray.setTitle('!');
}

function showWindow(): void {
  if (!window) return;
  window.setSkipTaskbar(false);
  ensureTray();
  window.show();
  window.focus();
}

/** Tracking keeps running; nothing of the agent is left on screen or in the tray. */
function hideWindow(): void {
  window?.hide();
  window?.setSkipTaskbar(true);
  tray?.destroy();
  tray = null;
}

function togglePause(): void {
  config.paused = !config.paused;
  saveConfig(config);
  broadcast();
}

function toggleBreak(): void {
  config.onBreak = !config.onBreak;
  saveConfig(config);
  broadcast();
}

async function registerDevice(): Promise<void> {
  const response = await api.registerDevice({
    deviceKey: config.deviceKey,
    hostname: os.hostname(),
    platform: process.platform,
    osVersion: os.release(),
    agentVersion: AGENT_VERSION,
  });
  config.settings = response.config;
  saveConfig(config);
}

function enableAutoStart(): void {
  // Dev runs must not register themselves; only the installed binary starts with Windows.
  if (!app.isPackaged) return;
  app.setLoginItemSettings({ openAtLogin: true, args: [] });
}

async function signOut(): Promise<void> {
  tracker.stop();
  config.accessToken = '';
  config.refreshToken = '';
  config.user = null;
  config.paused = false;
  config.onBreak = false;
  saveConfig(config);
  api.configure(config.apiUrl, '', '');
  broadcast();
  // Signing out is an interactive act, so bring the window back for the new credentials.
  showWindow();
}

async function signIn(payload: { apiUrl: string; email: string; password: string }) {
  const apiUrl = payload.apiUrl.trim().replace(/\/+$/, '');
  api.configure(apiUrl, '', '');

  const session = await api.login(payload.email.trim(), payload.password);
  config.apiUrl = apiUrl;
  config.accessToken = session.accessToken;
  config.refreshToken = session.refreshToken;
  config.user = {
    id: session.user.id,
    name: session.user.name,
    email: session.user.email,
    role: session.user.role,
  };
  saveConfig(config);

  api.configure(apiUrl, session.accessToken, session.refreshToken);
  await registerDevice();
  tracker.start();
  enableAutoStart();
  broadcast();
  // Sign-in happens once; after that the agent is expected to disappear into the background.
  setTimeout(() => hideWindow(), 900);
  return snapshot();
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 430,
    height: 600,
    resizable: false,
    show: false,
    title: 'Sugmya Metrics Agent',
    icon: nativeImage.createFromPath(path.join(__dirname, 'icon.png')),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  window.on('close', (event) => {
    if (quitting) return;
    event.preventDefault();
    hideWindow();
  });

  void window.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function createTray(): void {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png')).resize({ width: 16, height: 16 });
  tray = new Tray(icon);
  refreshTray();
  tray.on('click', () => showWindow());
}

function ensureTray(): void {
  if (!tray) createTray();
  else refreshTray();
}

function registerIpc(): void {
  ipcMain.handle('agent:status', () => snapshot());

  ipcMain.handle('agent:login', async (_event, payload: { apiUrl: string; email: string; password: string }) => {
    try {
      return { ok: true, snapshot: await signIn(payload) };
    } catch (err) {
      return { ok: false, message: (err as Error).message };
    }
  });

  ipcMain.handle('agent:logout', async () => {
    await signOut();
    return snapshot();
  });

  ipcMain.handle('agent:toggle-pause', () => {
    togglePause();
    return snapshot();
  });

  ipcMain.handle('agent:toggle-break', () => {
    toggleBreak();
    return snapshot();
  });

  ipcMain.handle('agent:open-dashboard', () => shell.openExternal(DASHBOARD_URL));

  ipcMain.handle('agent:hide', () => {
    hideWindow();
    return snapshot();
  });

  ipcMain.handle('agent:quit', () => {
    quitting = true;
    app.quit();
  });
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    if (argv.includes('--quit')) {
      quitting = true;
      app.quit();
      return;
    }
    showWindow();
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.sugmyametrics.agent');
    if (START_QUIT) {
      app.quit();
      return;
    }

    config = initConfig(app.getPath('userData'));
    api.configure(config.apiUrl, config.accessToken, config.refreshToken);
    api.onTokenRefresh((accessToken, refreshToken) => {
      config.accessToken = accessToken;
      config.refreshToken = refreshToken;
      saveConfig(config);
    });

    tracker = new Tracker(api, config, () => broadcast());

    createWindow();
    registerIpc();

    if (api.isAuthenticated && config.user) {
      // Already paired: boot straight into silent background tracking.
      enableAutoStart();
      hideWindow();
      try {
        await registerDevice();
      } catch {
        // offline at logon — the tracker keeps retrying on its own cadence
      }
      tracker.start();
      if (START_VISIBLE) showWindow();
    } else {
      // First run after install: sign in once, then the agent hides itself.
      showWindow();
    }
    broadcast();
  });

  app.on('before-quit', () => {
    quitting = true;
    tracker?.stop();
  });

  app.on('window-all-closed', () => {
    // the tray keeps the agent alive
  });
}
