"""KAAM-SETU API + static file server. Standard library only (plus `segno` for QR codes)."""
import base64
import json
import mimetypes
import os
import re
import secrets
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import ai  # noqa: E402
import knowledge  # noqa: E402
from knowledge import CITIES, QUIZ, TRADES  # noqa: E402
from store import DB, LOCK, ROOT, check_pin, hash_pin, new_id, now, worker_code  # noqa: E402

try:
    import segno
except ImportError:  # QR is the only optional dependency
    segno = None

mimetypes.add_type("application/manifest+json", ".webmanifest")
PUBLIC = os.path.join(ROOT, "public")
UPLOADS = os.path.join(ROOT, "data", "uploads")
os.makedirs(UPLOADS, exist_ok=True)
db = DB()
MAX_BODY = 12 * 1024 * 1024  # fits an 8 MB video after base64
MAX_VIDEO = 8 * 1024 * 1024
FAILS = {}  # phone -> (count, locked_until)


class ApiError(Exception):
    def __init__(self, status, msg):
        self.status, self.msg = status, msg


def clip(v, n):
    return str(v or "").strip()[:n]


def need(cond, msg, status=400):
    if not cond:
        raise ApiError(status, msg)


# ------------------------------------------------------------------ domain helpers

def notify(uid, text, link=""):
    nid = new_id("n")
    db.col("notifications")[nid] = {"id": nid, "user_id": uid, "text": text, "link": link, "read": False, "created": now()}


def worker_stats(wid):
    projects = [p for p in db.col("projects").values() if p["worker_id"] == wid]
    reviews = [r for r in db.col("reviews").values() if r["worker_id"] == wid]
    done = sum(1 for a in db.col("applications").values() if a["worker_id"] == wid and a["status"] == "completed")
    return projects, reviews, done


def worker_card(w, viewer=None, full=False):
    projects, reviews, done = worker_stats(w["id"])
    tr = ai.trust_score(w, projects, reviews, done)
    c = {k: w.get(k) for k in ("id", "code", "name", "trade", "city", "experience_years", "skills", "availability",
                                "bio", "id_verified", "work_type", "lang")}
    c["trust"] = tr
    c["projects_count"] = len(projects)
    c["cover"] = next((p["after"] for p in sorted(projects, key=lambda p: -p["created"]) if p.get("after")), "")
    c["completed_jobs"] = done
    c["skill_checked"] = bool(w.get("skill_checked"))
    if viewer:  # contact details only for signed-in users
        c["phone"] = w.get("phone")
    if full:
        hist = []  # digital work history: every job this worker completed, with the customer's rating
        for a in db.col("applications").values():
            if a["worker_id"] == w["id"] and a["status"] == "completed":
                j = db.col("jobs").get(a["job_id"])
                rv = next((r for r in reviews if r.get("job_id") == a["job_id"]), None)
                if j:
                    hist.append({"job_title": j["title"], "trade": j["trade"], "city": j["city"], "by": db.col("users").get(j["owner_id"], {}).get("name", ""),
                                 "days": j.get("duration_days"), "rating": rv["rating"] if rv else None, "date": rv["created"] if rv else a["created"]})
        c["history"] = sorted(hist, key=lambda x: -x["date"])
        c["projects"] = sorted(projects, key=lambda p: -p["created"])
        c["reviews"] = sorted(reviews, key=lambda r: -r["created"])
    return c


def workers():
    return [u for u in db.col("users").values() if u["role"] == "worker"]


def find_worker(ident):
    for w in workers():
        if w["id"] == ident or w["code"] == ident.upper():
            return w
    return None


def job_view(j, viewer=None):
    v = dict(j)
    owner = db.col("users").get(j["owner_id"], {})
    v["owner_name"] = owner.get("name", "")
    v["owner_kind"] = owner.get("kind", "")
    v["wage_check"] = ai.wage_check(j["trade"], j.get("budget_per_day"))
    v["applicants"] = sum(1 for a in db.col("applications").values() if a["job_id"] == j["id"])
    v["reports"] = len({r["worker_id"] for r in db.col("reports").values() if r["job_id"] == j["id"]})
    return v


