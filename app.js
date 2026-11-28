'use strict';
// PickUpUM website. Talks to the same Node API as the phone apps (same origin, /api).
const API = location.protocol === 'file:' ? 'http://localhost:3000/api' : '/api';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = { get: k => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch {} }, del: k => { try { localStorage.removeItem(k); } catch {} } };
const FACT = [['shooting', 'Shooting'], ['handles', 'Handles'], ['passing', 'Passing'], ['iq', 'Basketball IQ'], ['chemistry', 'Team chemistry']];
const LV = { 1: ['Quiet', 'ok'], 2: ['Moderate', 'mid'], 3: ['Packed', 'hot'] };
const IC = {
  home: '<path d="M3 11l9-8 9 8v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  games: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3v18M5.6 5.6c3 3 3 9.8 0 12.8M18.4 5.6c-3 3-3 9.8 0 12.8"/>',
  host: '<path d="M12 5v14M5 12h14"/>',
  explore: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.6-6 8-6s8 2 8 6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  chats: '<path d="M4 5h16v11H9l-5 4z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
};
const ic = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${IC[n]}</svg>`;
const TABS = [['home', 'Home'], ['games', 'Games'], ['chats', 'Chats'], ['explore', 'Explore'], ['profile', 'Profile']];
const S = { token: ls.get('token') || '', email: ls.get('email') || '', name: ls.get('name') || '', meta: null, tab: 'home', fmt: 'All', best: true,
  games: [], courts: [], notes: [], seen: null, lastRead: +ls.get('lastRead') || 0, step: 'email', devCode: '', pendingEmail: '',
  detail: null, chatOnly: false, hosting: false, teams: null, rating: null, prefill: null, explore: 'courts', board: 'rating', boardFac: '', profile: null, intro: true };
const P = { open: false, q: '', i: 0, items: [] };
let toastTimer, pollDetail, lastClick = null;

const sf = f => String(f).split(' ')[0];
const gname = g => g.title || `${g.format} at ${sf(g.facility)}`;
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const fmtTime = iso => new Date(iso).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const heightLabel = n => `${Math.floor(n / 12)}'${n % 12}"`;
const toLocalInput = d => { const p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
const opts = (list, sel) => list.map(o => `<option${o === sel ? ' selected' : ''}>${esc(o)}</option>`).join('');
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'toast show' + (bad ? ' bad' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, 3500); }
function rel(g) {
  const t = new Date(g.startsAt), m = Math.round((t - Date.now()) / 6e4);
  if (g.started || m <= 0) return 'Underway';
  if (m < 60) return `In ${m} min`;
  if (m < 360) return `In ${Math.round(m / 60)} hr`;
  const d0 = new Date(); d0.setHours(0, 0, 0, 0); const days = Math.round((new Date(t).setHours(0, 0, 0, 0) - d0) / 864e5);
  const tm = t.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  return days === 0 ? `Today ${tm}` : days === 1 ? `Tomorrow ${tm}` : `${t.toLocaleDateString([], { weekday: 'short' })} ${tm}`;
}
const dots = g => `<span class="dots" role="img" aria-label="${g.players.length} of ${g.capacity} players">${Array.from({ length: g.capacity }, (_, i) => `<i class="${i < g.players.length ? 'on' : ''}"></i>`).join('')}</span>`;
function confetti() {
  if (reduced()) return;
  const x = lastClick ? lastClick[0] : innerWidth / 2, y = lastClick ? lastClick[1] : innerHeight / 2, cols = ['#ffcb05', '#7fb2ff', '#eaf1fb', '#cc9e00'];
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('i'); s.className = 'cf'; s.style.cssText = `left:${x}px;top:${y}px;background:${cols[i % 4]}`; document.body.appendChild(s);
    const a = Math.random() * Math.PI * 2, v = 70 + Math.random() * 150;
    s.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * v}px,${Math.sin(a) * v + 130}px) rotate(${Math.random() * 540}deg)`, opacity: 0 }], { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => s.remove();
  }
}

async function api(path, body) {
  const o = { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json' } };
  if (S.token) o.headers.Authorization = 'Bearer ' + S.token;
  if (body) o.body = JSON.stringify(body);
  let r; try { r = await fetch(API + path, o); } catch { throw new Error("Can't reach the server. Make sure it's running (node server.js) and try again."); }
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && S.token && !path.startsWith('/auth')) { signOut(); throw new Error('You were signed out. Sign in again to keep going.'); }
  if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
  return d;
}
function signOut() {
  S.token = ''; S.email = ''; S.name = ''; S.detail = null; S.rating = null; S.step = 'email'; S.seen = null; S.notes = []; S.profile = null; S.homeLoaded = false; S.intro = true; S.tab = 'home'; S.hosting = false; S.chatOnly = false;
  ['token', 'email', 'name'].forEach(ls.del); clearInterval(pollDetail); renderModal(); renderRating(); closePal(); render();
}

/* ---------- Sign in ---------- */
const wordmark = '<div class="logo"><span>PickUp</span><span class="um">UM</span></div>';
function renderLogin() {
  $('#app').innerHTML = `<header class="top"><span></span>${wordmark}</header><div class="login">
  <h1>Find your run.</h1><p class="lede">Pickup basketball at Michigan's rec buildings. Sign in with your umich email and we'll find you a game.</p>
  ${S.step === 'email'
    ? `<form data-form="sendcode" class="stack"><label>Your umich email<input name="email" type="email" required autocomplete="email" placeholder="uniqname@umich.edu" value="${esc(S.pendingEmail)}"></label><button class="btn primary">Send my code</button></form>`
    : `<form data-form="verify" class="stack"><p class="muted">We sent a 6-digit code to ${esc(S.pendingEmail)}.</p>
       ${S.devCode ? `<p class="notice">Email isn't hooked up yet, so your code is right here: <b>${esc(S.devCode)}</b></p>` : ''}
       <label>Code<input name="code" inputmode="numeric" maxlength="6" required autocomplete="one-time-code" value="${esc(S.devCode)}"></label>
       <label>What should we call you? <span>(first time only)</span><input name="name" autocomplete="name"></label>
       <button class="btn primary">Let me in</button><button type="button" class="btn ghost" data-act="backemail">Use a different email</button></form>`}
  <p class="err" id="loginErr"></p></div>`;
}

/* ---------- Shell ---------- */
function render() { if (!S.token) return renderLogin(); shell(); }
function shell() {
  $('#app').innerHTML = `<header class="top">
    <div class="tools"><button class="ibtn ${S.tab === 'alerts' ? 'on' : ''}" id="bell" data-act="tab" data-v="alerts" aria-label="Alerts">${ic('bell')}<b class="cnt" id="cnt"></b></button>
    <button class="ibtn" data-act="pal" aria-label="Search and shortcuts (Ctrl or Cmd + K)">${ic('search')}</button></div>${wordmark}</header>
  <main id="main"></main>
  <nav class="tabs" aria-label="Main">${TABS.map(([k, l]) => `<button data-act="tab" data-v="${k}" class="${k === 'host' ? 'host ' : ''}${S.tab === k ? 'on' : ''}" aria-label="${l}">${ic(k)}${k === 'host' ? '' : l}</button>`).join('')}</nav>`;
  updateBadge(); renderMain();
}
function updateBadge() { const u = S.notes.filter(n => n.id > S.lastRead).length, c = $('#cnt'); if (c) { c.textContent = u || ''; c.style.display = u ? '' : 'none'; } }
function markRead() { if (S.notes[0]) { S.lastRead = S.notes[0].id; ls.set('lastRead', S.lastRead); } updateBadge(); }
const skel = (n = 3) => Array.from({ length: n }, () => '<div class="sk"></div>').join('');
function setMain(html) { const m = $('#main'); if (!m) return; m.dataset.tab = S.tab; m.innerHTML = html; }

