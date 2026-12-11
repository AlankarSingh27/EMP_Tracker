import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface ServerSettings {
  idleThresholdSec: number;
  screenshotIntervalSec: number;
  captureScreenshots: boolean;
  trackWindowTitles: boolean;
  agentEnabled: boolean;
}

export interface AgentUser {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface AgentConfig {
  apiUrl: string;
  accessToken: string;
  refreshToken: string;
  deviceKey: string;
  user: AgentUser | null;
  settings: ServerSettings;
  paused: boolean;
  onBreak: boolean;
}

export const DEFAULT_SETTINGS: ServerSettings = {
  idleThresholdSec: 300,
  screenshotIntervalSec: 600,
  captureScreenshots: true,
  trackWindowTitles: true,
  agentEnabled: true,
};

let configPath = '';

function defaults(): AgentConfig {
  return {
    apiUrl: 'http://localhost:4000',
    accessToken: '',
    refreshToken: '',
    deviceKey: crypto.randomBytes(16).toString('hex'),
    user: null,
    settings: { ...DEFAULT_SETTINGS },
    paused: false,
    onBreak: false,
  };
}

export function initConfig(userDataDir: string): AgentConfig {
  configPath = path.join(userDataDir, 'agent-config.json');
  try {
    const raw = fs.readFileSync(configPath, 'utf8');
    return { ...defaults(), ...(JSON.parse(raw) as Partial<AgentConfig>) };
  } catch {
    const config = defaults();
    saveConfig(config);
    return config;
  }
}

export function saveConfig(config: AgentConfig): void {
  if (!configPath) return;
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
}