def public_user(u):
    return {k: u.get(k) for k in ("id", "role", "name", "phone", "lang", "kind", "code", "city")}


# ------------------------------------------------------------------ handlers
# Each takes (h, params, query, body, user) and returns JSON-serialisable data.

def h_meta(h, p, q, b, u):
    m = knowledge.meta()
    m["ai_engine"] = "gemini" if ai.GEMINI_KEY else "offline"
    return m


def h_health(h, p, q, b, u):
    return {"ok": True, "users": len(db.col("users"))}


def h_stats(h, p, q, b, u):
    ws = workers()
    return {"workers": len(ws), "verified": sum(1 for w in ws if w.get("id_verified")),
            "jobs_open": sum(1 for j in db.col("jobs").values() if j["status"] == "open"),
            "projects": len(db.col("projects")),
            "hired": sum(1 for a in db.col("applications").values() if a["status"] in ("hired", "completed"))}


def h_register(h, p, q, b, u):
    name, phone, pin = clip(b.get("name"), 60), clip(b.get("phone"), 15), clip(b.get("pin"), 8)
    role = b.get("role")
    need(len(name) >= 2, "Please enter your name")
    need(re.fullmatch(r"\d{10}", phone), "Phone must be 10 digits")
    need(re.fullmatch(r"\d{4,6}", pin), "PIN must be 4 to 6 digits")
    need(role in ("worker", "customer"), "Choose worker or customer")
    with LOCK:
        need(not any(x["phone"] == phone for x in db.col("users").values()), "This phone is already registered", 409)
        uid = new_id("u")
        user = {"id": uid, "role": role, "name": name, "phone": phone, "pin": hash_pin(pin),
                "lang": b.get("lang") if b.get("lang") in ("en", "hi", "mr") else "en", "created": now()}
        if role == "worker":
            user.update({"code": worker_code(), "trade": "", "city": "", "experience_years": 0, "skills": [],
                         "availability": "available", "bio": "", "id_verified": False, "work_type": "daily wage"})
        else:
            user.update({"kind": b.get("kind") if b.get("kind") in ("customer", "contractor", "business") else "customer",
                         "city": clip(b.get("city"), 40)})
        db.col("users")[uid] = user
        token = secrets.token_urlsafe(24)
        db.col("sessions")[token] = {"user_id": uid, "created": now()}
        db.save()
    return {"token": token, "user": public_user(user)}


def h_login(h, p, q, b, u):
    phone, pin = clip(b.get("phone"), 15), clip(b.get("pin"), 8)
    cnt, until = FAILS.get(phone, (0, 0))
    need(time.time() >= until, "Too many attempts. Try again in a few minutes.", 429)
    user = next((x for x in db.col("users").values() if x["phone"] == phone), None)
    if not user or not check_pin(pin, user["pin"]):
        cnt += 1
        FAILS[phone] = (cnt, time.time() + 300 if cnt >= 5 else 0)
        raise ApiError(401, "Wrong phone or PIN")
    FAILS.pop(phone, None)
    token = secrets.token_urlsafe(24)
    with LOCK:
        db.col("sessions")[token] = {"user_id": user["id"], "created": now()}
        db.save()
    return {"token": token, "user": public_user(user)}


def h_logout(h, p, q, b, u):
    auth = h.headers.get("Authorization", "")
    if auth.startswith("Bearer "):
        db.col("sessions").pop(auth[7:], None)
        db.save()
    return {"ok": True}


def h_me(h, p, q, b, u):
    need(u, "Sign in first", 401)
    out = public_user(u)
    if u["role"] == "worker":
        out["profile"] = worker_card(u, viewer=u, full=True)
    return out


def h_set_lang(h, p, q, b, u):
    need(u, "Sign in first", 401)
    if b.get("lang") in ("en", "hi", "mr"):
        u["lang"] = b["lang"]
        db.save()
    return {"ok": True}


