/* Host = laptop / groot scherm. Houdt de volledige spelstatus bij. */
'use strict';

const H = {
  lang: storeGet('nyq_host_lang', 'nl'),
  secs: storeGet('nyq_secs', 20),
  perRoundK: 1,
  bank: null,
  peer: null,
  code: null,
  players: new Map(), // pid -> {pid,name,lang,conn,topics,score,roundStart,connected}
  phase: 'setup',
  plan: null, // [{def, slots:[...]}]
  r: 0, qi: 0,
  cur: null, // huidige vraag-instantie
  answers: new Map(),
  results: null,
  qStart: 0, qDur: 0, timerRaf: 0, qTimeout: 0,
  usedThisGame: new Set(),
  usedEver: new Set(storeGet('nyq_used', [])),
  reported: storeGet('nyq_reported', []),
  imgCache: new Map(),
};
const app = document.getElementById('app');
const T = (k, v) => tr(H.lang, k, v);
const L = (obj) => obj[H.lang] || obj.nl;

/* ---------- opstart ---------- */
async function hostInit() {
  document.body.classList.add('host');
  const res = await fetch('data/bank.json', { cache: 'no-cache' });
  H.bank = await res.json();
  const rep = new Set(H.reported.map((r) => r.id));
  H.bank.questions = H.bank.questions.filter((q) => !rep.has(q.id));
  H.catById = Object.fromEntries(H.bank.categories.map((c) => [c.id, c]));
  renderSetup();
}

function renderSetup() {
  H.phase = 'setup';
  const langBtn = (l, label) => el('button', { class: 'btn ' + (H.lang === l ? 'primary' : 'ghost'),
    onclick: () => { H.lang = l; storeSet('nyq_host_lang', l); renderSetup(); } }, label);
  const repN = H.reported.length;
  app.replaceChildren(el('div', { class: 'setup center' },
    el('div', { class: 'logo' }, '🎉'),
    el('h1', null, T('title')),
    el('p', { class: 'muted' }, T('questionsInBank', { n: H.bank.questions.length })),
    el('div', { class: 'row' }, el('span', null, T('screenLang') + ':'), langBtn('nl', '🇧🇪 Nederlands'), langBtn('en', '🇬🇧 English')),
    el('button', { class: 'btn primary big', onclick: startPeer }, T('newGame')),
    repN ? el('p', { class: 'muted small' }, T('reportedCount', { n: repN }), ' · ',
      el('a', { href: '#', onclick: (e) => { e.preventDefault(); downloadReported(); } }, T('downloadReported'))) : null,
    el('p', { class: 'muted small' }, 'v' + APP_VERSION),
  ));
}

function downloadReported() {
  const blob = new Blob([JSON.stringify(H.reported, null, 2)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: 'gemelde-vragen.json' });
  document.body.append(a); a.click(); a.remove();
}

function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 5; i++) s += abc[Math.floor(Math.random() * abc.length)];
  return s;
}

function startPeer() {
  keepAwake();
  app.replaceChildren(el('div', { class: 'center' }, el('h2', null, T('connecting'))));
  H.code = newCode();
  const peer = new Peer(ID_PREFIX + H.code, peerOptions());
  H.peer = peer;
  peer.on('open', () => { H.phase = 'lobby'; renderLobby(); });
  peer.on('connection', onConnection);
  peer.on('disconnected', () => { setTimeout(() => { if (!peer.destroyed) peer.reconnect(); }, 1500); });
  peer.on('error', (err) => {
    console.warn('peer error', err.type, err);
    if (err.type === 'unavailable-id') { peer.destroy(); startPeer(); }
    else if (H.phase === 'setup' || !peer.open) {
      app.replaceChildren(el('div', { class: 'center' }, el('h2', null, '⚠️ ' + err.type),
        el('p', null, String(err.message || err)), el('button', { class: 'btn', onclick: () => location.reload() }, 'OK')));
    }
  });
}

function joinUrl() {
  const u = new URL(location.href);
  const keep = u.searchParams.get('peer');
  u.search = '';
  u.hash = '';
  u.searchParams.set('join', H.code);
  if (keep) u.searchParams.set('peer', keep);
  return u.toString();
}

/* ---------- netwerk ---------- */
function onConnection(conn) {
  conn.on('data', (msg) => { try { onMessage(conn, msg); } catch (e) { console.error(e); } });
  conn.on('close', () => {
    for (const p of H.players.values()) {
      if (p.conn === conn) { p.connected = false; refreshHostLive(); }
    }
  });
  conn.on('error', (e) => console.warn('conn error', e));
}

