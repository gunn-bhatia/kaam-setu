"""Tiny JSON-file datastore. Fine for a demo / single instance; swap for SQLite/Postgres to scale."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(ROOT, "data")
DB_PATH = os.path.join(DATA_DIR, "db.json")
LOCK = threading.RLock()

COLLECTIONS = ["users", "projects", "jobs", "applications", "reviews", "notifications", "sessions", "reports"]


def hash_pin(pin, salt=None):
    salt = salt or secrets.token_hex(8)
    h = hashlib.scrypt(pin.encode(), salt=salt.encode(), n=2 ** 14, r=8, p=1).hex()
    return f"{salt}${h}"


def check_pin(pin, stored):
    salt, _ = stored.split("$", 1)
    return hmac.compare_digest(hash_pin(pin, salt), stored)


def now():
    return int(time.time())


def new_id(prefix):
    return f"{prefix}_{secrets.token_hex(4)}"


def worker_code():
    return "KS-" + "".join(secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ23456789") for _ in range(6))


SQLITE_PATH = os.environ.get("KS_DB", os.path.join(DATA_DIR, "kaamsetu.sqlite3"))


class DB:
    """SQLite-backed store (ACID, WAL, crash-safe). Rows are JSON documents, one table per collection.

    Reads are served from an in-memory cache loaded at start; save() writes only the rows that
    changed, in one transaction. Fine for a single instance up to tens of thousands of records.
    For multi-instance scale, replace this class with PostgreSQL; the handlers only use col()/save().

    KS_SEED=0 starts with an empty database (production). Default seeds demo workers and jobs.
    """

    def __init__(self):
        os.makedirs(DATA_DIR, exist_ok=True)
        self.conn = sqlite3.connect(SQLITE_PATH, check_same_thread=False)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute("PRAGMA synchronous=NORMAL")
        self.d = {c: {} for c in COLLECTIONS}
        self._snap = {c: {} for c in COLLECTIONS}
        for c in COLLECTIONS:
            self.conn.execute(f"CREATE TABLE IF NOT EXISTS {c} (id TEXT PRIMARY KEY, data TEXT NOT NULL)")
            for rid, data in self.conn.execute(f"SELECT id, data FROM {c}"):
                self.d[c][rid] = json.loads(data)
                self._snap[c][rid] = data
        if not self.d["users"]:
            if os.path.exists(DB_PATH):  # one-time migration from the old JSON file
                with open(DB_PATH, encoding="utf-8") as f:
                    old = json.load(f)
                for c in COLLECTIONS:
                    self.d[c] = old.get(c, {})
            elif os.environ.get("KS_SEED", "1") != "0":
                self._seed()
            self.save()

    def save(self):
        with LOCK:
            cur = self.conn.cursor()
            for c in COLLECTIONS:
                snap, rows = self._snap[c], self.d[c]
                for rid, obj in rows.items():
                    s = json.dumps(obj, ensure_ascii=False, sort_keys=True)
                    if snap.get(rid) != s:
                        cur.execute(f"INSERT OR REPLACE INTO {c} (id, data) VALUES (?, ?)", (rid, s))
                        snap[rid] = s
                for rid in [r for r in snap if r not in rows]:
                    cur.execute(f"DELETE FROM {c} WHERE id = ?", (rid,))
                    del snap[rid]
            self.conn.commit()

    def col(self, name):
        return self.d[name]

    # ---------------------------------------------------------------- seed
    def _seed(self):
        pin = hash_pin("1234")
        t = now()
        workers = [
            ("Ramesh Pawar", "9000000001", "mason", "Pune", 12, ["Brick work", "Plastering", "Waterproofing"], "available", "Raj mistri with 12 years on residential and small commercial sites.", True, "mr"),
            ("Sunita Devi", "9000000002", "painter", "Pune", 6, ["Interior painting", "Texture finish", "Putty and primer"], "available", "Interior painter. Neat finish, clean sites, on time.", True, "hi"),
            ("Imran Shaikh", "9000000003", "electrician", "Mumbai", 9, ["House wiring", "Panel board", "Fault finding"], "busy", "Licensed wireman. Home and shop wiring, panel upgrades.", True, "hi"),
            ("Mohan Lal", "9000000004", "carpenter", "Jaipur", 18, ["Furniture making", "Modular kitchen", "Wardrobes"], "available", "Custom furniture and kitchens. 18 years of work.", True, "hi"),
            ("Anil Kamble", "9000000005", "plumber", "Pune", 4, ["Leak repair", "Bathroom fitting", "Pipe fitting"], "available", "Plumber for repairs and new bathroom fittings.", False, "mr"),
            ("Dilip Yadav", "9000000006", "welder", "Nagpur", 14, ["Gate and grill", "Shed fabrication", "Steel structure"], "available", "Fabrication of gates, sheds and railings.", True, "hi"),
            ("Savita Jadhav", "9000000007", "tiler", "Nashik", 7, ["Floor tiling", "Bathroom tiling", "Grouting"], "available", "Floor and bathroom tiling with clean grouting.", False, "mr"),
            ("Kishan Singh", "9000000008", "mason", "Lucknow", 20, ["Foundation", "Brick work", "Concrete"], "busy", "Experienced mason, foundation to slab.", True, "hi"),
            ("Pooja Rathod", "9000000009", "electrician", "Pune", 3, ["Fan and light fitting", "House wiring"], "available", "Young electrician, quick on fittings and small repairs.", False, "mr"),
        ]
        codes = []
        for i, (n, ph, tr, city, yrs, sk, av, bio, ver, lang) in enumerate(workers):
            uid = f"u_w{i}"
            code = worker_code()
            codes.append(code)
            self.d["users"][uid] = {
                "id": uid, "role": "worker", "name": n, "phone": ph, "pin": pin, "lang": lang, "created": t,
                "code": code, "trade": tr, "city": city, "experience_years": yrs, "skills": sk,
                "availability": av, "bio": bio, "id_verified": ver, "work_type": "daily wage",
            }
        for uid in ("u_w0", "u_w3", "u_w5"):
            self.d["users"][uid]["skill_checked"] = True
        customers = [("Neha Kulkarni", "9100000001", "customer", "Pune"), ("Skyline Builders", "9100000002", "contractor", "Pune")]
        for i, (n, ph, kind, city) in enumerate(customers):
            uid = f"u_c{i}"
            self.d["users"][uid] = {"id": uid, "role": "customer", "kind": kind, "name": n, "phone": ph, "pin": pin,
                                    "lang": "en", "created": t, "city": city}
        projects = [
            ("u_w0", "Bungalow plastering, Baner", "mason", "Full exterior plastering of a 2 storey bungalow in 9 days.", ["Plastering"]),
            ("u_w0", "Compound wall", "mason", "120 ft compound wall with plinth beam.", ["Brick work", "Concrete"]),
            ("u_w1", "3BHK interior repaint", "painter", "Two coat emulsion with putty on all rooms.", ["Interior painting"]),
            ("u_w3", "Modular kitchen, Malviya Nagar", "carpenter", "Plywood modular kitchen with soft close drawers.", ["Modular kitchen"]),
            ("u_w5", "Society main gate", "welder", "MS main gate with 8 ft sliding rail.", ["Gate and grill"]),
            ("u_w2", "Shop re-wiring", "electrician", "Complete re-wiring and new DB for a 600 sq ft shop.", ["House wiring", "Panel board"]),
        ]
        for i, (uid, title, tr, desc, tags) in enumerate(projects):
            pid = f"p_s{i}"
            self.d["projects"][pid] = {"id": pid, "worker_id": uid, "title": title, "trade": tr, "description": desc,
                                       "tags": tags, "before": "", "after": "", "created": t - i * 86400,
                                       "verified": i in (0, 2, 3)}
        reviews = [("u_w0", 5, "Good work, finished before time."), ("u_w0", 4, "Clean finish."), ("u_w1", 5, "Very neat, cleaned everything."),
                   ("u_w2", 5, "Found the fault in minutes."), ("u_w3", 5, "Kitchen looks great."), ("u_w3", 5, "Honest pricing."),
                   ("u_w5", 4, "Strong work, slightly late."), ("u_w4", 4, "Fixed the leak, fair rate.")]
        for i, (wid, r, c) in enumerate(reviews):
            rid = f"r_s{i}"
            self.d["reviews"][rid] = {"id": rid, "worker_id": wid, "customer_id": "u_c0", "customer_name": "Neha Kulkarni",
                                      "rating": r, "comment": c, "job_id": None, "created": t - i * 3600}
        jobs = [
            ("Painter for 2BHK flat", "painter", "Pune", 900, 6, "Two coat emulsion, putty needed on 2 walls. Interior painting.", "u_c0"),
            ("Mason for boundary wall", "mason", "Pune", 450, 15, "Brick work boundary wall, about 100 ft. Wage per day.", "u_c1"),
            ("Electrician for new office wiring", "electrician", "Mumbai", 1100, 10, "House wiring and panel board for a small office.", "u_c1"),
            ("Welder for terrace shed", "welder", "Nagpur", 1200, 5, "Shed fabrication, 20x30 ft.", "u_c0"),
        ]
        for i, (title, tr, city, bud, days, desc, owner) in enumerate(jobs):
            jid = f"j_s{i}"
            self.d["jobs"][jid] = {"id": jid, "owner_id": owner, "title": title, "trade": tr, "city": city,
                                   "budget_per_day": bud, "duration_days": days, "description": desc,
                                   "skills": [], "payment_terms": "Paid weekly", "safety_gear": True,
                                   "status": "open", "created": t - i * 7200}