def h_parse_profile(h, p, q, b, u):
    return ai.parse_profile(b.get("text"))


def h_parse_job(h, p, q, b, u):
    return ai.parse_job(b.get("text"))


def h_caption(h, p, q, b, u):
    return ai.caption_project(clip(b.get("trade"), 20), clip(b.get("title"), 80), clip(b.get("notes"), 500))


def h_update_profile(h, p, q, b, u):
    need(u and u["role"] == "worker", "Workers only", 403)
    with LOCK:
        if b.get("trade") in TRADES:
            u["trade"] = b["trade"]
        if "city" in b:
            u["city"] = clip(b["city"], 40)
        if "experience_years" in b:
            try:
                u["experience_years"] = max(0, min(60, int(b["experience_years"])))
            except (TypeError, ValueError):
                raise ApiError(400, "Experience must be a number")
        if isinstance(b.get("skills"), list):
            u["skills"] = [clip(s, 40) for s in b["skills"] if clip(s, 40)][:12]
        if b.get("availability") in ("available", "busy"):
            u["availability"] = b["availability"]
        if "bio" in b:
            u["bio"] = clip(b["bio"], 300)
        if b.get("work_type") in ("daily wage", "contract", "monthly", "any"):
            u["work_type"] = b["work_type"]
        db.save()
    return worker_card(u, viewer=u, full=True)


def h_verify(h, p, q, b, u):
    """DEMO eKYC. Production: integrate DigiLocker / Aadhaar offline XML. We never store Aadhaar numbers."""
    need(u and u["role"] == "worker", "Workers only", 403)
    need(re.fullmatch(r"\d{4}", clip(b.get("aadhaar_last4"), 4)), "Enter the last 4 digits")
    u["id_verified"] = True
    u["id_method"] = "demo-ekyc"
    notify(u["id"], "Your ID is verified. Your trust score went up.", "#/dash")
    db.save()
    return {"ok": True}


def h_upload(h, p, q, b, u):
    need(u, "Sign in first", 401)
    data = b.get("data") or ""
    m = re.fullmatch(r"data:(image/(?:jpeg|png|webp)|video/(?:mp4|webm));base64,([A-Za-z0-9+/=]+)", data)
    need(m, "Only JPEG/PNG/WebP images or MP4/WebM video")
    kind, ext = m.group(1).split("/")
    raw = base64.b64decode(m.group(2))
    if kind == "video":
        need(len(raw) <= MAX_VIDEO, "Video too large (max 8 MB). Record a short clip.")
        head = raw[:16]  # sanity-check container signature so a renamed file is not accepted
        need((ext == "mp4" and b"ftyp" in head) or (ext == "webm" and head.startswith(b"\x1a\x45\xdf\xa3")), "File is not a valid video")
    else:
        need(len(raw) <= 2 * 1024 * 1024, "Image too large (max 2 MB)")
    name = secrets.token_hex(8) + "." + ("jpg" if ext == "jpeg" else ext)
    with open(os.path.join(UPLOADS, name), "wb") as f:
        f.write(raw)
    return {"url": "/uploads/" + name}


