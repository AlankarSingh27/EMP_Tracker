import { AgentUser, ServerSettings } from './config';

export interface LoginSession {
  accessToken: string;
  refreshToken: string;
  user: AgentUser;
}

interface Envelope<T> {
  data: T;
}

export class ApiClient {
  private baseUrl = '';
  private accessToken = '';
  private refreshToken = '';
  private onTokens: (accessToken: string, refreshToken: string) => void = () => undefined;

  configure(baseUrl: string, accessToken: string, refreshToken: string): void {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.accessToken = accessToken;
    this.refreshToken = refreshToken;
  }

  onTokenRefresh(handler: (accessToken: string, refreshToken: string) => void): void {
    this.onTokens = handler;
  }

  get isAuthenticated(): boolean {
    return Boolean(this.accessToken && this.refreshToken);
  }

  private async raw<T>(method: string, path: string, body?: unknown, token = this.accessToken): Promise<T> {
    const response = await fetch(`${this.baseUrl}/api/v1${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    const text = await response.text();
    const payload = text ? (JSON.parse(text) as Envelope<T> & { error?: { message?: string } }) : null;
    if (!response.ok) {
      const error = new Error(payload?.error?.message ?? `Request failed (${response.status})`) as Error & {
        status?: number;
      };
      error.status = response.status;
      throw error;
    }
    return (payload as Envelope<T>).data;
  }

  private async request<T>(method: string, path: string, body?: unknown): Promise<T> {
    try {
      return await this.raw<T>(method, path, body);
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status !== 401 || !this.refreshToken) throw err;

      const session = await this.raw<LoginSession>('POST', '/auth/refresh', { refreshToken: this.refreshToken }, '');
      this.accessToken = session.accessToken;
      this.refreshToken = session.refreshToken;
      this.onTokens(session.accessToken, session.refreshToken);
      return this.raw<T>(method, path, body);
    }
  }

  async login(email: string, password: string): Promise<LoginSession> {
    return this.raw<LoginSession>('POST', '/auth/login', { email, password }, '');
  }

  async registerDevice(device: {
    deviceKey: string;
    hostname: string;
    platform: string;
    osVersion: string;
    agentVersion: string;
  }): Promise<{ config: ServerSettings }> {
    return this.request('POST', '/devices/register', device);
  }

  async heartbeat(body: { deviceKey: string; state: string; appName: string; windowTitle: string }): Promise<{
    ok: boolean;
    config: ServerSettings;
  }> {
    return this.request('POST', '/devices/heartbeat', body);
  }

  async ingest(body: {
    deviceKey: string;
    source: 'agent';
    events: Array<{
      rawState: 'active' | 'idle' | 'break';
      appName: string;
      windowTitle: string;
      url: string;
      startedAt: string;
      endedAt: string;
      keystrokes: number;
      clicks: number;
    }>;
  }): Promise<{ ingested: number }> {
    return this.request('POST', '/activity/ingest', body);
  }

  async uploadScreenshot(body: {
    deviceKey: string;
    capturedAt: string;
    state: string;
    appName: string;
    windowTitle: string;
    imageBase64: string;
    mimeType: string;
    width: number;
    height: number;
    source: 'agent';
  }): Promise<{ id: string }> {
    return this.request('POST', '/screenshots', body);
  }
}