function send(p, msg) {
  if (p.conn && p.conn.open) { try { p.conn.send(msg); } catch (e) { console.warn(e); } }
}

function onMessage(conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    const pid = String(m.pid || '').slice(0, 40);
    const name = String(m.name || '').trim().slice(0, 20);
    const lang = m.lang === 'en' ? 'en' : 'nl';
    let p = H.players.get(pid);
    if (!p) {
      if (H.phase !== 'lobby') { conn.send({ t: 'reject', reason: 'gameBusy' }); return; }
      if (H.players.size >= MAX_PLAYERS) { conn.send({ t: 'reject', reason: 'gameFull' }); return; }
      if (!name) return;
      if ([...H.players.values()].some((x) => norm(x.name) === norm(name))) { conn.send({ t: 'reject', reason: 'nameTaken' }); return; }
      p = { pid, name, lang, conn, topics: null, score: 0, roundStart: 0, connected: true };
      H.players.set(pid, p);
    } else {
      if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch (e) { /* */ } }
      p.conn = conn; p.connected = true; p.lang = lang;
    }
    send(p, { t: 'welcome', pid, name: p.name, code: H.code,
      categories: H.bank.categories, available: availableChoices(), topics: p.topics });
    sendView(p);
    refreshHostLive();
    return;
  }
  const p = [...H.players.values()].find((x) => x.conn === conn);
  if (!p) return;
  if (m.t === 'lang') { p.lang = m.lang === 'en' ? 'en' : 'nl'; sendView(p); }
  else if (m.t === 'topics' && H.phase === 'lobby') {
    const v = validateTopics(m.topics);
    if (v) { p.topics = v; sendView(p); refreshHostLive(); }
  } else if (m.t === 'answer') onAnswer(p, m);
}

function availableChoices() {
  // welke keuzes hebben vragen (voor ✅/❌ op de gsm)
  const out = {};
  for (const c of H.bank.categories) {
    if (!c.choices) continue;
    out[c.id] = c.choices.filter((ch) => H.bank.questions.some((q) => q.cat === c.id && q.choice === ch.id)).map((ch) => ch.id);
  }
  return out;
}

function validateTopics(list) {
  if (!Array.isArray(list) || list.length !== TOPIC_COUNT) return null;
  const seen = new Set();
  const out = [];
  for (const t of list) {
    const cat = H.catById[t && t.cat];
    if (!cat || seen.has(cat.id)) return null;
    seen.add(cat.id);
    let choices = [];
    if (cat.choices) {
      const ok = new Set(cat.choices.map((c) => c.id));
      choices = [...new Set((t.choices || []).filter((c) => ok.has(c)))];
      if (choices.length < 1 || choices.length > MAX_CHOICES) return null;
    }
    out.push({ cat: cat.id, choices });
  }
  return out;
}

/* ---------- views naar de gsm's ---------- */
function sendView(p) { send(p, { t: 'view', v: viewFor(p) }); }
function broadcastViews() { for (const p of H.players.values()) sendView(p); }

function rankOf(p) {
  const list = [...H.players.values()];
  return 1 + list.filter((x) => x.score > p.score).length;
}

function viewFor(p) {
  const lang = p.lang;
  const base = { phase: H.phase, score: p.score, name: p.name };
  if (H.phase === 'lobby') return Object.assign(base, { topics: p.topics });
  if (H.phase === 'roundIntro') {
    const def = H.plan[H.r].def;
    return Object.assign(base, { round: H.r + 1, rounds: ROUNDS.length, roundName: def[lang], icon: def.icon, rules: def.rules[lang] });
  }
  if (H.phase === 'question' && H.cur) {
    const c = H.cur;
    const a = H.answers.get(p.pid);
    return Object.assign(base, {
      key: c.key, kind: c.kind, text: c.textFor(lang), opts: c.optsFor(lang), hints: c.hintsFor(lang),
      hintAt: c.hintAt, unit: c.unitFor(lang), emoji: c.q.emoji || null,
      elapsed: Date.now() - H.qStart, dur: H.qDur,
      answered: a ? a.val : null, qn: H.qi + 1, qTotal: H.plan[H.r].slots.length,
    });
  }
  if (H.phase === 'reveal' && H.cur && H.results) {
    const res = H.results.get(p.pid) || { pts: 0, correct: false };
    const a = H.answers.get(p.pid);
    return Object.assign(base, {
      kind: H.cur.kind, correct: res.correct, pts: res.pts, fastest: res.fastest,
      correctText: H.cur.correctTextFor(lang), yourText: a ? H.cur.answerTextFor(a.val, lang) : null,
    });
  }
  if (H.phase === 'standings' || H.phase === 'final') {
    return Object.assign(base, { rank: rankOf(p), total: H.players.size, round: H.r + 1 });
  }
  return base;
}

