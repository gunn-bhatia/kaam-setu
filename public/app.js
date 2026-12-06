/* KAAM-SETU single page app. No framework, no build step. All user text is escaped via esc(). */
(() => {
'use strict';
const S = { token: localStorage.getItem('ks_token') || '', user: null, lang: localStorage.getItem('ks_lang') || 'en', meta: null, unread: 0, compare: [], draft: null };
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const t = k => (I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k;
const EMOJI = { mason: '🧱', carpenter: '🪚', electrician: '💡', plumber: '🔧', painter: '🎨', welder: '🔥', tiler: '🔲', labourer: '👷' };
const GRAD = { mason: '#fde68a,#fdba74', carpenter: '#fed7aa,#d6a77a', electrician: '#fef08a,#fde047', plumber: '#bfdbfe,#93c5fd', painter: '#fbcfe8,#f9a8d4', welder: '#fecaca,#fdba74', tiler: '#ddd6fe,#c4b5fd', labourer: '#d1d5db,#e5e7eb' };
const tradeName = k => (S.meta?.trades[k]?.label[S.lang] || S.meta?.trades[k]?.label.en || k || '');
const LANG_BCP = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Request failed'); e.status = r.status; throw e; }
  return data;
}
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3200); }
const fail = e => toast(e.message || 'Something went wrong');
const app = html => { $('#app').innerHTML = html; window.scrollTo(0, 0); };
const go = h => { location.hash = h; };
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)).toString();

// ------------------------------------------------------------ chrome
function renderTop() {
  const u = S.user;
  $('#top').innerHTML = `<a class="logo" href="#/">🌉 <span>KAAM<b>-SETU</b></span></a>
  <nav class="nav" aria-label="Main">
    <a href="#/search">${t('find')}</a><a href="#/jobs">${t('jobs')}</a>
    ${u ? `<a href="#/dash">${t('dash')}${S.unread ? `<span class="pill-n">${S.unread}</span>` : ''}</a><button data-act="logout">${t('logout')}</button>`
        : `<a href="#/join">${t('join')}</a><a href="#/login">${t('login')}</a>`}
  </nav>
  <select class="lang" aria-label="Language" data-act="lang">${['en', 'hi', 'mr'].map(l => `<option value="${l}" ${l === S.lang ? 'selected' : ''}>${{ en: 'English', hi: 'हिंदी', mr: 'मराठी' }[l]}</option>`).join('')}</select>`;
}
function compareBar() {
  document.querySelector('.cmpbar')?.remove();
  if (!S.compare.length) return;
  const d = document.createElement('div'); d.className = 'cmpbar noprint';
  d.innerHTML = `<span>${S.compare.length}/3</span><a class="btn sm alt" href="#/compare">${t('compare')}</a><button class="btn sm ghost" style="color:#fff" data-act="cmp-clear">✕</button>`;
  document.body.appendChild(d);
}

