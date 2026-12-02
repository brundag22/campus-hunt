# Campus Hunt — Round 1 (QR Code Hunt)

Mobile-friendly React (Vite + Tailwind CSS) + Firebase Firestore web application for **Campus Hunt: Round 1**.

## Official Rules Implemented
- **No Login / No Authentication:** Candidates select their registered Team ID directly from the CSV-loaded list (persisted per browser tab via `sessionStorage`).
- **50 Hidden QR Codes (`QR-01` to `QR-50`):** Worth **10 points each** (**500 points max**).
- **Exclusive Atomic Lock (`runTransaction`):** Scanning an `AVAILABLE` QR code locks it (`LOCKED_IN_PROGRESS`) for **120 seconds (2:00)** and immediately awards **+1 Scan Point**.
  - Other teams scanning while locked see: *"Currently being attempted by another team."*
  - Once submitted or expired, status becomes `COMPLETED` (`claimed_by_team_id`). Future scans show: *"Already claimed by [Team Name]."*
- **3 Questions per QR (+9 Points Max):** Easy (`+2`), Medium (`+3`), Hard (`+4`), supporting both multiple-choice (`Option_A`–`Option_D`) and short-text answers (case-insensitive, trimmed).
- **Live Leaderboard & Tie-Breaker:** Top **20** teams qualify for Round 2 (*Spin the Wheel Challenge*). Ties break by earliest `last_scored_at` timestamp.

## Quick Start
1. Install Node.js (v18+ or v20+ LTS).
2. Install dependencies and start dev server:
   ```bash
   npm install
   npm run dev
   ```
3. **Firebase Firestore Setup:**
   - Copy `.env.example` to `.env` and fill in your `VITE_FIREBASE_*` keys (or configure directly inside the **Organizer** tab).
   - Deploy `firestore.rules` to your Firestore project.
   - Without Firebase credentials, the app runs in **Local Demo Mode** (synced across tabs via `localStorage` + `BroadcastChannel`) so you can test every feature immediately.

## Organizer Workflow
1. Open **Organizer** tab.
2. Download sample templates or upload your **Candidates CSV** (`Team_ID, Team_Name, Member_1, Member_2`) and **Questions CSV** (`QR_Number, Difficulty, Question_Text, Option_A, Option_B, Option_C, Option_D, Correct_Answer`).
3. Click **Initialize / Regenerate Tokens** (if starting fresh in Firestore) and **Print 50 QR Sheet** (`?qr=TOKEN`).
4. Monitor **Live Board** during the event and click **Export Top 20 CSV** at the end of Round 1.
