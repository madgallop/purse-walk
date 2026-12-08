/* PURSE shared code: file parsing, stress colours, LCD pets, the pink map. Used by every page. */
window.PURSE = (() => {
const P = {};
P.fmt = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0') };
P.mins = s => s < 3600 ? Math.round(s / 60) + ' min' : (s / 3600).toFixed(1) + ' h';
P.km = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2) + ' km';
P.hav = (a, b) => { const r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)) };
P.lerp = (a, b, k) => a + (b - a) * k;
P.esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
P.day = iso => new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
P.clock = iso => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// ---- stress colour: DIVERGING around your baseline ----
// calmer than baseline -> one hue, at baseline -> white, more stressed -> the other hue.
// Add another entry here to offer a scheme switch next to the legend.
P.SCHEMES = {
  lime:  { name: 'Neon lime ↔ purple', calm: ['#86bd00', '#c2ec3c'], stress: ['#b98bff', '#5a14d0'], flag: '#4b0fa8' }
};
P.MID = '#ffffff';
P.STRESS_RISE = 10;   // % above your own normal sweat score that counts as "stressed" (same in the sketch)
P.NODATA = '#9a8fa6';   // fingers off / no reading: drawn as a thin dashed line
let schemeKey = 'lime'; try { schemeKey = localStorage.getItem('purse-scheme') || 'lime' } catch (e) {}
if (!P.SCHEMES[schemeKey]) schemeKey = 'lime';
P.scheme = P.SCHEMES[schemeKey]; P.schemeKey = schemeKey;
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, k) => { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(P.lerp(v, B[i], k))).join(',')})` };
// rise in %: +/-8% or more reaches the strongest colour
// green below your normal, purple above it, meeting at your normal (no white, no grey in between).
// calm = [strongest, at normal], stress = [at normal, strongest]
P.rampColor = rise => {
  const S = P.scheme, v = Math.max(-8, Math.min(8, rise));
  return v < 0 ? mix(S.calm[1], S.calm[0], -v / 8) : mix(S.stress[0], S.stress[1], v / 8);
};
P.noData = r => !r || r.off || r.rise == null;
P.col = r => P.noData(r) ? P.NODATA : r.st == 1 ? P.scheme.flag : P.rampColor(r.rise);
P.rampCSS = () => `linear-gradient(90deg,${P.scheme.calm[0]},${P.scheme.calm[1]} 50%,${P.scheme.stress[0]} 50%,${P.scheme.stress[1]})`;
// colour legend + scheme switch, filled into any .legend on the page
P.legend = () => document.querySelectorAll('.legend').forEach(lg => {
  lg.querySelectorAll('.ramp').forEach(r => r.style.background = P.rampCSS());
  if (lg.querySelector('.scheme')) return;
  const other = Object.keys(P.SCHEMES).find(k => k != P.schemeKey);
  if (!other) return;
  const b = document.createElement('button'); b.type = 'button'; b.className = 'btn scheme';
  b.textContent = 'Try ' + P.SCHEMES[other].name;
  b.onclick = () => { try { localStorage.setItem('purse-scheme', other) } catch (e) {} location.reload() };
  lg.appendChild(b);
});

// ---- the purse's LCD characters, copied from sketch.ino (5x8 pixels each) ----
const sitL = [0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b01111,0b00110], sitR = [0b11011,0b11011,0b11111,0b10101,0b11011,0b11111,0b01110,0b00000];
const leapL = [0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b10011,0b00001], leapR = [0b11011,0b11011,0b11111,0b10101,0b11011,0b11111,0b01110,0b00000];
const scaredL = [0b00000,0b00000,0b00000,0b00000,0b00000,0b00111,0b11111,0b01110], scaredR = [0b00000,0b00000,0b11011,0b11111,0b10101,0b10101,0b11011,0b01110];
const TURTLE_A = [[0b00000,0b00011,0b00111,0b01111,0b11111,0b01111,0b00111,0b00110],[0b00000,0b11110,0b11111,0b11111,0b11111,0b11111,0b00001,0b00000],[0b00000,0b00000,0b00000,0b10111,0b10101,0b11011,0b11000,0b11000]];
const TURTLE_B = [[0b00000,0b00011,0b00111,0b01111,0b11111,0b01111,0b00011,0b00011],[0b00000,0b11110,0b11111,0b11111,0b11111,0b11111,0b10011,0b00001],[0b00000,0b00000,0b00000,0b10111,0b10101,0b11011,0b10000,0b10000]];
const TURTLE_SHELL = [[0b00000,0b00000,0b00000,0b00001,0b00011,0b00111,0b00111,0b00000],[0b00000,0b00000,0b00000,0b11111,0b11111,0b11111,0b11111,0b00000],[0b00000,0b00000,0b00000,0b00000,0b10000,0b11000,0b11000,0b00000]];
const GERBIL_A = [[0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00000],[0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b01000],[0b00000,0b11000,0b11110,0b11011,0b11110,0b11110,0b11010,0b10000]];
const GERBIL_B = [[0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00010],[0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b00000],[0b00000,0b11000,0b11110,0b11011,0b11110,0b11110,0b00000,0b01000]];
const GERBIL_S = [[0b00000,0b00000,0b00000,0b00001,0b00011,0b01011,0b10011,0b00000],[0b00000,0b00000,0b01111,0b11111,0b11111,0b11111,0b11111,0b01000],[0b10000,0b11000,0b11110,0b10011,0b10110,0b11110,0b11010,0b10000]];
P.PETS = [{ name: 'Bunny', a: [sitL, sitR], b: [leapL, leapR], s: [scaredL, scaredR] },
          { name: 'Turtle', a: TURTLE_A, b: TURTLE_B, s: TURTLE_SHELL },
          { name: 'Gerbil', a: GERBIL_A, b: GERBIL_B, s: GERBIL_S }];
// pixel pet as an SVG string; pin=true adds the little pointer under it (map marker)
P.petSVG = (id, pose = 'a', px = 5, pin = false) => {
  const chars = P.PETS[id in P.PETS ? id : 0][pose], st = pose == 's', pad = px + 1, W = (chars.length * 6 - 1) * px + pad * 2, H = 8 * px + pad * 2;
  let r = ''; chars.forEach((ch, c) => ch.forEach((row, y) => { for (let b = 4; b >= 0; b--) if (row >> b & 1) r += `<rect x="${pad + (c * 6 + 4 - b) * px}" y="${pad + y * px}" width="${px - .5}" height="${px - .5}"/>` }));
  const fill = st ? '#8f00ff' : '#d0f53a';
  return { W, H: H + (pin ? 8 : 0), html: `<svg width="${W}" height="${H + (pin ? 8 : 0)}" viewBox="0 0 ${W} ${H + (pin ? 8 : 0)}" aria-hidden="true">${pin ? `<path d="M${W / 2 - 6} ${H - 2}l6 9 6-9z" fill="${fill}"/>` : ''}<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="${px + 3}" fill="${fill}" stroke="${st ? '#fff' : '#c9c5dc'}" stroke-width="3"/><g fill="${st ? '#d0f53a' : '#7a00ef'}">${r}</g></svg>` };
};
const iconCache = {};
P.petIcon = (id, pose) => { const k = id + pose; if (iconCache[k]) return iconCache[k]; const s = P.petSVG(id, pose, 5, true); return iconCache[k] = L.divIcon({ className: 'ava' + (pose == 's' ? ' st' : ''), html: s.html, iconSize: [s.W, s.H], iconAnchor: [s.W / 2, s.H + 6] }) };

// ---- files ----
P.finishGpx = (pts, name) => { const t0 = pts[0].time; let d = 0; pts.forEach((p, i) => { p.s = p.time - t0; if (i) d += P.hav(pts[i - 1], p); p.d = d }); return { pts, t0, dur: pts.at(-1).s, dist: d, name } };
// soften GPS wobble: each point becomes a weighted average of its neighbours within ~12 s
// (distance and times stay from the real track; only the drawn shape is smoothed)
P.SMOOTH_S = 12;
P.smoothTrack = g => {
  const p = g.pts, n = p.length, W = P.SMOOTH_S, lat = new Float64Array(n), lon = new Float64Array(n);
  for (let i = 0; i < n; i++) { let a = 0, b = 0, ws = 0;
    for (let k = i - 1; k >= 0 && p[i].s - p[k].s <= W; k--) { const w = 1 - (p[i].s - p[k].s) / (W + 1); a += p[k].lat * w; b += p[k].lon * w; ws += w }
    for (let k = i; k < n && p[k].s - p[i].s <= W; k++) { const w = 1 - (p[k].s - p[i].s) / (W + 1); a += p[k].lat * w; b += p[k].lon * w; ws += w }
    lat[i] = a / ws; lon[i] = b / ws }
  for (let i = 0; i < n; i++) { p[i].lat = lat[i]; p[i].lon = lon[i] }
  return g;
};
P.parseGPX = txt => {
  const doc = new DOMParser().parseFromString(txt, 'application/xml');
  const els = [...doc.getElementsByTagName('trkpt')];
  if (!els.length) throw Error('No track points found in that GPX.');
  const pts = els.map(p => { const tm = p.getElementsByTagName('time')[0]; return { lat: +p.getAttribute('lat'), lon: +p.getAttribute('lon'), time: tm ? Date.parse(tm.textContent) / 1000 : NaN } });
  if (pts.some(p => isNaN(p.time))) throw Error('That GPX has no timestamps. Use "Export GPX" on the Strava activity itself, not a route.');
  const nm = doc.querySelector('trk > name') || doc.querySelector('name');
  return P.smoothTrack(P.finishGpx(pts, nm ? nm.textContent.trim() : 'Walk'));
};
// returns {rows, abs, fixedN, offN, pet}
P.parseCSV = txt => {
  const lines = txt.trim().split(/\r?\n/).filter(l => l.trim());
  const sp = l => l.split(/[,;\t]/).map(s => s.trim().replace(/^"|"$/g, ''));
  let head = sp(lines[0]); const hasHead = head.some(h => h && isNaN(+h));
  const data = (hasHead ? lines.slice(1) : lines).map(sp);
  if (!data.length) throw Error('The CSV has no rows.');
  if (!hasHead) head = ['ms', 'raw', 'cond', 'base', 'rise', 'stressed', 'animal'].slice(0, data[0].length);
  const H = head.map(h => h.toLowerCase());
  const f = (re, no) => H.findIndex(h => re.test(h) && !(no && no.test(h)));
  let iA = f(/unix|epoch|iso|wall|date/), iT = iA >= 0 ? iA : f(/ms|time|elapsed|^t$|sec/); if (iT < 0) iT = 0;
  const iS = f(/stress/), iR = f(/rise|change|pct|%/), iC = f(/^conductance$|^cond$|gfast|siemens|^g$/), iB = f(/base/), iW = f(/raw|reading/), iN = f(/animal/);
  const iSec = H.findIndex(h => /^seconds?$|^elapsed/.test(h)), iCal = H.indexOf('gsr_cal');
  const num = (r, i) => i < 0 ? null : (v => isNaN(v) ? null : v)(parseFloat(r[i]));
  const isMs = /ms|milli/.test(H[iT]);
  let out = data.map(r => {
    const c = r[iT]; let n = +c, ab = false, ts;
    if (isNaN(n)) { ts = Date.parse(c) / 1000; ab = true } else if (n > 1e12) { ts = n / 1000; ab = true } else if (n > 1e9) { ts = n; ab = true } else ts = isMs ? n / 1000 : n;
    return { ts, ab, sec: num(r, iSec), raw: num(r, iW), cond: num(r, iC), base: num(r, iB), rise: num(r, iR), st: num(r, iS), an: num(r, iN), cal: num(r, iCal) }
  }).filter(r => !isNaN(r.ts));
  if (!out.length) throw Error('Could not read any times from the CSV.');
  if (!isMs && !out[0].ab && out.length > 2) { const step = (out.at(-1).ts - out[0].ts) / (out.length - 1); if (step > 100) out.forEach(r => r.ts /= 1000) }
  if (!hasHead && out.some(r => r.raw > 1100)) out.forEach(r => { r.raw /= 10; r.cond && (r.cond /= 100); r.base && (r.base /= 100); r.rise != null && (r.rise /= 10) });
  if (out.every(r => r.rise == null)) {
    if (out.some(r => r.cond && r.base)) out.forEach(r => r.rise = r.cond && r.base ? (r.cond - r.base) / r.base * 100 : null);
    else if (out.some(r => r.raw)) { const m = out.reduce((a, r) => a + (r.raw || 0), 0) / out.length; out.forEach(r => r.rise = r.raw ? -(r.raw - m) / m * 100 : null) }
  }
  out.forEach(r => { if (r.st == null) r.st = r.rise >= 6 ? 1 : 0 });
  // board clock was stale until Wi-Fi set it: re-time every row from the sketch's own seconds
  let fixedN = 0, offN = 0;
  if (iSec >= 0 && out.every(r => r.ab && r.sec != null)) {
    const tail = out.slice(out.length >> 1).map(r => r.ts - r.sec).sort((a, b) => a - b), off = tail[tail.length >> 1];
    out.forEach(r => { if (Math.abs(r.ts - r.sec - off) > 5) fixedN++; r.ts = r.sec + off });
  }
  // fingers off the pads
  out.forEach(r => { if (r.cond === 0 || (r.raw != null && (r.raw < 1 || r.raw >= 500))) { r.off = 1; r.rise = null; r.st = 0; offN++ } });
  out.sort((a, b) => a.ts - b.ts);
  // "stressed" = the same rule for everyone, on the sweat score (conductance):
  // 10%+ above your own normal; back to normal once below +5%. The purse's own
  // flag is kept as r.purse (older walks used a raw-needle rule that was unfair).
  let on = 0;
  out.forEach(r => { r.purse = r.st; if (r.off || r.rise == null) { r.st = 0; return }
    if (!on && r.rise >= P.STRESS_RISE) on = 1; else if (on && r.rise < P.STRESS_RISE / 2) on = 0; r.st = on });
  const withCal = out.find(r => r.cal);
  const withPet = out.find(r => r.an != null && r.an >= 0 && r.an <= 2);
  return { rows: out, abs: out[0].ab, fixedN, offN, pet: withPet ? withPet.an : 0, cal: withCal ? withCal.cal : null };
};
// sensor reading nearest GPX second s (null if none within 5 s)
P.readingAt = (gpx, log, s, offset = 0) => {
  if (!log || !gpx) return null; const rows = log.rows, key = log.abs ? s + gpx.t0 - offset : s - offset;
  let lo = 0, hi = rows.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; rows[m].ts < key ? lo = m + 1 : hi = m }
  if (lo > 0 && Math.abs(rows[lo - 1].ts - key) < Math.abs(rows[lo].ts - key)) lo--;
  return Math.abs(rows[lo].ts - key) <= 5 ? rows[lo] : null;
};

// ---- the archive ----
P.loadIndex = async () => { const r = await fetch('walks.json', { cache: 'no-cache' }); if (!r.ok) throw Error('Could not load walks.json'); const idx = await r.json(); P.numberWalks(idx); await P.loadNotes(); return idx };

// ---- notes: new names, observations and pinned moments ----
// Saved in data/notes.json (shared, on the site). Edits you haven't saved yet live in this browser as drafts.
const DRAFTS = 'purse-notes-draft';
P.drafts = () => { try { return JSON.parse(localStorage.getItem(DRAFTS) || '{}') } catch (e) { return {} } };
P.setDraft = (id, entry) => { const d = P.drafts(); if (entry) d[id] = entry; else delete d[id]; try { localStorage.setItem(DRAFTS, JSON.stringify(d)) } catch (e) {} if (P.notes) { if (entry) P.notes.walks[id] = { ...entry, _draft: true }; else if (P.saved) P.notes.walks[id] = P.saved.walks[id]; } };
P.loadNotes = async () => {
  let n = { walks: {} };
  try { const r = await fetch('data/notes.json', { cache: 'no-cache' }); if (r.ok) n = await r.json() } catch (e) {}
  n.walks = n.walks || {}; P.saved = JSON.parse(JSON.stringify(n));
  const d = P.drafts(); let changed = false;
  for (const k in d) { if (P.sameNote(d[k], n.walks[k])) { delete d[k]; changed = true } else n.walks[k] = { ...d[k], _draft: true } }
  if (changed) try { localStorage.setItem(DRAFTS, JSON.stringify(d)) } catch (e) {}
  return P.notes = n;
};
P.cleanNote = e => { e = e || {}; const o = {}; const t = (e.title || '').trim(), ob = (e.obs || '').trim(), m = (e.moments || []).filter(x => (x.text || '').trim()).map(x => ({ s: Math.round(x.s), text: x.text.trim() })).sort((a, b) => a.s - b.s);
  if (t) o.title = t; if (ob) o.obs = ob; if (m.length) o.moments = m; return Object.keys(o).length ? o : null };
P.sameNote = (a, b) => JSON.stringify(P.cleanNote(a)) == JSON.stringify(P.cleanNote(b));
P.note = id => (P.notes && P.notes.walks[id]) || {};
// walks are numbered per person, oldest first: Walk №01, №02 ...
P.numberWalks = idx => { const by = {}; [...idx.walks].sort((a, b) => a.start < b.start ? -1 : 1).forEach(w => { by[w.who] = (by[w.who] || 0) + 1; w.no = by[w.who] }); return idx };
P.partOfDay = iso => { const h = new Date(iso).getHours(); return h < 5 ? 'late night' : h < 11 ? 'morning' : h < 14 ? 'midday' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night' };
P.autoLabel = w => 'Walk №' + String(w.no || 0).padStart(2, '0');
P.label = w => (P.note(w.id).title || '').trim() || P.autoLabel(w);
P.subLabel = w => `${new Date(w.start).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })} · ${P.partOfDay(w.start)} · ${P.km(w.distance_m)}`;
P.obs = w => (P.note(w.id).obs || '').trim();
// a hover bubble for a walk's observation (used on cards and lists)
P.obsChip = w => { const o = P.obs(w); return o ? `<span class="obs" tabindex="0" data-obs="${P.esc(o)}" aria-label="Note: ${P.esc(o)}">✦ note</span>` : '' };
P.whoName = (idx, who) => (idx.walkers[who] || { name: who }).name;

// ---- saving notes straight to GitHub (so the site updates itself) ----
P.gh = {
  cfg() { let c = {}; try { c = JSON.parse(localStorage.getItem('purse-gh') || '{}') } catch (e) {}
    if (!c.repo) { const h = location.hostname.match(/^([^.]+)\.github\.io$/), seg = location.pathname.split('/').filter(Boolean)[0]; if (h) c.repo = h[1] + '/' + (seg && !seg.includes('.') ? seg : h[1] + '.github.io') }
    return c },
  setCfg(c) { try { localStorage.setItem('purse-gh', JSON.stringify(c)) } catch (e) {} },
  enc(str) { const b = new TextEncoder().encode(str); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s) },
  dec(b64) { return new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, '')), c => c.charCodeAt(0))) },
  // read path, change it with fn(current), write it back as one commit
  async update(path, fn, message) {
    const c = P.gh.cfg(); if (!c.token || !c.repo) throw Error('Add your GitHub key first (open "Saving to the site" below).');
    const url = `https://api.github.com/repos/${c.repo}/contents/${path}`, H = { Authorization: 'Bearer ' + c.token, Accept: 'application/vnd.github+json' };
    let sha = null, cur = null; const r = await fetch(url + '?t=' + Date.now(), { headers: H, cache: 'no-store' });
    if (r.ok) { const j = await r.json(); sha = j.sha; cur = JSON.parse(P.gh.dec(j.content)) }
    else if (r.status == 401) throw Error('GitHub did not accept that key. Check it was copied fully.');
    else if (r.status != 404) throw Error(`GitHub said ${r.status} when reading ${path}. Check the repo name (${c.repo}).`);
    const next = fn(cur), body = { message, content: P.gh.enc(JSON.stringify(next, null, 2) + '\n') }; if (sha) body.sha = sha;
    const w = await fetch(url, { method: 'PUT', headers: H, body: JSON.stringify(body) });
    if (!w.ok) throw Error(w.status == 409 ? 'Someone else saved at the same moment. Press save again.' : w.status == 403 || w.status == 404 ? `That key can't write to ${c.repo}. It needs "Contents: Read and write" for this repo.` : 'GitHub said ' + w.status + ' when saving.');
    return next;
  }
};

