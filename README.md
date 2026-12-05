# Campus Hunt — Round 1 (QR Code Hunt)

**Node.js + Express + MySQL** backend with a **React (Vite + Tailwind CSS)** frontend.

Mobile-friendly web application for **Campus Hunt: Round 1** — a QR code scavenger hunt with no login required.

## Architecture

- **Frontend:** React 18 + Vite + Tailwind CSS (unchanged core design identity)
- **Backend:** Node.js + Express REST API
- **Database:** MySQL 8.x (normalized schema)
- **Real-time:** Server-Sent Events (SSE) for organizer dashboard / leaderboard live updates
- **Auth:** None (teams selected by Team ID from an uploaded CSV, persisted per browser tab)

## Official Rules Implemented

- **No Login / No Authentication:** Candidates select their registered Team ID directly from the CSV-loaded list (persisted per browser tab via `sessionStorage`).
- **50 Hidden QR Codes (`QR-01` to `QR-50`):** Worth **10 points each** (**500 points max**).
- **Exclusive Atomic Lock:** Scanning an `AVAILABLE` QR code locks it (`LOCKED_IN_PROGRESS`) for **120 seconds (2:00)** and immediately awards **+1 Scan Point**.
  - Other teams scanning while locked see: *"Currently being attempted by another team."*
  - Once submitted or expired, status becomes `COMPLETED` (`claimed_by_team_id`). Future scans show: *"Already claimed by [Team Name]."*
- **3 Questions per QR (+9 Points Max):** Easy (`+2`), Medium (`+3`), Hard (`+4`), supporting both multiple-choice (`Option_A`–`Option_D`) and short-text answers (case-insensitive, trimmed).
- **Live Leaderboard & Tie-Breaker:** Top **20** teams qualify for Round 2 (*Spin the Wheel Challenge*). Ties break by earliest `last_scored_at` timestamp.
- **Every QR code has a unique, persistent checkpoint link (`?qr=TOKEN`)** that opens the correct checkpoint, identifies the relevant team where applicable, and records scan activity with accurate timestamps and results.
- **Duplicate claims, token collisions, score manipulation, and unauthorized access are prevented** via parameterized queries, transactions, server-side validation, and row locking (`FOR UPDATE`).
- **Scan activity audit log** records every scan attempt with result, timestamp, IP, and user agent.

## Repository Layout

```
campus-hunt/                  # React frontend (Vite)
├── src/
│   ├── lib/api.js            # Express API client (replaces Firebase)
│   ├── services/huntService.js # Scan/lock/answers/init/import/reset + SSE subscription
│   ├── utils/qrTokens.js     # QR token generation, grading, link building
│   ├── utils/csvHelpers.js   # CSV parse/export + leaderboard sort
│   ├── components/*          # React UI (unchanged design identity)
│   └── App.jsx
├── vitest.config.js          # Frontend tests
└── package.json

server/                       # Node.js + Express + MySQL backend
├── src/
│   ├── index.js              # Express app entry
│   ├── db.js                 # MySQL connection pool
│   ├── schema.js             # Runs schema.sql (migrations)
│   ├── schema.sql            # Normalized MySQL schema
│   ├── middleware/           # Validation (Zod) + error handling
│   ├── routes/*              # REST API + SSE events
│   ├── services/*            # scan, answers, qr, team, question, leaderboard, reset, finalize, scan-activity
│   └── utils/*               # qrTokens, grading
├── .env.example              # Backend environment variables
├── package.json
├── vitest.config.js          # Backend tests
└── src/hunt.test.js          # Backend API tests
```

## Prerequisites

- **Node.js** v18+ or v20+ LTS
- **MySQL** 8.x (Server 8.4 confirmed working)
- A MySQL user able to create databases (root used in examples)

---

## 1. Local Development Setup

### Frontend

```bash
# From the repository root
npm install

# Copy environment config
cp .env.example .env
# Edit .env if your API runs on a different host/port
# VITE_API_BASE=http://localhost:4000
```

### Backend (API + MySQL)

```bash
# From the server folder
cd server
npm install

# Copy environment config
cp .env.example .env
# Edit .env with your MySQL credentials
# DB_HOST=127.0.0.1
# DB_PORT=3306
# DB_USER=root
# DB_PASSWORD=your_password
# DB_NAME=campus_hunt
# CORS_ORIGIN=http://localhost:5173
# APP_ORIGIN=http://localhost:5173
```

### MySQL Configuration