def h_workers(h, p, q, b, u):
    g = lambda k: (q.get(k) or [""])[0].strip()
    text, trade, city = g("q").lower(), g("trade"), g("city")
    min_exp = int(g("min_exp") or 0) if g("min_exp").isdigit() else 0
    only_avail = g("available") == "1"
    only_ver = g("verified") == "1"
    try:
        lat, lng = float(g("lat")), float(g("lng"))
        radius = float(g("radius") or 100)
        geo = -90 <= lat <= 90 and -180 <= lng <= 180
    except ValueError:
        geo = False
    out = []
    for w in workers():
        if not w.get("trade"):
            continue  # incomplete profiles are not listed
        if trade and w["trade"] != trade:
            continue
        if city and w["city"].lower() != city.lower() and not (g("near") == "1" and (ai.city_distance(w["city"], city) or 9e9) <= 150):
            continue
        if (w.get("experience_years") or 0) < min_exp or (only_avail and w["availability"] != "available") or (only_ver and not w["id_verified"]):
            continue
        hay = " ".join([w["name"], w["trade"], TRADES[w["trade"]]["label"]["en"], w["city"], w["bio"], " ".join(w["skills"])]).lower()
        if text and not all(tok in hay for tok in text.split()):
            continue
        c = worker_card(w, viewer=u)
        if city:
            c["distance_km"] = round(ai.city_distance(w["city"], city) or 0) if w["city"] != city else 0
        if geo:  # "near me": distance from the phone's GPS position to the worker's city
            if w["city"] not in CITIES:
                continue
            d = ai.haversine_km(lat, lng, *CITIES[w["city"]][:2])
            if d > radius:
                continue
            c["distance_km"] = round(d)
        out.append(c)
    sort = "distance" if geo and not g("sort") else (g("sort") or "trust")
    keys = {"trust": lambda c: -c["trust"]["score"], "experience": lambda c: -(c["experience_years"] or 0),
            "rating": lambda c: -c["trust"]["avg_rating"], "distance": lambda c: c.get("distance_km", 9999)}
    out.sort(key=keys.get(sort, keys["trust"]))
    return out[:60]


def h_worker(h, p, q, b, u):
    w = find_worker(p[0])
    need(w, "Worker not found", 404)
    return worker_card(w, viewer=u, full=True)


def h_worker_qr(h, p, q, b, u):
    w = find_worker(p[0])
    need(w, "Worker not found", 404)
    need(segno, "QR library missing: pip install segno", 501)
    host = h.headers.get("Host", "localhost:8000")
    host = host if re.fullmatch(r"[A-Za-z0-9.\-:]+", host) else "localhost:8000"
    scheme = h.headers.get("X-Forwarded-Proto", "http")
    url = f"{scheme}://{host}/#/w/{w['code']}"
    import io
    buf = io.BytesIO()
    segno.make(url, error="m").save(buf, kind="svg", scale=8, border=2, dark="#111827", light="#ffffff")  # standalone SVG with xmlns
    return ("image/svg+xml", buf.getvalue())


def h_add_project(h, p, q, b, u):
    need(u and u["role"] == "worker", "Workers only", 403)
    title = clip(b.get("title"), 80)
    need(len(title) >= 3, "Give the project a title")
    for k in ("before", "after", "video"):
        need(not b.get(k) or re.fullmatch(r"/uploads/[0-9a-f]{16}\.\w{3,4}", str(b[k])), "Bad media")
    pid = new_id("p")
    with LOCK:
        db.col("projects")[pid] = {
            "id": pid, "worker_id": u["id"], "title": title, "trade": u.get("trade", ""),
            "description": clip(b.get("description"), 500), "tags": [clip(t, 30) for t in (b.get("tags") or [])][:6],
            "before": b.get("before") or "", "after": b.get("after") or "", "video": b.get("video") or "",
            "created": now(), "verified": False}
        db.save()
    return db.col("projects")[pid]


def h_del_project(h, p, q, b, u):
    pr = db.col("projects").get(p[0])
    need(pr, "Not found", 404)
    need(u and pr["worker_id"] == u["id"], "Not yours", 403)
    with LOCK:
        del db.col("projects")[p[0]]
        db.save()
    return {"ok": True}


def h_verify_project(h, p, q, b, u):
    """A customer can confirm a project only if they completed a job with that worker."""
    pr = db.col("projects").get(p[0])
    need(pr, "Not found", 404)
    need(u and u["role"] == "customer", "Customers only", 403)
    ok = any(a["worker_id"] == pr["worker_id"] and a["status"] == "completed" and db.col("jobs")[a["job_id"]]["owner_id"] == u["id"]
             for a in db.col("applications").values())
    need(ok, "You can confirm work only for workers you have completed a job with", 403)
    pr["verified"] = True
    pr["verified_by"] = u["name"]
    notify(pr["worker_id"], f"{u['name']} confirmed your project '{pr['title']}'.", "#/dash")
    db.save()
    return pr