// ---- 30 m grid: the city as pixels ----
P.CELL = 30;   // metres on the ground per square
// every GPS second lands in a square; squares remember who was there and how stressed they were (vs their own normal)
P.gridOf = (walks, cell = P.CELL) => {
  const lat0 = walks.length ? walks[0].gpx.pts[0].lat : 40.8, dLat = cell / 111320, dLon = cell / (111320 * Math.cos(lat0 * Math.PI / 180)), cells = new Map();
  walks.forEach(w => { const who = w.entry.who; w.gpx.pts.forEach(q => {
    const k = Math.floor(q.lat / dLat) + ',' + Math.floor(q.lon / dLon); let c = cells.get(k);
    if (!c) cells.set(k, c = { sum: 0, n: 0, st: 0, secs: 0, who: new Map() });
    c.secs++; if (!c.who.has(who)) c.who.set(who, new Set()); c.who.get(who).add(w.entry.id);
    const r = P.readingAt(w.gpx, w.log, q.s); if (!r || r.off || r.rise == null) return; c.sum += r.rise; c.n++; c.st += r.st == 1 }) });
  return { cells, dLat, dLon };
};
// draw a grid as crisp square pixels; calm=true greys out everything except calmer-than-normal squares
P.drawGrid = (layer, g, { calm = false, tip } = {}) => {
  const b = []; g.cells.forEach((c, k) => {
    const [i, j] = k.split(',').map(Number), avg = c.n ? c.sum / c.n : null, frac = c.n ? c.st / c.n : 0;
    let color = avg == null ? P.NODATA : frac >= .5 ? P.scheme.flag : P.rampColor(avg), op = avg == null ? .35 : .62 + .36 * Math.min(1, c.n / 20);
    if (calm && !(avg != null && c.n >= 5 && avg < 0 && frac < .1)) { color = '#cbbde9'; op = .75 }
    const sq = [[i * g.dLat, j * g.dLon], [(i + 1) * g.dLat, (j + 1) * g.dLon]]; b.push(sq[0], sq[1]);
    const r = L.rectangle(sq, { stroke: false, fillColor: color, fillOpacity: op });
    if (tip) r.bindTooltip(() => tip(c, avg, frac), { sticky: true, className: 'gridtip', direction: 'top', offset: [0, -8] });
    r.addTo(layer) });
  return b;
};
P.feel = avg => avg == null ? 'no reading' : avg <= -4 ? 'much calmer than usual' : avg <= -1 ? 'calmer than usual' : avg < 1.5 ? 'about normal' : avg < 5 ? 'a bit stressier than usual' : 'much stressier than usual';
P.raster = (map, on) => map.getContainer().classList.toggle('raster', !!on);
P.loadWalk = async w => {
  const get = async u => { const r = await fetch(u); if (!r.ok) throw Error('Could not load ' + u); return r.text() };
  const [g, c] = await Promise.all([get(w.gpx), w.csv ? get(w.csv) : null]);
  return { entry: w, gpx: P.parseGPX(g), log: c ? P.parseCSV(c) : null };
};
P.param = k => new URLSearchParams(location.search).get(k);