// ------------------------------------------------------------ components
const initials = n => String(n || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const scoreCls = s => s >= 70 ? 'hi' : s >= 40 ? 'mid' : 'lo';
const ring = s => `<div class="ring" style="--p:${+s}"><span>${+s}</span></div>`;
function cover(w) {
  if (w.cover) return `<div class="cover" style="background-image:url('${esc(w.cover)}')" role="img" aria-label="Work photo"></div>`;
  const g = GRAD[w.trade] || '#eee,#ddd';
  return `<div class="cover" style="background:linear-gradient(135deg,${g})">${EMOJI[w.trade] || '🛠️'}</div>`;
}
function workerCard(w, extra = '') {
  const tr = w.trust;
  return `<article class="card wc">
    <a href="#/w/${esc(w.code)}" style="text-decoration:none;color:inherit" class="wc">
      ${cover(w)}
      <div class="row" style="justify-content:space-between"><h3>${esc(w.name)}</h3><span class="score ${scoreCls(tr.score)}" title="${t('trust')}">${tr.score}</span></div>
      <div>${EMOJI[w.trade] || ''} <b>${esc(tradeName(w.trade))}</b> · ${esc(w.city)} ${w.distance_km ? `<span class="mute small">(${w.distance_km} km)</span>` : ''}</div>
      <div class="small mute">${w.experience_years} ${t('year')} · ${tr.avg_rating ? '★ ' + tr.avg_rating + ' (' + tr.reviews + ')' : 'New'}</div>
      <div>${w.id_verified ? `<span class="chip g">✔ ${t('verified')}</span>` : ''}<span class="chip ${w.availability === 'available' ? 'b' : 'o'}">${t(w.availability)}</span><span class="chip">${esc(tr.badge)}</span></div>
    </a>${extra}
    <label class="small noprint"><input type="checkbox" data-act="cmp" data-id="${esc(w.code)}" ${S.compare.includes(w.code) ? 'checked' : ''}> ${t('compare')}</label>
  </article>`;
}
function matchChip(m) { return m ? `<span class="score ${scoreCls(m.score)}">${m.score}% ${t('match')}</span> <span class="small mute">${m.reasons.map(esc).join(' · ')}</span>` : ''; }
function wageChip(w) {
  if (!w) return '';
  const c = { fair: 'g', 'fair-low': 'o', low: 'r' }[w.level];
  return `<span class="chip ${c}" title="${t('fair_wage')}">${w.level === 'fair' ? '✔' : '⚠'} ${esc(w.text)}</span>`;
}
function jobCard(j, extra = '') {
  return `<a class="card link" href="#/job/${esc(j.id)}">
    <div class="row" style="justify-content:space-between"><h3>${EMOJI[j.trade] || ''} ${esc(j.title)}</h3><span class="chip ${j.status === 'open' ? 'g' : ''}">${esc(j.status)}</span></div>
    <div class="small mute">${esc(j.owner_name)} · ${esc(j.city)} · ${j.duration_days || '?'} days</div>
    <div><b>${j.budget_per_day ? '₹' + j.budget_per_day + t('per_day') : 'Budget: discuss'}</b> ${j.safety_gear ? '<span class="chip g">🦺 Safety gear</span>' : ''}</div>
    <div>${wageChip(j.wage_check)}</div>${extra}
  </a>`;
}
const tradeOptions = sel => `<option value="">—</option>` + Object.keys(S.meta.trades).map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(tradeName(k))}</option>`).join('');
const cityList = () => `<datalist id="cities">${Object.keys(S.meta.cities).map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
const fmtDate = ts => new Date(ts * 1000).toLocaleDateString(LANG_BCP[S.lang], { day: 'numeric', month: 'short', year: 'numeric' });

// ------------------------------------------------------------ views
async function viewHome() {
  const st = await api('/stats');
  app(`<section class="hero">
    <div><span class="chip o">Har Hunar Ki Pehchaan</span><h1>${t('hero_title')}</h1><p>${t('hero_sub')}</p></div>
    <div class="row"><a class="btn" href="#/join?role=worker">🛠️ ${t('i_am_worker')}</a><a class="btn alt" href="#/search">🔎 ${t('i_need_worker')}</a></div>
    <div class="stats">
      <div class="stat"><b>${st.workers}</b>Workers</div><div class="stat"><b>${st.verified}</b>ID verified</div>
      <div class="stat"><b>${st.projects}</b>Projects shown</div><div class="stat"><b>${st.jobs_open}</b>Open jobs</div><div class="stat"><b>${st.hired}</b>Hired</div>
    </div></section>
  <h2>${t('how')}</h2>
  <div class="grid">
    <div class="card"><h3>🎙️ 1. Speak</h3><p class="mute">No typing needed. Say your trade, city and experience in Hindi, Marathi or English. AI builds the profile; you only confirm.</p></div>
    <div class="card"><h3>📸 2. Show</h3><p class="mute">Add before/after photos of finished work. Customers confirm real jobs, so proof beats promises.</p></div>
    <div class="card"><h3>🛡️ 3. Earn trust</h3><p class="mute">A transparent score from ID check, confirmed work and ratings. Every point is explained, nothing hidden.</p></div>
    <div class="card"><h3>🪪 4. Share a QR</h3><p class="mute">Print your ID card. One scan opens your portfolio, even on a basic phone.</p></div>
    <div class="card"><h3>🤝 5. Get matched</h3><p class="mute">Smart matching by trade, skills, distance and trust, with a reason for every match. Wages are checked for fairness.</p></div>
  </div>
  <h2>Featured workers</h2><div class="grid" id="feat"></div>`);
  const ws = await api('/workers?sort=trust');
  $('#feat').innerHTML = ws.slice(0, 6).map(w => workerCard(w)).join('');
}

async function viewSearch(params) {
  const p = Object.fromEntries(params);
  const sel = (k, v) => (p[k] === v ? 'selected' : '');
  app(`<h1>${t('find')}</h1>${cityList()}
  <form class="card filters" data-form="search" style="margin-bottom:14px">
    <div><label>🔎</label><input name="q" value="${esc(p.q)}" placeholder="plaster, wiring, kitchen..."></div>
    <div><label>${t('trade')}</label><select name="trade">${tradeOptions(p.trade)}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" value="${esc(p.city)}"></div>
    <div><label>${t('exp')} ≥</label><input name="min_exp" type="number" min="0" max="60" value="${esc(p.min_exp)}"></div>
    <div><label>Sort</label><select name="sort"><option value="trust" ${sel('sort', 'trust')}>${t('trust')}</option><option value="experience" ${sel('sort', 'experience')}>${t('exp')}</option><option value="rating" ${sel('sort', 'rating')}>★</option><option value="distance" ${sel('sort', 'distance')}>km</option></select></div>
    <div><label><input type="checkbox" name="available" value="1" ${p.available ? 'checked' : ''}>${t('available')}</label><label><input type="checkbox" name="verified" value="1" ${p.verified ? 'checked' : ''}>${t('verified')}</label><label><input type="checkbox" name="near" value="1" ${p.near ? 'checked' : ''}>+150 km</label></div>
    <input type="hidden" name="lat" value="${esc(p.lat)}"><input type="hidden" name="lng" value="${esc(p.lng)}">
    <div class="row"><button class="btn">${t('search')}</button><button type="button" class="btn alt" data-act="nearme">📍 Near me</button></div>
  </form>${p.lat ? `<p class="note small">📍 Showing workers within 100 km of your location, nearest first. <a href="#/search">Clear</a></p>` : ''}<div class="grid" id="res">…</div>`);
  const ws = await api('/workers?' + qs(p));
  $('#res').innerHTML = ws.length ? ws.map(w => workerCard(w)).join('') : `<p class="mute">${t('no_results')}</p>`;
}

function trustPanel(tr) {
  return `<div class="card"><div class="row">${ring(tr.score)}<div><h3>${t('trust')} · ${esc(tr.badge)}</h3><div class="small mute">${tr.avg_rating ? '★ ' + tr.avg_rating + ' from ' + tr.reviews + ' reviews' : 'No reviews yet'}</div></div></div>
    <div style="margin-top:10px;display:grid;gap:6px">${tr.breakdown.map(b => `<div class="small"><div class="row" style="justify-content:space-between"><span>${esc(b.label)}</span><b>${b.points}/${b.max}</b></div><div class="bar"><i style="width:${b.max ? b.points / b.max * 100 : 0}%"></i></div></div>`).join('')}</div></div>`;
}
function projectBlock(p, own, w) {
  const hasBA = p.before && p.after;
  const media = p.video ? `<video controls preload="metadata" playsinline src="${esc(p.video)}" style="width:100%;border-radius:12px;max-height:240px;background:#000"></video>` + (hasBA ? `<div class="ba" style="margin-top:4px"><img src="${esc(p.before)}" alt="Before" loading="lazy"><img src="${esc(p.after)}" alt="After" loading="lazy"><span>${t('before')}</span><span>${t('after')}</span></div>` : '') : hasBA ? `<div class="ba"><img src="${esc(p.before)}" alt="Before" loading="lazy"><img src="${esc(p.after)}" alt="After" loading="lazy"><span>${t('before')}</span><span>${t('after')}</span></div>`
    : p.after || p.before ? `<div class="ba one"><img src="${esc(p.after || p.before)}" alt="${esc(p.title)}" loading="lazy"></div>`
    : `<div class="ph" style="background:linear-gradient(135deg,${GRAD[w.trade] || '#eee,#ddd'})">${EMOJI[w.trade] || '🛠️'}</div>`;
  const canConfirm = S.user && S.user.role === 'customer' && !p.verified;
  return `<div class="card">${media}<h3 style="margin-top:8px">${esc(p.title)} ${p.verified ? `<span class="chip g" title="${esc(p.verified_by || '')}">✔ Customer confirmed</span>` : ''}</h3>
    <p class="small mute" style="margin:2px 0">${esc(p.description)}</p><div>${(p.tags || []).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
    ${own ? `<button class="btn sm bad" data-act="del-project" data-id="${esc(p.id)}">Delete</button>` : ''}
    ${canConfirm ? `<button class="btn sm alt" data-act="confirm-project" data-id="${esc(p.id)}">Confirm this work</button>` : ''}</div>`;
}

async function viewWorker(code) {
  const w = await api('/workers/' + encodeURIComponent(code));
  const own = S.user && S.user.id === w.id;
  document.title = `${w.name} · ${tradeName(w.trade)} | KAAM-SETU`;
  app(`<div class="card"><div class="row" style="align-items:flex-start">
      <div class="avatar lg">${esc(initials(w.name))}</div>
      <div style="flex:1;min-width:220px"><h1 style="margin:0">${esc(w.name)}</h1>
        <div>${EMOJI[w.trade] || ''} <b>${esc(tradeName(w.trade))}</b> · ${esc(w.city)} · ${w.experience_years} ${t('year')}</div>
        <div class="small mute">Worker ID: <b>${esc(w.code)}</b></div>
        <div>${w.id_verified ? `<span class="chip g">✔ ${t('verified')}</span>` : '<span class="chip o">ID not verified</span>'}${w.skill_checked ? '<span class="chip g">🎓 Skill-checked</span>' : ''}<span class="chip ${w.availability === 'available' ? 'b' : 'o'}">${t(w.availability)}</span><span class="chip">${esc(w.work_type)}</span></div>
        <p>${esc(w.bio)}</p><div>${(w.skills || []).map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div></div>
      <div class="center"><img class="qr" src="/api/workers/${esc(w.code)}/qr.svg" alt="QR code for ${esc(w.name)}"><div class="small mute">${t('scan')}</div></div>
    </div>
    <div class="row noprint" style="margin-top:10px">
      <a class="btn sm alt" href="#/card/${esc(w.code)}">🪪 ${t('id_card')}</a><button class="btn sm ghost" data-act="share" data-id="${esc(w.code)}">↗ ${t('share')}</button>
      ${!own ? (S.user ? `<button class="btn sm" data-act="show-contact">📞 ${t('contact')}</button>` : `<a class="btn sm" href="#/login">📞 ${t('contact')}</a>`) : ''}
      ${own ? `<button class="btn sm ghost" data-act="toggle-avail">${w.availability === 'available' ? '⏸ ' + t('busy') : '▶ ' + t('available')}</button><a class="btn sm ghost" href="#/setup">✏️ Edit</a>${!w.id_verified ? '<button class="btn sm good" data-act="show-verify">✔ Verify my ID</button>' : ''}${!w.skill_checked ? '<a class="btn sm good" href="#/quiz">🎓 Take skill check</a>' : ''}` : ''}
    </div>
    <div id="contactbox" hidden class="note" style="margin-top:10px">
      ${S.user && !own ? `<b>${esc(w.name)}: ${esc(w.phone || '')}</b>
      <form class="f" data-form="enquire" data-id="${esc(w.code)}" style="margin-top:8px"><input name="message" maxlength="300" placeholder="Short message (what work, where, when)"><button class="btn sm">Send enquiry</button></form>` : ''}
    </div>
    <form id="verifybox" hidden class="note f" data-form="verify" style="margin-top:10px">
      <b>ID verification (demo)</b><span class="small">Enter the last 4 digits of your Aadhaar. In production this connects to DigiLocker. We never store the number.</span>
      <input name="aadhaar_last4" inputmode="numeric" maxlength="4" pattern="\\d{4}" required><button class="btn sm good">Verify</button></form>
  </div>
  <div class="grid2" style="margin-top:14px">${trustPanel(w.trust)}
    <div class="card"><h3>${t('reviews')} (${w.reviews.length})</h3>${w.reviews.length ? w.reviews.slice(0, 6).map(r => `<div style="border-bottom:1px solid var(--line);padding:6px 0"><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> <span class="small mute">${esc(r.customer_name)} · ${fmtDate(r.created)}</span><div>${esc(r.comment)}</div></div>`).join('') : '<p class="mute">No reviews yet.</p>'}</div></div>
  <h2>${t('portfolio')} (${w.projects.length})</h2>
  ${own ? `<details class="card" style="margin-bottom:12px"><summary><b>＋ ${t('add_project')}</b></summary>
    <form class="f" data-form="project" style="margin-top:10px">
      <div><label>${t('title')}</label><input name="title" required minlength="3" maxlength="80"></div>
      <div><label>${t('desc')} <button type="button" class="btn sm ghost" data-act="ai-caption">✨ AI help</button></label><textarea name="description" maxlength="500" placeholder="What did you do? Size, materials, days taken."></textarea></div>
      <div class="grid2"><div><label>${t('before')}</label><input type="file" name="before_f" accept="image/*"></div><div><label>${t('after')}</label><input type="file" name="after_f" accept="image/*" capture="environment"></div></div>
      <div><label>🎬 Short video (optional, MP4/WebM, max 8 MB)</label><input type="file" name="video_f" accept="video/mp4,video/webm"></div>
      <button class="btn">${t('save')}</button></form></details>` : ''}
  <div class="grid">${w.projects.length ? w.projects.map(p => projectBlock(p, own, w)).join('') : '<p class="mute">No projects yet.</p>'}</div>
  <h2>📒 Work history (${w.history.length})</h2>
  ${w.history.length ? `<div class="card">${w.history.map(h => `<div style="padding:8px 0;border-bottom:1px solid var(--line)"><b>${EMOJI[h.trade] || ''} ${esc(h.job_title)}</b> <span class="chip g">✔ Completed</span><div class="small mute">${esc(h.by)} · ${esc(h.city)} · ${h.days || '?'} days · ${fmtDate(h.date)}${h.rating ? ' · ' + '★'.repeat(h.rating) : ''}</div></div>`).join('')}</div>`
    : '<p class="mute">Jobs completed through KAAM-SETU appear here as a verified employment record.</p>'}`);
}

async function viewQuiz() {
  if (!S.user || S.user.role !== 'worker') return go('#/login');
  const z = await api('/quiz');
  app(`<h1>🎓 Skill check: ${esc(tradeName(z.trade))}</h1><p class="mute">4 practical questions. Get 3 right to earn the Skill-checked badge (+10 trust points).</p>
  <form class="f" data-form="quiz" style="max-width:640px">${z.questions.map((x, i) => `<fieldset class="card" style="border:1px solid var(--line)"><legend><b>${i + 1}. ${esc(x.q)}</b></legend>
    ${x.options.map((o, k) => `<label style="font-weight:500"><input type="radio" name="q${i}" value="${k}" required> ${esc(o)}</label>`).join('')}</fieldset>`).join('')}
    <button class="btn">Submit answers</button></form>`);
}

async function viewCard(code) {
  const w = await api('/workers/' + encodeURIComponent(code));
  app(`<div class="idcard"><div class="hd"><span>KAAM-SETU</span><span>${esc(w.code)}</span></div>
    <div class="bd"><div><h2 style="margin:0">${esc(w.name)}</h2><div>${EMOJI[w.trade] || ''} ${esc(tradeName(w.trade))}</div><div class="small">${esc(w.city)} · ${w.experience_years} ${t('year')}</div>
      <div style="margin-top:6px">${w.id_verified ? '<span class="chip g">✔ Verified</span>' : ''}<span class="chip">${t('trust')} ${w.trust.score}</span></div></div>
      <img class="qr" style="width:110px;height:110px" src="/api/workers/${esc(w.code)}/qr.svg" alt="QR"></div>
    <div class="ft">${t('scan')}</div></div>
    <p class="center noprint" style="margin-top:16px"><button class="btn" data-act="print">🖨️ Print / Save as PDF</button> <a class="btn ghost" href="#/w/${esc(w.code)}">Back</a></p>`);
}

async function viewCompare() {
  if (!S.compare.length) { app(`<p>Select workers with the Compare checkbox first.</p><a class="btn" href="#/search">${t('find')}</a>`); return; }
  const ws = await Promise.all(S.compare.map(c => api('/workers/' + c)));
  const row = (lbl, f) => `<tr><th>${lbl}</th>${ws.map(w => `<td>${f(w)}</td>`).join('')}</tr>`;
  app(`<h1>${t('compare')}</h1><div style="overflow:auto"><table class="cmp">
    ${row('', w => `<a href="#/w/${esc(w.code)}"><b>${esc(w.name)}</b></a>`)}${row(t('trade'), w => esc(tradeName(w.trade)))}${row(t('city'), w => esc(w.city))}
    ${row(t('exp'), w => w.experience_years)}${row(t('trust'), w => `<b>${w.trust.score}</b> (${esc(w.trust.badge)})`)}${row('Rating', w => w.trust.avg_rating ? '★ ' + w.trust.avg_rating + ' (' + w.trust.reviews + ')' : '—')}
    ${row(t('verified'), w => w.id_verified ? '✔' : '—')}${row('Projects', w => w.projects.length + ' (' + w.projects.filter(p => p.verified).length + ' confirmed)')}
    ${row('Jobs done', w => w.completed_jobs)}${row(t('skills'), w => w.skills.map(esc).join(', '))}${row('', w => t(w.availability))}</table></div>`);
}

// ---- auth + onboarding
function viewLogin() {
  app(`<h1>${t('login')}</h1><form class="card f" data-form="login" style="max-width:420px">
    <div><label>${t('phone')}</label><input name="phone" inputmode="numeric" pattern="\\d{10}" maxlength="10" required autocomplete="tel"></div>
    <div><label>PIN</label><input name="pin" type="password" inputmode="numeric" maxlength="6" required autocomplete="current-password"></div>
    <button class="btn">${t('login')}</button><a href="#/join">${t('join')}</a>
    <p class="note small">Demo accounts (PIN 1234): worker 9000000001 · customer 9100000001</p></form>`);
}
function viewJoin(params) {
  const role = params.get('role') === 'worker' ? 'worker' : params.get('role') === 'customer' ? 'customer' : '';
  if (!role) { app(`<h1>${t('join')}</h1><div class="grid2"><a class="card link center" href="#/join?role=worker"><div style="font-size:3rem">🛠️</div><h3>${t('i_am_worker')}</h3></a><a class="card link center" href="#/join?role=customer"><div style="font-size:3rem">🏠</div><h3>${t('i_need_worker')}</h3></a></div>`); return; }
  app(`<h1>${t('join')}</h1><div class="steps"><i class="on"></i><i></i><i></i></div>
  <form class="card f" data-form="register" data-role="${role}" style="max-width:460px">
    <div><label>${t('name')}</label><input name="name" required minlength="2" maxlength="60" autocomplete="name"></div>
    <div><label>${t('phone')}</label><input name="phone" inputmode="numeric" pattern="\\d{10}" maxlength="10" required autocomplete="tel"></div>
    <div><label>${t('pin')}</label><input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" maxlength="6" required autocomplete="new-password"></div>
    ${role === 'customer' ? `<div><label>I am a</label><select name="kind"><option value="customer">Homeowner</option><option value="contractor">Contractor</option><option value="business">Business</option></select></div><div><label>${t('city')}</label><input name="city" list="cities">${cityList()}</div>` : ''}
    <button class="btn">${t('create')}</button></form>`);
}

let recog = null;
function viewSetup() {
  if (!S.user || S.user.role !== 'worker') return go('#/join?role=worker');
  const d = S.draft;
  const p = S.user.profile || {};
  app(`<h1>${t('speak_title')}</h1><div class="steps"><i class="on"></i><i class="on"></i><i ${d ? 'class="on"' : ''}></i></div>
  <div class="card f" style="max-width:640px">
    <p class="mute">${t('speak_hint')}</p>
    <div class="row"><button class="mic" data-act="mic" aria-label="Speak">🎙️</button>
      <select id="vlang" aria-label="Speech language"><option value="hi-IN">हिंदी</option><option value="mr-IN">मराठी</option><option value="en-IN">English</option></select></div>
    <textarea id="said" placeholder="${esc(t('speak_ex'))}"></textarea>
    <button class="btn" data-act="parse">✨ ${t('understand')}</button><div id="parsemsg" class="small mute"></div></div>
  <form class="card f" data-form="profile" style="max-width:640px;margin-top:14px">${cityList()}
    <div><label>${t('trade')}</label><select name="trade" required>${tradeOptions(d?.trade || p.trade)}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" required maxlength="40" value="${esc(d?.city || p.city)}"></div>
    <div><label>${t('exp')}</label><input name="experience_years" type="number" min="0" max="60" required value="${esc(d?.experience_years ?? p.experience_years ?? '')}"></div>
    <div><label>${t('skills')} (comma separated)</label><input name="skills" value="${esc((d?.skills || p.skills || []).join(', '))}"><div id="skillhints"></div></div>
    <div><label>${t('bio')}</label><textarea name="bio" maxlength="300">${esc(d?.bio || p.bio || '')}</textarea></div>
    <button class="btn">${t('save')}</button></form>`);
  skillHints();
  const sel = $('#vlang'); sel.value = LANG_BCP[S.lang];
  $('select[name=trade]').addEventListener('change', skillHints);
}
function skillHints() {
  const tr = $('select[name=trade]')?.value; const box = $('#skillhints');
  if (!box) return;
  box.innerHTML = tr ? (S.meta.trades[tr].skills.map(s => `<button type="button" class="chip" data-act="add-skill" data-v="${esc(s)}">＋ ${esc(s)}</button>`).join('')) : '';
}
function toggleMic(btn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast('Voice input is not supported in this browser. Please type instead (Chrome works best).'); return; }
  if (recog) { recog.stop(); return; }
  recog = new SR(); recog.lang = $('#vlang').value; recog.interimResults = true; recog.continuous = true;
  const base = $('#said').value ? $('#said').value + ' ' : '';
  recog.onresult = e => { $('#said').value = base + Array.from(e.results).map(r => r[0].transcript).join(' '); };
  recog.onend = () => { btn.classList.remove('rec'); recog = null; };
  recog.onerror = e => { toast('Mic: ' + e.error); };
  btn.classList.add('rec'); recog.start();
}