/* ---------- lobby ---------- */
let lobbyEls = null;
function renderLobby() {
  H.phase = 'lobby';
  const url = joinUrl();
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const qrBox = el('div', { class: 'qr' });
  qrBox.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); // gegenereerde SVG, geen invoer van anderen
  const list = el('div', { class: 'plist' });
  const perSel = el('select', { class: 'sel', onchange: (e) => { H.perRoundK = Number(e.target.value); refreshHostLive(); } });
  const perHint = el('span', { class: 'muted small' });
  const secSel = el('select', { class: 'sel', onchange: (e) => { H.secs = Number(e.target.value); storeSet('nyq_secs', H.secs); } },
    [10, 15, 20, 25, 30, 45, 60].map((s) => el('option', { value: s, selected: s === H.secs }, s + ' s')));
  const startBtn = el('button', { class: 'btn primary big', onclick: startGame }, T('start'));
  const reason = el('p', { class: 'muted' });
  app.replaceChildren(el('div', { class: 'lobby' },
    el('div', { class: 'lobby-left' },
      el('h1', null, '🎉 ' + T('title')),
      el('h2', null, T('scanToJoin')), qrBox,
      el('p', { class: 'muted small' }, T('orGoTo'), ' ', el('span', { class: 'mono' }, url)),
      el('p', null, T('gameCode') + ': ', el('b', { class: 'mono big-code' }, H.code))),
    el('div', { class: 'lobby-right' },
      el('h2', null, T('players'), ' ', el('span', { class: 'pcount' })), list,
      el('div', { class: 'settings' },
        el('label', null, T('perRound'), perSel, perHint),
        el('label', null, T('secsPerQ'), secSel)),
      startBtn, reason)));
  lobbyEls = { list, perSel, perHint, startBtn, reason, count: app.querySelector('.pcount') };
  refreshHostLive();
}

function refreshHostLive() {
  if (H.phase === 'lobby' && lobbyEls) {
    const ps = [...H.players.values()];
    lobbyEls.count.textContent = `(${ps.length})`;
    lobbyEls.list.replaceChildren(...(ps.length ? ps.map((p) => el('div', { class: 'pitem' + (p.connected ? '' : ' off') },
      el('span', { class: 'pname' }, p.name), el('span', { class: 'flag' }, p.lang === 'en' ? '🇬🇧' : '🇧🇪'),
      el('span', { class: 'pstat ' + (p.topics ? 'ok' : '') }, !p.connected ? T('offline') : p.topics ? '✅ ' + T('ready') : '⏳ ' + T('choosingTopics')),
      el('button', { class: 'x', title: T('kick'), onclick: () => kick(p) }, '✕'))) : [el('p', { class: 'muted' }, T('noPlayers'))]));
    const n = ps.length;
    const prev = H.perRoundK;
    if (n < MIN_PLAYERS) {
      lobbyEls.perSel.disabled = true;
      lobbyEls.perSel.replaceChildren(el('option', null, '—'));
      lobbyEls.perHint.textContent = '';
    } else {
      lobbyEls.perSel.disabled = false;
      lobbyEls.perSel.replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 8].map((k) =>
        el('option', { value: k, selected: k === prev }, String(k * n))));
      lobbyEls.perHint.textContent = T('perPlayer', { k: prev }) + ' · ' + T('totalQ', { n: prev * n * ROUNDS.length });
    }
    const ready = ps.length >= MIN_PLAYERS && ps.every((p) => p.topics);
    lobbyEls.startBtn.disabled = !ready;
    lobbyEls.reason.textContent = ps.length < MIN_PLAYERS ? T('needPlayers', { n: MIN_PLAYERS }) : !ready ? T('waitTopics') : '';
  } else if (H.phase === 'question') {
    updateAnsweredCount();
  }
}

function kick(p) {
  if (!confirm(T('confirmKick', { name: p.name }))) return;
  send(p, { t: 'reject', reason: 'kicked' });
  H.players.delete(p.pid);
  setTimeout(() => { try { p.conn && p.conn.close(); } catch (e) { /* */ } }, 300);
  refreshHostLive();
}