// ---- the pink glitter map ----
P.makeMap = el => {
  const map = L.map(el, { preferCanvas: true, zoomSnap: .25 });
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  const SRC = [
    [ESRI + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors' }],
    ['https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }]];
  let si = 0, tl = null, lbl = null;
  const use = i => {
    if (tl) map.removeLayer(tl); if (lbl) { map.removeLayer(lbl); lbl = null } let ok = 0, bad = 0;
    tl = L.tileLayer(SRC[i][0], SRC[i][1]).addTo(map); tl.bringToBack();
    if (i == 0) lbl = L.tileLayer(ESRI + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }).addTo(map);
    tl.on('tileload', () => ok++);
    tl.on('tileerror', () => { if (++bad >= 3 && !ok && si < SRC.length - 1) { si++; use(si) } });
  };
  use(0);
  const g = document.createElement('div'); g.className = 'glitter';
  const cols = ['#fff', '#fff', '#b56bff', '#8f00ff', '#c4f02a', '#c9c5dc']; let h = '';
  for (let i = 0; i < 34; i++) h += `<i style="left:${(Math.random() * 100).toFixed(1)}%;top:${(Math.random() * 100).toFixed(1)}%;--s:${6 + Math.random() * 12 | 0}px;--c:${cols[i % 5]};--d:${(1.6 + Math.random() * 2.4).toFixed(2)}s;animation-delay:-${(Math.random() * 4).toFixed(2)}s"></i>`;
  g.innerHTML = h; map.getContainer().appendChild(g);
  new ResizeObserver(() => map.invalidateSize()).observe(map.getContainer());
  return map;
};
// draw one walk's route coloured by stress into a layer; returns the segment lines
P.drawRoute = (layer, walk, { weight = 6, opacity = 1, halo = true, offset = 0 } = {}) => {
  const p = walk.gpx.pts, ll = p.map(q => [q.lat, q.lon]);
  if (halo) L.polyline(ll, { color: '#fff', weight: weight + 3, opacity: Math.min(1, opacity + .2), lineCap: 'round', lineJoin: 'round', interactive: false }).addTo(layer);
  const segs = [];
  for (let i = 1; i < p.length; i++) { const r = P.readingAt(walk.gpx, walk.log, p[i].s, offset), nd = P.noData(r);
    segs.push(L.polyline([ll[i - 1], ll[i]], { color: P.col(r), weight: nd ? Math.max(2, weight - 3) : weight, opacity, dashArray: nd ? '4 7' : null, lineCap: 'round', interactive: false }).addTo(layer)) }
  return { ll, segs };
};

// ---- shared header ----
P.nav = (walkers, active) => {
  const el = document.getElementById('nav'); if (!el) return;
  el.innerHTML = `<a class="logo" href="./">PURSE ✦</a><a class="pill" href="./"${active == 'home' ? ' aria-current="page"' : ''}>Home</a>` +
    Object.entries(walkers || {}).filter(([k, v]) => v.group != 'friend').map(([k, v]) => `<a class="pill" href="walker.html?who=${encodeURIComponent(k)}"${active == k ? ' aria-current="page"' : ''}>${P.esc(v.name)}'s walks</a>`).join('') +
    (Object.values(walkers || {}).some(v => v.group == 'friend') ? `<a class="pill" href="./#friends"${walkers[active] && walkers[active].group == 'friend' ? ' aria-current="page"' : ''}>Friends</a>` : '');
};
// ---- the turtle, bunny and gerbil walking together at the bottom of every page ----
P.petRow = () => {
  if (document.querySelector('.petrow')) return;
  const row = document.createElement('div'); row.className = 'petrow'; row.setAttribute('aria-label', 'The three purse pets: turtle, bunny and gerbil');
  const order = [1, 0, 2], draw = f => { row.innerHTML = order.map((id, i) => `<figure>${P.petSVG(id, (f + i) % 2 ? 'b' : 'a', 6).html}<figcaption>${P.PETS[id].name}</figcaption></figure>`).join('') };
  draw(0); document.body.appendChild(row);
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) { let f = 0; setInterval(() => draw(++f), 520) }
};
// chrome titles: copy each h1's text into data-text so CSS can draw the chrome rim behind it
P.chromeTitles = () => document.querySelectorAll('h1').forEach(h => { const sync = () => { if (h.dataset.text !== h.textContent) h.dataset.text = h.textContent }; sync(); new MutationObserver(sync).observe(h, { childList: true, characterData: true, subtree: true }) });
// floating bubble for observation notes (works inside scrolling lists too)
P.noteTips = () => {
  const tip = document.createElement('div'); tip.className = 'floattip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  const show = el => { tip.textContent = el.dataset.obs; tip.classList.add('on'); const r = el.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
    tip.style.left = Math.max(8, Math.min(innerWidth - tw - 8, r.left)) + 'px'; tip.style.top = (r.top - th - 8 < 8 ? r.bottom + 8 : r.top - th - 8) + 'px' };
  const hide = () => tip.classList.remove('on');
  const on = e => { const el = e.target.closest && e.target.closest('[data-obs]'); el ? show(el) : hide() };
  document.addEventListener('mouseover', on); document.addEventListener('focusin', on); document.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', e => e.key == 'Escape' && hide());
};
const ready = () => { P.petRow(); P.legend(); P.chromeTitles(); P.noteTips() };
if (document.readyState == 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
return P;
})();
