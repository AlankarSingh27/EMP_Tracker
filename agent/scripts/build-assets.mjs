import { deflateSync } from 'node:zlib';
import { cp, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData));
  return Buffer.concat([length, typeAndData, crc]);
}

/** Tray, window and installer icon — a teal disc with a lighter ring, written as a real PNG. */
function buildIcon(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const centre = size / 2 - 0.5;
  const ringOuter = size / 2 - Math.max(2, size * 0.05);
  const ringInner = size / 2 - Math.max(5, size * 0.14);

  for (let y = 0; y < size; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < size; x += 1) {
      const dx = x - centre;
      const dy = y - centre;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const inside = distance <= size / 2 - 1;
      const ring = distance > ringInner && distance <= ringOuter;
      const offset = rowStart + 1 + x * 4;
      raw[offset] = ring ? 0x34 : 0x0f;
      raw[offset + 1] = ring ? 0xd3 : 0x76;
      raw[offset + 2] = ring ? 0x99 : 0x6e;
      raw[offset + 3] = inside ? 255 : 0;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir(path.join(dist, 'renderer'), { recursive: true });
await cp(path.join(root, 'src', 'renderer'), path.join(dist, 'renderer'), {
  recursive: true,
  filter: (item) => !item.endsWith('.ts'),
});
await writeFile(path.join(dist, 'icon.png'), buildIcon(64));

// electron-builder converts this 256px PNG into the .ico used by the installer and shortcuts.
await mkdir(path.join(root, 'build'), { recursive: true });
await writeFile(path.join(root, 'build', 'icon.png'), buildIcon(256));

// Server endpoints baked into the build so employees never type them.
const endpoints = {
  apiUrl: (process.env.AGENT_API_URL ?? 'http://localhost:4000').replace(/\/+$/, ''),
  dashboardUrl: (process.env.AGENT_DASHBOARD_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
};
await writeFile(path.join(dist, 'build-config.json'), `${JSON.stringify(endpoints, null, 2)}\n`);
console.log(`agent endpoints baked for: ${endpoints.apiUrl}`);