/* ---------- planning: onderwerpen over rondes verdelen ---------- */
function assignRounds(players) {
  // elke speler: permutatie van zijn 5 onderwerpen over 5 rondes,
  // zodat dezelfde categorie zo weinig mogelijk in dezelfde ronde valt.
  const R = ROUNDS.length;
  const cost = (perms) => {
    let c = 0;
    for (let r = 0; r < R; r++) {
      const cnt = {};
      for (let i = 0; i < players.length; i++) {
        const cat = players[i].topics[perms[i][r]].cat;
        cnt[cat] = (cnt[cat] || 0) + 1;
      }
      for (const k in cnt) c += (cnt[k] * (cnt[k] - 1)) / 2;
    }
    return c;
  };
  let best = null, bestCost = Infinity;
  for (let restart = 0; restart < 30 && bestCost > 0; restart++) {
    const perms = players.map(() => shuffle([0, 1, 2, 3, 4]));
    let cur = cost(perms);
    for (let it = 0; it < 400 && cur > 0; it++) {
      const i = Math.floor(Math.random() * players.length);
      const a = Math.floor(Math.random() * R), b = Math.floor(Math.random() * R);
      if (a === b) continue;
      [perms[i][a], perms[i][b]] = [perms[i][b], perms[i][a]];
      const c = cost(perms);
      if (c <= cur) cur = c; else [perms[i][a], perms[i][b]] = [perms[i][b], perms[i][a]];
    }
    if (cur < bestCost) { bestCost = cur; best = perms.map((p) => p.slice()); }
  }
  return best;
}

function pickQuestion(topic, types, exclude) {
  // volgorde: willekeurige keuze van de speler → algemene vragen van de categorie → hele categorie → alles
  const qs = H.bank.questions;
  const okType = (q) => types.includes(q.type) && !exclude.has(q.id);
  const choice = topic.choices.length ? pick(topic.choices) : null;
  const tiers = [];
  if (choice) {
    tiers.push(qs.filter((q) => okType(q) && q.cat === topic.cat && q.choice === choice));
    tiers.push(qs.filter((q) => okType(q) && q.cat === topic.cat && topic.choices.includes(q.choice)));
    tiers.push(qs.filter((q) => okType(q) && q.cat === topic.cat && !q.choice));
  }
  tiers.push(qs.filter((q) => okType(q) && q.cat === topic.cat));
  tiers.push(qs.filter((q) => okType(q)));
  for (const tier of tiers) {
    if (!tier.length) continue;
    const fresh = tier.filter((q) => !H.usedEver.has(q.id));
    return pick(fresh.length ? fresh : tier);
  }
  return null;
}

