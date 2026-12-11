interface AgentStatus {
  running: boolean;
  state: 'active' | 'idle' | 'break';
  appName: string;
  windowTitle: string;
  eventsSent: number;
  screenshotsSent: number;
  lastFlushAt: string | null;
  lastError: string | null;
}

interface Snapshot {
  status: AgentStatus;
  apiUrl: string;
  user: { id: string; name: string; email: string; role: string } | null;
  deviceKey: string;
  settings: {
    idleThresholdSec: number;
    screenshotIntervalSec: number;
    captureScreenshots: boolean;
    trackWindowTitles: boolean;
    agentEnabled: boolean;
  };
  paused: boolean;
  onBreak: boolean;
  signedIn: boolean;
}

interface AgentBridge {
  getStatus: () => Promise<Snapshot>;
  login: (payload: { apiUrl: string; email: string; password: string }) => Promise<{
    ok: boolean;
    message?: string;
    snapshot?: Snapshot;
  }>;
  logout: () => Promise<Snapshot>;
  togglePause: () => Promise<Snapshot>;
  toggleBreak: () => Promise<Snapshot>;
  openDashboard: () => Promise<void>;
  hide: () => Promise<Snapshot>;
  quit: () => Promise<void>;
  onStatusChanged: (handler: (snapshot: Snapshot) => void) => () => void;
}

declare global {
  interface Window {
    agent: AgentBridge;
  }
}

const el = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

const loginPanel = el<HTMLElement>('login');
const statusPanel = el<HTMLElement>('status');
const signInButton = el<HTMLButtonElement>('signIn');
const loginError = el<HTMLElement>('loginError');
const statusError = el<HTMLElement>('statusError');

const STATE_COLOR: Record<string, string> = { active: '#16a34a', idle: '#f59e0b', break: '#94a3b8' };

function minutes(seconds: number): string {
  return `${Math.round(seconds / 60)} min`;
}

function render(snapshot: Snapshot): void {
  loginPanel.hidden = snapshot.signedIn;
  statusPanel.hidden = !snapshot.signedIn;
  if (!snapshot.signedIn || !snapshot.user) return;

  el('userName').textContent = snapshot.user.name;
  el('userEmail').textContent = `${snapshot.user.email} · ${snapshot.user.role}`;

  const state = snapshot.paused ? 'paused' : snapshot.status.state;
  el('stateText').textContent = snapshot.paused
    ? 'Tracking paused'
    : snapshot.onBreak
      ? 'On break'
      : `Tracking — ${state}`;
  el('stateDot').style.background = snapshot.paused ? '#94a3b8' : (STATE_COLOR[state] ?? '#16a34a');

  el('appName').textContent = snapshot.status.appName || '—';
  el('windowTitle').textContent = snapshot.status.windowTitle || '—';
  el('eventsSent').textContent = String(snapshot.status.eventsSent);
  el('shotsSent').textContent = String(snapshot.status.screenshotsSent);
  el('idleThreshold').textContent = minutes(snapshot.settings.idleThresholdSec);
  el('shotInterval').textContent = snapshot.settings.captureScreenshots
    ? minutes(snapshot.settings.screenshotIntervalSec)
    : 'Disabled';

  el('togglePause').textContent = snapshot.paused ? 'Resume tracking' : 'Pause tracking';
  el('toggleBreak').textContent = snapshot.onBreak ? 'End break' : 'Start break';
  statusError.textContent = snapshot.status.lastError ?? '';
}

async function signIn(): Promise<void> {
  signInButton.disabled = true;
  loginError.textContent = '';
  try {
    const result = await window.agent.login({
      apiUrl: el<HTMLInputElement>('apiUrl').value,
      email: el<HTMLInputElement>('email').value,
      password: el<HTMLInputElement>('password').value,
    });
    if (!result.ok) {
      loginError.textContent = result.message ?? 'Sign in failed';
      return;
    }
    if (result.snapshot) render(result.snapshot);
    el<HTMLInputElement>('password').value = '';
  } finally {
    signInButton.disabled = false;
  }
}

signInButton.addEventListener('click', () => void signIn());
el('togglePause').addEventListener('click', async () => render(await window.agent.togglePause()));
el('toggleBreak').addEventListener('click', async () => render(await window.agent.toggleBreak()));
el('signOut').addEventListener('click', async () => render(await window.agent.logout()));
el('openDashboard').addEventListener('click', () => void window.agent.openDashboard());
el('hideAgent').addEventListener('click', () => void window.agent.hide());
el('quitAgent').addEventListener('click', () => void window.agent.quit());

window.agent.onStatusChanged(render);
void window.agent.getStatus().then(render);

export {};