def h_enquire(h, p, q, b, u):
    need(u, "Sign in to contact workers", 401)
    w = find_worker(p[0])
    need(w, "Worker not found", 404)
    msg = clip(b.get("message"), 300) or "I would like to hire you."
    notify(w["id"], f"Enquiry from {u['name']} ({u['phone']}): {msg}", "#/dash")
    db.save()
    return {"ok": True}


def h_jobs(h, p, q, b, u):
    g = lambda k: (q.get(k) or [""])[0].strip()
    out = []
    for j in db.col("jobs").values():
        if j["status"] != "open" and not (u and j["owner_id"] == u["id"]):
            continue
        if g("trade") and j["trade"] != g("trade"):
            continue
        if g("city") and j["city"].lower() != g("city").lower():
            continue
        out.append(job_view(j))
    out.sort(key=lambda j: -j["created"])
    return out


def h_post_job(h, p, q, b, u):
    need(u and u["role"] == "customer", "Only customers and contractors can post jobs", 403)
    title, trade = clip(b.get("title"), 100), b.get("trade")
    need(len(title) >= 3, "Add a job title")
    need(trade in TRADES, "Choose a trade")
    need(clip(b.get("city"), 40), "Add the work location")
    try:
        budget = int(b.get("budget_per_day") or 0)
        days = int(b.get("duration_days") or 0)
    except ValueError:
        raise ApiError(400, "Budget and duration must be numbers")
    need(0 <= budget <= 100000 and 0 <= days <= 365, "Check budget and duration")
    jid = new_id("j")
    with LOCK:
        job = {"id": jid, "owner_id": u["id"], "title": title, "trade": trade, "city": clip(b["city"], 40),
               "budget_per_day": budget, "duration_days": days, "description": clip(b.get("description"), 800),
               "skills": [clip(s, 40) for s in (b.get("skills") or [])][:8],
               "payment_terms": clip(b.get("payment_terms"), 80) or "Paid on completion",
               "safety_gear": bool(b.get("safety_gear")), "status": "open", "created": now()}
        db.col("jobs")[jid] = job
        # tell the best-matching available workers
        scored = []
        for w in workers():
            if w.get("trade") == trade and w["availability"] == "available":
                pr, rv, dn = worker_stats(w["id"])
                s = ai.match_score(w, ai.trust_score(w, pr, rv, dn), job)
                scored.append((s["score"], w))
        for sc, w in sorted(scored, key=lambda x: -x[0])[:5]:
            if sc >= 50:
                notify(w["id"], f"New job for you: {title} in {job['city']} ({sc}% match)", f"#/job/{jid}")
        db.save()
    return job_view(job)


def h_job(h, p, q, b, u):
    j = db.col("jobs").get(p[0])
    need(j, "Job not found", 404)
    out = job_view(j)
    apps = [a for a in db.col("applications").values() if a["job_id"] == j["id"]]
    if u and u["id"] == j["owner_id"]:
        lst = []
        for a in sorted(apps, key=lambda a: a["created"]):
            w = db.col("users")[a["worker_id"]]
            card = worker_card(w, viewer=u)
            lst.append({**a, "worker": card, "match": ai.match_score(w, card["trust"], j)})
        lst.sort(key=lambda x: -x["match"]["score"])
        applied = {a["worker_id"] for a in apps}
        sugg = []
        for w in workers():
            if w["id"] in applied or w.get("trade") != j["trade"]:
                continue
            card = worker_card(w, viewer=u)
            m = ai.match_score(w, card["trust"], j)
            sugg.append({"worker": card, "match": m})
        sugg.sort(key=lambda x: -x["match"]["score"])
        out["applications"], out["suggested"] = lst, sugg[:5]
    elif u and u["role"] == "worker":
        mine = next((a for a in apps if a["worker_id"] == u["id"]), None)
        out["my_application"] = mine
        card = worker_card(u, viewer=u)
        out["match"] = ai.match_score(u, card["trust"], j)
    return out