function buildPlan() {
  const players = [...H.players.values()].filter((p) => p.topics);
  const perms = assignRounds(players);
  H.usedThisGame = new Set();
  return ROUNDS.map((def, r) => {
    const slots = [];
    players.forEach((p, i) => {
      const topic = p.topics[perms[i][r]];
      for (let k = 0; k < H.perRoundK; k++) slots.push({ pid: p.pid, owner: p.name, topic, types: def.types });
    });
    shuffle(slots);
    // spreid: niet twee keer na elkaar hetzelfde onderwerp van dezelfde speler als het kan
    for (let i = 1; i < slots.length; i++) {
      if (slots[i].pid === slots[i - 1].pid) {
        const j = slots.findIndex((s, x) => x > i && s.pid !== slots[i - 1].pid);
        if (j > 0) [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    for (const s of slots) fillSlot(s);
    return { def, slots };
  });
}

function fillSlot(slot) {
  // gokronde: mix van schatten en wie/wat ben ik
  let types = slot.types;
  if (types.length > 1) types = shuffle(types.slice());
  let q = null;
  for (const t of types) { q = pickQuestion(slot.topic, [t], H.usedThisGame); if (q && q.cat === slot.topic.cat) break; }
  if (!q) q = pickQuestion(slot.topic, slot.types, H.usedThisGame);
  if (!q) q = pickQuestion(slot.topic, slot.types, new Set());
  slot.q = q;
  if (q) H.usedThisGame.add(q.id);
}

/* ---------- vraag-instanties ---------- */
function makeInstance(slot) {
  const q = slot.q;
  const inst = { q, slot, key: q.id + '-' + Date.now().toString(36), hintAt: null };
  const lg = (l) => q[l] || q.nl;
  if (q.type === 'tf') {
    inst.kind = 'tf';
    inst.correctIdx = q.ans ? 0 : 1;
    inst.optsFor = (l) => [tr(l, 'trueTxt'), tr(l, 'falseTxt')];
  } else if (q.type === 'gs') {
    inst.kind = 'number';
    inst.optsFor = () => null;
  } else {
    inst.kind = 'choice';
    inst.order = shuffle([0, 1, 2, 3]);
    inst.correctIdx = inst.order.indexOf(0);
    inst.optsFor = (l) => inst.order.map((i) => lg(l).o[i]);
  }
  inst.textFor = (l) => q.type === 'rb' ? tr(l, 'rebusQ') : q.type === 'wb' ? tr(l, 'whoAmI') : lg(l).q;
  inst.hintsFor = (l) => q.type === 'wb' ? lg(l).h : null;
  if (q.type === 'wb') inst.hintAt = [0, 1 / 3, 2 / 3];
  inst.unitFor = (l) => q.type === 'gs' ? lg(l).u : null;
  inst.correctTextFor = (l) => {
    if (inst.kind === 'number') return formatNum(q.num, l) + ' ' + lg(l).u;
    return inst.optsFor(l)[inst.correctIdx];
  };
  inst.answerTextFor = (v, l) => {
    if (inst.kind === 'number') return formatNum(v, l);
    const o = inst.optsFor(l);
    return o[v] != null ? o[v] : '';
  };
  return inst;
}

/* ---------- spelverloop ---------- */
function startGame() {
  const ps = [...H.players.values()];
  if (ps.length < MIN_PLAYERS || !ps.every((p) => p.topics)) return;
  keepAwake();
  for (const p of ps) { p.score = 0; p.roundStart = 0; }
  H.plan = buildPlan();
  H.r = 0;
  renderRoundIntro();
}

function renderRoundIntro() {
  H.phase = 'roundIntro';
  const def = H.plan[H.r].def;
  for (const p of H.players.values()) p.roundStart = p.score;
  const btn = el('button', { class: 'btn primary big', onclick: () => beginRound() }, T('startRound'));
  app.replaceChildren(el('div', { class: 'center intro' },
    el('div', { class: 'muted' }, `${T('round')} ${H.r + 1} ${T('of')} ${ROUNDS.length}`),
    el('div', { class: 'logo' }, def.icon),
    el('h1', null, L(def)),
    el('p', { class: 'lead' }, L(def.rules)),
    el('p', { class: 'muted' }, `${H.plan[H.r].slots.length} ${T('question').toLowerCase()}${H.lang === 'nl' ? 'en' : 's'}`),
    btn));
  setPrimary(btn);
  broadcastViews();
  if (def.id === 'foto') preloadImages(H.plan[H.r].slots);
}

async function beginRound() {
  const def = H.plan[H.r].def;
  if (def.id === 'foto') {
    app.replaceChildren(el('div', { class: 'center' }, el('h2', null, T('loadingImages'))));
    await preloadImages(H.plan[H.r].slots);
  }
  H.qi = 0;
  showQuestion();
}

/* foto's via de Wikipedia-API (gratis, geen sleutel) */
function wikiImage(title) {
  if (H.imgCache.has(title)) return H.imgCache.get(title);
  const url = 'https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages&piprop=thumbnail&pithumbsize=1200&titles=' + encodeURIComponent(title.replace(/_/g, ' '));
  const pr = fetch(url).then((r) => r.json()).then((j) => {
    const pages = j && j.query && j.query.pages;
    const pg = pages && Object.values(pages)[0];
    const src = pg && pg.thumbnail && pg.thumbnail.source;
    if (!src || !/^https:\/\//.test(src)) return null;
    return new Promise((ok) => { const img = new Image(); img.onload = () => ok(src); img.onerror = () => ok(null); img.src = src; });
  }).catch(() => null);
  H.imgCache.set(title, pr);
  return pr;
}

async function preloadImages(slots) {
  const tries = 4;
  await Promise.all(slots.map(async (s) => {
    for (let i = 0; i < tries && s.q && s.q.type === 'ph'; i++) {
      const src = await withTimeout(wikiImage(s.q.wiki), 8000);
      if (src) { s.img = src; return; }
      // geen foto → andere fotovraag kiezen
      H.usedThisGame.add(s.q.id);
      fillSlot(s);
    }
    // nog steeds geen foto (bv. geen internet naar Wikipedia) → gewone meerkeuzevraag over hetzelfde onderwerp
    if (s.q && s.q.type === 'ph' && !s.img) {
      const q = pickQuestion(s.topic, ['mc'], H.usedThisGame);
      if (q) { s.q = q; H.usedThisGame.add(q.id); }
    }
  }));
}
function withTimeout(p, ms) { return Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), ms))]); }

