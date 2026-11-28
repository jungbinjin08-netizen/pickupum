// JavaScript (Node 18+, zero dependencies). Run: node server.js
// API lives at /api, and the website (../web) is served at / on the same port: http://localhost:3000
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const DEV_MODE = true; // true: sign-in codes are printed here AND returned to the app. Set false once real email sending exists.
const FACILITIES = ['Hadley Rec Center', 'NCRB (North Campus Rec Building)', 'IMSB (Intramural Sports Building)'];
const FORMATS = { '1v1': 2, '3v3': 6, '5v5': 10 };
const SKILLS = ['Casual', 'Intermediate', 'Competitive'];
const PLAY_STYLES = ['Slasher', 'Sharpshooter', 'Playmaker', 'Lockdown Defender', 'Rebounder', 'All-Around'];
const SPECIALTIES = ['Three-Point Shooting', 'Ball Handling', 'Passing', 'Defense', 'Rebounding', 'Finishing at the Rim'];
const EXPERIENCES = ['Beginner', 'Casual', 'High School', 'College Club / Intramural', 'Competitive'];
const FACTORS = { shooting: 0.25, handles: 0.2, passing: 0.2, iq: 0.2, chemistry: 0.15 }; // weights sum to 1
const users = {}, sessions = {}, codes = {}, games = [], ratings = [], alerts = [], blocks = {}, reports = [], courts = {};
let nextId = 1, nextAlert = 1;
const now = () => Date.now(), ms = g => new Date(g.startsAt).getTime(), short = f => f.split(' ')[0];
const notify = (to, text, gameId) => alerts.push({ id: nextAlert++, to, text, gameId: gameId ?? null, createdAt: new Date().toISOString() });
const blocked = (a, b) => (blocks[a] || new Set()).has(b) || (blocks[b] || new Set()).has(a);

// Overall (1-100) = weighted average of the 5 factor averages (each 1-10) x 10.
const summary = email => {
  const rs = ratings.filter(r => r.ratee === email);
  if (!rs.length) return { count: 0 };
  const s = { count: rs.length }; let o = 0;
  for (const f in FACTORS) { s[f] = +(rs.reduce((a, r) => a + r[f], 0) / rs.length).toFixed(1); o += s[f] * FACTORS[f]; }
  // Trust penalty: the skill score is scaled by the player's trust multiplier (see reliability below).
  s.skill = Math.max(1, Math.min(100, Math.round(o * 10)));
  s.overall = Math.max(1, Math.round(s.skill * reliability(email).mult));
  s.penalty = s.skill - s.overall;
  return s;
};
// Reliability = share of finished games (check-in window closed, 3 hr after start) the player joined AND checked in to.
// Trust T = (showed + 3) / (finished + 3): everyone starts with 3 imaginary good games, so one early miss stings
// without wrecking a new player, while a pattern of no-shows keeps costing more.
// Multiplier M = 0.70 + 0.30 * T. Final OVR = skill OVR x M. A perfect record costs nothing; the worst case is -30%.
// Example: skill 80, 1 no-show in 5 games -> T = 7/8, M = .9625, OVR 77. 3 no-shows in 5 -> T = .625, M = .8875, OVR 71.
const reliability = e => {
  const mine = games.filter(g => !g.cancelled && ms(g) + 180 * 60e3 < now() && g.players.some(p => p.email === e));
  const ok = mine.filter(g => g.players.find(p => p.email === e).checkedIn).length;
  const T = (ok + 3) / (mine.length + 3), mult = +(0.7 + 0.3 * T).toFixed(4);
  return { pct: mine.length ? Math.round(100 * ok / mine.length) : null, played: mine.length, noShows: mine.length - ok, trust: +T.toFixed(3), mult };
};
const badges = e => {
  const s = summary(e), r = reliability(e), b = [];
  if (s.count >= 3) {
    if (s.shooting >= 8) b.push('Sniper'); if (s.handles >= 8) b.push('Handles');
    if (s.passing >= 8 && s.iq >= 8) b.push('Floor General'); if (s.chemistry >= 8) b.push('Glue Guy');
  }
  if (r.played >= 3 && r.pct >= 95) b.push('Never Misses');
  if (games.filter(g => g.host.email === e && !g.cancelled).length >= 3) b.push('Organizer');
  return b;
};
const profileOf = e => ({ name: '', email: e, ...users[e], rating: summary(e), reliability: reliability(e), badges: badges(e) });
const person = p => ({ name: p.name, email: p.email, overall: summary(p.email).overall ?? null, checkedIn: p.checkedIn, reliability: reliability(p.email).pct });
const fitsRange = (e, g) => { const o = summary(e).overall; return o == null || (o >= g.minRating && o <= g.maxRating); };

