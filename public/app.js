/* KAAM-SETU single page app. No framework, no build step.
   All user text is escaped via esc(). All visible text goes through t() / sv() so the whole UI follows the chosen language. */
(() => {
'use strict';
const S = { token: localStorage.getItem('ks_token') || '', user: null, lang: localStorage.getItem('ks_lang') || 'en', meta: null, unread: 0, compare: [], draft: null };
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fill = (s, args) => String(s).replace(/\{(\d)\}/g, (_, i) => args[i - 1] ?? '');
const t = (k, ...a) => fill((I18N[S.lang] && I18N[S.lang][k]) || I18N.en[k] || k, a);
const EMOJI = { mason: '🧱', carpenter: '🪚', electrician: '💡', plumber: '🔧', painter: '🎨', welder: '🔥', tiler: '🔲', labourer: '👷' };
const GRAD = { mason: '#fde68a,#fdba74', carpenter: '#fed7aa,#d6a77a', electrician: '#fef08a,#fde047', plumber: '#bfdbfe,#93c5fd', painter: '#fbcfe8,#f9a8d4', welder: '#fecaca,#fdba74', tiler: '#ddd6fe,#c4b5fd', labourer: '#d1d5db,#e5e7eb' };
const tradeName = k => (S.meta?.trades[k]?.label[S.lang] || S.meta?.trades[k]?.label.en || k || '');
const LANG_BCP = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };

// translate a phrase/sentence that came from the server
function sv(s) {
  if (s == null || S.lang === 'en') return s;
  const L = I18N[S.lang];
  if (L.sv[s]) return L.sv[s];
  for (const [re, key] of I18N_RE) {
    const m = re.exec(s);
    if (m && L.re[key]) { const a = m.slice(1); if (key === 'n_quiz') a[0] = tradeName(a[0]); return fill(L.re[key], a); }
  }
  return s;
}

async function api(path, method = 'GET', body) {
  const r = await fetch('/api' + path, { method, headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(data.error || 'Request failed'); e.status = r.status; throw e; }
  return data;
}
function toast(msg) { const el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('show'), 3500); }
const fail = e => toast(e.message || 'Something went wrong');
const app = html => { $('#app').innerHTML = html; window.scrollTo(0, 0); };
const go = h => { location.hash = h; };
const qs = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null && v !== false)).toString();

// ------------------------------------------------------------ chrome
function renderTop() {
  const u = S.user, h = location.hash || '#/';
  const on = p => (h.startsWith(p) ? 'on' : '');
  $('#top').innerHTML = `<a class="logo" href="#/"><img src="/icons/icon-192.png" alt=""><span>KAAM<b>-SETU</b></span></a>
  <nav class="nav" aria-label="Main">
    <a class="${on('#/search')}" href="#/search">${t('find')}</a><a class="${on('#/jobs')}" href="#/jobs">${t('jobs')}</a>
    ${u ? `<a class="${on('#/dash')}" href="#/dash">${t('dash')}${S.unread ? `<span class="pill-n">${S.unread}</span>` : ''}</a><button data-act="logout">${t('logout')}</button>`
        : `<a class="${on('#/join')}" href="#/join">${t('join')}</a><a class="${on('#/login')}" href="#/login">${t('login')}</a>`}
  </nav>
  <select class="lang" aria-label="${t('lang_label')}" data-act="lang">${['en', 'hi', 'mr'].map(l => `<option value="${l}" ${l === S.lang ? 'selected' : ''}>${{ en: 'English', hi: 'हिंदी', mr: 'मराठी' }[l]}</option>`).join('')}</select>`;
  const tabs = [['#/', '🏠', t('home'), h === '#/' || h === '#' || h === ''], ['#/search', '🔎', t('tab_search'), h.startsWith('#/search') || h.startsWith('#/w/')], ['#/jobs', '💼', t('jobs'), h.startsWith('#/job')],
    u ? ['#/dash', '👤', t('menu_me'), h.startsWith('#/dash'), S.unread] : ['#/join', '✍️', t('join'), h.startsWith('#/join') || h.startsWith('#/login')]];
  $('#tabbar').innerHTML = tabs.map(([href, ic, lbl, act, n]) => `<a href="${href}" class="${act ? 'on' : ''}"><span class="ic">${ic}</span>${esc(lbl)}${n ? `<span class="pill-n" style="position:absolute;top:6px;right:22%">${n}</span>` : ''}</a>`).join('')
    + (u ? `<button data-act="logout"><span class="ic">🚪</span>${t('logout')}</button>` : `<a href="#/login" class="${h.startsWith('#/login') ? 'on' : ''}"><span class="ic">🔑</span>${t('login')}</a>`);
}
function compareBar() {
  document.querySelector('.cmpbar')?.remove();
  if (!S.compare.length) return;
  const d = document.createElement('div'); d.className = 'cmpbar noprint';
  d.innerHTML = `<span>${S.compare.length}/3</span><a class="btn sm alt" href="#/compare">${t('compare')}</a><button class="btn sm ghost" data-act="cmp-clear" aria-label="Clear">✕</button>`;
  document.body.appendChild(d);
}

