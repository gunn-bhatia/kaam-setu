"""AI layer.

Every feature has a deterministic offline implementation so the product works with no
API key and no internet. If GEMINI_API_KEY is set, Gemini is used for free-text
understanding first, and the offline logic is used as a fallback and as a validator
(model output is always checked against our known trades/cities before it is trusted).
"""
import json
import math
import os
import re
import urllib.request

from knowledge import CITIES, TRADES

GEMINI_KEY = os.environ.get("GEMINI_API_KEY", "")
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-2.0-flash")

# Hindi / Marathi digits -> ascii
_DIGITS = str.maketrans("०१२३४५६७८९", "0123456789")
_WORD_NUMS = {
    "ek": 1, "do": 2, "teen": 3, "char": 4, "chaar": 4, "paanch": 5, "panch": 5, "chhe": 6, "saat": 7,
    "aath": 8, "nau": 9, "das": 10, "बारह": 12, "दस": 10, "पांच": 5, "पाच": 5, "दहा": 10, "तीन": 3, "चार": 4,
    "सात": 7, "आठ": 8, "नौ": 9, "दो": 2, "एक": 1, "दोन": 2,
}


def _gemini_json(prompt):
    if not GEMINI_KEY:
        return None
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent?key={GEMINI_KEY}"
    body = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
    }).encode()
    try:
        req = urllib.request.Request(url, body, {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=8) as r:
            data = json.load(r)
        return json.loads(data["candidates"][0]["content"]["parts"][0]["text"])
    except Exception:
        return None


def haversine_km(a_lat, a_lng, b_lat, b_lng):
    r = 6371.0
    p1, p2 = math.radians(a_lat), math.radians(b_lat)
    dp, dl = p2 - p1, math.radians(b_lng - a_lng)
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def city_distance(c1, c2):
    if c1 not in CITIES or c2 not in CITIES:
        return None
    return haversine_km(*CITIES[c1][:2], *CITIES[c2][:2])


def _find_trade(text):
    low = text.lower()
    best, best_hits = None, 0
    for key, t in TRADES.items():
        hits = sum(1 for k in t["keywords"] if k.lower() in low)
        if hits > best_hits:
            best, best_hits = key, hits
    return best


def _find_city(text):
    low = text.lower()
    for name, (_, _, aliases) in CITIES.items():
        if any(a.lower() in low for a in aliases):
            return name
    return None


def _find_years(text):
    t = text.translate(_DIGITS).lower()
    m = re.search(r"(\d{1,2})\s*\+?\s*(?:years?|yrs?|saal|sal|varsh|वर्ष|साल|वर्षे|वर्षं)", t)
    if m:
        return int(m.group(1))
    for w, n in _WORD_NUMS.items():
        if re.search(rf"{re.escape(w)}\s*(?:saal|sal|years?|साल|वर्ष|वर्षे)", t):
            return n
    return None


def _find_skills(text, trade):
    low = text.lower()
    out = []
    pool = TRADES[trade]["skills"] if trade else [s for t in TRADES.values() for s in t["skills"]]
    for s in pool:
        words = [w for w in re.split(r"[^a-z]+", s.lower()) if len(w) > 3]
        if s.lower() in low or (words and all(w in low for w in words[:2])):
            out.append(s)
    return out


def parse_profile(text):
    """Free text (any of en/hi/mr, typed or voice-transcribed) -> structured profile draft."""
    text = (text or "").strip()[:1500]
    draft = None
    ai = _gemini_json(
        "Extract a worker profile from this text (English/Hindi/Marathi/Hinglish). Return JSON with keys: "
        f"trade (one of {list(TRADES)}), city (one of {list(CITIES)} or null), experience_years (int or null), "
        f"skills (list of strings), bio (one friendly sentence in English, no invented facts). Text: {text}"
    )
    if isinstance(ai, dict):
        trade = ai.get("trade") if ai.get("trade") in TRADES else None
        city = ai.get("city") if ai.get("city") in CITIES else None
        yrs = ai.get("experience_years")
        draft = {
            "trade": trade, "city": city,
            "experience_years": yrs if isinstance(yrs, int) and 0 <= yrs <= 60 else None,
            "skills": [s for s in (ai.get("skills") or []) if isinstance(s, str)][:8],
            "bio": str(ai.get("bio") or "")[:300], "engine": "gemini",
        }
    base = {
        "trade": _find_trade(text), "city": _find_city(text), "experience_years": _find_years(text),
        "skills": [], "bio": "", "engine": "offline",
    }
    if draft is None:
        draft = base
    else:  # merge: trust model, but fill any gap using rules
        for k in ("trade", "city", "experience_years"):
            if draft[k] is None:
                draft[k] = base[k]
    if not draft["skills"]:
        draft["skills"] = _find_skills(text, draft["trade"])
    if not draft["bio"] and draft["trade"]:
        label = TRADES[draft["trade"]]["label"]["en"].lower()
        yrs = f" with {draft['experience_years']} years of experience" if draft["experience_years"] else ""
        where = f" in {draft['city']}" if draft["city"] else ""
        draft["bio"] = f"Working {label}{yrs}{where}."
    draft["missing"] = [k for k in ("trade", "city", "experience_years") if not draft[k]]
    return draft


def parse_job(text):
    text = (text or "").strip()[:1500]
    t = text.translate(_DIGITS)
    trade, city = _find_trade(text), _find_city(text)
    budget = None
    m = re.search(r"(?:₹|rs\.?|inr|रु\.?|रुपये|rupees)\s*([\d,]{3,7})|([\d,]{3,7})\s*(?:₹|rs\b|rupees|रुपये|रु\b|per day|/day)", t, re.I)
    if m:
        budget = int((m.group(1) or m.group(2)).replace(",", "") or 0) or None
    days = None
    m = re.search(r"(\d{1,3})\s*(?:days?|din|दिन|दिवस)", t, re.I)
    if m:
        days = int(m.group(1))
    elif re.search(r"\bweek|हफ्ते|आठवडा", t, re.I):
        days = 7
    title = (TRADES[trade]["label"]["en"] + " needed") if trade else "Work required"
    return {
        "trade": trade, "city": city, "budget_per_day": budget, "duration_days": days,
        "title": title, "description": text,
        "skills": _find_skills(text, trade),
    }


def caption_project(trade, title, notes):
    """Portfolio helper: turn rough notes into a clear description + category tags."""
    notes = (notes or "").strip()
    ai = _gemini_json(
        f"Write a 2 sentence factual portfolio description for a {trade} project titled '{title}'. "
        f"Use only these notes, invent nothing: '{notes}'. Return JSON {{\"description\":str,\"tags\":[str,str,str]}}"
    )
    if isinstance(ai, dict) and ai.get("description"):
        return {"description": str(ai["description"])[:400], "tags": [str(x) for x in ai.get("tags", [])][:5], "engine": "gemini"}
    tags = _find_skills(f"{title} {notes}", trade if trade in TRADES else None)[:4]
    if trade in TRADES and not tags:
        tags = TRADES[trade]["skills"][:2]
    label = TRADES[trade]["label"]["en"].lower() if trade in TRADES else "skilled"
    desc = f"{title or 'Completed project'}: {label} work completed on site."
    if notes:
        desc += " " + notes[:250].rstrip(".") + "."
    return {"description": desc, "tags": tags, "engine": "offline"}


# ----------------------------------------------------------------- trust & matching

def trust_score(w, projects, reviews, completed_jobs):
    """Transparent, explainable 0-100 reputation score. Every component is shown to users."""
    n = len(reviews)
    avg = sum(r["rating"] for r in reviews) / n if n else 0
    bayes = (avg * n + 3.5 * 3) / (n + 3) if n else 0  # pulls tiny samples toward neutral
    verified_projects = sum(1 for p in projects if p.get("verified"))
    parts = [
        ("Profile completeness", 10 if all(w.get(k) for k in ("trade", "city", "bio")) and w.get("skills") else 4, 10),
        ("ID verified", 20 if w.get("id_verified") else 0, 20),
        ("Portfolio (photos / videos)", min(15, 5 * len(projects)), 15),
        ("Customer-confirmed work", min(10, 5 * verified_projects), 10),
        ("Ratings (weighted by count)", round(bayes / 5 * 25) if n else 0, 25),
        ("Completed jobs", min(10, 5 * completed_jobs), 10),
        ("Skill check passed", 10 if w.get("skill_checked") else 0, 10),
    ]
    total = sum(p[1] for p in parts)
    badge = "Trusted Pro" if total >= 75 else "Rising" if total >= 45 else "New"
    return {"score": total, "badge": badge, "avg_rating": round(avg, 1), "reviews": n,
            "breakdown": [{"label": a, "points": b, "max": c} for a, b, c in parts]}


def match_score(worker, trust, job):
    """Score a worker against a job and explain why, in plain words."""
    reasons, score = [], 0
    if worker.get("trade") == job.get("trade"):
        score += 40
        reasons.append("Same trade")
    else:
        return {"score": 0, "reasons": ["Different trade"]}
    want = {s.lower() for s in job.get("skills", [])}
    have = {s.lower() for s in worker.get("skills", [])}
    if want:
        ov = len(want & have)
        score += round(20 * ov / len(want))
        if ov:
            reasons.append(f"{ov} of {len(want)} required skills")
    else:
        score += 10
    d = city_distance(worker.get("city"), job.get("city"))
    if worker.get("city") == job.get("city"):
        score += 20
        reasons.append("Same city")
    elif d is not None and d <= 150:
        score += round(20 * (1 - d / 150))
        reasons.append(f"{round(d)} km away")
    elif d is not None:
        reasons.append(f"{round(d)} km away (far)")
    if worker.get("availability") == "available":
        score += 8
        reasons.append("Available now")
    exp = worker.get("experience_years") or 0
    score += min(7, exp)
    score += round(trust["score"] * 0.15)
    if trust["score"] >= 75:
        reasons.append("Highly trusted")
    return {"score": min(100, score), "reasons": reasons}


def wage_check(trade, budget_per_day):
    """Flag offers that look unfair. Returns None if no budget stated."""
    if not budget_per_day or trade not in TRADES:
        return None
    lo, hi = TRADES[trade]["wage"]
    if budget_per_day < lo * 0.8:
        return {"level": "low", "text": f"Offer is well below the usual Rs {lo}-{hi}/day for this trade.", "range": [lo, hi]}
    if budget_per_day < lo:
        return {"level": "fair-low", "text": f"Slightly below the usual Rs {lo}-{hi}/day.", "range": [lo, hi]}
    return {"level": "fair", "text": f"Within the usual Rs {lo}-{hi}/day range.", "range": [lo, hi]}