def h_apply(h, p, q, b, u):
    need(u and u["role"] == "worker", "Sign in as a worker to apply", 403)
    j = db.col("jobs").get(p[0])
    need(j and j["status"] == "open", "Job is not open", 404)
    need(not any(a["job_id"] == j["id"] and a["worker_id"] == u["id"] for a in db.col("applications").values()), "Already applied", 409)
    aid = new_id("a")
    with LOCK:
        db.col("applications")[aid] = {"id": aid, "job_id": j["id"], "worker_id": u["id"], "status": "applied",
                                      "note": clip(b.get("note"), 200), "created": now()}
        notify(j["owner_id"], f"{u['name']} applied for '{j['title']}'", f"#/job/{j['id']}")
        db.save()
    return db.col("applications")[aid]


def h_app_status(h, p, q, b, u):
    a = db.col("applications").get(p[0])
    need(a, "Not found", 404)
    j = db.col("jobs")[a["job_id"]]
    need(u and u["id"] == j["owner_id"], "Only the job owner can do this", 403)
    st = b.get("status")
    need(st in ("shortlisted", "hired", "rejected"), "Bad status")
    need(a["status"] != "completed", "Already completed")
    with LOCK:
        a["status"] = st
        msgs = {"shortlisted": "shortlisted you", "hired": "hired you", "rejected": "could not select you this time"}
        notify(a["worker_id"], f"{u['name']} {msgs[st]} for '{j['title']}'", f"#/job/{j['id']}")
        db.save()
    return a


def h_complete(h, p, q, b, u):
    a = db.col("applications").get(p[0])
    need(a, "Not found", 404)
    j = db.col("jobs")[a["job_id"]]
    need(u and u["id"] == j["owner_id"], "Only the job owner can do this", 403)
    need(a["status"] == "hired", "Hire the worker before completing")
    try:
        rating = int(b.get("rating"))
    except (TypeError, ValueError):
        raise ApiError(400, "Give a rating from 1 to 5")
    need(1 <= rating <= 5, "Give a rating from 1 to 5")
    with LOCK:
        a["status"] = "completed"
        rid = new_id("r")
        db.col("reviews")[rid] = {"id": rid, "worker_id": a["worker_id"], "customer_id": u["id"], "customer_name": u["name"],
                                  "rating": rating, "comment": clip(b.get("comment"), 300), "job_id": j["id"],
                                  "job_title": j["title"], "created": now()}
        if not any(x["status"] in ("hired", "applied", "shortlisted") for x in db.col("applications").values() if x["job_id"] == j["id"]):
            j["status"] = "closed"
        notify(a["worker_id"], f"Job '{j['title']}' marked complete. You received {rating} stars.", "#/dash")
        db.save()
    return a


REPORT_REASONS = ("unsafe", "unpaid", "low_wage", "fake", "harassment")


def h_report(h, p, q, b, u):
    """Workers can flag unsafe / unfair jobs. Three distinct reports mark the job publicly for review."""
    need(u and u["role"] == "worker", "Only workers can report a job", 403)
    j = db.col("jobs").get(p[0])
    need(j, "Job not found", 404)
    need(b.get("reason") in REPORT_REASONS, "Choose a reason")
    with LOCK:
        need(not any(r["job_id"] == j["id"] and r["worker_id"] == u["id"] for r in db.col("reports").values()), "You already reported this job", 409)
        rid = new_id("rp")
        db.col("reports")[rid] = {"id": rid, "job_id": j["id"], "worker_id": u["id"], "reason": b["reason"], "note": clip(b.get("note"), 200), "created": now()}
        n = len({r["worker_id"] for r in db.col("reports").values() if r["job_id"] == j["id"]})
        if n == 3:
            notify(j["owner_id"], f"Your job '{j['title']}' was reported by several workers. Please check pay and safety terms.", f"#/job/{j['id']}")
        db.save()
    return {"ok": True}