async function renderMain(quiet) {
  const m = $('#main'), tab = S.tab; if (!m) return;
  m.dataset.tab = tab;
  try {
    if (tab === 'home') {
      if (quiet && composerDirty()) return;
      if (!quiet && !S.homeLoaded) m.innerHTML = skel();
      await homeData(); S.homeLoaded = true;
      if (S.tab === tab && !(quiet && composerDirty())) { setMain(homeView()); updateQuick(); S.intro = false; }
    } else if (tab === 'games') {
      if (!quiet) m.innerHTML = skel(); S.games = await api('/games'); if (S.tab === tab) setMain(gamesView());
    } else if (tab === 'chats') {
      if (!quiet) m.innerHTML = skel(); S.games = await api('/games'); if (S.tab === tab) setMain(chatsView());
    } else if (tab === 'explore') { setMain(exploreShell()); await exploreBody(); }
    else if (tab === 'alerts') { markRead(); setMain(alertsView()); }
    else if (tab === 'profile') { if (!quiet) m.innerHTML = skel(2); S.profile = await api('/profile'); if (S.tab === tab) { setMain(profileView()); animateOvr(); } }
  } catch (e) { if (S.tab === tab && $('#main')) $('#main').innerHTML = `<div class="empty"><b>That didn't load.</b>${esc(e.message)}<br><button class="btn" data-act="retry">Try again</button></div>`; }
}
async function homeData() {
  const [g, c, p] = await Promise.all([api('/games'), api('/courts').catch(() => S.courts), api('/profile').catch(() => S.profile)]);
  S.games = g; S.courts = c; S.profile = p || S.profile;
}
const composerDirty = () => { const q = $('#quickText'); return !!q && (q.value.trim() !== '' || document.activeElement === q); };

