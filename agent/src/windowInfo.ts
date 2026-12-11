import { execFile } from 'node:child_process';
import os from 'node:os';

export interface WindowInfo {
  appName: string;
  windowTitle: string;
  url: string;
}

const EMPTY: WindowInfo = { appName: '', windowTitle: '', url: '' };

/** Process names differ per install, so they are normalised to the labels the classification rules use. */
const APP_ALIASES: Record<string, string> = {
  code: 'VS Code',
  'code - insiders': 'VS Code',
  devenv: 'Visual Studio',
  idea64: 'IntelliJ IDEA',
  webstorm64: 'WebStorm',
  pycharm64: 'PyCharm',
  subl: 'Sublime Text',
  windowsterminal: 'Terminal',
  powershell: 'PowerShell',
  pwsh: 'PowerShell',
  gitbash: 'Git Bash',
  chrome: 'Chrome',
  msedge: 'Edge',
  firefox: 'Firefox',
  brave: 'Brave',
  opera: 'Opera',
  slack: 'Slack',
  teams: 'Microsoft Teams',
  'ms-teams': 'Microsoft Teams',
  zoom: 'Zoom',
  outlook: 'Outlook',
  excel: 'Excel',
  winword: 'Word',
  powerpnt: 'PowerPoint',
  figma: 'Figma',
  notion: 'Notion',
  postman: 'Postman',
  dbeaver: 'DBeaver',
  spotify: 'Spotify',
  telegram: 'Telegram',
  whatsapp: 'WhatsApp',
  steam: 'Steam',
  explorer: 'File Explorer',
};

function normaliseApp(processName: string): string {
  const key = processName.toLowerCase().replace(/\.exe$/, '');
  if (APP_ALIASES[key]) return APP_ALIASES[key];
  if (!key) return '';
  return key.charAt(0).toUpperCase() + key.slice(1);
}

const WINDOWS_SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class FmWin32 {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
}
"@
$hwnd = [FmWin32]::GetForegroundWindow()
$targetPid = [uint32]0
[FmWin32]::GetWindowThreadProcessId($hwnd, [ref]$targetPid) | Out-Null
$proc = Get-Process -Id $targetPid
$app = if ($proc) { $proc.ProcessName } else { '' }
$title = if ($proc) { $proc.MainWindowTitle } else { '' }
$url = ''
if ($app -match '^(chrome|msedge|firefox|brave|opera)') {
  Add-Type -AssemblyName UIAutomationClient
  Add-Type -AssemblyName UIAutomationTypes
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  $condition = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
  $edits = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $condition)
  foreach ($edit in $edits) {
    try { $value = $edit.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { continue }
    if ($value -match '^(https?://|www\\.)') { $url = $value; break }
  }
}
@{ app = $app; title = $title; url = $url } | ConvertTo-Json -Compress
`;

const MAC_SCRIPT = `
tell application "System Events"
  set frontApp to first application process whose frontmost is true
  set appName to name of frontApp
  set winTitle to ""
  try
    set winTitle to name of front window of frontApp
  end try
end tell
return appName & "|" & winTitle
`;

const MAC_URL_SCRIPTS: Record<string, string> = {
  'Google Chrome': 'tell application "Google Chrome" to return URL of active tab of front window',
  'Microsoft Edge': 'tell application "Microsoft Edge" to return URL of active tab of front window',
  Brave: 'tell application "Brave Browser" to return URL of active tab of front window',
  Safari: 'tell application "Safari" to return URL of current tab of front window',
};

function run(command: string, args: string[], timeout = 4000): Promise<string> {
  return new Promise((resolve) => {
    execFile(command, args, { timeout, windowsHide: true }, (error, stdout) => {
      resolve(error ? '' : stdout.trim());
    });
  });
}

async function windowsInfo(): Promise<WindowInfo> {
  const output = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_SCRIPT]);
  if (!output) return EMPTY;
  try {
    const parsed = JSON.parse(output) as { app?: string; title?: string; url?: string };
    return {
      appName: normaliseApp(parsed.app ?? ''),
      windowTitle: parsed.title ?? '',
      url: parsed.url ?? '',
    };
  } catch {
    return EMPTY;
  }
}

async function macInfo(): Promise<WindowInfo> {
  const output = await run('osascript', ['-e', MAC_SCRIPT]);
  if (!output) return EMPTY;
  const [appName, windowTitle] = output.split('|');
  const urlScript = MAC_URL_SCRIPTS[appName ?? ''];
  const url = urlScript ? await run('osascript', ['-e', urlScript]) : '';
  return { appName: appName ?? '', windowTitle: windowTitle ?? '', url };
}

async function linuxInfo(): Promise<WindowInfo> {
  const windowId = await run('xdotool', ['getactivewindow']);
  if (!windowId) return EMPTY;
  const title = await run('xdotool', ['getwindowname', windowId]);
  const wmClass = await run('xprop', ['-id', windowId, 'WM_CLASS']);
  const match = /"([^"]+)"$/.exec(wmClass);
  return { appName: normaliseApp(match?.[1] ?? ''), windowTitle: title, url: '' };
}

export async function getForegroundWindow(): Promise<WindowInfo> {
  try {
    if (os.platform() === 'win32') return await windowsInfo();
    if (os.platform() === 'darwin') return await macInfo();
    return await linuxInfo();
  } catch {
    return EMPTY;
  }
}