def h_quiz_get(h, p, q, b, u):
    need(u and u["role"] == "worker", "Workers only", 403)
    need(u.get("trade") in QUIZ, "Set your trade first")
    return {"trade": u["trade"], "pass_mark": 3, "passed": bool(u.get("skill_checked")),
            "questions": [{"q": x[0], "options": x[1]} for x in QUIZ[u["trade"]]]}


def h_quiz_submit(h, p, q, b, u):
    need(u and u["role"] == "worker", "Workers only", 403)
    qs = QUIZ.get(u.get("trade"))
    need(qs, "Set your trade first")
    last = u.get("quiz_last", 0)
    need(now() - last > 600, "Please wait 10 minutes before trying again.", 429)
    ans = b.get("answers")
    need(isinstance(ans, list) and len(ans) == len(qs), "Answer all questions")
    score = sum(1 for a, x in zip(ans, qs) if a == x[2])
    with LOCK:
        u["quiz_last"] = now()
        passed = score >= 3
        if passed:
            u["skill_checked"] = True
            notify(u["id"], f"You passed the {u['trade']} skill check ({score}/{len(qs)}). Trust score updated.", "#/dash")
        db.save()
    return {"score": score, "total": len(qs), "passed": passed}


def h_dashboard(h, p, q, b, u):
    need(u, "Sign in first", 401)
    notes = sorted([n for n in db.col("notifications").values() if n["user_id"] == u["id"]], key=lambda n: -n["created"])[:30]
    out = {"user": public_user(u), "notifications": notes, "unread": sum(1 for n in notes if not n["read"])}
    if u["role"] == "worker":
        card = worker_card(u, viewer=u, full=True)
        apps = []
        for a in db.col("applications").values():
            if a["worker_id"] == u["id"]:
                apps.append({**a, "job": job_view(db.col("jobs")[a["job_id"]])})
        apps.sort(key=lambda a: -a["created"])
        recs = []
        for j in db.col("jobs").values():
            if j["status"] == "open" and not any(a["job_id"] == j["id"] for a in apps):
                m = ai.match_score(u, card["trust"], j)
                if m["score"] >= 40:
                    recs.append({"job": job_view(j), "match": m})
        recs.sort(key=lambda r: -r["match"]["score"])
        out.update({"profile": card, "applications": apps, "recommended": recs[:6]})
    else:
        jobs = [job_view(j) for j in db.col("jobs").values() if j["owner_id"] == u["id"]]
        jobs.sort(key=lambda j: -j["created"])
        out["jobs"] = jobs
    return out


def h_read_notes(h, p, q, b, u):
    need(u, "Sign in first", 401)
    for n in db.col("notifications").values():
        if n["user_id"] == u["id"]:
            n["read"] = True
    db.save()
    return {"ok": True}


R = lambda pat: re.compile("^" + pat + "$")
ROUTES = {
    "GET": [
        (R(r"/api/meta"), h_meta), (R(r"/api/health"), h_health), (R(r"/api/stats"), h_stats), (R(r"/api/me"), h_me),
        (R(r"/api/workers"), h_workers), (R(r"/api/workers/([\w-]+)/qr\.svg"), h_worker_qr),
        (R(r"/api/workers/([\w-]+)"), h_worker), (R(r"/api/jobs"), h_jobs), (R(r"/api/jobs/(\w+)"), h_job),
        (R(r"/api/dashboard"), h_dashboard), (R(r"/api/quiz"), h_quiz_get),
    ],
    "POST": [
        (R(r"/api/auth/register"), h_register), (R(r"/api/auth/login"), h_login), (R(r"/api/auth/logout"), h_logout), (R(r"/api/me/lang"), h_set_lang),
        (R(r"/api/ai/parse-profile"), h_parse_profile), (R(r"/api/ai/parse-job"), h_parse_job), (R(r"/api/ai/caption"), h_caption),
        (R(r"/api/profile"), h_update_profile), (R(r"/api/verify"), h_verify), (R(r"/api/upload"), h_upload),
        (R(r"/api/projects"), h_add_project), (R(r"/api/projects/(\w+)/verify"), h_verify_project),
        (R(r"/api/workers/([\w-]+)/enquire"), h_enquire), (R(r"/api/jobs"), h_post_job),
        (R(r"/api/jobs/(\w+)/apply"), h_apply), (R(r"/api/jobs/(\w+)/report"), h_report), (R(r"/api/quiz"), h_quiz_submit), (R(r"/api/applications/(\w+)/status"), h_app_status),
        (R(r"/api/applications/(\w+)/complete"), h_complete), (R(r"/api/notifications/read"), h_read_notes),
    ],
    "DELETE": [(R(r"/api/projects/(\w+)"), h_del_project)],
}
# note: PUT-style profile update is exposed as POST /api/profile