/* ---------- Quick run: say it like you'd text it ---------- */
function parseRun(t) {
  const s = t.toLowerCase(), M = S.meta, found = {}, out = { found };
  const fm = /\b([135])\s*(?:v|vs|on)\s*([135])\b/.exec(s), fmt = fm && `${fm[1]}v${fm[2]}`;
  if (fmt && M.formats.includes(fmt)) { out.format = fmt; found.format = 1; } else out.format = M.formats.includes('5v5') ? '5v5' : M.formats[0];
  const F = M.facilities, home = S.profile?.homeFacility;
  if (/hadley|ccrb|central/.test(s)) { out.facility = F[0]; found.facility = 1; } else if (/ncrb|north/.test(s)) { out.facility = F[1]; found.facility = 1; }
  else if (/imsb|intramural/.test(s)) { out.facility = F[2]; found.facility = 1; } else out.facility = home || F[0];
  const sk = M.skills.find(k => s.includes(k.toLowerCase().slice(0, 4)));
  if (sk) { out.skill = sk; found.skill = 1; } else out.skill = M.skills.includes('Casual') ? 'Casual' : M.skills[0];
  const now = new Date(), d = new Date(now); d.setSeconds(0, 0); let dayShift = 0, weekday = false;
  if (/tomorrow|tmrw|tmr\b/.test(s)) { dayShift = 1; found.day = 1; }
  else if (/today|tonight|tonite/.test(s)) found.day = 1;
  else { const mm = /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/.exec(s); if (mm) { dayShift = (['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(mm[1].slice(0, 3)) - now.getDay() + 7) % 7; found.day = 1; weekday = true; } }
  d.setDate(d.getDate() + dayShift);
  let h = null, mn = 0;
  const tm = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)\b/.exec(s) || /\bat\s+(\d{1,2})(?::(\d{2}))?\b/.exec(s);
  if (tm) { h = +tm[1]; mn = +(tm[2] || 0); const ap = tm[3]; if (h <= 12 && h >= 1) { if (ap) { const pm = ap[0] === 'p'; h = h % 12 + (pm ? 12 : 0); } else if (h < 12) h += 12; } else h = null; }
  else if (/noon/.test(s)) h = 12;
  if (h === null && /tonight|tonite/.test(s)) { h = 19; mn = 0; }
  if (h !== null) { found.time = 1; d.setHours(h, mn, 0, 0); }
  else if (found.day) d.setHours(18, 0, 0, 0);
  else { d.setTime(now.getTime() + 2 * 36e5); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); }
  if (d.getTime() < now.getTime() + 5 * 6e4) d.setDate(d.getDate() + (weekday ? 7 : 1));
  out.start = d; return out;
}
function updateQuick() {
  const q = $('#quickText'), box = $('#qprev'); if (!q || !box) return;
  if (!q.value.trim()) { box.innerHTML = ''; return; }
  const r = parseRun(q.value), f = r.found, g = (on, t, m) => `<span class="chip${on ? (m ? ' m' : '') : ' guess'}">${esc(t)}</span>`;
  box.innerHTML = g(f.format, r.format, 1) + g(f.facility, sf(r.facility), 1) + g(f.skill, r.skill, 1) + g(f.day || f.time, rel({ startsAt: r.start }), 1);
}

/* ---------- Home ---------- */
function myRuns() { return S.games.filter(g => ['host', 'joined', 'waitlisted'].includes(g.status) && !g.cancelled); }
const EXP_LEVEL = { 'Beginner': 0, 'Casual': 0, 'High School': 1, 'College Club / Intramural': 1, 'Competitive': 2 };
function wantedLevel() { const p = S.profile; if (!p) return null; let l = EXP_LEVEL[p.experience]; if (l == null) return null; const o = p.rating?.overall; if (o != null && p.rating.count >= 3) l = o >= 75 ? Math.max(l, 2) : o >= 55 ? Math.max(l, 1) : l; return l; }
function matchScore(g) {
  const p = S.profile || {}, left = g.capacity - g.players.length; let sc = 0;
  if (p.homeFacility && g.facility === p.homeFacility) sc += 4; else if (p.notifyAll) sc += 1; else sc -= 2;
  const w = wantedLevel(); if (w != null) { const d = Math.abs(S.meta.skills.indexOf(g.skill) - w); sc += d === 0 ? 3 : d === 1 ? 1 : -1; }
  if (g.minRating > 1 || g.maxRating < 100) sc += 1;
  if (left <= 3) sc += 1;
  return sc;
}
function bestMatch() { return S.games.filter(g => g.status === 'none' && g.fits && !g.cancelled && g.capacity > g.players.length && !g.started).sort((a, b) => matchScore(b) - matchScore(a) || new Date(a.startsAt) - new Date(b.startsAt))[0]; }
function reasons(g) {
  const r = [], left = g.capacity - g.players.length;
  if (S.profile?.homeFacility && g.facility === S.profile.homeFacility) r.push('At your gym');
  if (left === 1) r.push('Needs just 1 more'); else if (left <= 3) r.push(`${left} spots left`);
  const w = wantedLevel(); if (w != null && S.meta.skills.indexOf(g.skill) === w) r.push(`Fits your ${S.profile.experience.toLowerCase()} level`); else r.push(g.minRating > 1 || g.maxRating < 100 ? 'In your range' : 'Open to everyone');
  return r.slice(0, 3);
}
function coach() {
  const p = S.profile; if (!p) return null; const r = p.rating, rd = x => Math.round(x * 10) / 10;
  if (!r.count) return ['No rating yet.', 'Play one run, then ask your teammates to rate you. It takes them ten seconds.'];
  if (p.reliability.pct != null && p.reliability.pct < 80) return ['Show up and check in.', `You're at ${p.reliability.pct}% reliable. Checking in every game moves that number fastest, and people notice.`];
  const arr = FACT.map(([k, l]) => [l, r[k]]).sort((a, b) => a[1] - b[1]), lo = arr[0], hi = arr[arr.length - 1];
  return [`${hi[0]} is carrying you.`, `${lo[0]} is the lowest of your five at ${rd(lo[1])}/10. A few reps there is the quickest way to move your OVR.`];
}
function heroCard(g) {
  return `<section class="hero"><div class="kicker">Best match for you</div><div class="big${gname(g).length > 16 ? ' long' : ''}">${esc(gname(g))}</div>
  <dl class="facts">
    <div><dt>Location</dt><dd>${esc(g.facility)}</dd></div>
    <div><dt>Court</dt><dd>${g.place ? esc(g.place) : 'Not set by the host'}</dd></div>
    <div><dt>Time</dt><dd>${esc(fmtTime(g.startsAt))}${/^(In |Underway)/.test(rel(g)) ? ` (${esc(lc(rel(g)))})` : ''}</dd></div>
    <div><dt>Format</dt><dd>${esc(g.format)}, ${esc(g.skill)}</dd></div>
    <div><dt>Rating range</dt><dd>${g.minRating > 1 || g.maxRating < 100 ? `${g.minRating} to ${g.maxRating}` : 'Open to everyone'}</dd></div>
    ${g.notes ? `<div><dt>Notes</dt><dd>${esc(g.notes)}</dd></div>` : ''}</dl><div class="row" style="margin-top:12px">${reasons(g).map(x => `<span class="chip m">${esc(x)}</span>`).join('')}</div>
  <div style="margin-top:4px">${dots(g)} <span class="muted small">&nbsp;${g.players.length} of ${g.capacity} in</span></div>
  <div class="actions"><button class="btn primary" data-act="quickjoin" data-id="${g.id}">Join this run</button><button class="btn" data-act="open" data-id="${g.id}">Details</button></div></section>`;
}
function homeView() {
  const first = (S.profile?.name || S.name || '').split(' ')[0], h = new Date().getHours();
  const hi = h < 5 ? 'Late night' + (first ? ', ' + first : '') + '?' : h < 12 ? `Morning, ${first || 'hooper'}.` : h < 17 ? `Afternoon, ${first || 'hooper'}.` : h < 21 ? `Evening, ${first || 'hooper'}.` : `Still up, ${first || 'hooper'}?`;
  const mine = myRuns().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)), next = mine.find(g => g.status !== 'waitlisted' && !g.started), best = bestMatch();
  const sub = next ? `You're in for ${gname(next)}, ${lc(rel(next))}.` : best ? "There's a run below that fits you." : "The courts are quiet. Start something and I'll let people at your gym know.";
  const wrapped = S.games.find(g => ['host', 'joined'].includes(g.status) && g.started && g.players.find(p => p.email === S.email)?.checkedIn && !g.cancelled);
  const c = coach();
  return `<div class="home ${S.intro ? 'intro' : ''}"><div class="colA">
    <div><h1 class="hello">${esc(hi)}</h1><p class="hello-sub">${esc(sub)}</p><button class="btn primary hostbtn" data-act="host">Host a run</button></div>
    ${best ? heroCard(best) : `<div class="empty"><b>Nothing open that fits you.</b>Be the one who starts it. Your gym gets a heads-up when you do.<br><button class="btn primary" data-act="tab" data-v="host">Host a game</button></div>`}
  </div><div class="colB">
    ${wrapped ? `<button class="nudge" data-act="open" data-id="${wrapped.id}"><span style="font-size:24px">🏀</span><div><b>How'd ${esc(gname(wrapped))} go?</b><span>Rate the people you just ran with.</span></div></button>` : ''}
    <section class="panel"><h3>Your runs</h3>${mine.length ? `<div class="glist">${mine.map(gameCard).join('')}</div>` : '<p class="muted" style="margin:0">Nothing on your calendar yet. Join one and it shows up here.</p>'}</section>
    <section class="panel"><h3>Right now at the gyms</h3><div class="pulse">${S.courts.map(ct => `<div><b>${esc(sf(ct.facility))}</b><span><i class="${ct.level ? LV[ct.level][1] : ''}"></i>${ct.level ? LV[ct.level][0] : 'No reports'}</span></div>`).join('')}</div></section>
    <section class="panel"><h3>Your rating</h3><div class="rrow"><div class="rnum">${S.profile?.rating?.overall ?? '–'}</div><div><b>${tier(S.profile?.rating?.overall)}</b>${c ? `<p><span class="cn">${esc(c[0])}</span> ${esc(c[1])}</p>` : ''}</div></div></section>
  </div></div>`;
}

/* ---------- Games ---------- */
function gameCard(g) {
  const left = g.capacity - g.players.length, st = { host: "You're hosting", joined: "You're in", waitlisted: 'Waitlisted' }[g.status];
  return `<div class="game" role="button" tabindex="0" data-act="open" data-id="${g.id}"><div class="fmt">${esc(g.format)}</div>
    <div class="meta"><b>${esc(g.title || sf(g.facility) + ' · ' + rel(g))}</b><span>${g.title ? esc(sf(g.facility)) + (g.place ? ' · ' + esc(g.place) : '') + ' · ' + esc(rel(g)) + ' · ' : g.place ? esc(g.place) + ' · ' : ''}${esc(g.skill)}${g.minRating > 1 || g.maxRating < 100 ? ` · rated ${g.minRating}–${g.maxRating}` : ''}${g.waitlistCount ? ` · ${g.waitlistCount} waiting` : ''}</span>
      ${st ? `<div><span class="pill ok">${st}</span></div>` : ''}${!g.fits && g.status === 'none' ? '<div><span class="pill off">Outside your rating</span></div>' : ''}${S.best && g.match >= 3 && g.status === 'none' && g.fits ? '<div><span class="pill top">Top match</span></div>' : ''}</div>
    <div class="side">${dots(g)}<span class="${left ? 'maize' : 'red'}">${left ? left + ' left' : 'Full'}</span></div></div>`;
}
function gamesView() {
  const byTime = (a, b) => new Date(a.startsAt) - new Date(b.startsAt);
  const list = S.games.filter(g => !g.cancelled && (S.fmt === 'All' || g.format === S.fmt)).sort(S.best ? (a, b) => b.match - a.match || byTime(a, b) : byTime);
  return `<div class="pagehead"><h2>Games</h2><p>${list.length ? 'Tap one to see who is in.' : 'Nothing here yet.'}</p></div>
  <div class="seg">${['All', ...S.meta.formats].map(f => `<button data-act="fmt" data-v="${f}" class="${S.fmt === f ? 'on' : ''}">${f}</button>`).join('')}</div>
  <label class="check" style="margin-bottom:14px"><input type="checkbox" data-act="best" ${S.best ? 'checked' : ''}> Put the best matches first (your gym, your rating, open spots)</label>
  <div class="glist">${list.length ? list.map(gameCard).join('') : `<div class="empty"><b>No open games${S.fmt === 'All' ? '' : ' for ' + esc(S.fmt)}.</b>Start one and people at your gym get a heads-up.<br><button class="btn primary" data-act="tab" data-v="host">Host a game</button></div>`}</div>`;
}

/* ---------- Game detail ---------- */
async function openGame(id, chat) { S.detail = await api('/games/' + id); S.chatOnly = !!chat; S.teams = null; renderModal(); clearInterval(pollDetail); pollDetail = setInterval(refreshDetail, 5000); }
async function refreshDetail() {
  if (!S.detail) return;
  try {
    const g = await api('/games/' + S.detail.id); if (!S.detail || S.detail.id !== g.id) return;
    if (JSON.stringify(g) !== JSON.stringify(S.detail)) { if (g.players.length !== S.detail.players.length) S.teams = null; S.detail = g; renderModal(); }
  } catch {}
}
function closeModal() { S.detail = null; S.chatOnly = false; S.teams = null; clearInterval(pollDetail); renderModal(); if (['games', 'home', 'chats'].includes(S.tab)) renderMain(true); }
function renderModal() {
  const m = $('#modal'), g = S.detail; if (!g) { m.className = ''; m.innerHTML = ''; return; }
  if (S.chatOnly && (g.status === 'host' || g.status === 'joined')) return renderChatSheet(m, g);
  const wasOpen = m.className === 'open', input = $('#chatText'), draft = input ? input.value : '', hadFocus = !!input && document.activeElement === input, scroll = $('#modal .sheet')?.scrollTop ?? 0;
  const left = g.capacity - g.players.length, me = g.players.find(p => p.email === S.email), member = g.status === 'host' || g.status === 'joined', canRate = g.started && me && me.checkedIn;
  const actions = [];
  if (g.status === 'none') actions.push(`<button class="btn primary" data-act="game" data-what="join" ${g.fits && !g.cancelled ? '' : 'disabled'}>${left > 0 ? "I'm in" : `Join the waitlist (${g.waitlistCount} waiting)`}</button>`);
  if (g.status === 'joined') actions.push('<button class="btn danger" data-act="game" data-what="leave">Leave this run</button>');
  if (g.status === 'waitlisted') actions.push('<button class="btn danger" data-act="game" data-what="leave">Leave the waitlist</button>');
  if (g.status === 'host') actions.push('<button class="btn danger" data-act="game" data-what="cancel">Cancel this run</button>');
  if (g.canCheckIn) actions.unshift("<button class=\"btn primary\" data-act=\"game\" data-what=\"checkin\">I'm here, check me in</button>");
  actions.push('<button class="btn" data-act="invite">Share invite link</button>');
  if (member) actions.push('<button class="btn" data-act="chatonly">Open chat</button><button class="btn" data-act="cal">Add to calendar</button><button class="btn" data-act="runback">Run it back</button>');
  m.className = 'open';
  m.innerHTML = `<div class="sheet${wasOpen ? '' : ' in'}" role="dialog" aria-modal="true" aria-label="Game details" tabindex="-1"><div class="sheet-head"><span class="pill">${esc(g.skill)}</span><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="gbig${gname(g).length > 16 ? ' long' : ''}">${esc(gname(g))}</div>
  ${g.cancelled ? '<p class="err">This run was cancelled.</p>' : ''}
  <div>${esc(g.facility)}${g.place ? ' · ' + esc(g.place) : ''}</div><div class="muted">${esc(g.format)} · ${esc(fmtTime(g.startsAt))} · ${esc(rel(g))}</div>
  <div style="margin:10px 0">${dots(g)} <b class="maize">&nbsp;${left} of ${g.capacity} spots left</b>${g.waitlistCount ? `<span class="muted"> · ${g.waitlistCount} waiting</span>` : ''}</div>
  ${g.minRating > 1 || g.maxRating < 100 ? `<div class="muted small">For players rated ${g.minRating}–${g.maxRating}</div>` : ''}
  ${!g.fits && g.status === 'none' ? '<p class="err small">This one is outside your rating range.</p>' : ''}
  ${g.notes ? `<p class="muted">“${esc(g.notes)}”</p>` : ''}<div class="muted small">Hosted by ${esc(g.host.name)}</div>
  <div class="actions">${actions.join('')}</div>
  <h4>Who's playing</h4><ul class="plain">${g.players.map(p => `<li class="prow"><div><b>${esc(p.name)}</b>${p.email === g.host.email ? ' <span class="pill">Host</span>' : ''}${p.checkedIn ? ' <span class="pill ok">Here</span>' : ''}<div class="muted small">${p.reliability != null ? p.reliability + '% reliable' : 'New player'}</div></div><div class="ovr">${p.overall ?? 'NR'}</div>
    ${p.email !== S.email ? `<div class="pacts">${canRate && p.checkedIn ? `<button class="mini" data-act="rate" data-email="${esc(p.email)}" data-name="${esc(p.name)}">Rate</button>` : ''}<button class="mini ghost" data-act="report" data-email="${esc(p.email)}" data-name="${esc(p.name)}">Report</button><button class="mini ghost" data-act="block" data-email="${esc(p.email)}" data-name="${esc(p.name)}">Block</button></div>` : ''}</li>`).join('')}</ul>
  ${g.players.length >= 2 ? `<h4>Fair teams</h4><button class="btn" data-act="teams">Split us evenly</button>${S.teams ? `<div class="teams">${[['Team A', S.teams.teamA], ['Team B', S.teams.teamB]].map(([t, a]) => `<div><b>${t}</b>${a.map(p => `<div>${esc(p.name)} <span class="muted">${p.overall ?? 'NR'}</span></div>`).join('')}</div>`).join('')}</div>` : ''}` : ''}
  ${member ? `<h4>Game chat</h4><div class="chat" id="chatBox">${(g.chat || []).map(c => `<div><div class="who">${esc(c.name)}</div>${esc(c.text)}</div>`).join('') || '<span class="muted small">Quiet in here. Say hi, or tell people which court you\'re on.</span>'}</div>
    <form class="chatform" data-form="chat"><input id="chatText" name="text" maxlength="300" placeholder="Message the group" autocomplete="off" aria-label="Message the group"><button class="btn primary">Send</button></form>` : ''}</div>`;
  const ni = $('#chatText'); if (ni) { ni.value = draft; if (hadFocus) { ni.focus(); ni.setSelectionRange(draft.length, draft.length); } }
  const box = $('#chatBox'); if (box) box.scrollTop = box.scrollHeight; const sh = $('#modal .sheet'); if (sh) { sh.scrollTop = scroll; if (!wasOpen) sh.focus({ preventScroll: true }); }
}
function renderRating() {
  const r = S.rating, m = $('#modal2'); if (!r) { if (S.hosting) return renderHost(); m.className = ''; m.innerHTML = ''; return; }
  m.className = 'open';
  m.innerHTML = `<div class="sheet small in" role="dialog" aria-modal="true" aria-label="Rate ${esc(r.name)}"><h3>How did ${esc(r.name)} play?</h3><form data-form="rate" class="stack" style="margin-top:14px">
  ${FACT.map(([k, l]) => `<label class="slider"><span>${l} <b id="v-${k}">5</b>/10</span><input type="range" name="${k}" min="1" max="10" value="5" oninput="document.getElementById('v-${k}').textContent=this.value"></label>`).join('')}
  <p class="muted small">Be honest, it's how everyone gets a fair game. Shooting counts the most, and the result lands on a 1–100 scale.</p>
  <button class="btn primary">Send rating</button><button type="button" class="btn ghost" data-act="closerate">Cancel</button></form></div>`;
}

