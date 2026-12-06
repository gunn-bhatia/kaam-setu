# KAAM-SETU: submission text (copy into the form)

**Project:** KAAM-SETU, "Har Hunar Ki Pehchaan"
**GitHub:** <paste your repository link>
**Demo video:** <paste your video link>

## The problem
Millions of masons, electricians, plumbers, painters and other skilled workers get work only through word of mouth, contractors and labour nakas. They have no way to prove their skills, so good workers stay invisible and customers cannot tell who is reliable. Many workers are more comfortable in Hindi or Marathi than in English, and many cannot fill long forms.

## What we built
A web app that works on phones and laptops, in English, Hindi and Marathi:
- **Speak your profile.** A worker talks about their work in Hindi, Marathi or English. AI turns it into a profile. The worker checks and saves it.
- **Proof of work.** Photos (before and after), short videos, and customer confirmation of real jobs.
- **A trust score where every point is explained.** ID check, skill check, confirmed work, ratings, completed jobs.
- **QR identity card.** Printable. One scan opens the worker's portfolio.
- **Search and matching.** By trade, skill, city, nearby (GPS) and trust. Each match shows why it matched.
- **Jobs.** Post, apply, shortlist, hire, complete and rate. Digital work history for each worker.
- **Fairness and safety.** Wage offers are checked against indicative ranges. Workers can report unsafe or unpaid jobs. Three reports flag the job.
- **Installable on Android and iPhone** from the browser, with a large-text, mobile-first design.

## How we used AI, and where we did not
AI reads free speech and text into structured profiles and job posts, matches workers to jobs, and helps write project descriptions. It works offline with built-in rules, and can use Google Gemini when an API key is set. Model output is checked against known trades and cities before it is used. Humans stay in control: the worker confirms their profile, customers confirm real work, and the hiring decision is the customer's. The trust formula is public.

## Honest limitations
- ID verification is a **demo** (last 4 digits only). A real version needs DigiLocker or Aadhaar offline eKYC.
- Login is phone number plus PIN. A real version needs an SMS one-time code.
- Wage ranges are illustrative, not legal minimum wages.
- No in-app chat yet. Contact is by phone or an enquiry notification.
- The skill-check questions are English only. Everything else is in all three languages.
- SQLite storage suits one server. Moving to PostgreSQL is needed for large scale.
- Voice input needs Chrome or Edge with a microphone. We tested the API with 40 automated checks, but we did not run a user test with real workers.

## What we would do next
Pilot with 20 real workers at a labour naka. Add SMS login, DigiLocker, WhatsApp sharing of the QR card, and regional-language quiz questions. Replace the demo wage ranges with each state's notified minimum wages.