// ---- jobs
async function viewJobs(params) {
  const p = Object.fromEntries(params);
  app(`<div class="row" style="justify-content:space-between"><h1>${t('jobs')}</h1>${S.user?.role === 'customer' ? `<a class="btn" href="#/post">＋ ${t('post_job')}</a>` : ''}</div>${cityList()}
  <form class="card filters" data-form="jobfilter" style="margin-bottom:14px"><div><label>${t('trade')}</label><select name="trade">${tradeOptions(p.trade)}</select></div>
  <div><label>${t('city')}</label><input name="city" list="cities" value="${esc(p.city)}"></div><button class="btn">${t('search')}</button></form><div class="grid" id="jl">…</div>`);
  const js = await api('/jobs?' + qs(p));
  $('#jl').innerHTML = js.length ? js.map(j => jobCard(j)).join('') : '<p class="mute">No open jobs.</p>';
}
function viewPost() {
  if (!S.user || S.user.role !== 'customer') return go('#/login');
  app(`<h1>${t('post_job')}</h1>${cityList()}<div class="card f" style="max-width:640px"><label>Describe the work in your own words (any language)</label>
    <textarea id="jobtext" placeholder="Need painter in Pune for 6 days, Rs 900 per day, 2BHK interior"></textarea><button class="btn alt" data-act="parse-job">✨ Fill the form with AI</button></div>
  <form class="card f" data-form="postjob" style="max-width:640px;margin-top:14px">
    <div><label>${t('title')}</label><input name="title" required maxlength="100"></div>
    <div><label>${t('trade')}</label><select name="trade" required>${tradeOptions('')}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" required maxlength="40"></div>
    <div class="grid2"><div><label>Budget per day (₹)</label><input name="budget_per_day" type="number" min="0" max="100000"></div><div><label>Duration (days)</label><input name="duration_days" type="number" min="0" max="365"></div></div>
    <div><label>${t('desc')}</label><textarea name="description" maxlength="800"></textarea></div>
    <div><label>Payment terms</label><select name="payment_terms"><option>Paid on completion</option><option>Paid weekly</option><option>Paid daily</option><option>Advance + balance</option></select></div>
    <label><input type="checkbox" name="safety_gear" checked> 🦺 Safety gear provided</label>
    <button class="btn">${t('post_job')}</button></form>`);
}
async function viewJob(id) {
  const j = await api('/jobs/' + id);
  const own = S.user && S.user.id === j.owner_id;
  let body = '';
  if (own) {
    body += `<h2>Applicants (${(j.applications || []).length})</h2><div class="grid">${(j.applications || []).map(a => `<div class="card"><div class="row"><div class="avatar">${esc(initials(a.worker.name))}</div><div><a href="#/w/${esc(a.worker.code)}"><b>${esc(a.worker.name)}</b></a><div class="small mute">${esc(a.worker.city)} · ${a.worker.experience_years} ${t('year')} · trust ${a.worker.trust.score}</div></div></div>
      <div style="margin:6px 0">${matchChip(a.match)}</div>${a.note ? `<p class="small">“${esc(a.note)}”</p>` : ''}<div class="small mute">📞 ${esc(a.worker.phone)}</div>
      <div class="row" style="margin-top:6px"><span class="chip b">${esc(a.status)}</span>
      ${['applied', 'shortlisted'].includes(a.status) ? `<button class="btn sm alt" data-act="app" data-id="${esc(a.id)}" data-v="shortlisted">${t('shortlist')}</button><button class="btn sm good" data-act="app" data-id="${esc(a.id)}" data-v="hired">${t('hired')}</button><button class="btn sm bad" data-act="app" data-id="${esc(a.id)}" data-v="rejected">${t('reject')}</button>` : ''}
      ${a.status === 'hired' ? `<form class="row" data-form="complete" data-id="${esc(a.id)}"><select name="rating" aria-label="Rating">${[5, 4, 3, 2, 1].map(n => `<option>${n}</option>`).join('')}</select><input name="comment" placeholder="Feedback" maxlength="300" style="width:auto;flex:1;min-width:120px"><button class="btn sm good">${t('complete')}</button></form>` : ''}</div></div>`).join('') || '<p class="mute">No applications yet.</p>'}</div>
      <h2>✨ AI suggested workers</h2><div class="grid">${(j.suggested || []).map(s => workerCard(s.worker, `<div class="small">${matchChip(s.match)}</div>`)).join('') || '<p class="mute">None found.</p>'}</div>`;
  } else if (S.user?.role === 'worker') {
    body += `<div class="card" style="margin-top:12px"><h3>Your match</h3><p>${matchChip(j.match)}</p>${j.my_application ? `<span class="chip b">${t('applied')}: ${esc(j.my_application.status)}</span>`
      : j.status === 'open' ? `<form class="f" data-form="apply" data-id="${esc(j.id)}"><input name="note" maxlength="200" placeholder="Short note (optional)"><button class="btn">${t('apply')}</button></form>` : ''}
      <details style="margin-top:10px"><summary class="small">⚠️ Report this job (unsafe, unpaid, fake)</summary>
        <form class="f" data-form="report" data-id="${esc(j.id)}" style="margin-top:6px"><select name="reason"><option value="unsafe">Unsafe site</option><option value="unpaid">Payment not made</option><option value="low_wage">Wage too low</option><option value="fake">Fake or misleading</option><option value="harassment">Harassment</option></select><button class="btn sm bad">Send report</button></form></details></div>`;
  } else if (!S.user) body += `<p><a class="btn" href="#/login">${t('login')}</a></p>`;
  app(`<a href="#/jobs">← ${t('jobs')}</a><div class="card" style="margin-top:8px"><h1>${EMOJI[j.trade] || ''} ${esc(j.title)}</h1>
    <div class="mute">${esc(j.owner_name)} (${esc(j.owner_kind)}) · ${esc(j.city)} · ${j.duration_days || '?'} days</div>
    <p><b style="font-size:1.3rem">${j.budget_per_day ? '₹' + j.budget_per_day + t('per_day') : 'Budget: discuss'}</b></p><div>${wageChip(j.wage_check)} ${j.reports >= 3 ? '<span class="chip r">🚩 Reported by workers</span>' : ''}<span class="chip">💰 ${esc(j.payment_terms)}</span> ${j.safety_gear ? '<span class="chip g">🦺 Safety gear provided</span>' : '<span class="chip o">No safety gear stated</span>'}</div>
    <p>${esc(j.description)}</p></div>${body}`);
}