const view = (g, me, full) => {
  const t = ms(g), meP = g.players.find(p => p.email === me);
  const status = g.host.email === me ? 'host' : meP ? 'joined' : g.waitlist.some(p => p.email === me) ? 'waitlisted' : 'none';
  const match = (users[me]?.homeFacility === g.facility ? 2 : 0) + (fitsRange(me, g) ? 1 : 0) + (g.players.length < g.capacity ? 1 : 0);
  const out = { id: g.id, title: g.title || '', place: g.place || '', facility: g.facility, format: g.format, skill: g.skill, startsAt: g.startsAt, notes: g.notes, capacity: g.capacity,
    minRating: g.minRating, maxRating: g.maxRating, host: g.host, players: g.players.map(person), waitlistCount: g.waitlist.length, status, match,
    fits: fitsRange(me, g), cancelled: g.cancelled, started: t <= now(),
    canCheckIn: !!meP && !meP.checkedIn && !g.cancelled && now() >= t - 60 * 60e3 && now() <= t + 180 * 60e3 };
  if (meP) { out.lastMsg = g.chat.length ? g.chat[g.chat.length - 1] : null; out.chatCount = g.chat.length; }
  if (full) out.chat = g.chat.slice(-50);
  return out;
};
const add = g => {
  const game = { id: nextId++, notes: '', minRating: 1, maxRating: 100, ...g, capacity: FORMATS[g.format], players: [{ ...g.host, checkedIn: false }],
    waitlist: [], chat: [], cancelled: false, boosted: false };
  games.push(game); return game;
};
const audience = g => Object.values(users).filter(u => u.homeFacility && u.email !== g.host.email && !g.players.some(p => p.email === u.email) &&
  !blocked(u.email, g.host.email) && fitsRange(u.email, g) && (u.notifyAll || u.homeFacility === g.facility));

// Fair teams: try every split and keep the one whose average strength is closest (unrated players count as 50).
function teams(g) {
  const ps = g.players.map(p => { const o = summary(p.email).overall ?? null; return { name: p.name, overall: o, s: o ?? 50 }; }), n = ps.length;
  if (n < 2) return null;
  const sizeA = Math.ceil(n / 2), pop = x => x.toString(2).replace(/0/g, '').length; let best = null;
  for (let m = 1; m < (1 << n); m += 2) {
    if (pop(m) !== sizeA) continue;
    let a = 0, b = 0; ps.forEach((x, i) => ((m >> i) & 1 ? a += x.s : b += x.s));
    const d = Math.abs(a / sizeA - b / (n - sizeA));
    if (!best || d < best.d) best = { m, d, a, b };
  }
  const A = [], B = []; ps.forEach((x, i) => (((best.m >> i) & 1) ? A : B).push({ name: x.name, overall: x.overall }));
  return { teamA: A, teamB: B, sumA: best.a, sumB: best.b };
}