let qEls = null;
function showQuestion() {
  clearTimers();
  const slot = H.plan[H.r].slots[H.qi];
  if (!slot.q) { fillSlot(slot); }
  if (!slot.q) { nextAfterReveal(); return; }
  H.cur = makeInstance(slot);
  H.answers = new Map();
  H.results = null;
  H.phase = 'question';
  const base = H.secs;
  H.qDur = (slot.q.type === 'gs' || slot.q.type === 'wb' ? Math.round(base * 1.5) : base) * 1000;
  H.qStart = Date.now();
  H.usedEver.add(slot.q.id);
  storeSet('nyq_used', [...H.usedEver].slice(-5000));
  renderQuestionScreen(false);
  broadcastViews();
  tick();
  H.qTimeout = setTimeout(endQuestion, H.qDur + 400);
}

function topicLabel(slot, q) {
  const cat = H.catById[q.cat];
  let s = cat.icon + ' ' + L(cat);
  if (q.choice && cat.choices) {
    const ch = cat.choices.find((c) => c.id === q.choice);
    if (ch) s += ' · ' + L(ch);
  }
  return s;
}

function renderQuestionScreen(reveal) {
  const c = H.cur, q = c.q, slot = c.slot, def = H.plan[H.r].def;
  const header = el('div', { class: 'qhead' },
    el('span', null, `${def.icon} ${L(def)} · ${T('question')} ${H.qi + 1}/${H.plan[H.r].slots.length}`),
    el('span', { class: 'topic' }, topicLabel(slot, q), el('small', null, ' — ' + T('topicOf', { name: slot.owner }))));
  const body = el('div', { class: 'qbody' });
  if (q.type === 'rb') body.append(el('div', { class: 'emoji-big' }, q.emoji));
  if (q.type === 'ph' && slot.img) body.append(el('div', { class: 'photo' }, el('img', { src: slot.img, alt: '' })));
  const text = c.textFor(H.lang);
  if (text) body.append(el('div', { class: 'qtext' + (q.type === 'ph' || q.type === 'rb' ? ' smaller' : '') }, text));
  if (q.type === 'wb') {
    const hs = c.hintsFor(H.lang);
    body.append(el('div', { class: 'hints' }, hs.map((h, i) => el('div', { class: 'hint', 'data-i': i }, `${i + 1}. ${h}`))));
  }
  if (q.type === 'gs' && !reveal) body.append(el('div', { class: 'qtext smaller muted' }, '✍️ ' + T('guessHint') + (c.unitFor(H.lang) ? ` (${c.unitFor(H.lang)})` : '')));

  let optsBox = null;
  const counts = [0, 0, 0, 0];
  if (reveal) for (const a of H.answers.values()) if (typeof a.val === 'number' && counts[a.val] != null) counts[a.val]++;
  if (c.kind !== 'number') {
    const opts = c.optsFor(H.lang);
    optsBox = el('div', { class: 'opts n' + opts.length }, opts.map((o, i) => el('div', {
      class: `opt ${OPT_STYLE[i].cls}` + (reveal ? (i === c.correctIdx ? ' right' : ' dim') : '') },
    el('span', { class: 'shape' }, c.kind === 'tf' ? (i === 0 ? '✔' : '✘') : OPT_STYLE[i].shape),
    el('span', { class: 'otext' }, o),
    reveal ? el('span', { class: 'ocount' }, counts[i]) : null)));
  }
  const footer = el('div', { class: 'qfoot' });
  let timerBar = null, timerNum = null, ansCount = null;
  if (!reveal) {
    timerBar = el('div', { class: 'tbar' }, el('div', { class: 'tfill' }));
    timerNum = el('div', { class: 'tnum' });
    ansCount = el('div', { class: 'acount' });
    const other = el('button', { class: 'btn ghost', onclick: otherQuestion }, '🔄 ' + T('otherQ'));
    const stop = el('button', { class: 'btn ghost', onclick: endQuestion }, '⏹ ' + T('stopTime'));
    footer.append(el('div', { class: 'tline' }, timerNum, timerBar), el('div', { class: 'row' }, ansCount, other, stop));
  } else {
    footer.append(renderResults());
    const last = H.qi + 1 >= H.plan[H.r].slots.length;
    const next = el('button', { class: 'btn primary', onclick: nextAfterReveal },
      last ? (H.r + 1 >= ROUNDS.length ? T('toFinal') : T('toStandings')) : T('nextQ'));
    const isRep = H.reported.some((r) => r.id === q.id);
    const rep = el('button', { class: 'btn ghost', disabled: isRep, onclick: (e) => { reportQ(q); e.target.textContent = T('reported'); e.target.disabled = true; } },
      isRep ? T('reported') : '🚩 ' + T('report'));
    footer.append(el('div', { class: 'row end' }, rep, next));
    setPrimary(next);
  }
  app.replaceChildren(el('div', { class: 'qscreen' + (reveal ? ' reveal' : '') }, header, body, optsBox, footer));
  qEls = { timerBar, timerNum, ansCount };
  if (q.type === 'wb') updateHints(reveal ? 1 : 0);
  updateAnsweredCount();
}