// ---- dashboard
async function viewDash() {
  if (!S.user) return go('#/login');
  const d = await api('/dashboard');
  S.unread = d.unread; renderTop();
  const notes = `<div class="card"><div class="row" style="justify-content:space-between"><h3>🔔 ${t('notifications')}</h3><button class="btn sm ghost" data-act="read-notes">Mark read</button></div>
    ${d.notifications.map(n => `<div style="padding:6px 0;border-bottom:1px solid var(--line);${n.read ? 'opacity:.6' : ''}"><a href="${esc(n.link || '#/dash')}">${esc(n.text)}</a> <span class="small mute">${fmtDate(n.created)}</span></div>`).join('') || '<p class="mute">Nothing yet.</p>'}</div>`;
  if (d.user.role === 'worker') {
    const w = d.profile;
    const incomplete = !w.trade;
    app(`<h1>Namaste, ${esc(d.user.name)} 🙏</h1>
    ${incomplete ? `<div class="note">Finish your profile so customers can find you. <a class="btn sm" href="#/setup">${t('speak_title')}</a></div>` : ''}
    <div class="grid2" style="margin-top:12px"><div class="card"><div class="row">${ring(w.trust.score)}<div><h3>${t('trust')}</h3><div class="mute small">${esc(w.trust.badge)}</div>
      <a href="#/w/${esc(w.code)}">View my public page</a></div></div>
      <div class="small mute" style="margin-top:8px">Next best step: ${!w.id_verified ? 'verify your ID (+25)' : w.projects_count < 3 ? 'add a project with photos (+5 each)' : 'ask customers to confirm your work'}</div></div>${notes}</div>
    <h2>✨ ${t('recommended')}</h2><div class="grid">${d.recommended.map(r => jobCard(r.job, `<div>${matchChip(r.match)}</div>`)).join('') || '<p class="mute">Complete your profile to get recommendations.</p>'}</div>
    <h2>My applications</h2><div class="grid">${d.applications.map(a => jobCard(a.job, `<span class="chip b">${esc(a.status)}</span>`)).join('') || '<p class="mute">None yet.</p>'}</div>`);
  } else {
    app(`<h1>Namaste, ${esc(d.user.name)} 🙏</h1><div class="row"><a class="btn" href="#/post">＋ ${t('post_job')}</a><a class="btn alt" href="#/search">${t('find')}</a></div>
    <div class="grid2" style="margin-top:12px"><div><h2 style="margin-top:0">My jobs</h2><div class="grid">${d.jobs.map(j => jobCard(j, `<span class="chip">${j.applicants} applicants</span>`)).join('') || '<p class="mute">No jobs posted yet.</p>'}</div></div>${notes}</div>`);
  }
}