Make sure MySQL is running and accessible. On Windows with MySQL Server 8.4 installed at
`C:\Program Files\MySQL\MySQL Server 8.4\bin\`:

```powershell
# Verify MySQL client works
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysql.exe" -u root -p -e "SELECT 1;"
```

If MySQL is not running as a service, start it:

```powershell
"C:\Program Files\MySQL\MySQL Server 8.4\bin\mysqld.exe" --console
```

*(You will need to supply your MySQL root credentials manually — these are not in the repo.)*

---

## 2. Database Initialization

The schema is created automatically on server startup (`src/schema.js` runs `schema.sql`, which uses `CREATE DATABASE IF NOT EXISTS` and `CREATE TABLE IF NOT EXISTS`, so it is safe to re-run).

To initialize manually:

```bash
# From the server folder
cd server
mysql -u root -p < src/schema.sql
```

Or let the server do it on first start (it runs `initializeSchema()` automatically).

---

## 3. Environment Variables

### Backend (`server/.env`)

| Variable | Description | Default |
|---|---|---|
| `PORT` | API server port | `4000` |
| `NODE_ENV` | `development` or `production` | `development` |
| `DB_HOST` | MySQL host | `127.0.0.1` |
| `DB_PORT` | MySQL port | `3306` |
| `DB_USER` | MySQL user | `root` |
| `DB_PASSWORD` | MySQL password | *(empty)* |
| `DB_NAME` | Database name | `campus_hunt` |
| `CORS_ORIGIN` | Allowed frontend origins (comma-separated) | `http://localhost:5173` |
| `APP_ORIGIN` | Origin used to build absolute QR links | `http://localhost:5173` |

### Frontend (`.env`)

| Variable | Description | Default |
|---|---|---|
| `VITE_API_BASE` | Backend API base URL | `http://localhost:4000` |
| `VITE_DEMO_MODE` | `true` = localStorage demo (no DB) | `false` |

> **Demo mode** is explicitly separated from real database operation. When `VITE_DEMO_MODE=true`, the frontend uses `localStorage` + `BroadcastChannel` and never calls the API. Use it only for offline feature testing.

---

## 4. Server Startup

```bash
# From the server folder
cd server
npm install
cp .env.example .env   # then edit DB credentials
npm run dev            # development (watch mode)
# or
npm start              # production
```

Expected output:
```
[db] MySQL connection established.
[schema] MySQL schema initialized successfully.
[server] Campus Hunt API listening on http://localhost:4000
[server] Environment: development
```

---

## 5. Frontend Startup

```bash
# From the repository root
npm install
cp .env.example .env   # then set VITE_API_BASE to your API URL
npm run dev            # http://localhost:5173
```

Open `http://localhost:5173` in your browser. Use the **Organizer** tab to import teams/questions and initialize QR codes, then use the **Play / Scan** tab on one or more devices.

---

## 6. Organizer Workflow

1. Open the **Organizer** tab.
2. Download sample templates or upload your **Candidates CSV** (`Team_ID, Team_Name, Member_1, Member_2`) and **Questions CSV** (`QR_Number, Difficulty, Question_Text, Option_A..D, Correct_Answer`).
3. Click **Initialize / Regenerate Tokens** and **Print 50 QR Sheet** (`?qr=TOKEN`).
4. Print and hide the 50 QR codes across campus.
5. Monitor the **Live Board** during the event.
6. Click **Export Top 20 CSV** at the end of Round 1.

---

## 7. Production Deployment

### Option A: GitHub Pages (frontend only) + external API

The frontend can be hosted on GitHub Pages (static). The backend must be hosted separately (e.g., Render, Railway, Fly.io, or your own server) and reachable from the frontend.

1. Build the frontend: `npm run build` (outputs to `dist/`).
2. Set `VITE_API_BASE` to your production API URL at build time.
3. Deploy `dist/` to your static host.
4. Host the `server/` folder on your chosen platform, set `server/.env` production values (including `CORS_ORIGIN` = your frontend URL and `APP_ORIGIN` = your frontend URL so QR links point to the live site).

### Option B: Full-stack on a single server

Build the frontend and serve `dist/` as static files from the Express server (add `express.static` middleware in `server/src/index.js`), or serve both behind a reverse proxy (nginx).

### Manual / credential steps (require your action)

The following are **not** automated and require your credentials or manual action:

- **MySQL server credentials** (`DB_USER`, `DB_PASSWORD`) — not stored in the repo.
- **Database creation access** — the schema script creates `campus_hunt`, but the MySQL user must have `CREATE DATABASE` privileges.
- **Production hosting & domain** for the API and frontend.
- **CORS configuration** — set `CORS_ORIGIN` to your exact production frontend origin.
- **SSL/HTTPS** for production (QR links and API calls must use the correct scheme).

---

## 8. Running the Tests

### Backend tests (API + MySQL behavior)

```bash
cd server
cp .env.example .env   # ensure DB credentials are set
npm test
```

Covers: QR uniqueness, scan locking, duplicate prevention, scoring, answer grading, leaderboard tie-breaking, team import, reset, expired-lock finalization, and scan-activity audit logging.

### Frontend tests (utilities)

```bash
npm test
```

Covers: QR token uniqueness/format, token extraction from URLs, answer grading, leaderboard sorting.

---

## Security Notes

- All database writes use **parameterized queries** (mysql2 placeholders) — no raw SQL interpolation.
- Scan lock and answer submission run inside **MySQL transactions** with `FOR UPDATE` row locks.
- QR tokens are unique (`UNIQUE` constraint) and unpredictable (cryptographically random).
- Answers and correct answers are never exposed to the client except within the active locked QR's question set; the submission result reveals correctness only after a team has legitimately locked the QR.
- CORS restricts cross-origin access to configured origins.
- `VITE_DEMO_MODE` is isolated from the real database and cannot affect production data.