function renderResults() {
  const c = H.cur;
  const rows = [...H.players.values()].map((p) => {
    const a = H.answers.get(p.pid), r = H.results.get(p.pid) || { pts: 0 };
    return { p, a, r };
  });
  if (c.kind === 'number') {
    rows.sort((x, y) => (x.a ? Math.abs(x.a.val - c.q.num) : Infinity) - (y.a ? Math.abs(y.a.val - c.q.num) : Infinity));
  } else {
    rows.sort((x, y) => (y.r.pts - x.r.pts) || ((x.a ? x.a.t : 1e9) - (y.a ? y.a.t : 1e9)));
  }
  const box = el('div', { class: 'results' });
  if (c.kind === 'number') box.append(el('div', { class: 'answer-big' }, T('correctAnswer') + ': ', el('b', null, c.correctTextFor(H.lang))));
  box.append(el('div', { class: 'rlist' }, rows.map(({ p, a, r }) => el('div', { class: 'ritem ' + (r.pts > 0 ? 'good' : 'bad') },
    el('span', { class: 'rname' }, (r.pts > 0 ? '✅ ' : '❌ ') + p.name),
    c.kind === 'number' ? el('span', { class: 'rval' }, a ? formatNum(a.val, H.lang) : T('noAnswer')) : (!a ? el('span', { class: 'rval muted' }, T('noAnswer')) : null),
    r.fastest ? el('span', { class: 'bolt' }, '⚡ ' + T('fastest')) : null,
    el('span', { class: 'rpts' }, r.pts ? `+${r.pts}` : '')))));
  return box;
}

function tick() {
  cancelAnimationFrame(H.timerRaf);
  const step = () => {
    if (H.phase !== 'question' || !qEls || !qEls.timerBar) return;
    const left = Math.max(0, H.qDur - (Date.now() - H.qStart));
    qEls.timerBar.firstChild.style.width = (100 * left / H.qDur) + '%';
    qEls.timerNum.textContent = Math.ceil(left / 1000);
    qEls.timerBar.classList.toggle('urgent', left < 5000);
    if (H.cur.q.type === 'wb') updateHints((Date.now() - H.qStart) / H.qDur);
    H.timerRaf = requestAnimationFrame(step);
  };
  step();
}

function updateHints(frac) {
  document.querySelectorAll('.hint').forEach((h, i) => h.classList.toggle('shown', frac >= H.cur.hintAt[i] - 0.001));
}

function connectedPlayers() { return [...H.players.values()].filter((p) => p.connected); }

function updateAnsweredCount() {
  if (qEls && qEls.ansCount) qEls.ansCount.textContent = T('answered', { a: H.answers.size, b: connectedPlayers().length });
}

function onAnswer(p, m) {
  if (H.phase !== 'question' || !H.cur || m.key !== H.cur.key || H.answers.has(p.pid)) return;
  const t = Date.now() - H.qStart;
  if (t > H.qDur + 1500) return;
  let val;
  if (H.cur.kind === 'number') {
    val = Number(String(m.val).replace(',', '.'));
    if (!Number.isFinite(val)) return;
  } else {
    val = Number(m.val);
    const n = H.cur.kind === 'tf' ? 2 : 4;
    if (!Number.isInteger(val) || val < 0 || val >= n) return;
  }
  H.answers.set(p.pid, { val, t });
  sendView(p);
  updateAnsweredCount();
  const conn = connectedPlayers();
  if (conn.length && conn.every((x) => H.answers.has(x.pid))) setTimeout(endQuestion, 600);
}

function clearTimers() {
  clearTimeout(H.qTimeout);
  cancelAnimationFrame(H.timerRaf);
}