add({ facility: FACILITIES[0], format: '5v5', skill: 'Casual', startsAt: new Date(now() + 3 * 36e5).toISOString(), host: { name: 'Sample Host', email: 'host@umich.edu' } });
add({ facility: FACILITIES[1], format: '3v3', skill: 'Intermediate', startsAt: new Date(now() + 5 * 36e5).toISOString(), host: { name: 'Sample Host', email: 'host2@umich.edu' } });
add({ facility: FACILITIES[2], format: '1v1', skill: 'Competitive', startsAt: new Date(now() + 26 * 36e5).toISOString(), host: { name: 'Sample Host', email: 'host3@umich.edu' } });

const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); res.end(JSON.stringify(obj)); };
const err = (res, m, c = 400) => send(res, c, { error: m });
const body = req => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });
const WEB = path.join(__dirname, '..', 'web'), TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript' };
const serveStatic = (res, pathname) => {
  const f = path.join(WEB, pathname === '/' ? 'index.html' : pathname);
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': (TYPES[path.extname(f)] || 'application/octet-stream') + '; charset=utf-8' }); fs.createReadStream(f).pipe(res);
};

http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, {});
  const url = new URL(req.url, 'http://x'); const p = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  if (p[0] !== 'api') return serveStatic(res, url.pathname);
  const R = p[1], me = sessions[(req.headers.authorization || '').replace('Bearer ', '')] || null;
  if (R === 'meta') return send(res, 200, { facilities: FACILITIES, formats: Object.keys(FORMATS), skills: SKILLS, playStyles: PLAY_STYLES, specialties: SPECIALTIES, experiences: EXPERIENCES });

  if (R === 'auth') {
    const b = await body(req), email = String(b.email || '').trim().toLowerCase();
    if (!/^[^@\s]+@umich\.edu$/.test(email)) return err(res, 'Use your @umich.edu email.');
    if (p[2] === 'request') {
      const code = String(crypto.randomInt(100000, 1000000)); codes[email] = { code, exp: now() + 10 * 60e3, tries: 0 };
      console.log(`[DEV] Sign-in code for ${email}: ${code}`);
      return send(res, 200, DEV_MODE ? { ok: true, devCode: code } : { ok: true });
    }
    if (p[2] === 'verify') {
      const c = codes[email], name = String(b.name || '').trim();
      if (!c || c.exp < now() || c.tries++ > 5 || c.code !== String(b.code || '').trim()) return err(res, 'Wrong or expired code.', 401);
      if (!users[email] && !name) return err(res, 'Enter your name to create your account.');
      users[email] = users[email] || { email, name }; delete codes[email];
      const token = crypto.randomUUID(); sessions[token] = email;
      return send(res, 200, { token, email, name: users[email].name });
    }
  }
  if (!me) return err(res, 'Please sign in.', 401);

  if (R === 'notifications') return send(res, 200, alerts.filter(n => n.to === me).slice(-50).reverse().map(({ id, text, gameId, createdAt }) => ({ id, text, gameId, createdAt })));

  if (R === 'profile') {
    if (req.method === 'GET') return send(res, 200, profileOf((p[2] || me).toLowerCase()));
    const b = await body(req), h = Number(b.heightIn);
    if (!Number.isInteger(h) || h < 48 || h > 96 || !PLAY_STYLES.includes(b.playStyle) || !SPECIALTIES.includes(b.specialty) || !EXPERIENCES.includes(b.experience) ||
        !FACILITIES.includes(b.homeFacility) || typeof b.notifyAll !== 'boolean') return err(res, 'Pick a valid height, play style, specialty, experience level and primary location.');
    Object.assign(users[me], { heightIn: h, playStyle: b.playStyle, specialty: b.specialty, experience: b.experience, homeFacility: b.homeFacility, notifyAll: b.notifyAll });
    if (String(b.name || '').trim()) users[me].name = String(b.name).trim();
    return send(res, 200, profileOf(me));
  }

  if (R === 'courts') {
    if (req.method === 'GET') return send(res, 200, FACILITIES.map(f => { const c = courts[f], fresh = c && now() - c.at < 90 * 60e3; return { facility: f, level: fresh ? c.level : null, minutesAgo: fresh ? Math.round((now() - c.at) / 60e3) : null }; }));
    const b = await body(req);
    if (!FACILITIES.includes(b.facility) || ![1, 2, 3].includes(b.level)) return err(res, 'Pick a facility and a level (1 quiet, 2 moderate, 3 packed).');
    courts[b.facility] = { level: b.level, at: now() }; return send(res, 200, { ok: true });
  }

  if (R === 'leaderboard') {
    const type = url.searchParams.get('type') === 'reliable' ? 'reliable' : 'rating', fac = url.searchParams.get('facility');
    const rows = Object.values(users).filter(u => !fac || u.homeFacility === fac).map(u => {
      const s = summary(u.email), r = reliability(u.email);
      return type === 'rating' ? { name: u.name, email: u.email, value: s.overall ?? null, count: s.count } : { name: u.name, email: u.email, value: r.pct, count: r.played };
    }).filter(r => r.value != null && r.count >= 3).sort((a, b) => b.value - a.value || b.count - a.count).slice(0, 10);
    return send(res, 200, rows);
  }

  if (R === 'report' || R === 'block') {
    const b = await body(req), who = String(b.email || '').toLowerCase();
    if (!users[who] || who === me) return err(res, 'Unknown player.');
    if (R === 'report') { reports.push({ by: me, who, reason: String(b.reason || '').slice(0, 300), at: new Date().toISOString() }); console.log('[REPORT]', me, '->', who, b.reason || ''); }
    else (blocks[me] ||= new Set()).add(who);
    return send(res, 200, { ok: true });
  }

  if (R === 'rate') {
    const b = await body(req), ratee = String(b.ratee || '').toLowerCase();
    if (ratee === me) return err(res, "You can't rate yourself.");
    for (const f in FACTORS) if (!Number.isInteger(b[f]) || b[f] < 1 || b[f] > 10) return err(res, 'Each rating must be a whole number from 1 to 10.');
    const ok = games.some(g => !g.cancelled && ms(g) <= now() && g.players.some(x => x.email === me && x.checkedIn) && g.players.some(x => x.email === ratee && x.checkedIn));
    if (!ok) return err(res, 'You can only rate players you were both checked in with at a game that has started.');
    const entry = { rater: me, ratee }; for (const f in FACTORS) entry[f] = b[f];
    const i = ratings.findIndex(r => r.rater === me && r.ratee === ratee);
    if (i >= 0) ratings[i] = entry; else ratings.push(entry);
    return send(res, 200, summary(ratee));
  }

  if (R === 'games' && !p[2]) {
    if (req.method === 'GET') {
      let out = games.filter(g => !g.cancelled && ms(g) > now() - 180 * 60e3 && !blocked(me, g.host.email));
      for (const k of ['facility', 'format']) if (url.searchParams.get(k)) out = out.filter(g => g[k] === url.searchParams.get(k));
      return send(res, 200, out.sort((a, b) => ms(a) - ms(b)).map(g => view(g, me)));
    }
    const b = await body(req), lo = b.minRating ?? 1, hi = b.maxRating ?? 100;
    if (!FACILITIES.includes(b.facility) || !FORMATS[b.format] || !SKILLS.includes(b.skill) || !(new Date(b.startsAt) > new Date()) ||
        !Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi > 100 || lo > hi) return err(res, 'Pick a valid facility, format, skill level, future start time and rating range.');
    const game = add({ facility: b.facility, format: b.format, skill: b.skill, startsAt: new Date(b.startsAt).toISOString(), notes: String(b.notes || '').slice(0, 200), title: String(b.title || '').trim().slice(0, 60), place: String(b.place || '').trim().slice(0, 60), minRating: lo, maxRating: hi, host: { name: users[me].name, email: me } });
    for (const u of audience(game)) notify(u.email, `New ${game.format} (${game.skill}) game at ${short(game.facility)}, hosted by ${users[me].name}`, game.id);
    return send(res, 201, view(game, me));
  }

  const g = games.find(x => x.id === +p[2]);
  if (R === 'games' && g) {
    const act = p[3], u = users[me];
    if (!act && req.method === 'GET') return send(res, 200, view(g, me, true));
    if (req.method !== 'POST' && act !== 'teams') return err(res, 'Not found', 404);
    if (act === 'teams') { const t = teams(g); return t ? send(res, 200, t) : err(res, 'Need at least 2 players to make teams.', 409); }
    if (act === 'join') {
      if (g.cancelled) return err(res, 'This game was cancelled.', 409);
      if (g.players.some(x => x.email === me) || g.waitlist.some(x => x.email === me)) return err(res, 'You already joined this game.', 409);
      if (blocked(me, g.host.email)) return err(res, "You can't join this game.", 403);
      if (!fitsRange(me, g)) return err(res, `This game is for players rated ${g.minRating}-${g.maxRating}.`, 403);
      if (g.players.length >= g.capacity) { g.waitlist.push({ name: u.name, email: me }); return send(res, 200, view(g, me)); }
      g.players.push({ name: u.name, email: me, checkedIn: false });
      notify(g.host.email, `${u.name} joined your ${g.format} game at ${short(g.facility)} (${g.players.length}/${g.capacity})`, g.id);
      const left = g.capacity - g.players.length;
      if (left === 0) notify(g.host.email, `Your ${g.format} game at ${short(g.facility)} is full`, g.id);
      else if (left <= 2 && !g.boosted) { g.boosted = true; for (const a of audience(g)) notify(a.email, `Only ${left} spot${left > 1 ? 's' : ''} left in the ${g.format} game at ${short(g.facility)}`, g.id); }
      return send(res, 200, view(g, me));
    }
    if (act === 'leave') {
      let i = g.players.findIndex(x => x.email === me);
      if (i >= 0) {
        if (me === g.host.email) return err(res, "The host can't leave. Cancel the game instead.");
        g.players.splice(i, 1);
        const next = g.waitlist.shift();
        if (next) { g.players.push({ ...next, checkedIn: false }); notify(next.email, `You're in! A spot opened in the ${g.format} game at ${short(g.facility)}`, g.id); }
        return send(res, 200, view(g, me));
      }
      i = g.waitlist.findIndex(x => x.email === me);
      if (i < 0) return err(res, "You haven't joined this game.", 409);
      g.waitlist.splice(i, 1); return send(res, 200, view(g, me));
    }
    if (act === 'checkin') {
      const mine = g.players.find(x => x.email === me), t = ms(g);
      if (!mine) return err(res, "You're not on this game's roster.", 403);
      if (now() < t - 60 * 60e3 || now() > t + 180 * 60e3) return err(res, 'Check-in opens 1 hour before the start and closes 3 hours after.', 409);
      mine.checkedIn = true; return send(res, 200, view(g, me));
    }
    if (act === 'cancel') {
      if (g.host.email !== me) return err(res, 'Only the host can cancel.', 403);
      g.cancelled = true; g.players.filter(x => x.email !== me).forEach(x => notify(x.email, `${u.name} cancelled the ${g.format} game at ${short(g.facility)}`, g.id));
      return send(res, 200, view(g, me));
    }
    if (act === 'chat') {
      const b = await body(req), text = String(b.text || '').trim().slice(0, 300);
      if (!g.players.some(x => x.email === me)) return err(res, 'Join the game to chat.', 403);
      if (!text) return err(res, 'Type a message first.');
      g.chat.push({ name: u.name, email: me, text, at: new Date().toISOString() }); if (g.chat.length > 100) g.chat.shift();
      return send(res, 200, view(g, me, true));
    }
  }
  err(res, 'Not found', 404);
}).listen(3000, () => console.log('PickUpUM on http://localhost:3000  (website at /, API at /api)'));