/* ---------- Host (popup) ---------- */
function renderHost() {
  const m = $('#modal2'), p = S.prefill || {}, d = new Date(Date.now() + 2 * 36e5); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0);
  m.className = 'open';
  m.innerHTML = `<div class="sheet in" role="dialog" aria-modal="true" aria-label="Host a run"><div class="sheet-head"><h3>Host a run</h3><button class="x" data-act="closehost" aria-label="Close">×</button></div>
  <p class="muted small">People at your gym get a heads-up the moment you post.</p>
  <form data-form="host" class="stack">
  <label>Name your run<input name="title" maxlength="60" placeholder="5v5 runs at Hadley" value="${esc(p.title || '')}"></label>
  <label>Gym<select name="facility">${opts(S.meta.facilities, p.facility || S.profile?.homeFacility)}</select></label>
  <label>Court or spot <span>(optional)</span><input name="place" maxlength="60" placeholder="Court 3, or the outdoor courts" value="${esc(p.place || '')}"></label>
  <div class="two"><label>Format<select name="format">${opts(S.meta.formats, p.format || '5v5')}</select></label><label>Skill level<select name="skill">${opts(S.meta.skills, p.skill || 'Casual')}</select></label></div>
  <label>When<input name="start" type="datetime-local" required value="${toLocalInput(p.start || d)}"></label>
  <div class="two"><label>Lowest rating<input name="min" type="number" min="1" max="100" value="${p.min ?? 1}"></label><label>Highest rating<input name="max" type="number" min="1" max="100" value="${p.max ?? 100}"></label></div>
  <p class="muted small" style="margin:-6px 0 0">Unrated players can join any run. Leave it at 1–100 to keep it open to everyone.</p>
  <label>Repeat<select name="weeks"><option value="0">Just this once</option>${[1, 2, 3, 4, 5, 6, 7, 8].map(n => `<option value="${n}">Every week, ${n} more time${n > 1 ? 's' : ''}</option>`).join('')}</select></label>
  <label>Anything people should know? <span>(optional)</span><input name="notes" maxlength="200" placeholder="Bring a dark and a light shirt" value="${esc(p.notes || '')}"></label>
  <button class="btn primary">Post this run</button><button type="button" class="btn ghost" data-act="closehost">Cancel</button></form></div>`;
}