// ------------------------------------------------------------ components
const initials = n => String(n || '?').split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const scoreCls = s => s >= 70 ? 'hi' : s >= 40 ? 'mid' : 'lo';
const ring = s => `<div class="ring" style="--p:${+s}"><span>${+s}</span></div>`;
function cover(w) {
  if (w.cover) return `<div class="cover" style="background-image:url('${esc(w.cover)}')" role="img" aria-label="Work photo"></div>`;
  return `<div class="cover" style="background:linear-gradient(135deg,${GRAD[w.trade] || '#eee,#ddd'})">${EMOJI[w.trade] || '🛠️'}</div>`;
}
function workerCard(w, extra = '') {
  const tr = w.trust;
  return `<article class="card wc">
    <a href="#/w/${esc(w.code)}" style="text-decoration:none;color:inherit" class="wc">
      ${cover(w)}
      <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h3>${esc(w.name)}</h3><span class="score ${scoreCls(tr.score)}" title="${t('trust')}">${tr.score}</span></div>
      <div>${EMOJI[w.trade] || ''} <b>${esc(tradeName(w.trade))}</b> · ${esc(w.city)} ${w.distance_km ? `<span class="mute small">(${w.distance_km} km)</span>` : ''}</div>
      <div class="small mute">${w.experience_years} ${t('yrs')} · ${tr.avg_rating ? '★ ' + tr.avg_rating + ' (' + tr.reviews + ')' : t('rating_new')}</div>
      <div>${w.id_verified ? `<span class="chip g">✔ ${t('verified')}</span>` : ''}${w.skill_checked ? `<span class="chip g">🎓 ${t('skill_checked')}</span>` : ''}<span class="chip ${w.availability === 'available' ? 'b' : 'o'}">${t(w.availability)}</span><span class="chip">${esc(sv(tr.badge))}</span></div>
    </a>${extra}
    <label class="chk small noprint"><input type="checkbox" data-act="cmp" data-id="${esc(w.code)}" ${S.compare.includes(w.code) ? 'checked' : ''}> ${t('compare')}</label>
  </article>`;
}
function matchChip(m) { return m ? `<span class="score ${scoreCls(m.score)}">${m.score}% ${t('match')}</span> <span class="small mute">${m.reasons.map(r => esc(sv(r))).join(' · ')}</span>` : ''; }
function wageChip(w) {
  if (!w) return '';
  const c = { fair: 'g', 'fair-low': 'o', low: 'r' }[w.level];
  let text = w.text;
  if (S.lang !== 'en') text = fill(I18N[S.lang].re[{ fair: 'w_fair', 'fair-low': 'w_fairlow', low: 'w_low' }[w.level]], [`${w.range[0]}-${w.range[1]}`]);
  return `<span class="chip ${c}" title="${t('fair_wage')}">${w.level === 'fair' ? '✔' : '⚠'} ${esc(text)}</span>`;
}
function jobCard(j, extra = '') {
  return `<a class="card link" href="#/job/${esc(j.id)}">
    <div class="row" style="justify-content:space-between;flex-wrap:nowrap"><h3>${EMOJI[j.trade] || ''} ${esc(j.title)}</h3><span class="chip ${j.status === 'open' ? 'g' : ''}">${esc(sv(j.status))}</span></div>
    <div class="small mute">${esc(j.owner_name)} · ${esc(j.city)} · ${t('days_n', j.duration_days || '?')}</div>
    <div><b>${j.budget_per_day ? '₹' + j.budget_per_day + t('per_day') : t('budget_discuss')}</b> ${j.safety_gear ? `<span class="chip g">🦺 ${t('safety_gear')}</span>` : ''}${j.reports >= 3 ? `<span class="chip r">🚩 ${t('reported_flag')}</span>` : ''}</div>
    <div>${wageChip(j.wage_check)}</div>${extra}
  </a>`;
}
const tradeOptions = sel => `<option value="">—</option>` + Object.keys(S.meta.trades).map(k => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(tradeName(k))}</option>`).join('');
const cityList = () => `<datalist id="cities">${Object.keys(S.meta.cities).map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
const fmtDate = ts => new Date(ts * 1000).toLocaleDateString(LANG_BCP[S.lang], { day: 'numeric', month: 'short', year: 'numeric' });
const hint = s => `<div class="small mute" style="margin-top:4px">${s}</div>`;

// ------------------------------------------------------------ views
async function viewHome() {
  const st = await api('/stats');
  app(`<section class="hero">
    <div><span class="chip o">Har Hunar Ki Pehchaan</span><h1>${t('hero_title')}</h1><p>${t('hero_sub')}</p></div>
    <div class="bigbtns"><a class="bigbtn" href="#/join?role=worker"><span class="ic">🛠️</span><span>${t('i_am_worker')}<small>${t('i_am_worker_h')}</small></span></a>
      <a class="bigbtn alt" href="#/search"><span class="ic">🔎</span><span>${t('i_need_worker')}<small>${t('i_need_worker_h')}</small></span></a></div>
    <div class="stats"><div class="stat"><b>${st.workers}</b>${t('st_workers')}</div><div class="stat"><b>${st.verified}</b>${t('st_verified')}</div>
      <div class="stat"><b>${st.projects}</b>${t('st_projects')}</div><div class="stat"><b>${st.jobs_open}</b>${t('st_jobs')}</div><div class="stat"><b>${st.hired}</b>${t('st_hired')}</div></div></section>
  <h2>${t('how')}</h2>
  <div class="grid">${[['🎙️', 1], ['📸', 2], ['🛡️', 3], ['🪪', 4], ['🤝', 5]].map(([ic, n]) => `<div class="card"><h3>${ic} ${t('how' + n + '_t')}</h3><p class="mute">${t('how' + n + '_d')}</p></div>`).join('')}</div>
  <h2>${t('featured')}</h2><div class="grid" id="feat"></div>`);
  const ws = await api('/workers?sort=trust');
  $('#feat').innerHTML = ws.slice(0, 6).map(w => workerCard(w)).join('');
}

async function viewSearch(params) {
  const p = Object.fromEntries(params);
  const sel = (k, v) => (p[k] === v ? 'selected' : '');
  app(`<h1>${t('find')}</h1>${cityList()}
  <form class="card filters" data-form="search" style="margin-bottom:16px">
    <div><label>🔎</label><input name="q" value="${esc(p.q)}" placeholder="${esc(t('search_ph'))}" enterkeyhint="search"></div>
    <div><label>${t('trade')}</label><select name="trade">${tradeOptions(p.trade)}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" value="${esc(p.city)}" autocomplete="off"></div>
    <div><label>${t('exp_min')}</label><input name="min_exp" type="number" inputmode="numeric" min="0" max="60" value="${esc(p.min_exp)}"></div>
    <div><label>${t('sort')}</label><select name="sort"><option value="trust" ${sel('sort', 'trust')}>${t('sort_trust')}</option><option value="experience" ${sel('sort', 'experience')}>${t('sort_exp')}</option><option value="rating" ${sel('sort', 'rating')}>${t('sort_rating')}</option><option value="distance" ${sel('sort', 'distance')}>${t('sort_dist')}</option></select></div>
    <div><label class="chk"><input type="checkbox" name="available" value="1" ${p.available ? 'checked' : ''}>${t('f_available')}</label><label class="chk"><input type="checkbox" name="verified" value="1" ${p.verified ? 'checked' : ''}>${t('f_verified')}</label><label class="chk"><input type="checkbox" name="near" value="1" ${p.near ? 'checked' : ''}>${t('f_near')}</label></div>
    <input type="hidden" name="lat" value="${esc(p.lat)}"><input type="hidden" name="lng" value="${esc(p.lng)}">
    <div class="row"><button class="btn">🔎 ${t('search_btn')}</button><button type="button" class="btn alt" data-act="nearme">📍 ${t('near_me')}</button></div>
  </form>${p.lat ? `<p class="note">📍 ${t('near_note')} <a href="#/search">${t('clear')}</a></p>` : ''}<div class="grid" id="res">…</div>`);
  const ws = await api('/workers?' + qs(p));
  $('#res').innerHTML = ws.length ? ws.map(w => workerCard(w)).join('') : `<p class="mute">${t('no_results')}</p>`;
}

function trustPanel(tr) {
  return `<div class="card"><div class="row">${ring(tr.score)}<div><h3>${t('trust')} · ${esc(sv(tr.badge))}</h3><div class="small mute">${tr.avg_rating ? '★ ' + t('rating_from', tr.avg_rating, tr.reviews) : t('no_reviews')}</div></div></div>
    <div style="margin-top:12px;display:grid;gap:8px">${tr.breakdown.map(b => `<div class="small"><div class="row" style="justify-content:space-between;flex-wrap:nowrap"><span>${esc(sv(b.label))}</span><b>${b.points}/${b.max}</b></div><div class="bar"><i style="width:${b.max ? b.points / b.max * 100 : 0}%"></i></div></div>`).join('')}</div></div>`;
}
function projectBlock(p, own, w) {
  const hasBA = p.before && p.after;
  const baHtml = `<div class="ba" style="margin-top:4px"><img src="${esc(p.before)}" alt="${t('before')}" loading="lazy"><img src="${esc(p.after)}" alt="${t('after')}" loading="lazy"><span>${t('before')}</span><span>${t('after')}</span></div>`;
  const media = p.video ? `<video controls preload="metadata" playsinline src="${esc(p.video)}" style="width:100%;border-radius:14px;max-height:260px;background:#000"></video>` + (hasBA ? baHtml : '')
    : hasBA ? baHtml.replace('margin-top:4px', '')
    : p.after || p.before ? `<div class="ba one"><img src="${esc(p.after || p.before)}" alt="${esc(p.title)}" loading="lazy"></div>`
    : `<div class="ph" style="background:linear-gradient(135deg,${GRAD[w.trade] || '#eee,#ddd'})">${EMOJI[w.trade] || '🛠️'}</div>`;
  const canConfirm = S.user && S.user.role === 'customer' && !p.verified;
  return `<div class="card">${media}<h3 style="margin-top:10px">${esc(p.title)} ${p.verified ? `<span class="chip g" title="${esc(p.verified_by || '')}">✔ ${t('confirmed')}</span>` : ''}</h3>
    <p class="mute" style="margin:2px 0">${esc(p.description)}</p><div>${(p.tags || []).map(x => `<span class="chip">${esc(x)}</span>`).join('')}</div>
    ${own ? `<button class="btn sm bad" data-act="del-project" data-id="${esc(p.id)}">🗑 ${t('delete')}</button>` : ''}
    ${canConfirm ? `<button class="btn sm alt" data-act="confirm-project" data-id="${esc(p.id)}">✔ ${t('confirm_work')}</button>` : ''}</div>`;
}

async function viewWorker(code) {
  const w = await api('/workers/' + encodeURIComponent(code));
  const own = S.user && S.user.id === w.id;
  document.title = `${w.name} · ${tradeName(w.trade)} | KAAM-SETU`;
  app(`<div class="card"><div class="row" style="align-items:flex-start">
      <div class="avatar lg">${esc(initials(w.name))}</div>
      <div style="flex:1;min-width:230px"><h1 style="margin:0">${esc(w.name)}</h1>
        <div>${EMOJI[w.trade] || ''} <b>${esc(tradeName(w.trade))}</b> · ${esc(w.city)} · ${w.experience_years} ${t('yrs')}</div>
        <div class="small mute">${t('worker_id')}: <b>${esc(w.code)}</b></div>
        <div>${w.id_verified ? `<span class="chip g">✔ ${t('verified')}</span>` : `<span class="chip o">${t('not_verified')}</span>`}${w.skill_checked ? `<span class="chip g">🎓 ${t('skill_checked')}</span>` : ''}<span class="chip ${w.availability === 'available' ? 'b' : 'o'}">${t(w.availability)}</span><span class="chip">${esc(sv(w.work_type))}</span></div>
        <p>${esc(w.bio)}</p><div>${(w.skills || []).map(s => `<span class="chip">${esc(s)}</span>`).join('')}</div></div>
      <div class="center"><img class="qr" src="/api/workers/${esc(w.code)}/qr.svg" alt="QR ${esc(w.name)}"><div class="small mute">${t('scan')}</div></div>
    </div>
    <div class="row noprint" style="margin-top:14px">
      <a class="btn sm alt" href="#/card/${esc(w.code)}">🪪 ${t('id_card')}</a><button class="btn sm ghost" data-act="share" data-id="${esc(w.code)}">↗ ${t('share')}</button>
      ${!own ? (S.user ? `<button class="btn sm" data-act="show-contact">📞 ${t('contact')}</button>` : `<a class="btn sm" href="#/login" title="${esc(t('contact_signin'))}">📞 ${t('contact')}</a>`) : ''}
      ${own ? `<button class="btn sm ghost" data-act="toggle-avail">${w.availability === 'available' ? '⏸ ' + t('set_busy') : '▶ ' + t('set_avail')}</button><a class="btn sm ghost" href="#/setup">✏️ ${t('edit')}</a>${!w.id_verified ? `<button class="btn sm good" data-act="show-verify">✔ ${t('verify_id')}</button>` : ''}${!w.skill_checked ? `<a class="btn sm good" href="#/quiz">🎓 ${t('take_quiz')}</a>` : ''}` : ''}
    </div>
    <div id="contactbox" hidden class="note" style="margin-top:12px">
      ${S.user && !own ? `<b>${esc(w.name)}: <a href="tel:${esc(w.phone || '')}">${esc(w.phone || '')}</a></b>
      <form class="f" data-form="enquire" data-id="${esc(w.code)}" style="margin-top:10px"><input name="message" maxlength="300" placeholder="${esc(t('msg_ph'))}"><button class="btn sm">${t('send_enquiry')}</button></form>` : ''}
    </div>
    ${own ? `<form id="verifybox" hidden class="note f" data-form="verify" style="margin-top:12px">
      <b>${t('ekyc_title')}</b><span>${t('ekyc_help')}</span>
      <input name="aadhaar_last4" inputmode="numeric" maxlength="4" pattern="\\d{4}" required><button class="btn sm good">${t('ekyc_btn')}</button></form>` : ''}
  </div>
  <div class="grid2" style="margin-top:16px">${trustPanel(w.trust)}
    <div class="card"><h3>${t('reviews')} (${w.reviews.length})</h3>${w.reviews.length ? w.reviews.slice(0, 6).map(r => `<div style="border-bottom:1px solid var(--line);padding:8px 0"><b>${'★'.repeat(r.rating)}${'☆'.repeat(5 - r.rating)}</b> <span class="small mute">${esc(r.customer_name)} · ${fmtDate(r.created)}</span><div>${esc(r.comment)}</div></div>`).join('') : `<p class="mute">${t('no_reviews')}</p>`}</div></div>
  <h2>${t('portfolio')} (${w.projects.length})</h2>
  ${own ? `<details class="card" style="margin-bottom:14px"><summary>＋ ${t('add_project')}</summary>
    <form class="f" data-form="project" style="margin-top:12px">
      <div><label>${t('title')}</label><input name="title" required minlength="3" maxlength="80"></div>
      <div><label>${t('desc')} <button type="button" class="btn sm ghost" data-act="ai-caption">✨ ${t('ai_help')}</button></label><textarea name="description" maxlength="500"></textarea></div>
      <div class="grid2"><div><label>${t('before')}</label><input type="file" name="before_f" accept="image/*"></div><div><label>${t('after')}</label><input type="file" name="after_f" accept="image/*"></div></div>
      <div><label>🎬 ${t('video_lbl')}</label><input type="file" name="video_f" accept="video/mp4,video/webm"></div>
      <button class="btn">${t('save')}</button></form></details>` : ''}
  <div class="grid">${w.projects.length ? w.projects.map(p => projectBlock(p, own, w)).join('') : `<p class="mute">${t('no_projects')}</p>`}</div>
  <h2>📒 ${t('history')} (${w.history.length})</h2>
  ${w.history.length ? `<div class="card">${w.history.map(h => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${EMOJI[h.trade] || ''} ${esc(h.job_title)}</b> <span class="chip g">✔ ${t('completed')}</span><div class="small mute">${esc(h.by)} · ${esc(h.city)} · ${t('days_n', h.days || '?')} · ${fmtDate(h.date)}${h.rating ? ' · ' + '★'.repeat(h.rating) : ''}</div></div>`).join('')}</div>`
    : `<p class="mute">${t('history_empty')}</p>`}`);
}

async function viewQuiz() {
  if (!S.user || S.user.role !== 'worker') return go('#/login');
  const z = await api('/quiz');
  app(`<h1>🎓 ${t('quiz_title')}: ${esc(tradeName(z.trade))}</h1><p class="mute">${t('quiz_intro')} ${t('quiz_lang')}</p>
  <form class="f" data-form="quiz" style="max-width:700px">${z.questions.map((x, i) => `<fieldset class="q"><legend>${i + 1}. ${esc(x.q)}</legend>
    ${x.options.map((o, k) => `<label class="chk"><input type="radio" name="q${i}" value="${k}" required> ${esc(o)}</label>`).join('')}</fieldset>`).join('')}
    <button class="btn">${t('quiz_submit')}</button></form>`);
}

async function viewCard(code) {
  const w = await api('/workers/' + encodeURIComponent(code));
  app(`<div class="idcard"><div class="hd"><span>KAAM-SETU</span><span>${esc(w.code)}</span></div>
    <div class="bd"><div><h2 style="margin:0">${esc(w.name)}</h2><div>${EMOJI[w.trade] || ''} ${esc(tradeName(w.trade))}</div><div class="small">${esc(w.city)} · ${w.experience_years} ${t('yrs')}</div>
      <div style="margin-top:6px">${w.id_verified ? `<span class="chip g">✔ ${t('verified')}</span>` : ''}<span class="chip">${t('trust')} ${w.trust.score}</span></div></div>
      <img class="qr" style="width:120px;height:120px" src="/api/workers/${esc(w.code)}/qr.svg" alt="QR"></div>
    <div class="ft">${t('scan')}</div></div>
    <p class="center noprint" style="margin-top:18px"><button class="btn" data-act="print">🖨️ ${t('print')}</button> <a class="btn ghost" href="#/w/${esc(w.code)}">${t('back')}</a></p>`);
}

async function viewCompare() {
  if (!S.compare.length) { app(`<p>${t('compare_pick')}</p><a class="btn" href="#/search">${t('find')}</a>`); return; }
  const ws = await Promise.all(S.compare.map(c => api('/workers/' + c)));
  const row = (lbl, f) => `<tr><th>${lbl}</th>${ws.map(w => `<td>${f(w)}</td>`).join('')}</tr>`;
  app(`<h1>${t('compare')}</h1><div class="tblwrap"><table class="cmp">
    ${row('', w => `<a href="#/w/${esc(w.code)}"><b>${esc(w.name)}</b></a>`)}${row(t('trade'), w => esc(tradeName(w.trade)))}${row(t('city'), w => esc(w.city))}
    ${row(t('exp'), w => w.experience_years)}${row(t('trust'), w => `<b>${w.trust.score}</b> (${esc(sv(w.trust.badge))})`)}${row(t('sort_rating'), w => w.trust.avg_rating ? '★ ' + w.trust.avg_rating + ' (' + w.trust.reviews + ')' : '—')}
    ${row(t('verified'), w => w.id_verified ? '✔' : '—')}${row(t('skill_checked'), w => w.skill_checked ? '🎓' : '—')}${row(t('portfolio'), w => w.projects.length + ' (' + w.projects.filter(p => p.verified).length + ' ✔)')}
    ${row(t('history'), w => w.completed_jobs)}${row(t('skills'), w => w.skills.map(esc).join(', '))}${row('', w => t(w.availability))}</table></div>`);
}

// ---- auth + onboarding
function viewLogin() {
  app(`<h1>${t('login_title')}</h1><form class="card f" data-form="login" style="max-width:460px">
    <div><label>${t('phone')}</label><input name="phone" inputmode="numeric" pattern="\\d{10}" maxlength="10" required autocomplete="tel"></div>
    <div><label>${t('pin_short')}</label><input name="pin" type="password" inputmode="numeric" maxlength="6" required autocomplete="current-password"></div>
    <button class="btn">${t('login')}</button><a href="#/join">${t('no_account')}</a>
    <p class="note small">${t('demo_hint')}</p></form>`);
}
function viewJoin(params) {
  const role = params.get('role') === 'worker' ? 'worker' : params.get('role') === 'customer' ? 'customer' : '';
  if (!role) { app(`<h1>${t('join_title')}</h1><div class="bigbtns"><a class="bigbtn" href="#/join?role=worker"><span class="ic">🛠️</span><span>${t('i_am_worker')}<small>${t('i_am_worker_h')}</small></span></a><a class="bigbtn alt" href="#/join?role=customer"><span class="ic">🏠</span><span>${t('i_need_worker')}<small>${t('i_need_worker_h')}</small></span></a></div>`); return; }
  app(`<h1>${t('join_title')}</h1><div class="steps"><i class="on"></i><i></i><i></i></div>
  <form class="card f" data-form="register" data-role="${role}" style="max-width:500px">
    <div><label>${t('name')}</label><input name="name" required minlength="2" maxlength="60" autocomplete="name"></div>
    <div><label>${t('phone')}</label><input name="phone" inputmode="numeric" pattern="\\d{10}" maxlength="10" required autocomplete="tel"></div>
    <div><label>${t('pin')}</label><input name="pin" type="password" inputmode="numeric" pattern="\\d{4,6}" maxlength="6" required autocomplete="new-password"></div>
    ${role === 'customer' ? `<div><label>${t('i_am_a')}</label><select name="kind"><option value="customer">${t('k_customer')}</option><option value="contractor">${t('k_contractor')}</option><option value="business">${t('k_business')}</option></select></div><div><label>${t('city')}</label><input name="city" list="cities">${cityList()}</div>` : ''}
    <button class="btn">${t('create')}</button></form>`);
}

let recog = null;
function viewSetup() {
  if (!S.user || S.user.role !== 'worker') return go('#/join?role=worker');
  const d = S.draft, p = S.user.profile || {};
  app(`<h1>${t('speak_title')}</h1><div class="steps"><i class="on"></i><i class="on"></i><i ${d ? 'class="on"' : ''}></i></div>
  <div class="card f" style="max-width:700px">
    <p class="mute" style="margin:0">${t('speak_hint')}</p>
    <div class="row"><button class="mic" data-act="mic" aria-label="Mic">🎙️</button>
      <select id="vlang" aria-label="Speech language" style="width:auto"><option value="hi-IN">हिंदी</option><option value="mr-IN">मराठी</option><option value="en-IN">English</option></select></div>
    <textarea id="said" placeholder="${esc(t('speak_ex'))}"></textarea>
    <button class="btn" data-act="parse">✨ ${t('understand')}</button><div id="parsemsg" class="mute"></div></div>
  <form class="card f" data-form="profile" style="max-width:700px;margin-top:16px">${cityList()}
    <div><label>${t('trade')}</label><select name="trade" required>${tradeOptions(d?.trade || p.trade)}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" required maxlength="40" value="${esc(d?.city || p.city)}"></div>
    <div><label>${t('exp')}</label><input name="experience_years" type="number" inputmode="numeric" min="0" max="60" required value="${esc(d?.experience_years ?? p.experience_years ?? '')}"></div>
    <div><label>${t('skills_csv')}</label><input name="skills" value="${esc((d?.skills || p.skills || []).join(', '))}"><div id="skillhints"></div></div>
    <div><label>${t('work_type')}</label><select name="work_type">${[['daily wage', 'wt_daily'], ['contract', 'wt_contract'], ['monthly', 'wt_monthly'], ['any', 'wt_any']].map(([v, k]) => `<option value="${v}" ${(p.work_type || 'daily wage') === v ? 'selected' : ''}>${t(k)}</option>`).join('')}</select></div>
    <div><label>${t('bio')}</label><textarea name="bio" maxlength="300">${esc(d?.bio || p.bio || '')}</textarea></div>
    <button class="btn">${t('save')}</button></form>`);
  skillHints();
  $('#vlang').value = LANG_BCP[S.lang];
  $('select[name=trade]').addEventListener('change', skillHints);
}
function skillHints() {
  const tr = $('select[name=trade]')?.value, box = $('#skillhints');
  if (!box) return;
  box.innerHTML = tr ? S.meta.trades[tr].skills.map(s => `<button type="button" class="chip" data-act="add-skill" data-v="${esc(s)}">＋ ${esc(s)}</button>`).join('') : '';
}
function toggleMic(btn) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { toast(t('mic_unsupported')); return; }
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
  <form class="card filters" data-form="jobfilter" style="margin-bottom:16px"><div><label>${t('trade')}</label><select name="trade">${tradeOptions(p.trade)}</select></div>
  <div><label>${t('city')}</label><input name="city" list="cities" value="${esc(p.city)}"></div><button class="btn">🔎 ${t('search_btn')}</button></form><div class="grid" id="jl">…</div>`);
  const js = await api('/jobs?' + qs(p));
  $('#jl').innerHTML = js.length ? js.map(j => jobCard(j)).join('') : `<p class="mute">${t('no_jobs')}</p>`;
}
function viewPost() {
  if (!S.user || S.user.role !== 'customer') return go('#/login');
  const pts = [['Paid on completion', 'pt_completion'], ['Paid weekly', 'pt_weekly'], ['Paid daily', 'pt_daily'], ['Advance + balance', 'pt_advance']];
  app(`<h1>${t('post_job')}</h1>${cityList()}<div class="card f" style="max-width:700px"><label>${t('job_say')}</label>
    <textarea id="jobtext" placeholder="${esc(t('job_ph'))}"></textarea><button class="btn alt" data-act="parse-job">✨ ${t('ai_fill')}</button></div>
  <form class="card f" data-form="postjob" style="max-width:700px;margin-top:16px">
    <div><label>${t('title')}</label><input name="title" required maxlength="100"></div>
    <div><label>${t('trade')}</label><select name="trade" required>${tradeOptions('')}</select></div>
    <div><label>${t('city')}</label><input name="city" list="cities" required maxlength="40"></div>
    <div class="grid2"><div><label>${t('budget_day')}</label><input name="budget_per_day" type="number" inputmode="numeric" min="0" max="100000"></div><div><label>${t('duration')}</label><input name="duration_days" type="number" inputmode="numeric" min="0" max="365"></div></div>
    <div><label>${t('desc')}</label><textarea name="description" maxlength="800"></textarea></div>
    <div><label>${t('payment_terms')}</label><select name="payment_terms">${pts.map(([v, k]) => `<option value="${v}">${t(k)}</option>`).join('')}</select></div>
    <label class="chk"><input type="checkbox" name="safety_gear" checked> 🦺 ${t('safety_gear')}</label>
    <button class="btn">${t('post_job')}</button></form>`);
}
async function viewJob(id) {
  const j = await api('/jobs/' + id);
  const own = S.user && S.user.id === j.owner_id;
  let body = '';
  if (own) {
    body += `<h2>${t('applicants')} (${(j.applications || []).length})</h2><div class="grid">${(j.applications || []).map(a => `<div class="card"><div class="row" style="flex-wrap:nowrap"><div class="avatar">${esc(initials(a.worker.name))}</div><div><a href="#/w/${esc(a.worker.code)}"><b>${esc(a.worker.name)}</b></a><div class="small mute">${esc(a.worker.city)} · ${a.worker.experience_years} ${t('yrs')} · ${t('trust')} ${a.worker.trust.score}</div></div></div>
      <div style="margin:8px 0">${matchChip(a.match)}</div>${a.note ? `<p>“${esc(a.note)}”</p>` : ''}<div class="mute">📞 <a href="tel:${esc(a.worker.phone)}">${esc(a.worker.phone)}</a></div>
      <div class="row" style="margin-top:8px"><span class="chip b">${esc(sv(a.status))}</span>
      ${['applied', 'shortlisted'].includes(a.status) ? `<button class="btn sm alt" data-act="app" data-id="${esc(a.id)}" data-v="shortlisted">${t('shortlist')}</button><button class="btn sm good" data-act="app" data-id="${esc(a.id)}" data-v="hired">${t('hire')}</button><button class="btn sm bad" data-act="app" data-id="${esc(a.id)}" data-v="rejected">${t('reject')}</button>` : ''}
      ${a.status === 'hired' ? `<form class="row" data-form="complete" data-id="${esc(a.id)}" style="width:100%"><select name="rating" aria-label="★" style="width:90px">${[5, 4, 3, 2, 1].map(n => `<option>${n}</option>`).join('')}</select><input name="comment" placeholder="${esc(t('feedback_ph'))}" maxlength="300" style="flex:1;min-width:140px;width:auto"><button class="btn sm good">${t('complete')}</button></form>` : ''}</div></div>`).join('') || `<p class="mute">${t('no_applicants')}</p>`}</div>
      <h2>✨ ${t('suggested')}</h2><div class="grid">${(j.suggested || []).map(s => workerCard(s.worker, `<div class="small">${matchChip(s.match)}</div>`)).join('') || `<p class="mute">${t('none_found')}</p>`}</div>`;
  } else if (S.user?.role === 'worker') {
    body += `<div class="card" style="margin-top:14px"><h3>${t('your_match')}</h3><p>${matchChip(j.match)}</p>${j.my_application ? `<span class="chip b">${t('applied_st')}: ${esc(sv(j.my_application.status))}</span>`
      : j.status === 'open' ? `<form class="f" data-form="apply" data-id="${esc(j.id)}"><input name="note" maxlength="200" placeholder="${esc(t('note_ph'))}"><button class="btn">${t('apply')}</button></form>` : ''}
      <details style="margin-top:12px"><summary>⚠️ ${t('report_job')}</summary>
        <form class="f" data-form="report" data-id="${esc(j.id)}" style="margin-top:8px"><select name="reason">${['unsafe', 'unpaid', 'low_wage', 'fake', 'harassment'].map(r => `<option value="${r}">${t('r_' + r)}</option>`).join('')}</select><button class="btn sm bad">${t('send_report')}</button></form></details></div>`;
  } else if (!S.user) body += `<p><a class="btn" href="#/login">${t('login')}</a></p>`;
  app(`<a href="#/jobs">← ${t('jobs')}</a><div class="card" style="margin-top:10px"><h1>${EMOJI[j.trade] || ''} ${esc(j.title)}</h1>
    <div class="mute">${esc(j.owner_name)} (${esc(sv(j.owner_kind))}) · ${esc(j.city)} · ${t('days_n', j.duration_days || '?')}</div>
    <p><b style="font-size:1.5rem">${j.budget_per_day ? '₹' + j.budget_per_day + t('per_day') : t('budget_discuss')}</b></p><div>${wageChip(j.wage_check)} ${j.reports >= 3 ? `<span class="chip r">🚩 ${t('reported_flag')}</span>` : ''}<span class="chip">💰 ${esc(sv(j.payment_terms))}</span> ${j.safety_gear ? `<span class="chip g">🦺 ${t('safety_gear')}</span>` : `<span class="chip o">${t('no_safety')}</span>`}</div>
    <p>${esc(j.description)}</p></div>${body}`);
}

// ---- dashboard
async function viewDash() {
  if (!S.user) return go('#/login');
  const d = await api('/dashboard');
  S.unread = d.unread; renderTop();
  const notes = `<div class="card"><div class="row" style="justify-content:space-between"><h3>🔔 ${t('notifications')}</h3><button class="btn sm ghost" data-act="read-notes">${t('mark_read')}</button></div>
    ${d.notifications.map(n => `<div style="padding:8px 0;border-bottom:1px solid var(--line);${n.read ? 'opacity:.6' : ''}"><a href="${esc(n.link || '#/dash')}">${esc(sv(n.text))}</a> <span class="small mute">${fmtDate(n.created)}</span></div>`).join('') || `<p class="mute">${t('nothing_yet')}</p>`}</div>`;
  if (d.user.role === 'worker') {
    const w = d.profile;
    const nxt = !w.id_verified ? 'ns_verify' : !w.skill_checked ? 'ns_quiz' : w.projects_count < 3 ? 'ns_project' : 'ns_confirm';
    app(`<h1>${t('hello', esc(d.user.name))} 🙏</h1>
    ${!w.trade ? `<div class="note">${t('finish_profile')} <a class="btn sm" href="#/setup">${t('speak_title')}</a></div>` : ''}
    <div class="grid2" style="margin-top:14px"><div class="card"><div class="row">${ring(w.trust.score)}<div><h3>${t('trust')}</h3><div class="mute">${esc(sv(w.trust.badge))}</div>
      <a href="#/w/${esc(w.code)}">${t('view_public')}</a></div></div>
      <div class="mute" style="margin-top:10px">${t('next_step')}: <b>${t(nxt)}</b></div></div>${notes}</div>
    <h2>✨ ${t('recommended')}</h2><div class="grid">${d.recommended.map(r => jobCard(r.job, `<div>${matchChip(r.match)}</div>`)).join('') || `<p class="mute">${t('no_rec')}</p>`}</div>
    <h2>${t('my_apps')}</h2><div class="grid">${d.applications.map(a => jobCard(a.job, `<span class="chip b">${esc(sv(a.status))}</span>`)).join('') || `<p class="mute">${t('none_yet')}</p>`}</div>`);
  } else {
    app(`<h1>${t('hello', esc(d.user.name))} 🙏</h1><div class="row"><a class="btn" href="#/post">＋ ${t('post_job')}</a><a class="btn alt" href="#/search">${t('find')}</a></div>
    <div class="grid2" style="margin-top:14px"><div><h2 style="margin-top:0">${t('my_jobs')}</h2><div class="grid">${d.jobs.map(j => jobCard(j, `<span class="chip">${t('applicants_n', j.applicants)}</span>`)).join('') || `<p class="mute">${t('no_jobs_posted')}</p>`}</div></div>${notes}</div>`);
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
    else app(`<h1>${t('not_found')}</h1><a class="btn" href="#/">${t('home')}</a>`);
  } catch (e) { app(`<div class="err">${esc(e.message)}</div><p><a class="btn" href="#/">${t('home')}</a></p>`); }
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
  if (file.size > 8 * 1024 * 1024) throw new Error(t('video_big'));
  const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error('Could not read video')); r.readAsDataURL(file); });
  return (await api('/upload', 'POST', { data })).url;
}
async function afterAuth(res) {
  S.token = res.token; S.user = res.user; localStorage.setItem('ks_token', res.token);
  if (res.user.lang) { S.lang = res.user.lang; localStorage.setItem('ks_lang', S.lang); document.documentElement.lang = S.lang; }
  await loadMe();
}
async function loadMe() {
  if (!S.token) return;
  try { S.user = await api('/me'); const d = await api('/dashboard'); S.unread = d.unread; } catch { S.token = ''; S.user = null; localStorage.removeItem('ks_token'); }
}

