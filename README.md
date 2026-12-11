# Sugmya Metrics — AI-Driven Workforce Intelligence

Real-time employee activity and productivity monitoring system.

| Part | Stack | Folder |
| --- | --- | --- |
| REST API + realtime hub | Node.js, Express, TypeScript, Swagger UI, Socket.IO, MongoDB (Mongoose) | `server/` |
| Manager dashboard | React 18, TypeScript, Redux Toolkit + RTK Query, Vite | `client/` |
| Laptop agent | Electron (TypeScript, CommonJS), tray app | `agent/` |

Screenshots are stored in **Cloudinary** and **auto-deleted after 3 days** (see [Screenshot storage & retention](#screenshot-storage--retention)).

---

## Prerequisites

- Node.js 20 or newer (developed on 24.x)
- Windows 10/11 for the agent's foreground-window probe (macOS and Linux probes exist but are less tested)
- Required: a Cloudinary account for screenshot storage. Without it the API boots an in-process MongoDB, tracks activity normally, and rejects screenshot uploads with `503`.

---

## Quick start

Three terminals, one per folder.

### 1. API — `server/`

```bash
cd server
npm install
cp .env.example .env      # then fill JWT_SECRET (+ Cloudinary keys if you use them)
npm run dev               # nodemon, http://localhost:4000
```

- Swagger UI: <http://localhost:4000/docs>
- OpenAPI JSON: <http://localhost:4000/docs/openapi.json>
- API base: `http://localhost:4000/api/v1`
- Empty `MONGO_URI` → `mongodb-memory-server` starts automatically and `AUTO_SEED=true` loads the demo company, teams, employees and 14 days of activity.

### 2. Dashboard — `client/`

```bash
cd client
npm install
npm run dev               # Vite, http://localhost:5173
```

Vite proxies `/api`, `/docs` and `/socket.io` to `http://localhost:4000`.

### 3. Laptop agent — `agent/`

```bash
cd agent
npm install
npm start                 # builds to dist/ then launches Electron
```

Sign in with an employee account. The login form takes the API URL (default `http://localhost:4000`). The agent registers the device, heartbeats every 30 s, streams activity events, and captures screenshots at the interval pushed by the server. Tray menu: open window, open dashboard, pause, break, sign out, quit.

`DASHBOARD_URL` overrides the dashboard link opened from the tray (default `http://localhost:5173`).

### Windows installer for employees

```bash
cd agent
npm install
npm run dist              # NSIS installer + portable .exe into agent/release
```

Produces `Sugmya Metrics Agent Setup <version>.exe` (per-user install, choose install folder, desktop + Start-menu shortcuts) and `SugmyaMetricsAgent-portable-<version>.exe` (no install). Employees sign in on first launch; the server URL is asked in the login form. The build is unsigned, so Windows SmartScreen shows "Unknown publisher" until you sign it with a code-signing certificate.

`npm run pack` builds only the unpacked folder (`release/win-unpacked`) for a quick smoke test.

> On machines where something locks newly created `.asar` files inside the workspace (Qoder's file watcher does this), a build into `agent/release` fails with `EBUSY`/`EPERM` on `default_app.asar`. Build to a folder outside the workspace instead:
> ```bash
> npx electron-builder --win --x64 --config.directories.output='D:\Alankar\sugmya-agent-build'
> ```

---

## Demo accounts

Seeded when the database is empty (`AUTO_SEED=true`).

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@flowmetrics.io` | `Admin@123` |
| Manager (Design) | `manager@flowmetrics.io` | `Manager@123` |
| Employee | `sarah.mitchell@flowmetrics.io` | `Employee@123` |

---

## Screenshot storage & retention

Screenshots are stored **only in Cloudinary** — the API never writes an uploaded image to its own disk.

`server/.env`:

```env
CLOUDINARY_URL=cloudinary://<api_key>:<api_secret>@<cloud_name>   # or the three keys below
CLOUDINARY_CLOUD_NAME=
CLOUDINARY_API_KEY=
CLOUDINARY_API_SECRET=
CLOUDINARY_FOLDER=flowmetrics/screenshots
```

- Uploads land in `<CLOUDINARY_FOLDER>/<sessionDate>/<employeeId>` and the database keeps only the metadata plus the Cloudinary URL.
- Without credentials `POST /api/v1/screenshots/upload` answers `503 STORAGE_UNAVAILABLE`; the agent keeps tracking and shows the error in its status panel.
- Older rows that were stored on local disk before this change are still readable through `/api/v1/screenshots/:id/file`, and the retention job deletes those files too. `SCREENSHOT_DIR` (`uploads/screenshots`) exists only for cleaning those up.
- An hourly job (`7 * * * *`, enabled by `RUN_JOBS=true`) deletes every screenshot older than `retentionDays` — **default 3** — removing the Cloudinary asset (invalidated) or the legacy local file, then the database row.
- Raw activity events use a separate `eventRetentionDays` setting (default 120). Change it in **Settings → Retention** (admin) if events should also expire at 3 days.
- There is no database backup automation; `MONGO_URI` should point at a cluster with its own backup policy (Atlas provides this).

---

## Server scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | nodemon + tsx watch |
| `npm run dev:tsx` | tsx watch without nodemon |
| `npm run build` / `npm start` | compile to `dist/` and run it |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run seed` | reseed demo data — **destructive**, wipes existing collections |
| `npm run simulate` | fake agent traffic for demoing the dashboard without a laptop |

## Client scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | typecheck + production bundle into `dist/` |
| `npm run preview` | serve the built bundle |
| `npm run typecheck` | `tsc --noEmit` |

## Agent scripts

| Command | Purpose |
| --- | --- |
| `npm run build` | `tsc` + copy renderer assets + generate `dist/icon.png` and `build/icon.png` (regenerates `agent/dist`) |
| `npm start` | build, then launch Electron |
| `npm run start:built` | launch Electron from the existing `dist/` |
| `npm run pack` | unpacked app folder in `release/win-unpacked` |
| `npm run dist` | Windows installer + portable `.exe` in `release/` |
| `npm run typecheck` | `tsc --noEmit` |

---

## How activity is classified

1. The agent reports raw state (`active` / `idle` / `break`) plus the foreground app, window title and browser URL.
2. The API classifies each event as productive, neutral or distracting — URL rules win over title rules, which win over app rules (`appRules` in Settings).
3. States become `active`, `distracted`, `idle`, `break` or `offline` (no heartbeat for `offlineAfterSec`, default 120 s).
4. Productivity score = `100 × (productiveSec + neutralWeight × neutralSec) / (activeSec + distractedWeight × distractedSec + idleWeight × idleSec)`.

---

## API conventions

- Envelope: `{ data, meta }` on success, `{ error: { code, message, details?, requestId? } }` on failure.
- Auth: `Authorization: Bearer <accessToken>`; refresh via `POST /api/v1/auth/refresh`.
- Screenshot files also accept `?token=<accessToken>` so `<img>` can load them.
- Roles: `admin` (everything), `manager` (own team), `employee` (self only). Every list endpoint is scoped server-side.
