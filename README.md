# KAAM-SETU: Har Hunar Ki Pehchaan

A digital identity, work portfolio and job-matching platform for India's skilled and semi-skilled workers
(masons, carpenters, electricians, plumbers, painters, welders, tilers, labourers).
Built for PromptWars x HackAegis x DYPTC.

## Run it (2 commands)

```bash
pip install -r requirements.txt     # only dependency: segno (QR codes)
python backend/server.py            # http://127.0.0.1:8000
```

Open it in Chrome or Edge. Install on a phone from the browser menu ("Add to Home screen") for an app-like experience on Android and iPhone.
Share a language link, e.g. `http://host/?lang=hi` (hi, mr, en).

## Deploy on Google Cloud Run

The repo already has a `Dockerfile`. Cloud Run sets `PORT` itself and terminates HTTPS, so the microphone, GPS, QR links and install-to-home-screen all work on the `*.run.app` URL.

```bash
gcloud config set project YOUR_PROJECT_ID
gcloud run deploy kaam-setu --source . --region asia-south1 \
  --allow-unauthenticated --max-instances 1 --min-instances 1 \
  --memory 512Mi --set-env-vars KS_SEED=1
```

- `--max-instances 1`: the database is a SQLite file on the instance disk. Two instances would each have their own copy.
- `--min-instances 1`: keeps the instance warm so demo data is not reset by scale-to-zero while judges test. Remove it to save cost.
- `KS_SEED=1`: loads the demo workers and jobs (login PIN `1234`).
- Optional: add `GEMINI_API_KEY=...` to `--set-env-vars` to use Gemini for text understanding.
- **Limitation:** Cloud Run disk is temporary. Registrations and uploads are lost when the instance restarts or is redeployed. For permanent data, use Cloud SQL (PostgreSQL) for records and a Cloud Storage bucket for uploads.

## Launching for real (not a demo)

- **Database:** SQLite (WAL mode, transactional) in `data/kaamsetu.sqlite3`. Demo workers and jobs are seeded only for first start. For production set `KS_SEED=0` to begin empty. Back up the `data/` folder (database + uploads).
- **Docker:** `docker build -t kaamsetu .` then `docker run -p 8000:8000 -v kaamsetu-data:/app/data kaamsetu` (starts empty).
- **HTTPS:** put it behind a reverse proxy (Caddy / nginx / a platform like Render or Railway) so the microphone, GPS and install-to-home-screen work. Browsers require HTTPS for these on any non-localhost address. Set `X-Forwarded-Proto: https` at the proxy so QR links use https.
- **Health check:** `GET /api/health`.
- **Before real users:** replace PIN login with SMS OTP, replace the demo ID check with DigiLocker, and move to PostgreSQL if you run more than one server instance.

Demo accounts (PIN `1234`): worker `9000000001`, customer `9100000001`.
Optional: set `GEMINI_API_KEY` to use Gemini for text understanding. Without it, everything runs on the built-in offline engine.
API smoke test (40 checks, server must be running): `python tests/smoke_test.py`

## Screenshots

| Home (desktop) | Worker profile and trust score |
|---|---|
| ![Home](docs/screenshots/1-home-desktop.png) | ![Profile](docs/screenshots/2-worker-profile-trust-score.png) |

| Hindi, mobile | QR ID card | Fair-wage check (Marathi) |
|---|---|---|
| ![Hindi mobile](docs/screenshots/3-hindi-mobile-home.png) | ![QR card](docs/screenshots/4-qr-id-card.png) | ![Fair wage](docs/screenshots/5-fair-wage-job-marathi.png) |

Demo video: _add your link here_ (script in [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md)). Submission text: [SUBMISSION.md](SUBMISSION.md).

## The idea: AI where it helps, humans where it matters

| Problem | Our answer |
|---|---|
| Workers can't type forms, many prefer Hindi/Marathi | **Speak your profile** (Web Speech API, hi/mr/en). AI turns it into a structured profile; the worker confirms and edits. |
| "Is this person any good?" | **Transparent trust score** (0-100). Every point is shown: ID check, photos, *customer-confirmed* work, count-weighted ratings, completed jobs. Customers can only confirm work after a completed job with that worker, so it can't be faked by self-vouching. |
| Customers can't judge quality | Before/after portfolio, side-by-side worker comparison. |
| Workers get matched blindly | **Explainable matching**: trade, skills, distance, availability, trust. Each match says why ("Same city · 2 of 3 skills"). |
| Low wages / unsafe sites | **Fair-wage check** against indicative trade bands and a visible safety-gear and payment-terms label on every job. |
| "Can they really do the job?" | **Skill check**: 4 practical questions per trade (answers kept server-side, 10-minute retry cooldown). Passing adds a badge and trust points. |
| Proof of work beyond photos | **Short video** clips (MP4/WebM, 8 MB, container signature checked) next to before/after photos. |
| Finding someone close by | **Near me**: browser GPS, workers within 100 km, nearest first. |
| No employment record | **Digital work history**: every job completed through the platform, with customer and rating. |
| Unsafe or unpaid jobs | Workers can **report a job**. Three distinct reports flag it publicly and notify the poster. |
| No identity beyond word of mouth | **QR identity card** (printable). One scan opens the portfolio. |
| Customers write jobs in plain words | AI fills the job form from a sentence ("painter Pune 6 din Rs 900"). |

The human parts: the person always confirms AI output, customers (not the system) vouch for work, hiring decisions stay with people, and the score formula is public.

## Architecture

- `backend/server.py` stdlib HTTP server and REST API, `store.py` JSON datastore + seed data, `ai.py` extraction, matching, trust and wage logic, `knowledge.py` trades, cities, wage bands.
- `public/` framework-free SPA (hash router, event delegation, EN/HI/MR UI).
- AI design: Gemini output (when enabled) is validated against known trades and cities, and the rule engine fills any gaps. The product never depends on a network call.

## Security notes

PINs hashed with scrypt; login lockout after 5 failures; contact numbers shown only to signed-in users; uploads restricted to JPEG/PNG/WebP, 2 MB, random filenames; strict CSP and escaping of all user text; path traversal blocked; ownership checks on every write.

## Honest limitations (next steps)

- ID verification is a **demo** (last 4 digits). Production: DigiLocker / Aadhaar offline eKYC.
- Phone + PIN login; replace with OTP via SMS gateway.
- SQLite, single instance. Move to PostgreSQL for multi-server scale.
- Hindi and Marathi cover the whole interface and server messages. User-written content (bios, job text) and the skill-check questions stay in the language they were written in.
- Wage bands are illustrative, not legal minimum wages. Use state-notified rates.
- City list is limited to 15 cities for distance maths; add a geocoder for all of India.
- Real-time chat is not built; contact is by phone number or enquiry notification.
- The skill check questions are English only and a small bank. Videos are stored on local disk.