/* ---------- Chats ---------- */
function chatsView() {
  const list = S.games.filter(g => ['host', 'joined'].includes(g.status) && !g.cancelled).sort((a, b) => new Date(b.lastMsg?.at || b.startsAt) - new Date(a.lastMsg?.at || a.startsAt));
  return `<div class="pagehead"><h2>Chats</h2><p>One thread for every run you host or join. Running late? Tell them here.</p></div>` + (list.length
    ? `<div class="glist">${list.map(g => `<div class="game chatrow" role="button" tabindex="0" data-act="openchat" data-id="${g.id}" style="grid-template-columns:1fr auto"><div class="meta"><b>${esc(gname(g))}</b><span>${g.lastMsg ? esc(g.lastMsg.name.split(' ')[0]) + ': ' + esc(g.lastMsg.text) : 'No messages yet. Say hi.'}</span></div><div class="side"><span class="muted">${esc(rel(g))}</span><span class="muted">${g.players.length} in</span></div></div>`).join('')}</div>`
    : `<div class="empty"><b>No chats yet.</b>Join or host a run and its group chat shows up here.<br><button class="btn primary" data-act="tab" data-v="games">Find a run</button></div>`);
}
function renderChatSheet(m, g) {
  const input = $('#chatText'), draft = input ? input.value : '', had = !!input && document.activeElement === input, wasOpen = m.className === 'open' && !!$('#chatBox');
  const msgs = (g.chat || []).map(c => `<div class="msg${c.email === S.email ? ' me' : ''}"><div class="who">${esc(c.email === S.email ? 'You' : c.name)}</div>${esc(c.text)}</div>`).join('') || '<span class="muted small">Quiet in here. Say hi, or tell people which court you\'re on.</span>';
  m.className = 'open';
  m.innerHTML = `<div class="sheet${wasOpen ? '' : ' in'}" role="dialog" aria-modal="true" aria-label="Run chat" tabindex="-1"><div class="sheet-head"><div><h3>${esc(gname(g))}</h3><div class="muted small">${esc(sf(g.facility))}${g.place ? ' · ' + esc(g.place) : ''} · ${esc(rel(g))} · ${g.players.length} in</div></div><button class="x" data-act="close" aria-label="Close">×</button></div>
  <div class="chat tall" id="chatBox">${msgs}</div>
  <div class="qsug" style="margin:10px 0">${[["Running late, save me a spot", 'Running late'], ["I'm here", "I'm here"], ["Can't make it, sorry", "Can't make it"], ["Anyone got a ball?", 'Anyone got a ball?']].map(([t, l]) => `<button type="button" data-act="say" data-t="${esc(t)}">${esc(l)}</button>`).join('')}</div>
  <form class="chatform" data-form="chat"><input id="chatText" name="text" maxlength="300" placeholder="Message the group" autocomplete="off" aria-label="Message the group"><button class="btn primary">Send</button></form>
  <button class="btn ghost" style="margin-top:8px" data-act="details">Run details</button></div>`;
  const ni = $('#chatText'); if (ni) { ni.value = draft; if (had) { ni.focus(); ni.setSelectionRange(draft.length, draft.length); } }
  const box = $('#chatBox'); if (box) box.scrollTop = box.scrollHeight;
  if (!wasOpen && ni) ni.focus({ preventScroll: true });
}

