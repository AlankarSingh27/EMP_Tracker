import bcrypt from 'bcryptjs';
import dayjs from 'dayjs';
import { Types } from 'mongoose';
import { ActivityState, Category } from '../config/constants';
import { logger } from '../lib/logger';
import { ActivityEventModel } from '../models/ActivityEvent';
import { DailySummaryModel } from '../models/DailySummary';
import { DeviceModel } from '../models/Device';
import { ProductModel } from '../models/Product';
import { RefreshTokenModel } from '../models/RefreshToken';
import { ScreenshotModel } from '../models/Screenshot';
import { TeamHistoryModel } from '../models/TeamHistory';
import { TeamModel } from '../models/Team';
import { UserModel } from '../models/User';
import { classifyActivity, domainFromUrl, getCompany, getSettings } from '../services/classifyService';
import { cloudStorageEnabled } from '../services/cloudinary';
import { recomputeDailySummary } from '../services/summaryService';
import { storeScreenshot, removeScreenshotAsset } from '../services/screenshotService';
import { atLocalTime, sessionDate } from '../lib/time';

export interface SeedResult {
  employees: number;
  events: number;
  screenshots: number;
  summaries: number;
}

/** Deterministic RNG so a reseed produces the same demo story. */
function mulberry32(seed: number): () => number {
  let state = seed;
  return () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface AppUse {
  appName: string;
  titles: string[];
  url?: string;
  product?: string;
}

interface SeedEvent {
  rawState: 'active' | 'idle' | 'break';
  appName: string;
  windowTitle: string;
  url: string;
  productId: Types.ObjectId | null;
  startedAt: Date;
  endedAt: Date;
  keystrokes: number;
  mouseMoves: number;
  clicks: number;
}

const WORK_APPS: Record<string, AppUse[]> = {
  design: [
    { appName: 'Figma', titles: ['Design System v4 — Figma', 'Activity Timeline — Figma', 'Onboarding flow — Figma'], product: 'DSGN' },
    { appName: 'Adobe Photoshop', titles: ['hero-banner.psd @ 200% — Photoshop'], product: 'DSGN' },
    { appName: 'Google Chrome', titles: ['Dribbble — shots', 'Figma — Design System'], url: 'https://www.figma.com/file/design-system', product: 'DSGN' },
    { appName: 'Slack', titles: ['Slack — #design-team', 'Slack — #product-reviews'] },
    { appName: 'VS Code', titles: ['design-tokens.json — VS Code'], product: 'DSGN' },
    { appName: 'Notion', titles: ['Research notes — Notion'] },
  ],
  engineering: [
    { appName: 'VS Code', titles: ['sugmya-metrics-desktop — tracker.ts', 'api — analytics.routes.ts', 'agent — main.ts'], product: 'DESK' },
    { appName: 'Terminal', titles: ['zsh — sugmya-metrics-api'], product: 'DESK' },
    { appName: 'Google Chrome', titles: ['GitHub — Pull requests', 'Stack Overflow — mongoose aggregate'], url: 'https://github.com/sugmya-metrics/api/pulls', product: 'DESK' },
    { appName: 'Postman', titles: ['Activity API — Postman'], product: 'DESK' },
    { appName: 'Jira', titles: ['FM-214 Activity timeline — Jira'], product: 'DESK' },
    { appName: 'Slack', titles: ['Slack — #engineering'] },
  ],
  quality: [
    { appName: 'Jira', titles: ['FM-198 Regression suite — Jira'], product: 'DESK' },
    { appName: 'Google Chrome', titles: ['Test plan — Google Docs'], url: 'https://docs.google.com/document/d/test-plan', product: 'DESK' },
    { appName: 'VS Code', titles: ['e2e/timeline.spec.ts — VS Code'], product: 'DESK' },
    { appName: 'Postman', titles: ['Reports API — Postman'] },
    { appName: 'Excel', titles: ['release-checklist.xlsx — Excel'] },
    { appName: 'Slack', titles: ['Slack — #qa'] },
  ],
  revenue: [
    { appName: 'Excel', titles: ['Q2 pipeline.xlsx — Excel'], product: 'ANLY' },
    { appName: 'Outlook', titles: ['Re: Enterprise rollout — Outlook'], product: 'ANLY' },
    { appName: 'Teams', titles: ['Discovery call — Microsoft Teams'], product: 'ANLY' },
    { appName: 'Google Chrome', titles: ['Pricing — sugmyametrics.com'], url: 'https://sugmyametrics.com/pricing', product: 'ANLY' },
    { appName: 'Slack', titles: ['Slack — #revenue'] },
  ],
  ops: [
    { appName: 'Excel', titles: ['Headcount plan.xlsx — Excel'], product: 'PAY' },
    { appName: 'Word', titles: ['Policy handbook.docx — Word'], product: 'PAY' },
    { appName: 'Outlook', titles: ['Payroll approvals — Outlook'], product: 'PAY' },
    { appName: 'Teams', titles: ['Ops weekly — Microsoft Teams'] },
    { appName: 'Google Chrome', titles: ['Payroll run — sugmyametrics.com'], url: 'https://app.sugmyametrics.com/payroll', product: 'PAY' },
  ],
};

const DISTRACTIONS: AppUse[] = [
  { appName: 'Google Chrome', titles: ['YouTube — Lo-fi beats to focus', 'YouTube — Stand-up comedy'], url: 'https://www.youtube.com/watch?v=lofi' },
  { appName: 'Google Chrome', titles: ['Netflix — Home'], url: 'https://www.netflix.com/browse' },
  { appName: 'WhatsApp', titles: ['WhatsApp'] },
  { appName: 'Google Chrome', titles: ['Instagram'], url: 'https://www.instagram.com' },
  { appName: 'Spotify', titles: ['Spotify — Focus playlist'] },
];

const NEUTRAL_APPS: AppUse[] = [
  { appName: 'File Explorer', titles: ['Downloads — File Explorer'] },
  { appName: 'Windows Settings', titles: ['Settings — Display'] },
  { appName: 'Calculator', titles: ['Calculator'] },
];

interface Persona {
  name: string;
  email: string;
  role: 'admin' | 'manager' | 'employee';
  designation: string;
  department: string;
  team: string;
  apps: string;
  color: string;
  /** 0.8 = focused, 1.3 = easily distracted */
  distraction: number;
}

const PERSONAS: Persona[] = [
  { name: 'Aarav Sharma', email: 'admin@flowmetrics.io', role: 'admin', designation: 'Chief Operating Officer', department: 'Operations', team: 'OPS', apps: 'ops', color: '#0f766e', distraction: 0.6 },
  { name: 'Priya Nair', email: 'manager@flowmetrics.io', role: 'manager', designation: 'Design Manager', department: 'Design', team: 'DSN', apps: 'design', color: '#7c3aed', distraction: 0.8 },
  { name: 'Sarah Mitchell', email: 'sarah.mitchell@flowmetrics.io', role: 'employee', designation: 'Senior Product Designer', department: 'Design', team: 'DSN', apps: 'design', color: '#db2777', distraction: 0.9 },
  { name: 'Rohan Verma', email: 'rohan.verma@flowmetrics.io', role: 'employee', designation: 'Product Designer', department: 'Design', team: 'DSN', apps: 'design', color: '#ea580c', distraction: 1.1 },
  { name: 'Ananya Iyer', email: 'ananya.iyer@flowmetrics.io', role: 'employee', designation: 'UX Researcher', department: 'Design', team: 'DSN', apps: 'design', color: '#0284c7', distraction: 0.7 },
  { name: 'Vikram Menon', email: 'vikram.menon@flowmetrics.io', role: 'manager', designation: 'Engineering Manager', department: 'Engineering', team: 'ENG', apps: 'engineering', color: '#2563eb', distraction: 0.7 },
  { name: 'Karthik Reddy', email: 'karthik.reddy@flowmetrics.io', role: 'employee', designation: 'Senior Backend Engineer', department: 'Engineering', team: 'ENG', apps: 'engineering', color: '#0891b2', distraction: 0.8 },
  { name: 'Neha Gupta', email: 'neha.gupta@flowmetrics.io', role: 'employee', designation: 'Frontend Engineer', department: 'Engineering', team: 'ENG', apps: 'engineering', color: '#16a34a', distraction: 1.2 },
  { name: 'Arjun Desai', email: 'arjun.desai@flowmetrics.io', role: 'employee', designation: 'Full Stack Engineer', department: 'Engineering', team: 'ENG', apps: 'engineering', color: '#ca8a04', distraction: 1.0 },
  { name: 'Meera Krishnan', email: 'meera.krishnan@flowmetrics.io', role: 'manager', designation: 'QA Lead', department: 'Quality', team: 'QA', apps: 'quality', color: '#be123c', distraction: 0.75 },
  { name: 'Siddharth Joshi', email: 'siddharth.joshi@flowmetrics.io', role: 'employee', designation: 'QA Engineer', department: 'Quality', team: 'QA', apps: 'quality', color: '#9333ea', distraction: 1.15 },
  { name: 'Divya Kapoor', email: 'divya.kapoor@flowmetrics.io', role: 'manager', designation: 'Head of Revenue', department: 'Revenue', team: 'REV', apps: 'revenue', color: '#0d9488', distraction: 0.9 },
  { name: 'Rahul Bose', email: 'rahul.bose@flowmetrics.io', role: 'employee', designation: 'Account Executive', department: 'Revenue', team: 'REV', apps: 'revenue', color: '#f97316', distraction: 1.25 },
  { name: 'Pooja Shetty', email: 'pooja.shetty@flowmetrics.io', role: 'employee', designation: 'People Ops Specialist', department: 'Operations', team: 'OPS', apps: 'ops', color: '#4f46e5', distraction: 0.85 },
  { name: 'Manish Tiwari', email: 'manish.tiwari@flowmetrics.io', role: 'employee', designation: 'Finance Analyst', department: 'Operations', team: 'OPS', apps: 'ops', color: '#059669', distraction: 0.95 },
];

const TEAMS = [
  { name: 'Design Team', code: 'DSN', description: 'Product design, research and the design system', color: '#db2777' },
  { name: 'Engineering', code: 'ENG', description: 'Platform, agent and dashboard engineering', color: '#2563eb' },
  { name: 'Quality', code: 'QA', description: 'Test automation and release verification', color: '#be123c' },
  { name: 'Revenue', code: 'REV', description: 'Sales, onboarding and account growth', color: '#0d9488' },
  { name: 'People Ops', code: 'OPS', description: 'HR, payroll and workplace operations', color: '#4f46e5' },
];

const PRODUCTS = [
  { name: 'Sugmya Metrics Desktop', code: 'DESK', category: 'Desktop agent', description: 'Laptop agent and tray app for activity capture', color: '#0f766e', dailyTargetSec: 4 * 3600 },
  { name: 'Workforce Analytics', code: 'ANLY', category: 'Analytics', description: 'Dashboards, trends and productivity reports', color: '#2563eb', dailyTargetSec: 3 * 3600 },
  { name: 'Design System', code: 'DSGN', category: 'Design', description: 'Shared component library and tokens', color: '#db2777', dailyTargetSec: 3 * 3600 },
  { name: 'Payroll Suite', code: 'PAY', category: 'Back office', description: 'Payroll, attendance and compliance workflows', color: '#4f46e5', dailyTargetSec: 2 * 3600 },
];

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char] ?? char);
}

