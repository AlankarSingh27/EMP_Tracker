import { Category } from '../config/constants';
import { AppRule, SettingsModel } from '../models/Setting';
import { CompanyModel } from '../models/Company';

export const DEFAULT_APP_RULES: AppRule[] = [
  { match: 'youtube', field: 'url', category: 'unproductive' },
  { match: 'netflix', field: 'url', category: 'unproductive' },
  { match: 'facebook', field: 'url', category: 'unproductive' },
  { match: 'instagram', field: 'url', category: 'unproductive' },
  { match: 'twitter.com', field: 'url', category: 'unproductive' },
  { match: 'x.com', field: 'url', category: 'unproductive' },
  { match: 'tiktok', field: 'url', category: 'unproductive' },
  { match: 'reddit', field: 'url', category: 'unproductive' },
  { match: 'hotstar', field: 'url', category: 'unproductive' },
  { match: 'primevideo', field: 'url', category: 'unproductive' },
  { match: 'github.com', field: 'url', category: 'productive' },
  { match: 'gitlab.com', field: 'url', category: 'productive' },
  { match: 'atlassian', field: 'url', category: 'productive' },
  { match: 'stackoverflow.com', field: 'url', category: 'productive' },
  { match: 'docs.google.com', field: 'url', category: 'productive' },
  { match: 'figma.com', field: 'url', category: 'productive' },
  { match: 'localhost', field: 'url', category: 'productive' },
  { match: 'developer.mozilla.org', field: 'url', category: 'productive' },
  { match: 'youtube', field: 'title', category: 'unproductive' },
  { match: 'netflix', field: 'title', category: 'unproductive' },
  { match: 'facebook', field: 'title', category: 'unproductive' },
  { match: 'instagram', field: 'title', category: 'unproductive' },
  { match: 'reddit', field: 'title', category: 'unproductive' },
  { match: 'whatsapp', field: 'title', category: 'unproductive' },
  { match: 'github', field: 'title', category: 'productive' },
  { match: 'pull request', field: 'title', category: 'productive' },
  { match: 'jira', field: 'title', category: 'productive' },
  { match: 'confluence', field: 'title', category: 'productive' },
  { match: 'figma', field: 'title', category: 'productive' },
  { match: 'stack overflow', field: 'title', category: 'productive' },
  { match: 'google docs', field: 'title', category: 'productive' },
  { match: 'localhost', field: 'title', category: 'productive' },
  { match: 'vs code', field: 'app', category: 'productive' },
  { match: 'visual studio', field: 'app', category: 'productive' },
  { match: 'intellij', field: 'app', category: 'productive' },
  { match: 'webstorm', field: 'app', category: 'productive' },
  { match: 'pycharm', field: 'app', category: 'productive' },
  { match: 'sublime', field: 'app', category: 'productive' },
  { match: 'terminal', field: 'app', category: 'productive' },
  { match: 'powershell', field: 'app', category: 'productive' },
  { match: 'git bash', field: 'app', category: 'productive' },
  { match: 'figma', field: 'app', category: 'productive' },
  { match: 'photoshop', field: 'app', category: 'productive' },
  { match: 'illustrator', field: 'app', category: 'productive' },
  { match: 'excel', field: 'app', category: 'productive' },
  { match: 'word', field: 'app', category: 'productive' },
  { match: 'powerpoint', field: 'app', category: 'productive' },
  { match: 'outlook', field: 'app', category: 'productive' },
  { match: 'teams', field: 'app', category: 'productive' },
  { match: 'zoom', field: 'app', category: 'productive' },
  { match: 'slack', field: 'app', category: 'productive' },
  { match: 'jira', field: 'app', category: 'productive' },
  { match: 'confluence', field: 'app', category: 'productive' },
  { match: 'notion', field: 'app', category: 'productive' },
  { match: 'postman', field: 'app', category: 'productive' },
  { match: 'dbeaver', field: 'app', category: 'productive' },
  { match: 'steam', field: 'app', category: 'unproductive' },
  { match: 'epic games', field: 'app', category: 'unproductive' },
  { match: 'whatsapp', field: 'app', category: 'unproductive' },
  { match: 'telegram', field: 'app', category: 'unproductive' },
  { match: 'spotify', field: 'app', category: 'neutral' },
  { match: 'explorer', field: 'app', category: 'neutral' },
  { match: 'finder', field: 'app', category: 'neutral' },
  { match: 'calculator', field: 'app', category: 'neutral' },
  { match: 'settings', field: 'app', category: 'neutral' },
  { match: 'task manager', field: 'app', category: 'neutral' },
];

const FIELD_ORDER: Array<AppRule['field']> = ['url', 'title', 'app'];

export function classifyActivity(
  input: { appName: string; windowTitle: string; url: string },
  rules: AppRule[],
): Category {
  const haystack: Record<AppRule['field'], string> = {
    url: (input.url ?? '').toLowerCase(),
    title: (input.windowTitle ?? '').toLowerCase(),
    app: (input.appName ?? '').toLowerCase(),
  };

  for (const field of FIELD_ORDER) {
    const value = haystack[field];
    if (!value) continue;
    const rule = rules.find((r) => r.field === field && value.includes(r.match));
    if (rule) return rule.category;
  }
  return 'neutral';
}

export function domainFromUrl(url: string): string {
  if (!url) return '';
  try {
    const parsed = new URL(url.startsWith('http') ? url : `https://${url}`);
    return parsed.hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
}

export async function getSettings() {
  const existing = await SettingsModel.findOne().lean();
  if (existing) return existing;
  const created = await SettingsModel.create({ appRules: DEFAULT_APP_RULES });
  return created.toObject();
}

export async function getCompany() {
  const existing = await CompanyModel.findOne().lean();
  if (existing) return existing;
  const created = await CompanyModel.create({
    name: 'Sugmya Metrics',
    legalName: 'Sugmya Metrics Technologies Pvt Ltd',
    domain: 'sugmyametrics.com',
    timezone: 'Asia/Kolkata',
    workStart: '09:00',
    workEnd: '18:30',
    workDays: [1, 2, 3, 4, 5],
    contactEmail: 'ops@sugmyametrics.com',
    address: 'Bengaluru, Karnataka, India',
    about: 'Workforce activity and productivity intelligence for distributed teams.',
  });
  return created.toObject();
}