function endQuestion() {
  if (H.phase !== 'question') return;
  clearTimers();
  const c = H.cur;
  const res = new Map();
  for (const p of H.players.values()) res.set(p.pid, { pts: 0, correct: false, fastest: false });
  let winners = [];
  if (c.kind === 'number') {
    let best = Infinity;
    for (const a of H.answers.values()) best = Math.min(best, Math.abs(a.val - c.q.num));
    for (const [pid, a] of H.answers) if (Math.abs(a.val - c.q.num) === best) winners.push(pid);
  } else {
    for (const [pid, a] of H.answers) if (a.val === c.correctIdx) winners.push(pid);
  }
  let fastestPid = null, fastestT = Infinity;
  for (const pid of winners) {
    const r = res.get(pid);
    if (!r) continue;
    r.correct = true; r.pts = 1;
    const t = H.answers.get(pid).t;
    if (t < fastestT) { fastestT = t; fastestPid = pid; }
  }
  if (fastestPid && res.get(fastestPid)) { res.get(fastestPid).pts += 1; res.get(fastestPid).fastest = true; }
  for (const [pid, r] of res) { const p = H.players.get(pid); if (p) p.score += r.pts; }
  H.results = res;
  H.phase = 'reveal';
  renderQuestionScreen(true);
  broadcastViews();
}

function otherQuestion() {
  if (H.phase !== 'question') return;
  const slot = H.cur.slot;
  H.usedThisGame.add(slot.q.id);
  fillSlot(slot);
  if (slot.q && slot.q.type === 'ph') {
    slot.img = null;
    clearTimers();
    app.replaceChildren(el('div', { class: 'center' }, el('h2', null, T('loadingImages'))));
    preloadImages([slot]).then(showQuestion);
  } else showQuestion();
}

function reportQ(q) {
  if (H.reported.some((r) => r.id === q.id)) return;
  H.reported.push({ id: q.id, type: q.type, cat: q.cat, choice: q.choice, nl: q.nl, en: q.en, wiki: q.wiki, emoji: q.emoji, at: new Date().toISOString() });
  storeSet('nyq_reported', H.reported);
}

function nextAfterReveal() {
  clearTimers();
  if (H.qi + 1 < H.plan[H.r].slots.length) { H.qi++; showQuestion(); return; }
  renderStandings(H.r + 1 >= ROUNDS.length);
}

function renderStandings(final) {
  H.phase = final ? 'final' : 'standings';
  const ps = [...H.players.values()].sort((a, b) => b.score - a.score);
  const rank = (p) => 1 + ps.filter((x) => x.score > p.score).length;
  let content;
  if (final) {
    const podium = el('div', { class: 'podium' }, [1, 0, 2].map((i) => {
      const p = ps[i];
      if (!p) return el('div', { class: 'pod empty' });
      const medal = ['🥇', '🥈', '🥉'][rank(p) - 1] || '';
      return el('div', { class: 'pod pos' + i }, el('div', { class: 'medal' }, medal), el('div', { class: 'pname' }, p.name),
        el('div', { class: 'pscore' }, p.score + ' ' + T('points')), el('div', { class: 'block' }, rank(p)));
    }));
    content = [el('h1', null, '🎉 ' + T('finalStandings')), podium, standingsTable(ps, rank, true),
      el('div', { class: 'row center-row' },
        el('button', { class: 'btn primary', onclick: playAgain }, T('playAgain')),
        el('button', { class: 'btn ghost', onclick: () => location.reload() }, T('newPlayers')))];
  } else {
    const next = el('button', { class: 'btn primary big', onclick: () => { H.r++; renderRoundIntro(); } }, T('nextRound') + ' →');
    setPrimary(next);
    content = [el('h1', null, '📊 ' + T('standings', { n: H.r + 1 })), standingsTable(ps, rank, false), next];
  }
  app.replaceChildren(el('div', { class: 'center standings' }, content));
  broadcastViews();
}

function standingsTable(ps, rank, final) {
  return el('div', { class: 'stable' }, ps.map((p) => el('div', { class: 'srow' },
    el('span', { class: 'srank' }, rank(p) + '.'),
    el('span', { class: 'sname' }, p.name + (p.connected ? '' : ' 💤')),
    !final ? el('span', { class: 'sdelta' }, p.score - p.roundStart > 0 ? `+${p.score - p.roundStart}` : '') : null,
    el('span', { class: 'sscore' }, p.score))));
}

function playAgain() {
  for (const p of H.players.values()) { p.score = 0; }
  H.plan = null;
  renderLobby();
  broadcastViews();
}

/* Enter / spatie = hoofdknop */
let primaryBtn = null;
function setPrimary(b) { primaryBtn = b; }
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && primaryBtn && document.body.contains(primaryBtn) && !primaryBtn.disabled
      && !['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(document.activeElement.tagName)) {
    e.preventDefault();
    primaryBtn.click();
  }
});
window.addEventListener('beforeunload', (e) => { if (H.phase !== 'setup' && H.players.size) { e.preventDefault(); e.returnValue = ''; } });