/** Seeded screenshots are labelled mock desktops so nobody mistakes them for real captures. */
function mockScreenshotSvg(input: { appName: string; windowTitle: string; capturedAt: Date; state: string; employee: string }): string {
  const time = input.capturedAt.toISOString().replace('T', ' ').slice(0, 19);
  const accent = input.state === 'distracted' ? '#ef4444' : input.state === 'idle' ? '#f59e0b' : '#16a34a';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0f172a"/>
      <stop offset="100%" stop-color="#1e293b"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect x="0" y="0" width="1280" height="40" fill="#0b1220"/>
  <text x="24" y="26" fill="#94a3b8" font-family="Segoe UI, sans-serif" font-size="14">${escapeXml(input.employee)} — ${escapeXml(time)} UTC</text>
  <rect x="96" y="88" width="1088" height="540" rx="14" fill="#111827" stroke="#334155"/>
  <rect x="96" y="88" width="1088" height="46" rx="14" fill="#1f2937"/>
  <circle cx="124" cy="111" r="7" fill="#ef4444"/>
  <circle cx="146" cy="111" r="7" fill="#f59e0b"/>
  <circle cx="168" cy="111" r="7" fill="#22c55e"/>
  <text x="200" y="117" fill="#e2e8f0" font-family="Segoe UI, sans-serif" font-size="16">${escapeXml(input.windowTitle)}</text>
  <rect x="132" y="166" width="300" height="420" rx="10" fill="#0b1220"/>
  <rect x="156" y="196" width="180" height="14" rx="7" fill="#334155"/>
  <rect x="156" y="226" width="240" height="10" rx="5" fill="#1e293b"/>
  <rect x="156" y="248" width="210" height="10" rx="5" fill="#1e293b"/>
  <rect x="156" y="270" width="160" height="10" rx="5" fill="#1e293b"/>
  <rect x="460" y="166" width="688" height="200" rx="10" fill="#0b1220"/>
  <rect x="488" y="196" width="320" height="16" rx="8" fill="${accent}"/>
  <rect x="488" y="228" width="560" height="10" rx="5" fill="#1e293b"/>
  <rect x="488" y="250" width="500" height="10" rx="5" fill="#1e293b"/>
  <rect x="488" y="272" width="420" height="10" rx="5" fill="#1e293b"/>
  <rect x="460" y="386" width="688" height="200" rx="10" fill="#0b1220"/>
  <rect x="488" y="416" width="240" height="14" rx="7" fill="#334155"/>
  <rect x="488" y="448" width="600" height="10" rx="5" fill="#1e293b"/>
  <rect x="488" y="470" width="520" height="10" rx="5" fill="#1e293b"/>
  <text x="96" y="672" fill="#64748b" font-family="Segoe UI, sans-serif" font-size="14">${escapeXml(input.appName)} · ${escapeXml(input.state)} · demo capture generated by the seeder</text>
</svg>`;
}

export async function seedAll(options: { wipe: boolean; days?: number }): Promise<SeedResult> {
  const { wipe, days = 14 } = options;
  const random = mulberry32(20260401);
  const pick = <T,>(items: T[]): T => items[Math.floor(random() * items.length)];
  const between = (min: number, max: number): number => min + random() * (max - min);

  if (wipe) {
    const oldShots = await ScreenshotModel.find().select('storage filePath publicId').lean();
    for (const shot of oldShots) await removeScreenshotAsset(shot);
    await Promise.all([
      ActivityEventModel.deleteMany({}),
      DailySummaryModel.deleteMany({}),
      ScreenshotModel.deleteMany({}),
      DeviceModel.deleteMany({}),
      TeamHistoryModel.deleteMany({}),
      RefreshTokenModel.deleteMany({}),
      ProductModel.deleteMany({}),
      UserModel.deleteMany({}),
      TeamModel.deleteMany({}),
    ]);
    logger.warn('cleared existing employees, activity, devices and screenshots');
  }

  const company = await getCompany();
  const settings = await getSettings();
  const timezone = company.timezone;

  const teams = await TeamModel.insertMany(TEAMS);
  const teamByCode = new Map(teams.map((team) => [team.code, team]));

  const products = await ProductModel.insertMany(
    PRODUCTS.map((product) => ({ ...product, status: 'active' as const, ownerTeamId: teamByCode.get(product.code === 'DSGN' ? 'DSN' : product.code === 'PAY' ? 'OPS' : 'ENG')?._id ?? null })),
  );
  const productByCode = new Map(products.map((product) => [product.code, product]));

  const adminHash = await bcrypt.hash('Admin@123', 10);
  const managerHash = await bcrypt.hash('Manager@123', 10);
  const employeeHash = await bcrypt.hash('Employee@123', 10);

  const users = await UserModel.insertMany(
    PERSONAS.map((persona, index) => ({
      name: persona.name,
      email: persona.email,
      passwordHash: persona.role === 'admin' ? adminHash : persona.role === 'manager' ? managerHash : employeeHash,
      role: persona.role,
      status: 'active' as const,
      employeeCode: `FM-${String(index + 101)}`,
      designation: persona.designation,
      department: persona.department,
      teamId: teamByCode.get(persona.team)?._id ?? null,
      avatarColor: persona.color,
      joinedAt: dayjs().subtract(120 + index * 9, 'day').toDate(),
      lastLoginAt: dayjs().subtract(Math.floor(random() * 3), 'day').toDate(),
    })),
  );
  const userByEmail = new Map(users.map((user) => [user.email, user]));

  for (const team of teams) {
    const manager = users.find((user) => user.teamId && String(user.teamId) === String(team._id) && user.role !== 'employee');
    if (manager) {
      team.managerId = manager._id;
      await team.save();
    }
    await TeamHistoryModel.create({
      teamId: team._id,
      type: 'team_created',
      actorId: userByEmail.get('admin@flowmetrics.io')?._id ?? null,
      note: `${team.name} created`,
      at: dayjs().subtract(120, 'day').toDate(),
    });
  }

  for (const user of users) {
    if (!user.teamId) continue;
    await TeamHistoryModel.create({
      teamId: user.teamId,
      type: 'member_added',
      actorId: userByEmail.get('admin@flowmetrics.io')?._id ?? null,
      targetUserId: user._id,
      note: `${user.name} joined as ${user.designation}`,
      at: user.joinedAt,
    });
  }

  const devices = await DeviceModel.insertMany(
    users.map((user, index) => {
      const roll = random();
      const minutesAgo = roll > 0.7 ? Math.floor(between(1, 4)) : roll > 0.45 ? Math.floor(between(6, 40)) : Math.floor(between(180, 900));
      return {
        employeeId: user._id,
        deviceKey: `fm-${String(user._id).slice(-8)}-${index}`.padEnd(16, '0'),
        hostname: `${user.name.split(' ')[0].toLowerCase()}-laptop`,
        platform: index % 4 === 0 ? 'darwin' : 'win32',
        osVersion: index % 4 === 0 ? 'macOS 15.3' : 'Windows 11 24H2',
        agentVersion: '0.1.0',
        status: minutesAgo < 5 ? 'online' : minutesAgo < 60 ? 'idle' : 'offline',
        lastState: minutesAgo < 60 ? 'active' : 'break',
        lastApp: pick(WORK_APPS[PERSONAS[index].apps]).appName,
        ipAddress: `10.24.${index}.${Math.floor(between(10, 240))}`,
        lastHeartbeatAt: dayjs().subtract(minutesAgo, 'minute').toDate(),
        isActive: true,
      };
    }),
  );
  const deviceByUser = new Map(devices.map((device) => [String(device.employeeId), device]));

  let eventCount = 0;
  let screenshotCount = 0;
  const summaryTargets: Array<{ employeeId: string; date: string }> = [];

  /** Demo screenshots are uploaded to Cloudinary like real captures, so seeding them needs storage. */
  let seedScreenshots = cloudStorageEnabled() && process.env.SEED_SCREENSHOTS !== 'false';
  if (!seedScreenshots) {
    logger.warn(
      cloudStorageEnabled() ? 'SEED_SCREENSHOTS=false: skipping demo screenshots' : 'Cloudinary not configured: skipping demo screenshots',
    );
  }

  for (let dayOffset = days - 1; dayOffset >= 0; dayOffset -= 1) {
    const date = dayjs().tz(timezone).subtract(dayOffset, 'day').format('YYYY-MM-DD');
    const isWeekend = [0, 6].includes(dayjs.tz(date, timezone).day());

    for (const [index, user] of users.entries()) {
      const persona = PERSONAS[index];
      if (isWeekend && random() > 0.25) continue;
      if (random() > 0.96) continue;

      const apps = WORK_APPS[persona.apps];
      let cursor = atLocalTime(date, company.workStart, timezone).getTime() + between(-20, 25) * 60_000;
      const dayEnd = atLocalTime(date, company.workEnd, timezone).getTime() + between(-10, 45) * 60_000;
      const breakAt = atLocalTime(date, '12:30', timezone).getTime() + between(-20, 30) * 60_000;
      let tookBreak = false;
      const dayEvents: SeedEvent[] = [];
      const shotTimes: Array<{ at: Date; appName: string; windowTitle: string; state: ActivityState }> = [];

      while (cursor < dayEnd) {
        if (!tookBreak && cursor >= breakAt) {
          const duration = between(30, 55) * 60_000;
          dayEvents.push({
            rawState: 'break',
            appName: '',
            windowTitle: '',
            url: '',
            productId: null,
            startedAt: new Date(cursor),
            endedAt: new Date(cursor + duration),
            keystrokes: 0,
            mouseMoves: 0,
            clicks: 0,
          });
          cursor += duration;
          tookBreak = true;
          continue;
        }

        const roll = random() / persona.distraction;
        let duration: number;
        let use: AppUse;
        let rawState: 'active' | 'idle' | 'break' = 'active';

        if (roll < 0.14) {
          use = pick(DISTRACTIONS);
          duration = between(4, 18) * 60_000;
        } else if (roll < 0.24) {
          use = pick(apps);
          rawState = 'idle';
          duration = between(4, 14) * 60_000;
        } else if (roll < 0.3) {
          use = pick(NEUTRAL_APPS);
          duration = between(2, 7) * 60_000;
        } else {
          use = pick(apps);
          duration = between(8, 30) * 60_000;
        }

        const end = Math.min(cursor + duration, dayEnd);
        const title = pick(use.titles);
        dayEvents.push({
          rawState,
          appName: use.appName,
          windowTitle: title,
          url: use.url ?? '',
          productId: rawState === 'active' && use.product ? productByCode.get(use.product)?._id ?? null : null,
          startedAt: new Date(cursor),
          endedAt: new Date(end),
          keystrokes: rawState === 'active' ? Math.round(((end - cursor) / 60_000) * between(40, 160)) : 0,
          mouseMoves: rawState === 'active' ? Math.round(((end - cursor) / 60_000) * between(30, 120)) : 0,
          clicks: rawState === 'active' ? Math.round(((end - cursor) / 60_000) * between(2, 9)) : 0,
        });

        if (rawState === 'active' && random() < 0.22) {
          shotTimes.push({
            at: new Date(cursor + (end - cursor) * random()),
            appName: use.appName,
            windowTitle: title,
            state: use.appName === 'Spotify' || use.url?.includes('youtube') || use.url?.includes('netflix') ? 'distracted' : 'active',
          });
        }

        cursor = end;
        if (random() < 0.12) cursor += between(4, 16) * 60_000;
      }

      const docs = dayEvents.map((event) => ({
        employeeId: user._id,
        deviceId: deviceByUser.get(String(user._id))?._id ?? null,
        sessionDate: sessionDate(event.startedAt, timezone),
        rawState: event.rawState,
        state: 'active' as ActivityState,
        appName: event.appName,
        windowTitle: event.windowTitle,
        url: event.url,
        domain: '',
        category: 'neutral' as Category,
        productId: event.productId,
        startedAt: event.startedAt,
        endedAt: event.endedAt,
        durationSec: Math.round((event.endedAt.getTime() - event.startedAt.getTime()) / 1000),
        keystrokes: event.keystrokes,
        mouseMoves: event.mouseMoves,
        clicks: event.clicks,
        source: 'simulator' as const,
      }));

      for (const doc of docs) {
        doc.category = classifyActivity(
          { appName: doc.appName, windowTitle: doc.windowTitle, url: doc.url },
          settings.appRules,
        );
        doc.domain = domainFromUrl(doc.url);
        doc.state =
          doc.rawState === 'idle' ? 'idle' : doc.rawState === 'break' ? 'break' : doc.category === 'unproductive' ? 'distracted' : 'active';
      }

      if (docs.length > 0) {
        await ActivityEventModel.insertMany(docs);
        eventCount += docs.length;
      }

      const maxShots = dayOffset < 3 ? 5 : 2;
      for (const shot of shotTimes.slice(0, maxShots)) {
        if (!seedScreenshots) break;
        const svg = mockScreenshotSvg({
          appName: shot.appName,
          windowTitle: shot.windowTitle,
          capturedAt: shot.at,
          state: shot.state,
          employee: user.name,
        });
        try {
          await storeScreenshot({
            employeeId: String(user._id),
            deviceId: deviceByUser.get(String(user._id)) ? String(deviceByUser.get(String(user._id))?._id) : null,
            sessionDate: sessionDate(shot.at, timezone),
            capturedAt: shot.at,
            state: shot.state,
            appName: shot.appName,
            windowTitle: shot.windowTitle,
            imageBase64: Buffer.from(svg, 'utf8').toString('base64'),
            mimeType: 'image/svg+xml',
            width: 1280,
            height: 720,
            source: 'seed',
          });
          screenshotCount += 1;
        } catch (err) {
          seedScreenshots = false;
          logger.warn({ err, screenshotCount }, 'cloud storage rejected demo screenshots: continuing without images');
        }
      }

      summaryTargets.push({ employeeId: String(user._id), date });
    }
  }

  let summaries = 0;
  for (const target of summaryTargets) {
    const summary = await recomputeDailySummary(target.employeeId, target.date);
    if (summary) summaries += 1;
  }

  logger.info({ employees: users.length, events: eventCount, screenshots: screenshotCount, summaries }, 'seed complete');
  return { employees: users.length, events: eventCount, screenshots: screenshotCount, summaries };
}

export async function seedIfEmpty(): Promise<boolean> {
  const existing = await UserModel.countDocuments();
  if (existing > 0) return false;
  await seedAll({ wipe: false });
  return true;
}

export function demoAccounts(): Array<{ role: string; email: string; password: string }> {
  return [
    { role: 'Admin', email: 'admin@flowmetrics.io', password: 'Admin@123' },
    { role: 'Manager (Design Team)', email: 'manager@flowmetrics.io', password: 'Manager@123' },
    { role: 'Employee (Sarah Mitchell)', email: 'sarah.mitchell@flowmetrics.io', password: 'Employee@123' },
  ];
}
