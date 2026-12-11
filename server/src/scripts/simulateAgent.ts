/**
 * Development stand-in for the Electron agent: signs in as one employee, registers a device and
 * keeps posting activity + screenshots so the dashboard can be demonstrated without installing
 * the agent on a laptop.
 *
 *   npm run simulate -- --email sarah.mitchell@flowmetrics.io --password Employee@123 --minutes 30
 */
import { logger } from '../lib/logger';

interface Args {
  api: string;
  email: string;
  password: string;
  intervalSec: number;
  minutes: number;
  screenshotEverySec: number;
}

function parseArgs(): Args {
  const argv = process.argv.slice(2);
  const get = (flag: string, fallback: string): string => {
    const index = argv.indexOf(flag);
    return index >= 0 && argv[index + 1] ? argv[index + 1] : fallback;
  };
  return {
    api: get('--api', 'http://localhost:4000/api/v1'),
    email: get('--email', 'sarah.mitchell@flowmetrics.io'),
    password: get('--password', 'Employee@123'),
    intervalSec: Number(get('--interval', '30')),
    minutes: Number(get('--minutes', '10')),
    screenshotEverySec: Number(get('--screenshot-every', '120')),
  };
}

const APPS = [
  { appName: 'Figma', titles: ['Activity Timeline — Figma', 'Design System v4 — Figma'], url: '' },
  { appName: 'VS Code', titles: ['sugmya-metrics-desktop — tracker.ts'], url: '' },
  { appName: 'Google Chrome', titles: ['GitHub — Pull requests'], url: 'https://github.com/sugmya-metrics/api/pulls' },
  { appName: 'Slack', titles: ['Slack — #design-team'], url: '' },
  { appName: 'Google Chrome', titles: ['YouTube — Lo-fi beats'], url: 'https://www.youtube.com/watch?v=lofi' },
];

function mockScreenshotSvg(appName: string, title: string, at: Date): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <rect width="1280" height="720" fill="#0f172a"/>
  <rect x="96" y="88" width="1088" height="540" rx="14" fill="#111827" stroke="#334155"/>
  <text x="132" y="160" fill="#e2e8f0" font-family="Segoe UI, sans-serif" font-size="28">${title}</text>
  <text x="132" y="200" fill="#94a3b8" font-family="Segoe UI, sans-serif" font-size="16">${appName} · ${at.toISOString()}</text>
  <text x="132" y="600" fill="#64748b" font-family="Segoe UI, sans-serif" font-size="14">simulated capture</text>
</svg>`;
}

async function post(url: string, token: string, body: unknown): Promise<unknown> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${response.status} ${await response.text()}`);
  const payload = (await response.json()) as { data: unknown };
  return payload.data;
}

async function main(): Promise<void> {
  const args = parseArgs();
  const session = (await post(`${args.api}/auth/login`, '', { email: args.email, password: args.password })) as {
    accessToken: string;
    user: { name: string };
  };
  const token = session.accessToken;
  logger.info({ user: session.user.name }, 'simulator signed in');

  const deviceKey = `sim-${Math.random().toString(36).slice(2, 12)}`;
  await post(`${args.api}/devices/register`, token, {
    deviceKey,
    hostname: 'simulated-laptop',
    platform: process.platform,
    osVersion: 'simulator',
    agentVersion: '0.1.0-sim',
  });
  logger.info({ deviceKey }, 'device registered');

  const endsAt = Date.now() + args.minutes * 60_000;
  let windowStart = Date.now();
  let lastShot = Date.now();
  let index = 0;

  const timer = setInterval(() => {
    void (async () => {
      try {
        const now = Date.now();
        const app = APPS[index % APPS.length];
        const title = app.titles[index % app.titles.length];
        index += 1;

        await post(`${args.api}/activity/ingest`, token, {
          deviceKey,
          source: 'simulator',
          events: [
            {
              rawState: 'active',
              appName: app.appName,
              windowTitle: title,
              url: app.url,
              startedAt: new Date(windowStart).toISOString(),
              endedAt: new Date(now).toISOString(),
              keystrokes: Math.round(Math.random() * 240),
              mouseMoves: Math.round(Math.random() * 180),
              clicks: Math.round(Math.random() * 14),
            },
          ],
        });

        await post(`${args.api}/devices/heartbeat`, token, {
          deviceKey,
          state: 'active',
          appName: app.appName,
          windowTitle: title,
        });

        if (now - lastShot >= args.screenshotEverySec * 1000) {
          lastShot = now;
          const svg = mockScreenshotSvg(app.appName, title, new Date(now));
          await post(`${args.api}/screenshots`, token, {
            deviceKey,
            capturedAt: new Date(now).toISOString(),
            state: app.url.includes('youtube') ? 'distracted' : 'active',
            appName: app.appName,
            windowTitle: title,
            imageBase64: Buffer.from(svg, 'utf8').toString('base64'),
            mimeType: 'image/svg+xml',
            width: 1280,
            height: 720,
            source: 'simulator',
          });
        }

        windowStart = now;
        if (now >= endsAt) {
          clearInterval(timer);
          logger.info('simulator finished');
          process.exit(0);
        }
      } catch (err) {
        logger.error({ err }, 'simulator tick failed');
      }
    })();
  }, args.intervalSec * 1000);
}

void main().catch((err) => {
  logger.error({ err }, 'simulator failed to start');
  process.exit(1);
});