const FORMS = {
  async login(f, d) { await afterAuth(await api('/auth/login', 'POST', d)); go(S.user.role === 'worker' && !S.user.profile?.trade ? '#/setup' : '#/dash'); },
  async register(f, d) { d.role = f.dataset.role; d.lang = S.lang; await afterAuth(await api('/auth/register', 'POST', d)); go(d.role === 'worker' ? '#/setup' : '#/dash'); },
  search(f, d) { go('#/search?' + qs(d)); },
  jobfilter(f, d) { go('#/jobs?' + qs(d)); },
  async profile(f, d) {
    d.skills = d.skills.split(',').map(s => s.trim()).filter(Boolean);
    await api('/profile', 'POST', d); await loadMe(); S.draft = null; toast(t('profile_saved') + ' ✔'); go('#/w/' + S.user.code);
  },
  async project(f, d) {
    const btn = f.querySelector('button.btn:last-of-type'); btn.disabled = true;
    try {
      const before = await upload(f.before_f.files[0]); const after = await upload(f.after_f.files[0]); const video = await uploadVideo(f.video_f.files[0]);
      await api('/projects', 'POST', { title: d.title, description: d.description, before, after, video, tags: S.captionTags || [] });
      S.captionTags = []; toast(t('project_added') + ' ✔'); route();
    } finally { btn.disabled = false; }
  },
  async quiz(f) {
    const answers = [...f.querySelectorAll('fieldset')].map((_, i) => Number(f.querySelector(`input[name=q${i}]:checked`)?.value));
    const r = await api('/quiz', 'POST', { answers }); await loadMe();
    app(`<div class="card center"><div style="font-size:3.5rem">${r.passed ? '🎉' : '📘'}</div><h1>${r.score}/${r.total}</h1>
      <p>${r.passed ? t('quiz_pass') : t('quiz_fail')}</p><a class="btn" href="#/w/${esc(S.user.code)}">${t('back')}</a></div>`);
  },
  async report(f, d) { await api(`/jobs/${f.dataset.id}/report`, 'POST', d); toast(t('report_sent')); route(); },
  async verify(f, d) { await api('/verify', 'POST', d); toast(t('verified_ok') + ' ✔'); await loadMe(); route(); },
  async enquire(f, d) { await api(`/workers/${f.dataset.id}/enquire`, 'POST', d); toast(t('enquiry_sent') + ' ✔'); f.reset(); },
  async postjob(f, d) { d.safety_gear = f.safety_gear.checked; d.skills = S.jobSkills || []; const j = await api('/jobs', 'POST', d); S.jobSkills = []; toast(t('posted') + ' ✔'); go('#/job/' + j.id); },
  async apply(f, d) { await api(`/jobs/${f.dataset.id}/apply`, 'POST', d); toast(t('applied_ok') + ' ✔'); route(); },
  async complete(f, d) { await api(`/applications/${f.dataset.id}/complete`, 'POST', d); toast(t('rated') + ' ✔'); route(); },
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
  print() { window.print(); },
  nearme(b) {
    if (!navigator.geolocation) return toast(t('location_na'));
    b.disabled = true; toast(t('finding_loc'));
    navigator.geolocation.getCurrentPosition(pos => {
      const f = b.closest('form'); f.lat.value = pos.coords.latitude.toFixed(4); f.lng.value = pos.coords.longitude.toFixed(4);
      f.city.value = ''; f.sort.value = 'distance'; f.requestSubmit();
    }, () => { b.disabled = false; toast(t('loc_denied')); }, { timeout: 10000 });
  },
  'cmp-clear'() { S.compare = []; compareBar(); route(); },
  'show-contact'() { const b = $('#contactbox'); b.hidden = !b.hidden; },
  'show-verify'() { const b = $('#verifybox'); b.hidden = !b.hidden; },
  'add-skill'(b) { const i = $('input[name=skills]'); const cur = i.value.split(',').map(s => s.trim()).filter(Boolean); if (!cur.includes(b.dataset.v)) cur.push(b.dataset.v); i.value = cur.join(', '); },
  async parse(b) {
    const text = $('#said').value.trim(); if (!text) return toast(t('speak_first'));
    b.disabled = true;
    try {
      const d = await api('/ai/parse-profile', 'POST', { text }); S.draft = d;
      if (d.trade) $('select[name=trade]').value = d.trade;
      if (d.city) $('input[name=city]').value = d.city;
      if (d.experience_years != null) $('input[name=experience_years]').value = d.experience_years;
      $('input[name=skills]').value = d.skills.join(', '); $('textarea[name=bio]').value = d.bio; skillHints();
      $('#parsemsg').textContent = d.missing.length ? t('parse_missing', d.missing.map(k => ({ trade: t('trade'), city: t('city'), experience_years: t('exp') }[k])).join(', ')) : t('parse_done');
    } finally { b.disabled = false; }
  },
  async 'parse-job'(b) {
    const text = $('#jobtext').value.trim(); if (!text) return toast(t('desc_first'));
    b.disabled = true;
    try {
      const d = await api('/ai/parse-job', 'POST', { text }); const f = $('form[data-form=postjob]');
      if (d.trade) f.trade.value = d.trade; if (d.city) f.city.value = d.city; if (d.budget_per_day) f.budget_per_day.value = d.budget_per_day;
      if (d.duration_days) f.duration_days.value = d.duration_days; f.title.value = d.title; f.description.value = d.description; S.jobSkills = d.skills;
      toast(t('form_filled'));
    } finally { b.disabled = false; }
  },
  async 'ai-caption'() {
    const f = $('form[data-form=project]'); const w = S.user.profile;
    const r = await api('/ai/caption', 'POST', { trade: w?.trade, title: f.title.value, notes: f.description.value });
    f.description.value = r.description; S.captionTags = r.tags; toast(t('ai_done'));
  },
  async 'del-project'(b) { if (!confirm(t('confirm_del'))) return; await api('/projects/' + b.dataset.id, 'DELETE'); route(); },
  async 'confirm-project'(b) { await api(`/projects/${b.dataset.id}/verify`, 'POST', {}); toast(t('thanks_confirm') + ' ✔'); route(); },
  async 'toggle-avail'() { const w = S.user.profile; await api('/profile', 'POST', { availability: w.availability === 'available' ? 'busy' : 'available' }); await loadMe(); route(); },
  async app(b) { await api(`/applications/${b.dataset.id}/status`, 'POST', { status: b.dataset.v }); route(); },
  async 'read-notes'() { await api('/notifications/read', 'POST', {}); S.unread = 0; route(); },
  async share(b) {
    const url = `${location.origin}/#/w/${b.dataset.id}`;
    try { if (navigator.share) await navigator.share({ title: 'KAAM-SETU', url }); else { await navigator.clipboard.writeText(url); toast(t('link_copied') + ' ✔'); } } catch { /* cancelled */ }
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
    if (el.checked) { if (S.compare.length >= 3) { el.checked = false; return toast(t('compare_max')); } S.compare.push(el.dataset.id); }
    else S.compare = S.compare.filter(c => c !== el.dataset.id);
    compareBar();
  }
});
window.addEventListener('hashchange', route);

(async () => {
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  const ql = new URLSearchParams(location.search).get('lang');
  if (ql && I18N[ql]) { S.lang = ql; localStorage.setItem('ks_lang', ql); }
  document.documentElement.lang = S.lang;
  try { S.meta = await api('/meta'); } catch { $('#app').innerHTML = `<div class="err">${t('no_server')} ${t('offline_hint')}</div>`; return; }
  await loadMe(); route();
})();
})();