SECURITY_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                               "script-src 'self'; connect-src 'self'; media-src 'self' blob:",
}


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "KaamSetu/1.0"

    def log_message(self, fmt, *args):
        if os.environ.get("KS_VERBOSE"):
            super().log_message(fmt, *args)

    def _send(self, status, ctype, body, extra=None):
        self.send_response(status)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in {**SECURITY_HEADERS, **(extra or {})}.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status, data):
        self._send(status, "application/json; charset=utf-8", json.dumps(data, ensure_ascii=False).encode(), {"Cache-Control": "no-store"})

    def _user(self):
        auth = self.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            s = db.col("sessions").get(auth[7:])
            if s and now() - s["created"] < 30 * 86400:
                return db.col("users").get(s["user_id"])
        return None

    def _api(self, method):
        url = urlparse(self.path)
        body = {}
        if method in ("POST", "PUT"):
            n = int(self.headers.get("Content-Length") or 0)
            if n > MAX_BODY:
                return self._json(413, {"error": "Request too large"})
            if n:
                try:
                    body = json.loads(self.rfile.read(n) or b"{}")
                    if not isinstance(body, dict):
                        raise ValueError
                except ValueError:
                    return self._json(400, {"error": "Invalid JSON"})
        for pat, fn in ROUTES.get(method, []):
            m = pat.match(url.path)
            if m:
                try:
                    res = fn(self, m.groups(), parse_qs(url.query), body, self._user())
                except ApiError as e:
                    return self._json(e.status, {"error": e.msg})
                except Exception as e:  # never leak internals
                    sys.stderr.write(f"error in {fn.__name__}: {e!r}\n")
                    return self._json(500, {"error": "Something went wrong"})
                if isinstance(res, tuple):
                    return self._send(200, res[0], res[1], {"Cache-Control": "public, max-age=300"})
                return self._json(200, res)
        self._json(404, {"error": "Not found"})

    def _static(self):
        path = urlparse(self.path).path
        base, rel = (UPLOADS, path[len("/uploads/"):]) if path.startswith("/uploads/") else (PUBLIC, path.lstrip("/") or "index.html")
        full = os.path.realpath(os.path.join(base, rel))
        if not full.startswith(os.path.realpath(base) + os.sep) or not os.path.isfile(full):
            if base == PUBLIC and "." not in os.path.basename(rel):  # SPA fallback
                full = os.path.join(PUBLIC, "index.html")
            else:
                return self._json(404, {"error": "Not found"})
        with open(full, "rb") as f:
            data = f.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self._send(200, ctype, data, {"Cache-Control": "no-cache"})

    def do_GET(self):
        self._api("GET") if self.path.startswith("/api/") else self._static()

    def do_POST(self):
        self._api("POST") if self.path.startswith("/api/") else self._json(404, {"error": "Not found"})

    def do_DELETE(self):
        self._api("DELETE") if self.path.startswith("/api/") else self._json(404, {"error": "Not found"})


def main():
    port = int(os.environ.get("PORT", "8000"))
    host = os.environ.get("HOST", "127.0.0.1")
    srv = ThreadingHTTPServer((host, port), Handler)
    print(f"KAAM-SETU running at http://{host}:{port}  (AI engine: {'gemini' if ai.GEMINI_KEY else 'offline'})")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
