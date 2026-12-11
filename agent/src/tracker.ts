import { desktopCapturer, powerMonitor } from 'electron';
import { ApiClient } from './api';
import { AgentConfig, saveConfig } from './config';
import { getForegroundWindow, WindowInfo } from './windowInfo';

type RawState = 'active' | 'idle' | 'break';

interface OpenEvent extends WindowInfo {
  rawState: RawState;
  startedAt: number;
}

interface StoredEvent extends WindowInfo {
  rawState: RawState;
  startedAt: string;
  endedAt: string;
  keystrokes: number;
  mouseMoves: number;
  clicks: number;
}

export interface TrackerStatus {
  running: boolean;
  state: RawState;
  appName: string;
  windowTitle: string;
  eventsSent: number;
  screenshotsSent: number;
  lastFlushAt: string | null;
  lastError: string | null;
}

const TICK_MS = 5_000;
const FLUSH_MS = 30_000;
const HEARTBEAT_MS = 30_000;
const MAX_BUFFER = 400;

export class Tracker {
  private current: OpenEvent | null = null;
  private buffer: StoredEvent[] = [];
  private timers: NodeJS.Timeout[] = [];
  private lastShotAt = 0;
  private busy = false;

  private status: TrackerStatus = {
    running: false,
    state: 'active',
    appName: '',
    windowTitle: '',
    eventsSent: 0,
    screenshotsSent: 0,
    lastFlushAt: null,
    lastError: null,
  };

  constructor(
    private readonly api: ApiClient,
    private readonly config: AgentConfig,
    private readonly onChange: (status: TrackerStatus) => void,
  ) {}

  getStatus(): TrackerStatus {
    return this.status;
  }

  start(): void {
    if (this.status.running) return;
    this.status.running = true;
    this.timers = [
      setInterval(() => void this.tick(), TICK_MS),
      setInterval(() => void this.flush(), FLUSH_MS),
      setInterval(() => void this.heartbeat(), HEARTBEAT_MS),
    ];
    this.emit();
    void this.tick();
    void this.heartbeat();
  }

  stop(): void {
    if (!this.status.running) return;
    this.timers.forEach((timer) => clearInterval(timer));
    this.timers = [];
    this.closeCurrent(Date.now());
    this.status.running = false;
    this.emit();
    void this.flush();
  }

  private emit(): void {
    this.onChange({ ...this.status });
  }

  private closeCurrent(now: number): void {
    if (!this.current) return;
    const { rawState, startedAt, appName, windowTitle, url } = this.current;
    if (now > startedAt) {
      this.buffer.push({
        rawState,
        appName,
        windowTitle,
        url,
        startedAt: new Date(startedAt).toISOString(),
        endedAt: new Date(now).toISOString(),
        keystrokes: 0,
        mouseMoves: 0,
        clicks: 0,
      });
    }
    this.current = null;
  }

  private async tick(): Promise<void> {
    const { settings } = this.config;
    if (!settings.agentEnabled || this.config.paused) {
      this.closeCurrent(Date.now());
      this.status.state = 'active';
      this.status.appName = '';
      this.status.windowTitle = '';
      this.emit();
      return;
    }

    const idleSec = powerMonitor.getSystemIdleTime();
    const rawState: RawState = this.config.onBreak
      ? 'break'
      : idleSec >= settings.idleThresholdSec
        ? 'idle'
        : 'active';

    const detected = await getForegroundWindow();
    const window: WindowInfo = settings.trackWindowTitles
      ? detected
      : { appName: detected.appName, windowTitle: '', url: '' };

    const now = Date.now();
    const changed =
      this.current &&
      (this.current.rawState !== rawState ||
        this.current.appName !== window.appName ||
        this.current.url !== window.url ||
        this.current.windowTitle !== window.windowTitle);
    if (changed) this.closeCurrent(now);
    if (!this.current) this.current = { rawState, ...window, startedAt: now };

    this.status.state = rawState;
    this.status.appName = window.appName;
    this.status.windowTitle = window.windowTitle;
    this.emit();

    await this.maybeCapture(rawState, window, now);
  }

  private async maybeCapture(rawState: RawState, window: WindowInfo, now: number): Promise<void> {
    const { settings } = this.config;
    if (!settings.captureScreenshots) return;
    if (now - this.lastShotAt < settings.screenshotIntervalSec * 1000) return;
    this.lastShotAt = now;

    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: 1280, height: 720 },
      });
      const source = sources[0];
      if (!source) return;

      const image = source.thumbnail;
      const size = image.getSize();
      await this.api.uploadScreenshot({
        deviceKey: this.config.deviceKey,
        capturedAt: new Date(now).toISOString(),
        state: rawState,
        appName: window.appName,
        windowTitle: window.windowTitle,
        imageBase64: image.toJPEG(72).toString('base64'),
        mimeType: 'image/jpeg',
        width: size.width,
        height: size.height,
        source: 'agent',
      });

      this.status.screenshotsSent += 1;
      this.status.lastError = null;
      this.emit();
    } catch (err) {
      this.status.lastError = (err as Error).message;
      this.emit();
    }
  }

  private async flush(): Promise<void> {
    if (this.busy || !this.api.isAuthenticated) return;
    this.busy = true;
    try {
      const now = Date.now();
      this.closeCurrent(now);
      if (this.buffer.length === 0) return;

      const events = this.buffer.slice(0, MAX_BUFFER);
      const rest = this.buffer.slice(MAX_BUFFER);
      await this.api.ingest({ deviceKey: this.config.deviceKey, source: 'agent', events });

      this.buffer = rest;
      this.status.eventsSent += events.length;
      this.status.lastFlushAt = new Date(now).toISOString();
      this.status.lastError = null;
      this.emit();
    } catch (err) {
      this.status.lastError = (err as Error).message;
      if (this.buffer.length > MAX_BUFFER * 3) this.buffer = this.buffer.slice(-MAX_BUFFER);
      this.emit();
    } finally {
      this.busy = false;
    }
  }

  private async heartbeat(): Promise<void> {
    if (!this.api.isAuthenticated) return;
    try {
      const response = await this.api.heartbeat({
        deviceKey: this.config.deviceKey,
        state: this.status.state,
        appName: this.status.appName,
        windowTitle: this.status.windowTitle,
      });
      this.config.settings = response.config;
      saveConfig(this.config);
      this.status.lastError = null;
    } catch (err) {
      this.status.lastError = (err as Error).message;
      this.emit();
    }
  }
}