/* ---------- Explore ---------- */
function exploreShell() { return `<div class="pagehead"><h2>Explore</h2><p>See how busy the gyms are, and who's putting up numbers.</p></div><div class="seg">${[['courts', 'Court status'], ['board', 'Leaderboards']].map(([k, l]) => `<button data-act="expl" data-v="${k}" class="${S.explore === k ? 'on' : ''}">${l}</button>`).join('')}</div><div id="exploreBody"><div class="sk"></div></div>`; }
async function exploreBody() {
  if (S.explore === 'courts') {
    const cs = await api('/courts'), b = $('#exploreBody'); if (!b || S.explore !== 'courts') return; S.courts = cs;
    b.innerHTML = `<p class="muted small">Just left a gym? Tell people how it was. Reports fade after 90 minutes.</p>` + cs.map(c => `<div class="court"><b style="font:700 18px var(--display)">${esc(c.facility)}</b>
      <div class="meter ${c.level ? LV[c.level][1] : ''}"><i></i><i></i><i></i></div>
      <div class="${c.level ? '' : 'muted'}">${c.level ? `${LV[c.level][0]}, reported ${c.minutesAgo} min ago` : 'No one has reported yet. Be the first.'}</div>
      <div class="row" style="margin-top:10px">${[1, 2, 3].map(l => `<button class="mini" data-act="court" data-f="${esc(c.facility)}" data-l="${l}">${LV[l][0]}</button>`).join('')}</div></div>`).join('');
  } else {
    const rows = await api(`/leaderboard?type=${S.board}${S.boardFac ? '&facility=' + encodeURIComponent(S.boardFac) : ''}`), b = $('#exploreBody'); if (!b || S.explore !== 'board') return;
    b.innerHTML = `<div class="seg">${[['rating', 'Top rated'], ['reliable', 'Most reliable']].map(([k, l]) => `<button data-act="board" data-v="${k}" class="${S.board === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <label style="margin-bottom:14px">Home gym<select data-change="boardFac"><option value="">All gyms</option>${S.meta.facilities.map(f => `<option value="${esc(f)}"${f === S.boardFac ? ' selected' : ''}>${esc(f)}</option>`).join('')}</select></label>
    ${rows.length ? rows.map((r, i) => `<div class="lrow"><span class="rank r${i + 1}">${i + 1}</span><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${r.count} ${S.board === 'reliable' ? 'games' : 'ratings'}</div></div><span class="v">${r.value}${S.board === 'reliable' ? '%' : ''}</span></div>`).join('')
      : '<div class="empty"><b>Nobody has made the board yet.</b>It takes 3 ratings (or 3 games for reliability) to show up.</div>'}`;
  }
}

/* ---------- Alerts and profile ---------- */
function alertsView() {
  return `<div class="pagehead"><h2>Alerts</h2><p>New runs at your gym and people joining yours.</p></div>${S.notes.length ? `<div class="glist">${S.notes.map(n => `<div class="game" style="grid-template-columns:1fr" ${n.gameId ? `role="button" tabindex="0" data-act="open" data-id="${n.gameId}"` : 'style="cursor:default"'}><div><div>${esc(n.text)}</div><div class="muted small">${esc(fmtTime(n.createdAt))}</div></div></div>`).join('')}</div>`
    : '<div class="empty"><b>All quiet.</b>Pick your home gym in Profile and we\'ll tell you when someone posts a run there. Joins to your own games show up here too.</div>'}
  ${'Notification' in window && Notification.permission !== 'granted' ? '<p style="margin-top:16px"><button class="btn" data-act="notifperm">Get alerts in this browser</button></p>' : ''}`;
}
const tier = o => o == null ? 'Unrated' : o >= 88 ? 'MVP' : o >= 75 ? 'All-Star' : o >= 60 ? 'Starter' : o >= 40 ? 'Role Player' : 'Rookie';
function profileView() {
  const p = S.profile, r = p.rating, m = S.meta;
  return `<div class="pagehead"><h2>${esc(p.name || S.name)}</h2><p>${esc(S.email)}</p></div>
  <div class="ovrcard"><div class="row" style="gap:20px;flex-wrap:nowrap"><div class="ring"><svg viewBox="0 0 128 128"><circle class="bg" cx="64" cy="64" r="52"/><circle class="arc" id="arc" cx="64" cy="64" r="52" data-ovr="${r.overall ?? 0}" style="stroke-dashoffset:327"/></svg><div class="num" id="ovrNum" data-ovr="${r.overall ?? ''}">${r.overall ?? '–'}</div></div>
    <div class="grow"><div class="tier">${tier(r.overall)}</div><div class="muted small">${r.count ? `From ${r.count} rating${r.count > 1 ? 's' : ''}` : 'Play a run and ask your teammates to rate you.'}</div>
    <div class="muted small">${p.reliability.pct != null ? p.reliability.pct + '% reliable over ' + p.reliability.played + ' games' : 'Reliability shows up after your first games.'}</div></div></div>
    ${r.count ? `<p class="muted small" style="margin:0">Skill rating ${r.skill}${r.penalty ? `, minus ${r.penalty} for ${p.reliability.noShows} missed game${p.reliability.noShows > 1 ? 's' : ''}` : ', no trust penalty'}. Your number is skill × (0.70 + 0.30 × trust), and trust is how often you actually show up.</p>` : ''}
    ${p.badges.length ? `<div>${p.badges.map(b => `<span class="chip m">${esc(b)}</span>`).join('')}</div>` : ''}
    ${r.count ? FACT.map(([k, l]) => `<div class="bar"><span>${l}</span><i><b style="width:${r[k] * 10}%"></b></i><span>${r[k]}</span></div>`).join('') : ''}
    ${r.count ? '<button class="btn" data-act="card">Make my player card</button>' : ''}</div>
  <form data-form="profile" class="stack formsec"><h3>About you</h3>
  <label>Name<input name="name" required value="${esc(p.name || S.name)}"></label>
  <label>Height<select name="heightIn">${Array.from({ length: 37 }, (_, i) => 54 + i).map(n => `<option value="${n}"${n === (p.heightIn || 72) ? ' selected' : ''}>${heightLabel(n)}</option>`).join('')}</select></label>
  <label>Play style<select name="playStyle">${opts(m.playStyles, p.playStyle)}</select></label>
  <label>Specialty<select name="specialty">${opts(m.specialties, p.specialty)}</select></label>
  <label>Experience<select name="experience">${opts(m.experiences, p.experience)}</select></label>
  <h3 style="margin-top:8px">Where you play</h3>
  <label>Home gym<select name="homeFacility">${opts(m.facilities, p.homeFacility)}</select></label>
  <label class="check"><input type="checkbox" name="notifyAll" ${p.notifyAll ? 'checked' : ''}> Also tell me about runs at the other two gyms</label>
  <button class="btn primary">Save</button><button type="button" class="btn danger" data-act="signout">Sign out</button></form>`;
}
function animateOvr() {
  const arc = $('#arc'), num = $('#ovrNum'); if (!arc || !num) return; const o = +arc.dataset.ovr, C = 327;
  const set = () => { arc.style.strokeDashoffset = C * (1 - o / 100); };
  if (reduced() || !num.dataset.ovr) { set(); return; }
  requestAnimationFrame(() => requestAnimationFrame(set));
  const t0 = performance.now(); (function step(t) { const k = Math.min(1, (t - t0) / 900); num.textContent = Math.round(o * (1 - Math.pow(1 - k, 3))); if (k < 1 && num.isConnected) requestAnimationFrame(step); })(t0);
}
function playerCard() {
  const p = S.profile, r = p.rating, c = document.createElement('canvas'); c.width = 600; c.height = 800; const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 600, 800); g.addColorStop(0, '#0f2b52'); g.addColorStop(1, '#031226'); x.fillStyle = g; x.fillRect(0, 0, 600, 800);
  x.strokeStyle = 'rgba(127,178,255,.14)'; x.lineWidth = 3; x.strokeRect(150, 560, 300, 240); x.beginPath(); x.arc(300, 560, 90, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.arc(300, 800, 270, Math.PI, 0); x.stroke();
  x.strokeStyle = '#ffcb05'; x.lineWidth = 4; x.strokeRect(20, 20, 560, 760);
  x.fillStyle = '#ffcb05'; x.font = '800 190px "Bricolage Grotesque",system-ui,sans-serif'; x.textAlign = 'left'; x.fillText(String(r.overall), 50, 230);
  x.fillStyle = '#eaf1fb'; x.font = '700 38px "Bricolage Grotesque",system-ui,sans-serif'; x.fillText(tier(r.overall), 56, 285);
  x.font = '800 54px "Bricolage Grotesque",system-ui,sans-serif'; x.fillText((p.name || S.name).slice(0, 18), 50, 380);
  x.fillStyle = '#8fa6c4'; x.font = '500 26px "DM Sans",system-ui,sans-serif'; x.fillText([p.heightIn ? heightLabel(p.heightIn) : '', p.playStyle, p.specialty].filter(Boolean).join('  |  ').slice(0, 44), 50, 425);
  FACT.forEach(([k, l], i) => { const y = 480 + i * 46; x.fillStyle = '#8fa6c4'; x.font = '500 22px "DM Sans",system-ui,sans-serif'; x.fillText(l, 50, y); x.fillStyle = '#1b3a66'; x.fillRect(240, y - 16, 250, 12); x.fillStyle = '#ffcb05'; x.fillRect(240, y - 16, 25 * r[k], 12); x.fillStyle = '#eaf1fb'; x.fillText(String(Math.round(r[k] * 10) / 10), 510, y); });
  x.fillStyle = '#9eb3cc'; x.font = '800 34px "Bricolage Grotesque",system-ui,sans-serif'; x.textAlign = 'right'; x.fillText('PickUp', 508, 752); x.fillStyle = '#cc9e00'; x.textAlign = 'left'; x.fillText('UM', 510, 752);
  return new Promise(res => c.toBlob(res, 'image/png'));
}
function downloadBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }

/* ---------- Command palette (Cmd/Ctrl + K) ---------- */
function palItems() {
  const go = (k, l) => ({ label: l, hint: 'Go to', run: () => acts.tab({ v: k }) });
  const base = [go('home', 'Home'), go('games', 'Games'), go('host', 'Host a game'), go('explore', 'Explore'), go('alerts', 'Alerts'), go('profile', 'Profile'),
    ...S.meta.formats.map(f => ({ label: `Show ${f} games`, hint: 'Filter', run: async () => { S.fmt = f; await acts.tab({ v: 'games' }); } })),
    ...S.games.filter(g => !g.cancelled).slice(0, 8).map(g => ({ label: `${gname(g)}, ${rel(g)}`, hint: 'Open game', run: () => openGame(g.id) })),
    { label: 'Sign out', hint: 'Account', run: signOut }];
  const q = P.q.trim().toLowerCase(); return q ? base.filter(i => (i.label + ' ' + i.hint).toLowerCase().includes(q)) : base;
}
function renderPal() {
  const el = $('#pal'); if (!P.open) { el.className = ''; el.innerHTML = ''; return; }
  P.items = palItems(); P.i = Math.max(0, Math.min(P.i, P.items.length - 1));
  const list = P.items.map((it, i) => `<li class="${i === P.i ? 'sel' : ''}" data-act="palrun" data-i="${i}">${esc(it.label)}<span>${esc(it.hint)}</span></li>`).join('') || '<li class="muted">Nothing matches that.</li>';
  const had = $('#palInput'); if (had) { $('#palList').innerHTML = list; return; }
  el.className = 'open'; el.innerHTML = `<div class="pbox" role="dialog" aria-label="Search and shortcuts"><input id="palInput" placeholder="Jump to a page or a game" autocomplete="off" aria-label="Search"><ul id="palList">${list}</ul></div>`; $('#palInput').focus();
}
function openPal() { if (!S.token || !S.meta) return; P.open = true; P.q = ''; P.i = 0; renderPal(); }
function closePal() { P.open = false; renderPal(); }
async function runPal(i) { const it = P.items[i]; if (!it) return; closePal(); await it.run(); }

/* ---------- Events ---------- */
const forms = {
  async sendcode(fd) { const email = fd.get('email').trim().toLowerCase(), r = await api('/auth/request', { email }); S.pendingEmail = email; S.devCode = r.devCode || ''; S.step = 'code'; renderLogin(); },
  async verify(fd) {
    const r = await api('/auth/verify', { email: S.pendingEmail, code: fd.get('code'), name: fd.get('name') });
    S.token = r.token; S.email = r.email; S.name = r.name; ls.set('token', r.token); ls.set('email', r.email); ls.set('name', r.name); S.step = 'email'; S.devCode = ''; S.intro = true; await boot();
  },
  async quick(fd) {
    const t = (fd.get('q') || '').trim(); if (!t) throw new Error('Type a run first, like "5v5 at Hadley tomorrow 7pm".');
    const r = parseRun(t); await api('/games', { title: t, facility: r.facility, format: r.format, skill: r.skill, startsAt: r.start.toISOString(), minRating: 1, maxRating: 100, notes: '' });
    $('#quickText').value = ''; confetti(); toast(`"${t}" is up. We told people at your gym.`); renderMain();
  },
  async host(fd) {
    const start = new Date(fd.get('start')); if (isNaN(start)) throw new Error('Pick a start time.'); const weeks = +fd.get('weeks') || 0; let made = 0;
    try {
      for (let i = 0; i <= weeks; i++) {
        const d = new Date(start); d.setDate(d.getDate() + 7 * i);
        await api('/games', { title: fd.get('title'), place: fd.get('place'), facility: fd.get('facility'), format: fd.get('format'), skill: fd.get('skill'), startsAt: d.toISOString(), minRating: +fd.get('min'), maxRating: +fd.get('max'), notes: fd.get('notes') }); made++;
      }
    } catch (e) { if (made) toast(`${made} of your runs went up before this error.`); throw e; }
    S.prefill = null; S.hosting = false; renderRating(); confetti(); toast(made > 1 ? `${made} weekly runs are up.` : "Your run is up. We told people at your gym."); acts.tab({ v: 'games' });
  },
  async chat(fd, f) { const text = fd.get('text').trim(); if (!text) return; S.detail = await api(`/games/${S.detail.id}/chat`, { text }); f.reset(); renderModal(); },
  async rate(fd) {
    const body = { ratee: S.rating.email }; FACT.forEach(([k]) => { body[k] = +fd.get(k); }); const r = await api('/rate', body);
    toast(`Rating sent. ${S.rating.name} is now a ${r.overall}.`); S.rating = null; renderRating(); refreshDetail();
  },
  async profile(fd) {
    const r = await api('/profile', { name: fd.get('name'), heightIn: +fd.get('heightIn'), playStyle: fd.get('playStyle'), specialty: fd.get('specialty'), experience: fd.get('experience'), homeFacility: fd.get('homeFacility'), notifyAll: fd.get('notifyAll') === 'on' });
    S.name = r.name; ls.set('name', r.name); S.profile = r; toast("Saved. We'll tell you when runs go up at your gym."); renderMain(true);
  },
};
const acts = {
  async tab(d) {
    if (d.v === 'host') return acts.host();
    S.tab = d.v; document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === d.v)); const bell = $('#bell'); if (bell) bell.classList.toggle('on', d.v === 'alerts');
    window.scrollTo(0, 0); await renderMain();
  },
  retry() { return renderMain(); },
  host() { S.hosting = true; renderRating(); const t = $('#modal2 input[name=title]'); if (t) t.focus(); },
  closehost() { S.hosting = false; S.prefill = null; renderRating(); },
  openchat(d) { return openGame(+d.id, true); }, chatonly() { S.chatOnly = true; renderModal(); }, details() { S.chatOnly = false; renderModal(); },
  async say(d) { S.detail = await api(`/games/${S.detail.id}/chat`, { text: d.t }); renderModal(); },
  fmt(d) { S.fmt = d.v; setMain(gamesView()); }, best(d, el) { S.best = el.checked; setMain(gamesView()); },
  open(d) { return openGame(+d.id); }, close() { closeModal(); }, closerate() { S.rating = null; renderRating(); }, backemail() { S.step = 'email'; renderLogin(); },
  pal() { openPal(); }, palrun(d) { return runPal(+d.i); },
  fillq(d) { const q = $('#quickText'); q.value = d.v; q.focus(); updateQuick(); },
  tweak() { const q = $('#quickText'), r = parseRun(q ? q.value : ''); S.prefill = { title: q ? q.value.trim() : '', facility: r.facility, format: r.format, skill: r.skill, start: r.start }; acts.host(); },
  async quickjoin(d) { await api(`/games/${d.id}/join`, {}); confetti(); toast("You're in. See you on the court."); renderMain(); },
  async game(d) {
    if (d.what === 'cancel' && !confirm('Cancel this run? Everyone on the roster will be told.')) return;
    const g = await api(`/games/${S.detail.id}/${d.what}`, {}); S.detail = { ...S.detail, ...g }; S.teams = null; renderModal();
    if (d.what === 'join') { confetti(); toast(g.status === 'waitlisted' ? "You're on the waitlist. We'll move you up if a spot opens." : "You're in. See you on the court."); }
    if (d.what === 'leave') toast('Spot released. No hard feelings.');
    if (d.what === 'checkin') { confetti(); toast("You're checked in. Have a good one."); }
    if (d.what === 'cancel') { toast('Run cancelled. Everyone has been told.'); closeModal(); }
  },
  async teams() { S.teams = await api(`/games/${S.detail.id}/teams`); renderModal(); },
  async invite() {
    const url = `${location.origin}${location.pathname}#game=${S.detail.id}`;
    if (navigator.share) { try { await navigator.share({ title: 'PickUpUM run', url }); return; } catch {} }
    try { await navigator.clipboard.writeText(url); toast('Link copied. Send it to your group chat.'); } catch { toast(url); }
  },
  cal() {
    const g = S.detail, st = new Date(g.startsAt), en = new Date(+st + 2 * 36e5), f = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''), t = s => String(s).replace(/([,;])/g, '\\$1');
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PickUpUM//EN', 'BEGIN:VEVENT', `UID:pickupum-${g.id}@pickupum`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(st)}`, `DTEND:${f(en)}`, `SUMMARY:${t(gname(g))}`, `LOCATION:${t(g.facility)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    downloadBlob(new Blob([txt], { type: 'text/calendar' }), `pickupum-${g.format}.ics`); toast('Calendar file saved. Open it to add the run.');
  },
  runback() { const g = S.detail; S.prefill = { title: g.title, place: g.place, facility: g.facility, format: g.format, skill: g.skill, min: g.minRating, max: g.maxRating, notes: g.notes }; closeModal(); acts.host(); toast('Pick a new time and post it.'); },
  rate(d) { S.rating = { email: d.email, name: d.name }; renderRating(); },
  async report(d) { if (!confirm(`Report ${d.name}?`)) return; await api('/report', { email: d.email, reason: 'Reported from the website' }); toast("Report sent. We'll take a look."); },
  async block(d) { if (!confirm(`Block ${d.name}? You won't see each other's games.`)) return; await api('/block', { email: d.email }); toast(`${d.name} is blocked.`); closeModal(); },
  expl(d) { S.explore = d.v; renderMain(); }, board(d) { S.board = d.v; renderMain(); },
  async court(d) { await api('/courts', { facility: d.f, level: +d.l }); toast('Thanks, that helps everyone.'); exploreBody(); },
  async notifperm() { if (!('Notification' in window)) throw new Error("This browser can't show notifications."); const r = await Notification.requestPermission(); toast(r === 'granted' ? "Done. We'll ping you here." : "Notifications are blocked. You can change that in your browser settings."); renderMain(); },
  async card() {
    const blob = await playerCard(), file = new File([blob], 'pickupum-card.png', { type: 'image/png' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'My PickUpUM card' }); return; } catch {} }
    downloadBlob(blob, 'pickupum-card.png'); toast('Card saved. Post it somewhere.');
  },
  signout() { signOut(); },
};
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); const le = $('#loginErr'); if (le) le.textContent = e.message; } };
document.addEventListener('submit', guard(async e => { const f = e.target.closest('[data-form]'); if (!f) return; e.preventDefault(); const h = forms[f.dataset.form]; if (h) await h(new FormData(f), f); }));
document.addEventListener('click', guard(async e => {
  lastClick = [e.clientX || innerWidth / 2, e.clientY || innerHeight / 2];
  if (P.open && e.target.id === 'pal') return closePal();
  const el = e.target.closest('[data-act]'); if (!el || el.disabled) return; const h = acts[el.dataset.act]; if (h) await h(el.dataset, el);
}));
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && el.dataset.change === 'boardFac') { S.boardFac = el.value; exploreBody().catch(er => toast(er.message, true)); } });
document.addEventListener('input', e => {
  if (e.target.id === 'quickText') updateQuick();
  if (e.target.id === 'palInput') { P.q = e.target.value; P.i = 0; renderPal(); }
});
document.addEventListener('keydown', e => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); P.open ? closePal() : openPal(); return; }
  if (P.open) {
    if (e.key === 'Escape') return closePal();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); P.i = Math.max(0, Math.min(P.items.length - 1, P.i + (e.key === 'ArrowDown' ? 1 : -1))); renderPal(); return; }
    if (e.key === 'Enter') { e.preventDefault(); guard(() => runPal(P.i))(); } return;
  }
  if (e.key === 'Escape') { if (S.rating) { S.rating = null; renderRating(); } else if (S.hosting) acts.closehost(); else if (S.detail) closeModal(); return; }
  const t = e.target; if ((e.key === 'Enter' || e.key === ' ') && t.matches && t.matches('[role=button][data-act]')) { e.preventDefault(); t.click(); }
});