// ------------------------------------------------------------ router
async function route() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  const params = new URLSearchParams(query || '');
  const m = path.split('/').filter(Boolean);
  renderTop(); compareBar();
  document.title = 'KAAM-SETU | Har Hunar Ki Pehchaan';
  try {
    const v = m[0] || 'home';
    if (v === 'home') await viewHome();
    else if (v === 'search') await viewSearch(params);
    else if (v === 'w' && m[1]) await viewWorker(m[1]);
    else if (v === 'card' && m[1]) await viewCard(m[1]);
    else if (v === 'compare') await viewCompare();
    else if (v === 'quiz') await viewQuiz();
    else if (v === 'login') viewLogin();
    else if (v === 'join') viewJoin(params);
    else if (v === 'setup') viewSetup();
    else if (v === 'jobs') await viewJobs(params);
    else if (v === 'post') viewPost();
    else if (v === 'job' && m[1]) await viewJob(m[1]);
    else if (v === 'dash') await viewDash();
    else app('<h1>Page not found</h1><a class="btn" href="#/">Home</a>');
  } catch (e) { app(`<div class="err">${esc(e.message)}</div><p><a class="btn" href="#/">Home</a></p>`); }
}

// ------------------------------------------------------------ events
async function upload(file) {
  if (!file || !file.size) return '';
  const url = URL.createObjectURL(file);
  const data = await new Promise((res, rej) => { const i = new Image(); i.onload = () => { const s = Math.min(1, 900 / Math.max(i.width, i.height)); const c = document.createElement('canvas'); c.width = Math.round(i.width * s); c.height = Math.round(i.height * s); c.getContext('2d').drawImage(i, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', .8)); }; i.onerror = () => rej(new Error('Could not read image')); i.src = url; });
  URL.revokeObjectURL(url);
  return (await api('/upload', 'POST', { data })).url;
}
async function uploadVideo(file) {
  if (!file || !file.size) return '';
  if (file.size > 8 * 1024 * 1024) throw new Error('Video is larger than 8 MB. Record a shorter clip.');
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read video')); r.readAsDataURL(file); });
  return (await api('/upload', 'POST', { data })).url;
}
async function afterAuth(res) {
  S.token = res.token; S.user = res.user; localStorage.setItem('ks_token', res.token);
  if (res.user.lang) { S.lang = res.user.lang; localStorage.setItem('ks_lang', S.lang); }
  await loadMe();
}
async function loadMe() {
  if (!S.token) return;
  try { S.user = await api('/me'); if (S.user.role) { const d = await api('/dashboard'); S.unread = d.unread; } } catch { S.token = ''; S.user = null; localStorage.removeItem('ks_token'); }
}

const FORMS = {
  async login(f, d) { await afterAuth(await api('/auth/login', 'POST', d)); go(S.user.role === 'worker' && !S.user.profile?.trade ? '#/setup' : '#/dash'); },
  async register(f, d) { d.role = f.dataset.role; d.lang = S.lang; await afterAuth(await api('/auth/register', 'POST', d)); go(d.role === 'worker' ? '#/setup' : '#/dash'); },
  search(f, d) { go('#/search?' + qs(d)); },
  jobfilter(f, d) { go('#/jobs?' + qs(d)); },
  async profile(f, d) {
    d.skills = d.skills.split(',').map(s => s.trim()).filter(Boolean);
    await api('/profile', 'POST', d); await loadMe(); S.draft = null; toast('Profile saved ✔'); go('#/w/' + S.user.code);
  },
  async project(f, d) {
    const btn = f.querySelector('button.btn:last-of-type'); btn.disabled = true;
    try {
      const before = await upload(f.before_f.files[0]); const after = await upload(f.after_f.files[0]); const video = await uploadVideo(f.video_f.files[0]);
      await api('/projects', 'POST', { title: d.title, description: d.description, before, after, video, tags: S.captionTags || [] });
      S.captionTags = []; toast('Project added ✔'); route();
    } finally { btn.disabled = false; }
  },
  async quiz(f) {
    const answers = [...f.querySelectorAll('fieldset')].map((_, i) => Number(f.querySelector(`input[name=q${i}]:checked`)?.value));
    const r = await api('/quiz', 'POST', { answers }); await loadMe();
    app(`<div class="card center"><div style="font-size:3rem">${r.passed ? '🎉' : '📘'}</div><h1>${r.score}/${r.total}</h1>
      <p>${r.passed ? 'Passed! Your profile now shows the Skill-checked badge.' : 'Not passed yet. You need 3 correct. You can try again after 10 minutes.'}</p>
      <a class="btn" href="#/w/${esc(S.user.code)}">Back to my profile</a></div>`);
  },
  async report(f, d) { await api(`/jobs/${f.dataset.id}/report`, 'POST', d); toast('Report sent. Thank you for keeping work fair.'); route(); },
  async verify(f, d) { await api('/verify', 'POST', d); toast('ID verified ✔'); route(); },
  async enquire(f, d) { await api(`/workers/${f.dataset.id}/enquire`, 'POST', d); toast('Enquiry sent ✔'); f.reset(); },
  async postjob(f, d) { d.safety_gear = f.safety_gear.checked; d.skills = S.jobSkills || []; const j = await api('/jobs', 'POST', d); S.jobSkills = []; toast('Job posted ✔'); go('#/job/' + j.id); },
  async apply(f, d) { await api(`/jobs/${f.dataset.id}/apply`, 'POST', d); toast('Applied ✔'); route(); },
  async complete(f, d) { await api(`/applications/${f.dataset.id}/complete`, 'POST', d); toast('Marked complete. Rating saved ✔'); route(); },
};
document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const d = Object.fromEntries(new FormData(f).entries());
  try { await FORMS[f.dataset.form](f, d); } catch (err) { fail(err); }
});

const ACTS = {
  logout() { api('/auth/logout', 'POST', {}).catch(() => {}); S.token = ''; S.user = null; S.unread = 0; localStorage.removeItem('ks_token'); go('#/'); renderTop(); },
  mic(b) { toggleMic(b); },
  nearme(b) {
    if (!navigator.geolocation) return toast('Location is not available on this device.');
    b.disabled = true; toast('Finding your location…');
    navigator.geolocation.getCurrentPosition(pos => {
      const f = b.closest('form'); f.lat.value = pos.coords.latitude.toFixed(4); f.lng.value = pos.coords.longitude.toFixed(4);
      f.city.value = ''; f.sort.value = 'distance'; f.requestSubmit();
    }, () => { b.disabled = false; toast('Location permission was denied. You can search by city instead.'); }, { timeout: 10000 });
  },
  print() { window.print(); },
  'cmp-clear'() { S.compare = []; compareBar(); route(); },
  'show-contact'() { const b = $('#contactbox'); b.hidden = !b.hidden; },
  'show-verify'() { const b = $('#verifybox'); b.hidden = !b.hidden; },
  'add-skill'(b) { const i = $('input[name=skills]'); const cur = i.value.split(',').map(s => s.trim()).filter(Boolean); if (!cur.includes(b.dataset.v)) cur.push(b.dataset.v); i.value = cur.join(', '); },
  async parse(b) {
    const text = $('#said').value.trim(); if (!text) return toast('Please speak or type first');
    b.disabled = true;
    try {
      const d = await api('/ai/parse-profile', 'POST', { text }); S.draft = d;
      if (d.trade) $('select[name=trade]').value = d.trade;
      if (d.city) $('input[name=city]').value = d.city;
      if (d.experience_years != null) $('input[name=experience_years]').value = d.experience_years;
      $('input[name=skills]').value = d.skills.join(', '); $('textarea[name=bio]').value = d.bio; skillHints();
      $('#parsemsg').textContent = d.missing.length ? `I could not find: ${d.missing.join(', ')}. Please fill it below.` : 'Done. Please check the details below and press Save.';
    } finally { b.disabled = false; }
  },
  async 'parse-job'(b) {
    const text = $('#jobtext').value.trim(); if (!text) return toast('Describe the work first');
    b.disabled = true;
    try {
      const d = await api('/ai/parse-job', 'POST', { text }); const f = $('form[data-form=postjob]');
      if (d.trade) f.trade.value = d.trade; if (d.city) f.city.value = d.city; if (d.budget_per_day) f.budget_per_day.value = d.budget_per_day;
      if (d.duration_days) f.duration_days.value = d.duration_days; f.title.value = d.title; f.description.value = d.description; S.jobSkills = d.skills;
      toast('Form filled. Please check it.');
    } finally { b.disabled = false; }
  },
  async 'ai-caption'() {
    const f = $('form[data-form=project]'); const w = S.user.profile;
    const r = await api('/ai/caption', 'POST', { trade: w?.trade, title: f.title.value, notes: f.description.value });
    f.description.value = r.description; S.captionTags = r.tags; toast('Description improved ✨ Please check it.');
  },
  async 'del-project'(b) { if (!confirm('Delete this project?')) return; await api('/projects/' + b.dataset.id, 'DELETE'); route(); },
  async 'confirm-project'(b) { await api(`/projects/${b.dataset.id}/verify`, 'POST', {}); toast('Thanks, work confirmed ✔'); route(); },
  async 'toggle-avail'() { const w = S.user.profile; await api('/profile', 'POST', { availability: w.availability === 'available' ? 'busy' : 'available' }); await loadMe(); route(); },
  async app(b) { await api(`/applications/${b.dataset.id}/status`, 'POST', { status: b.dataset.v }); route(); },
  async 'read-notes'() { await api('/notifications/read', 'POST', {}); S.unread = 0; route(); },
  async share(b) {
    const url = `${location.origin}/#/w/${b.dataset.id}`;
    try { if (navigator.share) await navigator.share({ title: 'KAAM-SETU', url }); else { await navigator.clipboard.writeText(url); toast('Link copied ✔'); } } catch { /* cancelled */ }
  },
};
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el || el.tagName === 'SELECT' || el.tagName === 'INPUT') return;
  const fn = ACTS[el.dataset.act]; if (!fn) return;
  try { await fn(el); } catch (err) { fail(err); }
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.act === 'lang') { S.lang = el.value; localStorage.setItem('ks_lang', S.lang); if (S.user) api('/me/lang', 'POST', { lang: S.lang }).catch(() => {}); document.documentElement.lang = S.lang; route(); }
  if (el.dataset.act === 'cmp') {
    if (el.checked) { if (S.compare.length >= 3) { el.checked = false; return toast('Compare up to 3 workers'); } S.compare.push(el.dataset.id); }
    else S.compare = S.compare.filter(c => c !== el.dataset.id);
    compareBar();
  }
});
window.addEventListener('hashchange', route);

(async () => {
  try { S.meta = await api('/meta'); } catch { $('#app').innerHTML = '<div class="err">Cannot reach server.</div>'; return; }
  document.documentElement.lang = S.lang;
  await loadMe(); route();
})();
})();
