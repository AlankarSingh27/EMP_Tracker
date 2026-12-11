import type { CSSProperties } from 'react';

interface Brand {
  glyph: string;
  color: string;
}

const BRANDS: Array<[string, Brand]> = [
  ['vs code', { glyph: 'VS', color: '#007acc' }],
  ['visual studio', { glyph: 'VS', color: '#5c2d91' }],
  ['figma', { glyph: 'Fg', color: '#a259ff' }],
  ['slack', { glyph: 'Sl', color: '#4a154b' }],
  ['chrome', { glyph: 'Ch', color: '#ea4335' }],
  ['edge', { glyph: 'Ed', color: '#0078d4' }],
  ['firefox', { glyph: 'Fx', color: '#ff7139' }],
  ['terminal', { glyph: '>_', color: '#111827' }],
  ['powershell', { glyph: 'PS', color: '#1e3a8a' }],
  ['git bash', { glyph: 'Gb', color: '#24292f' }],
  ['jira', { glyph: 'Ji', color: '#0052cc' }],
  ['confluence', { glyph: 'Cf', color: '#1868db' }],
  ['excel', { glyph: 'Xl', color: '#1d6f42' }],
  ['word', { glyph: 'Wd', color: '#2b579a' }],
  ['powerpoint', { glyph: 'Pp', color: '#c43e1c' }],
  ['outlook', { glyph: 'Ou', color: '#0078d4' }],
  ['teams', { glyph: 'Tm', color: '#5059c9' }],
  ['zoom', { glyph: 'Zm', color: '#2d8cff' }],
  ['notion', { glyph: 'N', color: '#111827' }],
  ['postman', { glyph: 'Pm', color: '#ef5b25' }],
  ['photoshop', { glyph: 'Ps', color: '#31a8ff' }],
  ['illustrator', { glyph: 'Ai', color: '#ff9a00' }],
  ['youtube', { glyph: 'YT', color: '#ff0000' }],
  ['netflix', { glyph: 'NF', color: '#e50914' }],
  ['whatsapp', { glyph: 'WA', color: '#25d366' }],
  ['telegram', { glyph: 'Tg', color: '#229ed9' }],
  ['spotify', { glyph: 'Sp', color: '#1db954' }],
  ['instagram', { glyph: 'Ig', color: '#e1306c' }],
  ['steam', { glyph: 'St', color: '#171a21' }],
  ['explorer', { glyph: 'FE', color: '#f59e0b' }],
  ['finder', { glyph: 'Fi', color: '#0ea5e9' }],
  ['settings', { glyph: '⚙', color: '#64748b' }],
  ['calculator', { glyph: 'Ca', color: '#0f766e' }],
  ['task manager', { glyph: 'Tm', color: '#475569' }],
  ['dbeaver', { glyph: 'Db', color: '#382923' }],
];

function hashColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) % 360;
  return `hsl(${hash} 52% 42%)`;
}

export function brandFor(appName: string): Brand {
  const key = appName.toLowerCase();
  const match = BRANDS.find(([needle]) => key.includes(needle));
  if (match) return match[1];
  const glyph = appName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || '??';
  return { glyph, color: hashColor(appName || 'app') };
}

export function AppIcon({ appName, size = 'md' }: { appName: string; size?: 'sm' | 'md' | 'lg' }) {
  const brand = brandFor(appName);
  const style: CSSProperties = { background: brand.color };
  return (
    <span className={`app-icon ${size === 'md' ? '' : size}`} style={style} title={appName || 'Unknown app'}>
      {brand.glyph}
    </span>
  );
}