/* ---------- Alerts polling and boot ---------- */
async function pollNotes() {
  if (!S.token) return;
  try {
    const list = await api('/notifications');
    if (S.seen !== null) for (const n of list.slice().reverse()) if (n.id > S.seen) { toast(n.text); if ('Notification' in window && Notification.permission === 'granted') { try { new Notification('PickUpUM', { body: n.text }); } catch {} } }
    S.seen = Math.max(S.seen ?? 0, list[0]?.id ?? 0); S.notes = list;
    if (S.tab === 'alerts') { markRead(); const m = $('#main'); if (m) m.innerHTML = alertsView(); } else updateBadge();
  } catch {}
}
async function boot() {
  try { if (!S.meta) S.meta = await api('/meta'); } catch (e) { $('#app').innerHTML = `<header class="top"><span></span>${wordmark}</header><div class="login"><h1>Can't reach the server.</h1><p class="lede">${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">Try again</button></div>`; return; }
  if (!S.token) return renderLogin();
  shell(); pollNotes();
  const m = /#game=(\d+)/.exec(location.hash); if (m) openGame(+m[1]).catch(e => toast(e.message, true));
}
setInterval(pollNotes, 10000);
setInterval(() => { if (S.token && ['games', 'home', 'chats'].includes(S.tab) && !S.detail && !S.rating && !S.hosting && !P.open) renderMain(true); }, 20000);
boot();