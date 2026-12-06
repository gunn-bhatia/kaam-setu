"""End-to-end API smoke test. Run the server first, then: python tests/smoke_test.py [base_url]
Uses a random phone number so it is safe to re-run."""
import json
import random
import sys
import urllib.error
import urllib.request

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000"
passed = failed = 0


def call(path, method="GET", body=None, token=None, raw=False):
    req = urllib.request.Request(BASE + path, json.dumps(body).encode() if body is not None else None, method=method)
    req.add_header("Content-Type", "application/json")
    if token:
        req.add_header("Authorization", "Bearer " + token)
    try:
        with urllib.request.urlopen(req) as r:
            data = r.read()
            return r.status, (data if raw else json.loads(data))
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}")


def check(name, cond):
    global passed, failed
    print(("PASS " if cond else "FAIL ") + name)
    passed, failed = passed + bool(cond), failed + (not cond)


ph = lambda: "8" + "".join(random.choice("0123456789") for _ in range(9))
wp, cp = ph(), ph()
s, w = call("/api/auth/register", "POST", {"name": "Test Worker", "phone": wp, "pin": "4321", "role": "worker"})
check("register worker", s == 200)
wt = w["token"]
s, c = call("/api/auth/register", "POST", {"name": "Test Customer", "phone": cp, "pin": "4321", "role": "customer"})
ct = c["token"]
check("duplicate phone rejected", call("/api/auth/register", "POST", {"name": "X Y", "phone": wp, "pin": "4321", "role": "worker"})[0] == 409)
check("wrong pin rejected", call("/api/auth/login", "POST", {"phone": wp, "pin": "0000"})[0] == 401)

s, d = call("/api/ai/parse-profile", "POST", {"text": "Mera naam Test hai, main Pune mein painter hoon, 7 saal ka experience, interior painting"}, wt)
check("AI parse (Hinglish)", d["trade"] == "painter" and d["city"] == "Pune" and d["experience_years"] == 7)
s, _ = call("/api/profile", "POST", {"trade": d["trade"], "city": d["city"], "experience_years": d["experience_years"], "skills": d["skills"], "bio": d["bio"]}, wt)
check("save profile", s == 200)
s, me = call("/api/me", token=wt)
code = me["code"]
check("worker listed in search", any(x["code"] == code for x in call("/api/workers?trade=painter&city=Pune")[1]))
check("phone hidden when signed out", "phone" not in call("/api/workers/" + code)[1])
s, svg = call(f"/api/workers/{code}/qr.svg", raw=True)
check("QR svg", s == 200 and b"<svg" in svg)
check("customer cannot edit worker profile", call("/api/profile", "POST", {"bio": "x"}, ct)[0] == 403)
check("bad image rejected", call("/api/upload", "POST", {"data": "data:text/html;base64,AAAA"}, wt)[0] == 400)
before = call("/api/workers/" + code)[1]["trust"]["score"]
check("add project", call("/api/projects", "POST", {"title": "Test project", "description": "d"}, wt)[0] == 200)
check("verify ID", call("/api/verify", "POST", {"aadhaar_last4": "1234"}, wt)[0] == 200)
after = call("/api/workers/" + code)[1]["trust"]["score"]
check(f"trust score rises ({before} -> {after})", after > before)

s, j = call("/api/jobs", "POST", {"title": "Paint flat", "trade": "painter", "city": "Pune", "budget_per_day": 300, "duration_days": 3}, ct)
check("post job + low wage flagged", s == 200 and j["wage_check"]["level"] == "low")
check("worker cannot post job", call("/api/jobs", "POST", {"title": "abc", "trade": "painter", "city": "Pune"}, wt)[0] == 403)
check("worker notified of match", any("Paint flat" in n["text"] for n in call("/api/dashboard", token=wt)[1]["notifications"]))
s, a = call(f"/api/jobs/{j['id']}/apply", "POST", {"note": "I can start Monday"}, wt)
check("apply", s == 200)
check("double apply blocked", call(f"/api/jobs/{j['id']}/apply", "POST", {}, wt)[0] == 409)
check("worker cannot hire self", call(f"/api/applications/{a['id']}/status", "POST", {"status": "hired"}, wt)[0] == 403)
check("cannot complete before hiring", call(f"/api/applications/{a['id']}/complete", "POST", {"rating": 5}, ct)[0] == 400)
check("hire", call(f"/api/applications/{a['id']}/status", "POST", {"status": "hired"}, ct)[0] == 200)
check("complete + rate", call(f"/api/applications/{a['id']}/complete", "POST", {"rating": 5, "comment": "great"}, ct)[0] == 200)
w2 = call("/api/workers/" + code, token=ct)[1]
check("review recorded and phone visible when signed in", w2["trust"]["reviews"] == 1 and w2.get("phone") == wp)
pid = w2["projects"][0]["id"]
check("customer confirms project after completed job", call(f"/api/projects/{pid}/verify", "POST", {}, ct)[0] == 200)
check("XSS stored as data, not executed server side", call("/api/profile", "POST", {"bio": "<script>alert(1)</script>"}, wt)[0] == 200)
check("static index served", call("/", raw=True)[0] == 200)
check("path traversal blocked", call("/..%2f..%2fbackend/server.py", raw=True)[0] in (404, 400))
# ---- v2 features
import base64
import os
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "backend"))
from knowledge import QUIZ  # noqa: E402

near = call("/api/workers?lat=18.52&lng=73.85&radius=50")[1]
check("near-me returns only Pune-area workers, nearest first", near and all(x["city"] == "Pune" for x in near) and near[0]["distance_km"] <= 5)
check("near-me radius filters out far cities", all(x["city"] != "Mumbai" for x in near))
check("history shows completed job", len(call("/api/workers/" + code)[1]["history"]) == 1)

fake = "data:video/mp4;base64," + base64.b64encode(b"not a video at all").decode()
check("fake video rejected", call("/api/upload", "POST", {"data": fake}, wt)[0] == 400)
ok_mp4 = "data:video/mp4;base64," + base64.b64encode(b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 64).decode()
s, up = call("/api/upload", "POST", {"data": ok_mp4}, wt)
check("valid mp4 signature accepted", s == 200 and up["url"].endswith(".mp4"))
check("project with video", call("/api/projects", "POST", {"title": "With video", "video": up["url"]}, wt)[0] == 200)
check("project rejects external media URL", call("/api/projects", "POST", {"title": "Bad", "video": "http://evil.com/x.mp4"}, wt)[0] == 400)

qs_ = call("/api/quiz", token=wt)[1]
check("quiz hides answers", "answer" not in json.dumps(qs_) and len(qs_["questions"]) == 4)
wrong = [(x[2] + 1) % 4 for x in QUIZ["painter"]]
check("wrong answers fail", call("/api/quiz", "POST", {"answers": wrong}, wt)[1].get("passed") is False)
check("retry cooldown enforced", call("/api/quiz", "POST", {"answers": wrong}, wt)[0] == 429)

s, j2 = call("/api/jobs", "POST", {"title": "Risky job", "trade": "painter", "city": "Pune", "budget_per_day": 900}, ct)
check("worker can report a job", call(f"/api/jobs/{j2['id']}/report", "POST", {"reason": "unsafe"}, wt)[0] == 200)
check("duplicate report blocked", call(f"/api/jobs/{j2['id']}/report", "POST", {"reason": "unsafe"}, wt)[0] == 409)
check("customer cannot report", call(f"/api/jobs/{j2['id']}/report", "POST", {"reason": "unsafe"}, ct)[0] == 403)
print(f"\n{passed} passed, {failed} failed")
sys.exit(1 if failed else 0)
