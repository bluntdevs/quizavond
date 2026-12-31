/* Host = laptop / groot scherm. Houdt de volledige spelstatus bij. */
'use strict';

const H = {
  lang: storeGet('nyq_host_lang', 'nl'),
  roundSecs: Object.assign({}, DEFAULT_ROUND_SECS), // vaste standaardtijden, niet meer instelbaar
  mode: 'all', // This Year-modus verwijderd
  game: storeGet('nyq_game', 'quiz'), // 'quiz' | 'board' | 'boarddrink'
  jokerOn: storeGet('nyq_joker', true),
  randomTopics: storeGet('nyq_random', false),
  phoneQ: storeGet('nyq_phoneq', false),
  year: quizYear(),
  perRoundK: 0, // 0 = nog niet gekozen
  bank: null,
  pool: [],
  peer: null,
  code: null,
  players: new Map(), // pid -> {pid,name,lang,conn,topics,joker,score,roundStart,connected,skipped,lastSeen}
  phase: 'setup',
  plan: null,
  r: 0, qi: 0, ri: 0,
  cur: null,
  answers: new Map(),
  qStart: 0, qDur: 0, timerRaf: 0, qTimeout: 0,
  ready: new Set(),
  cd: null, cdOpts: null, cdTimer: 0, cdLastSec: null,
  reviewTimer: 0, reviewStart: 0, reviewBar: null,
  paused: null, // {at, manual, drops:Set, waiting:bool}
  lastUrgent: null,
  usedThisGame: new Set(),
  usedEver: new Set(storeGet('nyq_used', [])),
  reported: storeGet('nyq_reported', []),
  imgCache: new Map(),
};
const app = document.getElementById('app');
const T = (k, v) => tr(H.lang, k, v);
const L = (obj) => obj[H.lang] || obj.nl;
const IN_GAME = ['rules', 'countdown', 'question', 'review', 'standings', 'boardroll'];
function isBoard() { return H.game === 'board'; }
/* 3D-toren: alleen op de laptop, alleen in de Bordspelquiz. Lukt het niet, dan gewoon het 2D-bord. */
function use3d() { return !!(H.board && H.board.use3d && window.Board3D && Board3D.ready && !Board3D.failed); }
function ensure3D() {
  if (H.b3asked || new URLSearchParams(location.search).has('2d')) return;
  H.b3asked = true;
  const s = document.createElement('script');
  s.type = 'module'; s.src = 'js/board3d.js?v=' + APP_VERSION;
  s.onload = () => { if (window.Board3D) Board3D.load({ caption: (t, g) => showCaption(t, g), hide: hideCaption, sound: Sound, onFail: on3DFail }); };
  s.onerror = () => console.warn('3D-module niet geladen: 2D-bord');
  document.head.appendChild(s);
}
function on3DFail() {
  if (!H.board || !H.board.use3d) return;
  H.board.use3d = false;
  if (H.phase === 'boardroll' || H.phase === 'final') renderBoardScreen();
}
function phoneQOn() { return isBoard() || H.phoneQ; }

/* ---------- opstart ---------- */
async function loadBank(fresh) {
  const res = await fetch('data/bank.json' + (fresh ? '?t=' + Date.now() : ''), { cache: 'no-store' });
  H.bank = await res.json();
  const rep = new Set(H.reported.map((r) => r.id));
  H.bank.questions = H.bank.questions.filter((q) => !rep.has(q.id));
  H.catById = Object.fromEntries(H.bank.categories.map((c) => [c.id, c]));
}

function computePool() {
  H.pool = (H.mode === 'year' ? H.bank.questions.filter((q) => q.year === H.year) : H.bank.questions).filter((q) => q.type !== 'mo');
}

async function hostInit() {
  document.body.classList.add('host');
  await loadBank(false);
  addSoundButton();
  addBackButton();
  computePool();
  renderSetup();
  startPeer();
}

function addSoundButton() {
  const b = el('button', { class: 'sndbtn', title: '' });
  const upd = () => { b.textContent = Sound.on ? '🔊' : '🔇'; b.title = Sound.on ? T('soundOn') : T('soundOff'); };
  b.addEventListener('click', () => { Sound.toggle(); upd(); });
  upd();
  document.body.append(b);
}

/* Terugknop linksboven: past zich aan het huidige scherm aan */
const IN_PLAY = ['countdown', 'question', 'review', 'standings', 'boardroll'];
function backTarget() {
  if (H.phase === 'lobby') return () => renderSettings();
  if (H.phase === 'rules') return () => { H.plan = null; renderLobby(); };
  if (H.phase === 'final') return () => playAgain();
  if (IN_PLAY.includes(H.phase)) return () => { if (confirm(T('confirmStop'))) stopGame(); };
  return null;
}
function addBackButton() {
  const b = el('button', { class: 'backbtn', onclick: () => { const f = backTarget(); if (f) f(); } });
  document.body.append(b);
  const upd = () => { const on = !!backTarget(); b.style.display = on ? '' : 'none'; b.textContent = '← ' + T('back'); };
  new MutationObserver(upd).observe(app, { childList: true });
  upd();
}
function stopGame() {
  clearTimers();
  H.paused = null;
  const ov = document.querySelector('.pauseov'); if (ov) ov.remove();
  H.cd = null; H.cur = null; readyBox = null; H.board = null;
  for (const p of H.players.values()) { p.score = 0; p.roundStart = 0; p.skipped = false; }
  H.plan = null;
  renderLobby();
}

function setupQr(btnLabel, onBtn, btnDisabled, btnOnTop) {
  const btn = el('button', { class: 'btn primary big', disabled: !!btnDisabled, onclick: () => onBtn() }, btnLabel + ' →');
  const card = el('div', { class: 'setup-qr' }, el('h2', null, T('scanToJoin')),
    H.peer && H.peer.open ? qrBox() : el('p', { class: 'muted' }, T('connecting')),
    H.code ? el('p', null, T('gameCode') + ': ', el('b', { class: 'mono big-code' }, H.code)) : null,
    el('p', { class: 'muted small' }, T('playersJoined', { n: H.players.size })),
    btnOnTop ? null : btn);
  return btnOnTop ? el('div', { class: 'setup-side' }, btn, card) : card;
}

// Startscherm: enkel taal, spelmodus en QR-code
function renderSetup(msg) {
  if (H.game === 'board') ensure3D();
  H.phase = 'setup'; H.setupStep = 1;
  const langBtn = (l, label) => el('button', { class: 'btn ' + (H.lang === l ? 'primary' : 'ghost'),
    onclick: () => { H.lang = l; storeSet('nyq_host_lang', l); renderSetup(); } }, label);
  const allN = H.bank.questions.length;
  const ready = (g) => g === 'quiz' || g === 'board';
  const modeCard = (g, title, desc, extra) => el('button', { class: 'modecard' + (H.game === g ? ' on' : '') + (ready(g) ? '' : ' soon'),
    onclick: () => { H.game = g; storeSet('nyq_game', g); renderSetup(); } },
  el('div', { class: 'mtitle' }, title), el('div', { class: 'mdesc' }, desc), extra ? el('div', { class: 'mextra' }, extra) : null);
  app.replaceChildren(el('div', { class: 'setup-wrap' }, el('div', { class: 'setup center' },
    el('h1', null, '🎉 ' + T('title')),
    el('div', { class: 'row' }, el('span', null, T('screenLang') + ':'), langBtn('nl', '🇧🇪 Nederlands'), langBtn('en', '🇬🇧 English')),
    el('h3', { class: 'muted' }, T('modeTitle')),
    el('div', { class: 'modes' },
      modeCard('quiz', '🧠 ' + T('gameQuiz'), T('gameQuizDesc'), T('questionsInBank', { n: allN })),
      modeCard('board', '🎲 ' + T('gameBoard'), T('gameBoardDesc'), T('boardSquares')),
      modeCard('boarddrink', '🍻 ' + T('gameBoardDrink'), T('gameBoardDrinkDesc'), T('comingSoon'))),
    msg ? el('p', { class: 'muted small' }, msg) : null,
    el('p', { class: 'muted small' }, 'v' + APP_VERSION),
  ), setupQr(T('next'), renderSettings, !ready(H.game), true)));
}

// Tweede scherm: instellingen van de gekozen spelmodus
function renderSettings(msg) {
  H.phase = 'setup'; H.setupStep = 2;
  const repN = H.reported.length;
  const side = setupQr(T('toPlayers'), goLobby, false, true);
  side.append(el('div', { class: 'row side-btns' },
    el('button', { class: 'btn ghost small-btn', onclick: () => renderSetup() }, '← ' + T('back')),
    el('button', { class: 'btn ghost small-btn', onclick: async (e) => {
      e.target.disabled = true; await loadBank(true); applySettings(T('updated'));
    } }, '🔄 ' + T('checkUpdates'))));
  app.replaceChildren(el('div', { class: 'setup-wrap' }, el('div', { class: 'setup center' },
    el('h1', null, isBoard() ? '🎲 ' + T('gameBoard') : '🧠 ' + T('gameQuiz')),
    el('h3', { class: 'muted' }, T('settingsTitle')),
    el('div', { class: 'setopts' },
      isBoard() ? null : toggleRow('🃏 ' + T('jokerSetting'), H.jokerOn, (v) => { H.jokerOn = v; storeSet('nyq_joker', v); applySettings(); }, T('on'), T('off')),
      isBoard() ? null : toggleRow('📱 ' + T('phoneQ'), H.phoneQ, (v) => { H.phoneQ = v; storeSet('nyq_phoneq', v); renderSettings(); }, T('on'), T('off'), T('phoneQDesc')),
      isBoard() ? null : toggleRow('🎲 ' + T('randomSetting'), H.randomTopics, (v) => { H.randomTopics = v; storeSet('nyq_random', v); applySettings(); }, T('yes'), T('no'), T('randomDesc'))),
    isBoard() ? el('p', { class: 'muted small' }, T('boardSettingsInfo')) : null,
    msg ? el('p', { class: 'muted small' }, msg) : null,
    repN ? el('p', { class: 'muted small' }, T('reportedCount', { n: repN }), ' · ',
      el('a', { href: '#', onclick: (e) => { e.preventDefault(); downloadReported(); } }, T('downloadReported'))) : null,
  ), side));
}

// Instellingen gewijzigd op het startscherm: spelers die al binnen zijn mee aanpassen
function applySettings(msg) {
  computePool();
  const cats = availableCats(), ch = availableChoices();
  for (const p of H.players.values()) {
    if (H.mode === 'year') p.topics = [];
    else if (isRandom()) { if (!p.topics || p.topics.length !== TOPIC_COUNT || !p.randomAssigned) { assignRandomTopics(p); p.randomAssigned = true; } }
    else { if (p.randomAssigned || (p.topics && !p.topics.length)) p.topics = null; p.randomAssigned = false; }
    const allowed = H.mode === 'all' ? (p.topics || []) : cats;
    if (!H.jokerOn || (p.joker && !(allowed.includes(p.joker.cat) && (ch[p.joker.cat] || []).includes(p.joker.choice)))) p.joker = null;
  }
  broadcastViews();
  (H.setupStep === 2 ? renderSettings : renderSetup)(msg);
}

function goLobby() {
  keepAwake();
  Sound._c();
  if (H.peer && H.peer.open) renderLobby();
  else H.wantLobby = true;
}

function toggleRow(label, val, set, onTxt, offTxt, desc) {
  return el('div', { class: 'setrow' },
    el('div', null, el('div', { class: 'setlabel' }, label), desc ? el('div', { class: 'muted small' }, desc) : null),
    el('div', { class: 'row' },
      el('button', { class: 'btn ' + (val ? 'primary' : 'ghost'), onclick: () => set(true) }, onTxt),
      el('button', { class: 'btn ' + (!val ? 'primary' : 'ghost'), onclick: () => set(false) }, offTxt)));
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
  Sound._c();
  H.code = newCode();
  const peer = new Peer(ID_PREFIX + H.code, peerOptions());
  H.peer = peer;
  peer.on('open', () => { if (H.wantLobby) { H.wantLobby = false; renderLobby(); } else if (H.phase === 'setup') (H.setupStep === 2 ? renderSettings : renderSetup)(); });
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
  if (!H.hbTimer) H.hbTimer = setInterval(heartbeat, HEARTBEAT_MS);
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

function qrBox(size) {
  const qr = qrcode(0, 'M');
  qr.addData(joinUrl());
  qr.make();
  const box = el('div', { class: 'qr' + (size ? ' ' + size : '') });
  box.innerHTML = qr.createSvgTag({ cellSize: 8, margin: 2, scalable: true }); // zelf gegenereerde SVG
  return box;
}

/* ---------- netwerk ---------- */
function onConnection(conn) {
  conn.on('data', (msg) => { try { onMessage(conn, msg); } catch (e) { console.error(e); } });
  conn.on('close', () => {
    for (const p of H.players.values()) if (p.conn === conn) markDisconnected(p);
  });
  conn.on('error', (e) => console.warn('conn error', e));
}

function send(p, msg) {
  if (p.conn && p.conn.open) { try { p.conn.send(msg); } catch (e) { console.warn(e); } }
}

function heartbeat() {
  const now = Date.now();
  for (const p of H.players.values()) {
    if (!p.connected) continue;
    if (now - (p.lastSeen || now) > DROP_AFTER_MS) {
      try { p.conn && p.conn.close(); } catch (e) { /* */ }
      markDisconnected(p);
    } else send(p, { t: 'ping' });
  }
}

function markDisconnected(p) {
  if (!p.connected) return;
  p.connected = false;
  if (IN_GAME.includes(H.phase) && !p.skipped) pauseGame('drop', p.pid);
  refreshLive();
}

function onMessage(conn, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'hello') {
    const pid = String(m.pid || '').slice(0, 40);
    const name = String(m.name || '').trim().slice(0, 20);
    const lang = m.lang === 'en' ? 'en' : 'nl';
    let p = H.players.get(pid);
    if (!p) {
      if (H.phase !== 'lobby' && H.phase !== 'setup') { conn.send({ t: 'reject', reason: 'gameBusy' }); return; }
      if (H.players.size >= MAX_PLAYERS) { conn.send({ t: 'reject', reason: 'gameFull' }); return; }
      if (!name) return;
      if ([...H.players.values()].some((x) => norm(x.name) === norm(name))) { conn.send({ t: 'reject', reason: 'nameTaken' }); return; }
      p = { pid, name, lang, conn, topics: null, joker: null, score: 0, roundStart: 0, connected: true, skipped: false };
      H.players.set(pid, p);
      if (isRandom()) { assignRandomTopics(p); p.randomAssigned = true; }
      if (H.mode === 'year') p.topics = [];
    } else {
      if (p.conn && p.conn !== conn) { try { p.conn.close(); } catch (e) { /* */ } }
      p.conn = conn; p.connected = true; p.skipped = false; p.lang = lang;
    }
    p.lastSeen = Date.now();
    send(p, { t: 'welcome', pid, name: p.name, code: H.code, categories: H.bank.categories,
      available: availableChoices(), cats: availableCats(), topics: p.topics, joker: p.joker, mode: isBoard() ? 'board' : H.mode, jokerOn: H.jokerOn && !isBoard(), randomTopics: isRandom() && !isBoard() });
    sendView(p);
    if (H.paused && H.paused.drops.has(pid)) {
      H.paused.drops.delete(pid);
      if (!H.paused.drops.size && !H.paused.manual) resumeGame(); else renderPauseOverlay();
    }
    refreshLive();
    return;
  }
  const p = [...H.players.values()].find((x) => x.conn === conn);
  if (!p) return;
  p.lastSeen = Date.now();
  if (m.t === 'pong') return;
  if (m.t === 'lang') { p.lang = m.lang === 'en' ? 'en' : 'nl'; sendView(p); }
  else if (m.t === 'topics' && (H.phase === 'lobby' || H.phase === 'setup')) {
    const v = validateTopics(isRandom() ? p.topics : m.topics, m.joker);
    if (v) { p.topics = v.topics; p.joker = v.joker; sendView(p); refreshLive(); }
  } else if (m.t === 'answer') onAnswer(p, m);
  else if (m.t === 'roll') boardRoll(p);
  else if (m.t === 'pawn' && (H.phase === 'lobby' || H.phase === 'setup')) {
    const c = Number(m.color), f = Number(m.fig);
    const okC = Number.isInteger(c) && c >= 0 && c < PAWN_COLORS.length && !pawnTaken('color', c, p.pid);
    const okF = Number.isInteger(f) && f >= 0 && f < PAWN_FIGS.length && !pawnTaken('fig', f, p.pid);
    if (okC && okF) { p.color = c; p.fig = f; } else send(p, { t: 'pawnTaken' });
    broadcastViews(); refreshLive();
  }
  else if (m.t === 'ready' && (H.phase === 'rules' || H.phase === 'standings')) {
    H.ready.add(p.pid); sendView(p); refreshLive(); checkAllReady();
  }
}

function modeTypes() { return roundsFor(H.mode).flatMap((r) => r.types); }
function availableCats() {
  return H.bank.categories.filter((c) => H.pool.some((q) => qInCat(q, c.id))).map((c) => c.id);
}

function availableChoices() {
  const out = {};
  for (const c of H.bank.categories) {
    if (!c.choices) continue;
    const ts = modeTypes();
    out[c.id] = c.choices.filter((ch) => H.pool.some((q) => qInChoice(q, c.id, ch.id) && ts.includes(q.type))).map((ch) => ch.id);
  }
  return out;
}

function isRandom() { return H.mode === 'all' && H.randomTopics; }

// Willekeurige onderwerpen: 5 verschillende onderwerpen, liefst met jokerkeuzes zodat de joker altijd kan
function assignRandomTopics(p) {
  const cats = shuffle(availableCats());
  const ch = availableChoices();
  const withJ = cats.filter((c) => (ch[c] || []).length);
  const first = withJ.length ? [withJ[0]] : [];
  p.topics = first.concat(cats.filter((c) => !first.includes(c))).slice(0, TOPIC_COUNT);
  p.topics = shuffle(p.topics);
  if (p.joker && !p.topics.includes(p.joker.cat)) p.joker = null;
}

function validateTopics(list, joker) {
  let topics = [];
  if (H.mode === 'all') {
    if (!Array.isArray(list) || list.length !== TOPIC_COUNT) return null;
    const seen = new Set();
    for (const id of list) {
      if (!H.catById[id] || seen.has(id)) return null;
      seen.add(id);
    }
    topics = [...list];
  }
  let j = null;
  const allowed = H.mode === 'all' ? topics : availableCats();
  if (joker && allowed.includes(joker.cat)) {
    const ok = availableChoices()[joker.cat] || [];
    if (ok.includes(joker.choice)) j = { cat: joker.cat, choice: joker.choice };
  }
  return { topics, joker: j };
}

// elke speler een eigen kleur en figuur (index in PAWN_COLORS / PAWN_FIGS)
function pawnTaken(kind, idx, exceptPid) { return [...H.players.values()].some((q) => q.pid !== exceptPid && q[kind] === idx); }
function ensurePawns() {
  for (const p of H.players.values()) {
    if (!Number.isInteger(p.color) || pawnTaken('color', p.color, p.pid)) p.color = PAWN_COLORS.findIndex((_, i) => !pawnTaken('color', i, p.pid));
    if (!Number.isInteger(p.fig) || pawnTaken('fig', p.fig, p.pid)) p.fig = PAWN_FIGS.findIndex((_, i) => !pawnTaken('fig', i, p.pid));
  }
}
function pawnInfo(p) {
  return { mine: { color: Number.isInteger(p.color) ? p.color : null, fig: Number.isInteger(p.fig) ? p.fig : null },
    takenColors: [...H.players.values()].filter((q) => q.pid !== p.pid && Number.isInteger(q.color)).map((q) => q.color),
    takenFigs: [...H.players.values()].filter((q) => q.pid !== p.pid && Number.isInteger(q.fig)).map((q) => q.fig) };
}
function playerReady(p) {
  if (isBoard()) return Number.isInteger(p.color) && Number.isInteger(p.fig);
  if (H.mode === 'year') return !H.jokerOn || !!p.joker;
  return !!(p.topics && p.topics.length === TOPIC_COUNT) && (!H.jokerOn || !!p.joker);
}

/* ---------- views naar de gsm's ---------- */
function sendView(p) { send(p, { t: 'view', v: viewFor(p) }); }
function broadcastViews() { for (const p of H.players.values()) sendView(p); }

function rankOf(p) { return 1 + [...H.players.values()].filter((x) => x.score > p.score).length; }

function viewFor(p) {
  const lang = p.lang;
  const hide = H.phase === 'question' || H.phase === 'countdown' || H.phase === 'review';
  const base = { phase: H.phase, score: hide ? p.roundStart : p.score, name: p.name };
  if (isBoard() && H.board) base.bpos = H.board.pos[p.pid] || 0;
  if (H.paused && IN_GAME.includes(H.phase)) return Object.assign(base, { phase: 'paused' });
  if (H.phase === 'lobby' || H.phase === 'setup') return Object.assign(base, { phase: 'lobby', pawn: isBoard() ? pawnInfo(p) : null, topics: p.topics, joker: p.joker, mode: isBoard() ? 'board' : H.mode, jokerOn: H.jokerOn && !isBoard(), randomTopics: isRandom() && !isBoard(), cats: availableCats(), available: availableChoices() });
  if (H.phase === 'rules') return Object.assign(base, { ready: H.ready.has(p.pid), rules: phoneQOn() ? rulesKeys() : null });
  if (H.phase === 'boardroll') return Object.assign(base, boardViewFor(p, lang));
  if (H.phase === 'countdown' && H.cd) return Object.assign(base, { left: Math.max(0, H.cd.until - Date.now()), label: H.cdOpts.labelFor(lang), wait: cdWaitText(H.cdOpts, lang), sub: H.cdOpts.phoneSub ? H.cdOpts.phoneSub(lang) : null });
  if (H.phase === 'question' && H.cur) {
    const c = H.cur;
    const a = H.answers.get(p.pid);
    return Object.assign(base, {
      key: c.key, kind: c.kind, opts: c.optsFor(lang), unit: c.unitFor(lang),
      elapsed: Date.now() - H.qStart, dur: H.qDur,
      answered: a ? a.val : null, qn: H.qi + 1, qTotal: isBoard() ? null : H.plan[H.r].slots.length,
    }, phoneQuestion(c, lang));
  }
  if (H.phase === 'review') return base;
  if (H.phase === 'standings' || H.phase === 'final') {
    return Object.assign(base, { rank: rankOf(p), total: H.players.size, nextRound: H.r + 2, ready: H.ready.has(p.pid), board: isBoard() });
  }
  return base;
}

/* ---------- lobby ---------- */
let lobbyEls = null;
function renderLobby() {
  H.phase = 'lobby';
  const list = el('div', { class: 'plist' });
  const perSel = el('select', { class: 'sel', onchange: (e) => { H.perRoundK = Number(e.target.value); refreshLive(); } });
  const perHint = el('span', { class: 'muted small' });
  const setSummary = isBoard() ? '🎲 ' + T('gameBoard') + ' · ' + T('boardSquares') : [H.jokerOn ? '🃏 ' + T('jokerSetting') + ': ' + T('on') : '🃏 ' + T('jokerSetting') + ': ' + T('off'),
    H.mode === 'all' ? '🎲 ' + T('randomSetting') + ': ' + (H.randomTopics ? T('yes') : T('no')) : null].filter(Boolean).join(' · ');
  const startBtn = el('button', { class: 'btn primary big', onclick: startGame }, T('start'));
  const reason = el('p', { class: 'muted' });
  const modeLabel = H.mode === 'year' ? '📅 ' + T('modeYear', { y: H.year }) : '🌍 ' + T('modeAll');
  app.replaceChildren(el('div', { class: 'lobby' },
    el('div', { class: 'lobby-left' },
      el('h1', null, '🎉 ' + T('title')),

      el('p', { class: 'muted small' }, setSummary),
      el('h2', null, T('scanToJoin')), qrBox(),
      el('p', { class: 'muted small' }, T('orGoTo'), ' ', el('span', { class: 'mono' }, joinUrl())),
      el('p', null, T('gameCode') + ': ', el('b', { class: 'mono big-code' }, H.code))),
    el('div', { class: 'lobby-right' },
      el('h2', null, T('players'), ' ', el('span', { class: 'pcount' })), list,
      isBoard() ? null : el('div', { class: 'settings' },
        el('label', null, T('perRound'), perSel, perHint)),
      startBtn, reason)));
  lobbyEls = { list, perSel, perHint, startBtn, reason, count: app.querySelector('.pcount') };
  refreshLive();
  broadcastViews();
}

function refreshLive() {
  if (H.phase === 'lobby' && lobbyEls) {
    const ps = [...H.players.values()];
    lobbyEls.count.textContent = `(${ps.length})`;
    lobbyEls.list.replaceChildren(...(ps.length ? ps.map((p) => el('div', { class: 'pitem' + (p.connected ? '' : ' off') },
      isBoard() && Number.isInteger(p.color) && Number.isInteger(p.fig) ? el('span', { class: 'pawn mini', style: `background:${PAWN_COLORS[p.color]}` }, el('span', { class: 'pfig' }, PAWN_FIGS[p.fig])) : null,
      el('span', { class: 'pname' }, p.name), el('span', { class: 'flag' }, p.lang === 'en' ? '🇬🇧' : '🇧🇪'),
      el('span', { class: 'pstat ' + (playerReady(p) ? 'ok' : '') }, !p.connected ? T('offline') : playerReady(p) ? '✅ ' + T('ready')
        : isBoard() ? '🎨 ' + T('choosingPawn') : (H.mode === 'all' && !(p.topics && p.topics.length)) ? '⏳ ' + T('choosingTopics') : '🃏 ' + T('choosingJoker')),
      el('button', { class: 'x', title: T('kick'), onclick: () => kick(p) }, '✕'))) : [el('p', { class: 'muted' }, T('noPlayers'))]));
    const n = ps.length;
    const prev = H.perRoundK;
    if (n < MIN_PLAYERS) {
      lobbyEls.perSel.disabled = true;
      lobbyEls.perSel.replaceChildren(el('option', null, '—'));
      lobbyEls.perHint.textContent = '';
    } else {
      lobbyEls.perSel.disabled = false;
      lobbyEls.perSel.replaceChildren(el('option', { value: 0, selected: !prev, disabled: true }, T('choose')),
        ...[1, 2, 3, 4, 5, 6, 7, 8].map((k) => el('option', { value: k, selected: k === prev }, String(k * n))));
      lobbyEls.perHint.textContent = prev ? T('totalQ', { n: prev * n * roundsFor(H.mode).length }) : '';
    }
    const ready = ps.length >= MIN_PLAYERS && ps.every(playerReady) && (H.perRoundK > 0 || isBoard());
    lobbyEls.startBtn.style.display = ready ? '' : 'none';
    lobbyEls.reason.textContent = ps.length < MIN_PLAYERS ? T('needPlayers', { n: MIN_PLAYERS })
      : !ps.every(playerReady) ? T(isBoard() ? 'waitPawns' : 'waitTopics') : !H.perRoundK && !isBoard() ? T('chooseCount') : '';
  } else if (H.phase === 'setup') {
    const c = document.querySelector('.setup-qr .muted.small'); if (c) c.textContent = T('playersJoined', { n: H.players.size });
} else if (H.phase === 'question') {
    updateAnsweredCount();
  } else if (H.phase === 'rules' || H.phase === 'standings') {
    renderReadyList();
  } else if (H.phase === 'boardroll') {
    updateBoardPanel();
  }
  if (H.paused) renderPauseOverlay();
}

function kick(p) {
  if (!confirm(T('confirmKick', { name: p.name }))) return;
  send(p, { t: 'reject', reason: 'kicked' });
  H.players.delete(p.pid);
  setTimeout(() => { try { p.conn && p.conn.close(); } catch (e) { /* */ } }, 300);
  if (H.board) {
    H.board.order = H.board.order.filter((x) => x !== p.pid);
    if (H.phase === 'boardroll' && H.board.turn === p.pid && !H.board.busy) { clearTimeout(H.boardTimer); boardTurn(); }
  }
  refreshLive();
}

/* ---------- planning ---------- */
function assignRounds(players) {
  const R = ROUNDS.length;
  const cost = (perms) => {
    let c = 0;
    for (let r = 0; r < R; r++) {
      const cnt = {};
      for (let i = 0; i < players.length; i++) {
        const cat = players[i].topics[perms[i][r]];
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

function pickFrom(list) {
  if (!list.length) return null;
  const fresh = list.filter((q) => !H.usedEver.has(q.id));
  return pick(fresh.length ? fresh : list);
}

function fillSlot(slot) {
  const qs = H.pool;
  const ex = H.usedThisGame;
  const types = slot.types.length > 1 ? shuffle(slot.types.slice()) : slot.types;
  let q = null;
  if (slot.joker) {
    const mine = (x) => qInChoice(x, slot.cat, slot.joker) && !ex.has(x.id);
    for (const t of types) { q = pickFrom(qs.filter((x) => mine(x) && x.type === t)); if (q) break; }
  }
  // Altijd het type van de ronde (foto in de fotoronde, emoji's in de raadselronde).
  // Liever een vraag uit een ander onderwerp dan een vraag van het verkeerde type.
  const inC = slot.cat ? (x) => qInCat(x, slot.cat) : () => true;
  const ok = (x) => slot.types.includes(x.type);
  if (!q) for (const t of types) { q = pickFrom(qs.filter((x) => inC(x) && x.type === t && !ex.has(x.id))); if (q) break; }
  if (!q) q = pickFrom(qs.filter((x) => ok(x) && !ex.has(x.id)));
  if (!q) q = pickFrom(qs.filter((x) => inC(x) && ok(x)));
  if (!q) q = pickFrom(qs.filter(ok));
  if (!q) q = pickFrom(qs.filter((x) => x.type !== 'ph' && !ex.has(x.id)));
  slot.q = q;
  slot.img = null;
  if (q) ex.add(q.id);
}

function buildPlan() {
  const players = [...H.players.values()].filter(playerReady);
  H.usedThisGame = new Set();
  const R = roundsFor(H.mode).length;
  // All Time: elk onderwerp van elke speler 1 ronde. This Year: alles gemengd, geen eigen onderwerpen.
  const perms = H.mode === 'all' ? assignRounds(players) : null;
  const defs = roundsFor(H.mode);
  const fits = (p, r) => H.pool.some((q) => qInChoice(q, p.joker.cat, p.joker.choice) && defs[r].types.includes(q.type));
  const jokerRound = new Map();
  players.forEach((p, i) => {
    if (!H.jokerOn || !p.joker) return;
    const good = defs.map((d, r) => r).filter((r) => fits(p, r));
    if (H.mode === 'all') {
      // de ronde van het jokeronderwerp moet een vraagtype hebben dat bij de jokerkeuze bestaat: zo nodig wisselen
      const rJ = perms[i].findIndex((ti) => p.topics[ti] === p.joker.cat);
      if (rJ >= 0 && good.length && !good.includes(rJ)) {
        const r2 = pick(good);
        [perms[i][rJ], perms[i][r2]] = [perms[i][r2], perms[i][rJ]];
      }
    } else jokerRound.set(p.pid, good.length ? pick(good) : Math.floor(Math.random() * R));
  });
  return roundsFor(H.mode).map((def, r) => {
    const slots = [];
    players.forEach((p, i) => {
      const cat = H.mode === 'all' ? p.topics[perms[i][r]] : null;
      const jok = H.jokerOn && p.joker && (H.mode === 'all' ? p.joker.cat === cat : jokerRound.get(p.pid) === r);
      for (let k = 0; k < H.perRoundK; k++) {
        const isJoker = k === 0 && jok;
        slots.push({ pid: p.pid, owner: p.name, cat: isJoker ? p.joker.cat : cat, joker: isJoker ? p.joker.choice : null, types: def.types });
      }
    });
    shuffle(slots);
    for (let i = 1; i < slots.length; i++) {
      if (slots[i].pid === slots[i - 1].pid) {
        const j = slots.findIndex((s, x) => x > i && s.pid !== slots[i - 1].pid);
        if (j > 0) [slots[i], slots[j]] = [slots[j], slots[i]];
      }
    }
    slots.filter((s) => s.joker).forEach(fillSlot);
    slots.filter((s) => !s.joker).forEach(fillSlot);
    return { def, slots };
  });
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
  } else if (q.type === 'mo') {
    inst.kind = 'choice';
    const others = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].filter((m) => m !== q.month - 1)).slice(0, 3);
    inst.months = others.concat([q.month - 1]).sort((a, b) => a - b);
    inst.correctIdx = inst.months.indexOf(q.month - 1);
    inst.optsFor = (l) => inst.months.map((m) => (MONTHS[l] || MONTHS.nl)[m]);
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
  inst.subFor = (l) => q.type === 'mo' ? tr(l, 'monthQ', { y: q.year }) : null;
  inst.hintsFor = (l) => q.type === 'wb' ? lg(l).h : null;
  if (q.type === 'wb') inst.hintAt = [0, 1 / 3, 2 / 3];
  inst.unitFor = (l) => q.type === 'gs' ? lg(l).u : null;
  inst.correctTextFor = (l) => inst.kind === 'number' ? formatNum(q.num, l) + ' ' + lg(l).u : inst.optsFor(l)[inst.correctIdx];
  return inst;
}

/* ---------- spelverloop ---------- */
function startGame() {
  const ps = [...H.players.values()];
  if (ps.length < MIN_PLAYERS || !ps.every(playerReady) || (!H.perRoundK && !isBoard())) return;
  if (isBoard()) { startBoard(); return; }
  keepAwake();
  for (const p of ps) { p.score = 0; p.roundStart = 0; p.skipped = false; }
  H.plan = buildPlan();
  H.r = 0;
  renderRules();
}

let readyBox = null;
function renderRules() {
  H.phase = 'rules';
  H.ready = new Set();
  readyBox = el('div', { class: 'readybox' });
  const rules = rulesKeys();
  app.replaceChildren(el('div', { class: 'center rules' },
    el('h1', null, '📜 ' + T('rulesTitle')),
    el('ol', { class: 'rlist-rules' }, rules.map((k) => el('li', null, T(k)))),
    readyBox));
  renderReadyList();
  broadcastViews();
}

function rulesKeys() {
  if (isBoard()) return ['brules1phone', 'brules2', 'brules3', 'brules4', 'brules5', 'brules6', 'brules8', 'brules7'];
  return ['rules1', H.phoneQ ? 'rules2phone' : 'rules2', 'rules3', 'rules4', 'rules5', 'rules6', 'rules7'].filter((k) => k !== 'rules6' || H.jokerOn);
}

function renderReadyList() {
  if (!readyBox) return;
  const ps = [...H.players.values()];
  const con = connectedPlayers();
  const n = con.filter((p) => H.ready.has(p.pid)).length;
  readyBox.replaceChildren(
    el('div', { class: 'readycount' }, T('readyCount', { a: n, b: con.length })),
    el('div', { class: 'readychips' }, ps.map((p) => el('span', { class: 'rchip' + (H.ready.has(p.pid) ? ' on' : '') + (p.connected && !p.skipped ? '' : ' off') },
      (H.ready.has(p.pid) ? '✅ ' : '⏳ ') + p.name))),
    el('button', { class: 'btn ghost small-btn', onclick: () => afterAllReady() }, T('goAnyway')));
}

function checkAllReady() {
  if ((H.phase !== 'rules' && H.phase !== 'standings') || H.paused) return;
  const con = connectedPlayers();
  if (con.length && con.every((p) => H.ready.has(p.pid))) afterAllReady();
}

function afterAllReady() {
  if (H.phase !== 'rules' && H.phase !== 'standings') return;
  if (H.phase === 'standings') H.r++;
  readyBox = null;
  if (isBoard()) { boardNext(); return; }
  startRound();
}

function startRound() {
  const def = H.plan[H.r].def;
  for (const p of H.players.values()) p.roundStart = p.score;
  H.qi = 0;
  const pre = def.id === 'foto' ? preloadImages(H.plan[H.r].slots) : Promise.resolve();
  countdown({
    big: true,
    labelFor: (l) => `${tr(l, 'round')} ${H.r + 1}: ${def[l] || def.nl}`,
    sub: () => `${def.icon} ${L(def.rules)}`,
    then: () => pre.then(showQuestion),
  });
}

/* aftellen 5 → 0, met geluid en pauzeknop */
function cdWaitText(opts, l) { return opts.waitText ? opts.waitText(l) : tr(l, opts.big ? 'roundStartsIn' : 'nextQIn'); }
function countdown(opts) {
  clearTimers();
  H.phase = 'countdown';
  H.cdOpts = opts;
  H.cd = { until: Date.now() + (opts.ms || COUNTDOWN_MS) };
  H.cdLastSec = null;
  const num = el('div', { class: 'cdnum' });
  H.cdOpts.num = num;
  const pauseBtn = el('button', { class: 'btn ghost pausebtn', onclick: () => pauseGame('manual') }, '⏸ ' + T('pause'));
  app.replaceChildren(el('div', { class: 'center countdown' + (opts.big ? ' big' : '') },
    el('h1', null, opts.labelFor(H.lang)),
    opts.sub ? el('p', { class: 'lead' }, opts.sub()) : null,
    el('div', { class: 'muted' }, cdWaitText(opts, H.lang)),
    num, pauseBtn));
  setPrimary(null);
  broadcastViews();
  runCountdown();
}

function runCountdown() {
  clearTimeout(H.cdTimer);
  const stepCd = () => {
    if (H.paused || H.phase !== 'countdown') return;
    const left = H.cd.until - Date.now();
    const sec = Math.max(0, Math.ceil(left / 1000));
    H.cdOpts.num.textContent = sec;
    if (sec !== H.cdLastSec) {
      // geen piep op het eerste getal: anders klinkt die samen met het eindgeluid van de vraag als een dubbele piep
      if (sec > 0 && H.cdLastSec !== null) Sound.tick();
      H.cdLastSec = sec;
    }
    if (left <= 0) { Sound.go(); H.cd = null; H.cdOpts.then(); return; }
    H.cdTimer = setTimeout(stepCd, 100);
  };
  stepCd();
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
function withTimeout(p, ms) { return Promise.race([p, new Promise((ok) => setTimeout(() => ok(null), ms))]); }

async function preloadImages(slots) {
  await Promise.all(slots.map(async (s) => {
    for (let i = 0; i < 4 && s.q && s.q.type === 'ph' && !s.img; i++) {
      const src = await withTimeout(wikiImage(s.q.wiki), 8000);
      if (src) { s.img = src; return; }
      H.usedThisGame.add(s.q.id);
      fillSlot(s);
    }
    for (let i = 0; i < 6 && s.q && s.q.type === 'ph' && !s.img; i++) {
      H.usedThisGame.add(s.q.id);
      const alt = Object.assign({}, s, { cat: null, joker: null });
      fillSlot(alt);
      if (!alt.q || alt.q.type !== 'ph') break;
      s.q = alt.q;
      const src = await withTimeout(wikiImage(s.q.wiki), 8000);
      if (src) { s.img = src; return; }
    }
    if (s.q && s.q.type === 'ph' && !s.img) {
      const alt = Object.assign({}, s, { types: ['mc'] });
      fillSlot(alt);
      if (alt.q) s.q = alt.q;
    }
  }));
}

// Vraag (en foto) ook naar de gsm: foto's altijd, de rest als de host dat aanzet
function phoneQuestion(c, lang) {
  const q = c.q;
  if (!(phoneQOn() || q.type === 'ph')) return {};
  const out = { qtext: c.textFor(lang), qsub: c.subFor ? c.subFor(lang) : null };
  if (q.type === 'ph' && c.slot.img) out.img = c.slot.img;
  if (q.type === 'rb') out.emoji = q.emoji;
  if (c.hintAt && c.hintsFor(lang)) { out.hints = c.hintsFor(lang); out.hintAt = c.hintAt; }
  return out;
}

let qEls = null;
function showQuestion() {
  clearTimers();
  const slot = H.plan[H.r].slots[H.qi];
  if (!slot.q) fillSlot(slot);
  if (!slot.q) { afterQuestion(); return; }
  H.cur = makeInstance(slot);
  H.answers = new Map();
  H.phase = 'question';
  H.lastUrgent = null;
  const def = roundsFor(H.mode)[H.r];
  H.qDur = (isBoard() ? (['gs', 'wb'].includes(slot.q.type) ? DEFAULT_ROUND_SECS.gok : DEFAULT_ROUND_SECS.kennis)
    : (H.roundSecs[def.id] || DEFAULT_ROUND_SECS[def.id] || 15)) * 1000;
  H.qStart = Date.now();
  H.usedEver.add(slot.q.id);
  storeSet('nyq_used', [...H.usedEver].slice(-5000));
  renderQuestion();
  broadcastViews();
  tick();
  H.qTimeout = setTimeout(endQuestion, H.qDur + 400);
}

function catChoiceLabel(cat, choice) {
  const c = H.catById[cat];
  let s = c.icon + ' ' + L(c);
  if (choice && c.choices) {
    const ch = c.choices.find((x) => x.id === choice);
    if (ch) s += ' · ' + L(ch);
  }
  return s;
}

/* tijdens de vraag: jokervraag zonder naam; bij het overlopen: met naam */
function topicTag(slot, withName) {
  if (slot.joker) return el('span', { class: 'topic jokertag' }, '🃏 ' + T('jokerQ'));
  if (!slot.cat) return el('span', { class: 'topic' }, catChoiceLabel(slot.q.cat, null));
  return el('span', { class: 'topic' }, catChoiceLabel(slot.cat, null),
    el('small', null, ' — ' + T('topicOf', { name: slot.owner })));
}

function qVisual(c, showAllHints) {
  const q = c.q, body = el('div', { class: 'qbody' });
  if (c.slot.joker) {
    body.append(el('div', { class: 'jokerbanner' }, '🃏 ' + T('jokerQ') + ' · ' + catChoiceLabel(c.slot.cat, c.slot.joker),
      showAllHints ? el('span', { class: 'jbname' }, ' — ' + T('jokerOf', { name: c.slot.owner })) : null));
  }
  if (q.type === 'rb') body.append(el('div', { class: 'emoji-big' }, q.emoji));
  if (q.type === 'ph' && c.slot.img) body.append(el('div', { class: 'photo' }, el('img', { src: c.slot.img, alt: '' })));
  if (c.subFor && c.subFor(H.lang)) body.append(el('div', { class: 'qtext smaller muted' }, '📅 ' + c.subFor(H.lang)));
  body.append(el('div', { class: 'qtext' + (q.type === 'ph' || q.type === 'rb' ? ' smaller' : '') }, c.textFor(H.lang)));
  if (q.type === 'wb') {
    body.append(el('div', { class: 'hints' }, c.hintsFor(H.lang).map((h, i) =>
      el('div', { class: 'hint' + (showAllHints ? ' shown' : '') }, `${i + 1}. ${h}`))));
  }
  return body;
}

function optsBox(c, rev, answers) {
  if (c.kind === 'number') return null;
  const counts = [0, 0, 0, 0];
  if (rev) for (const a of answers.values()) if (counts[a.val] != null) counts[a.val]++;
  const opts = c.optsFor(H.lang);
  return el('div', { class: 'opts n' + opts.length }, opts.map((o, i) => el('div', {
    class: `opt ${OPT_STYLE[i].cls}` + (rev ? (i === c.correctIdx ? ' right' : ' dim') : '') },
  el('span', { class: 'shape' }, c.kind === 'tf' ? (i === 0 ? '✔' : '✘') : OPT_STYLE[i].shape),
  el('span', { class: 'otext' }, o),
  rev ? el('span', { class: 'ocount' }, counts[i]) : null)));
}

function renderQuestion() {
  const c = H.cur, def = H.plan[H.r].def;
  const body = qVisual(c, false);
  if (c.kind === 'number') body.append(el('div', { class: 'qtext smaller muted' }, '✍️ ' + T('guessHint') + (c.unitFor(H.lang) ? ` (${c.unitFor(H.lang)})` : '')));
  const timerBar = el('div', { class: 'tbar' }, el('div', { class: 'tfill' }));
  const timerNum = el('div', { class: 'tnum' });
  const ansCount = el('div', { class: 'acount' });
  const head = el('div', { class: 'qhead' },
    el('span', null, isBoard() ? `🎲 ${T('question')} ${H.qi + 1}` : `${def.icon} ${L(def)} · ${T('question')} ${H.qi + 1}/${H.plan[H.r].slots.length}`), topicTag(c.slot, false));
  const footer = el('div', { class: 'qfoot' },
    el('div', { class: 'tline' }, timerNum, timerBar),
    el('div', { class: 'row' }, ansCount,
      el('button', { class: 'btn ghost', onclick: () => pauseGame('manual') }, '⏸ ' + T('pause')),
      el('button', { class: 'btn ghost', onclick: otherQuestion }, '🔄 ' + T('otherQ')),
      el('button', { class: 'btn ghost', onclick: endQuestion }, '⏹ ' + T('stopTime'))));
  app.replaceChildren(el('div', { class: 'qscreen' }, head, body, optsBox(c, false), footer));
  qEls = { timerBar, timerNum, ansCount };
  updateAnsweredCount();
}

function tick() {
  cancelAnimationFrame(H.timerRaf);
  const step = () => {
    if (H.phase !== 'question' || !qEls || H.paused) return;
    const el2 = Date.now() - H.qStart;
    const left = Math.max(0, H.qDur - el2);
    qEls.timerBar.firstChild.style.width = (100 * left / H.qDur) + '%';
    const sec = Math.ceil(left / 1000);
    qEls.timerNum.textContent = sec;
    qEls.timerBar.classList.toggle('urgent', left < 5000);
    if (left < 5000 && left > 0 && sec !== H.lastUrgent) { H.lastUrgent = sec; Sound.urgent(); }
    if (H.cur.hintAt) document.querySelectorAll('.hint').forEach((h, i) => h.classList.toggle('shown', el2 / H.qDur >= H.cur.hintAt[i] - 0.001));
    H.timerRaf = requestAnimationFrame(step);
  };
  step();
}

function connectedPlayers() { return [...H.players.values()].filter((p) => p.connected && !p.skipped); }

function updateAnsweredCount() {
  if (qEls && qEls.ansCount) qEls.ansCount.textContent = T('answered', { a: H.answers.size, b: connectedPlayers().length });
}

function allAnswered() {
  const con = connectedPlayers();
  return con.length && con.every((x) => H.answers.has(x.pid));
}

function onAnswer(p, m) {
  if (H.phase !== 'question' || H.paused || !H.cur || m.key !== H.cur.key || H.answers.has(p.pid)) return;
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
  if (allAnswered()) setTimeout(endQuestion, 500);
}

function clearTimers() {
  clearTimeout(H.qTimeout);
  clearTimeout(H.cdTimer);
  clearTimeout(H.reviewTimer);
  clearTimeout(H.boardTimer);
  cancelAnimationFrame(H.timerRaf);
}

function endQuestion() {
  if (H.phase !== 'question' || H.paused) return;
  clearTimers();
  Sound.end();
  const c = H.cur;
  const res = new Map();
  for (const p of H.players.values()) res.set(p.pid, { pts: 0, correct: false, fastest: false });
  const winners = [];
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
  c.slot.done = { inst: c, answers: H.answers, results: res };
  afterQuestion();
}

function afterQuestion() {
  if (isBoard()) { boardResult(); return; }
  if (H.qi + 1 < H.plan[H.r].slots.length) {
    H.qi++;
    const next = H.qi;
    const total = H.plan[H.r].slots.length;
    countdown({ labelFor: (l) => `${tr(l, 'question')} ${next + 1}/${total}`, then: showQuestion });
  } else {
    const n = H.r + 1;
    countdown({ ms: ROUND_END_MS, labelFor: (l) => '🏁 ' + tr(l, 'roundEnd', { n }), sub: () => T('roundEndSub'),
      waitText: (l) => tr(l, 'reviewIn'), phoneSub: (l) => tr(l, 'roundEndSub'), then: startReview });
  }
}

function otherQuestion() {
  if (H.phase !== 'question') return;
  const slot = H.cur.slot;
  H.usedThisGame.add(slot.q.id);
  fillSlot(slot);
  if (slot.q && slot.q.type === 'ph') {
    clearTimers();
    app.replaceChildren(el('div', { class: 'center' }, el('h2', null, T('loadingImages'))));
    preloadImages([slot]).then(showQuestion);
  } else showQuestion();
}

/* ---------- pauze (handmatig of bij uitval) ---------- */
function pauseGame(reason, pid) {
  if (!IN_GAME.includes(H.phase)) return;
  if (!H.paused) {
    H.paused = { at: Date.now(), manual: false, drops: new Set(), waiting: false };
    clearTimers();
  }
  if (reason === 'manual') H.paused.manual = true;
  if (pid) H.paused.drops.add(pid);
  renderPauseOverlay();
  broadcastViews();
}

function resumeGame() {
  if (!H.paused) return;
  const dt = Date.now() - H.paused.at;
  H.paused = null;
  const ov = document.querySelector('.pauseov');
  if (ov) ov.remove();
  if (H.phase === 'question') {
    H.qStart += dt;
    const rem = H.qDur - (Date.now() - H.qStart);
    tick();
    H.qTimeout = setTimeout(endQuestion, Math.max(0, rem) + 400);
    if (allAnswered()) setTimeout(endQuestion, 500);
  } else if (H.phase === 'countdown' && H.cd) {
    H.cd.until += dt;
    runCountdown();
  } else if (H.phase === 'review') {
    H.reviewStart += dt;
    scheduleReview();
  } else if (H.phase === 'boardroll') {
    boardResume();
  }
  broadcastViews();
  refreshLive();
  checkAllReady();
}

function renderPauseOverlay() {
  if (!H.paused) return;
  let ov = document.querySelector('.pauseov');
  if (!ov) { ov = el('div', { class: 'pauseov' }); document.body.append(ov); }
  const drops = [...H.paused.drops].map((id) => H.players.get(id)).filter(Boolean);
  const box = el('div', { class: 'pausebox' });
  if (drops.length) {
    box.append(el('div', { class: 'big-emoji' }, '📵'), el('h1', null, T('dropTitle')),
      el('p', { class: 'lead' }, T('dropText', { names: drops.map((p) => p.name).join(', ') })));
    if (H.paused.waiting) box.append(el('p', { class: 'muted' }, '⏳ ' + T('waiting')));
    box.append(el('div', { class: 'row' },
      !H.paused.waiting ? el('button', { class: 'btn primary', onclick: () => { H.paused.waiting = true; renderPauseOverlay(); } }, '⏳ ' + T('waitFor')) : null,
      drops.map((p) => el('button', { class: 'btn ghost', onclick: () => {
        p.skipped = true;
        H.paused.drops.delete(p.pid);
        if (!H.paused.drops.size && !H.paused.manual) resumeGame(); else renderPauseOverlay();
      } }, '➡ ' + T('continueWithout', { name: p.name })))),
    el('div', { class: 'rejoin' }, qrBox('small'), el('p', { class: 'muted small' }, T('rejoinHint'))));
  } else {
    box.append(el('div', { class: 'big-emoji' }, '⏸'), el('h1', null, T('paused')));
  }
  if (H.paused.manual) {
    const res = el('button', { class: 'btn primary big', onclick: () => {
      if (H.paused.drops.size) { H.paused.manual = false; renderPauseOverlay(); } else resumeGame();
    } }, '▶ ' + T('resume'));
    box.append(res);
  }
  ov.replaceChildren(box);
}

/* ---------- na de ronde: antwoorden overlopen ---------- */
function startReview() {
  clearTimers();
  H.phase = 'review';
  H.ri = 0;
  broadcastViews();
  showReviewItem();
}

function showReviewItem() {
  clearTimers();
  const slots = H.plan[H.r].slots.filter((s) => s.done);
  if (H.ri >= slots.length) { renderStandings(H.r + 1 >= roundsFor(H.mode).length); return; }
  const s = slots[H.ri];
  const c = s.done.inst;
  const body = qVisual(c, true);
  const rows = [...H.players.values()].map((p) => ({ p, a: s.done.answers.get(p.pid), r: s.done.results.get(p.pid) || { pts: 0 } }));
  if (c.kind === 'number') rows.sort((x, y) => (x.a ? Math.abs(x.a.val - c.q.num) : Infinity) - (y.a ? Math.abs(y.a.val - c.q.num) : Infinity));
  else rows.sort((x, y) => (y.r.pts - x.r.pts) || ((x.a ? x.a.t : 1e9) - (y.a ? y.a.t : 1e9)));
  const results = el('div', { class: 'results' },
    c.kind === 'number' ? el('div', { class: 'answer-big' }, T('correctAnswer') + ': ', el('b', null, c.correctTextFor(H.lang))) : null,
    el('div', { class: 'rlist' }, rows.map(({ p, a, r }) => el('div', { class: 'ritem ' + (r.pts > 0 ? 'good' : 'bad') },
      el('span', { class: 'rname' }, (r.pts > 0 ? '✅ ' : '❌ ') + p.name),
      c.kind === 'number' ? el('span', { class: 'rval' }, a ? formatNum(a.val, H.lang) : T('noAnswer')) : (!a ? el('span', { class: 'rval muted' }, T('noAnswer')) : null),
      r.fastest ? el('span', { class: 'bolt' }, '⚡') : null,
      el('span', { class: 'rpts' }, r.pts ? `+${r.pts}` : '')))));
  const bar = el('div', { class: 'tbar thin' }, el('div', { class: 'tfill' }));
  const isRep = H.reported.some((x) => x.id === c.q.id);
  const rep = el('button', { class: 'btn ghost', disabled: isRep, onclick: (e) => { reportQ(c.q); e.target.textContent = T('reported'); e.target.disabled = true; } },
    isRep ? T('reported') : '🚩 ' + T('report'));
  const pauseB = el('button', { class: 'btn ghost', onclick: () => pauseGame('manual') }, '⏸');
  const skip = el('button', { class: 'btn ghost', onclick: () => { H.ri++; showReviewItem(); } }, '⏭');
  const head = el('div', { class: 'qhead' },
    el('span', null, '🔎 ' + T('review', { n: H.r + 1 }) + ` · ${H.ri + 1}/${slots.length}`), topicTag(s, true));
  app.replaceChildren(el('div', { class: 'qscreen reveal' }, head, body, optsBox(c, true, s.done.answers),
    el('div', { class: 'qfoot' }, results, el('div', { class: 'row end' }, bar, rep, pauseB, skip))));
  setPrimary(skip);
  H.reviewBar = bar;
  H.reviewStart = Date.now();
  scheduleReview();
}

function scheduleReview() {
  clearTimeout(H.reviewTimer);
  cancelAnimationFrame(H.timerRaf);
  const anim = () => {
    if (H.phase !== 'review' || H.paused) return;
    const f = Math.min(1, (Date.now() - H.reviewStart) / REVIEW_MS);
    if (H.reviewBar) H.reviewBar.firstChild.style.width = (100 * (1 - f)) + '%';
    if (f < 1) H.timerRaf = requestAnimationFrame(anim);
  };
  anim();
  const rem = Math.max(0, REVIEW_MS - (Date.now() - H.reviewStart));
  H.reviewTimer = setTimeout(() => { if (!H.paused) { H.ri++; showReviewItem(); } }, rem);
}

function reportQ(q) {
  if (H.reported.some((r) => r.id === q.id)) return;
  H.reported.push({ id: q.id, type: q.type, cat: q.cat, choice: q.choice, year: q.year, nl: q.nl, en: q.en, wiki: q.wiki, emoji: q.emoji, at: new Date().toISOString() });
  storeSet('nyq_reported', H.reported);
}

/* ---------- tussenstand / eindstand ---------- */
function renderStandings(final) {
  clearTimers();
  H.phase = final ? 'final' : 'standings';
  H.ready = new Set();
  const ps = [...H.players.values()].sort((a, b) => b.score - a.score);
  const rank = (p) => 1 + ps.filter((x) => x.score > p.score).length;
  let content;
  if (final) {
    readyBox = null;
    const podium = el('div', { class: 'podium' }, [1, 0, 2].map((i) => {
      const p = ps[i];
      if (!p) return el('div', { class: 'pod empty' });
      const medal = ['🥇', '🥈', '🥉'][rank(p) - 1] || '';
      return el('div', { class: 'pod pos' + i }, el('div', { class: 'medal' }, medal), el('div', { class: 'pname' }, p.name),
        el('div', { class: 'pscore' }, isBoard() ? T('squareN', { n: p.score }) : p.score + ' ' + T('points')), el('div', { class: 'block' }, rank(p)));
    }));
    content = [el('h1', null, '🎉 ' + T('finalStandings')), podium, standingsTable(ps, rank, true),
      el('div', { class: 'row center-row' },
        el('button', { class: 'btn primary', onclick: playAgain }, T('playAgain')),
        el('button', { class: 'btn ghost', onclick: () => location.reload() }, T('newPlayers')))];
    Sound.go();
  } else {
    readyBox = el('div', { class: 'readybox' });
    content = [el('h1', null, '📊 ' + T('standings', { n: H.r + 1 })), standingsTable(ps, rank, false), readyBox];
  }
  app.replaceChildren(el('div', { class: 'center standings' }, content));
  if (!final) renderReadyList();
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
  for (const p of H.players.values()) { p.score = 0; p.roundStart = 0; p.skipped = false; }
  H.plan = null;
  renderLobby();
}

/* Toetsen: Enter/spatie = hoofdknop, P = pauze */
let primaryBtn = null;
function setPrimary(b) { primaryBtn = b; }
document.addEventListener('keydown', (e) => {
  if (['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName)) return;
  if (e.key === 'p' || e.key === 'P') {
    if (H.paused && H.paused.manual && !H.paused.drops.size) resumeGame();
    else if (!H.paused) pauseGame('manual');
    return;
  }
  if (e.key === 'Enter' || e.key === ' ') {
    if (H.paused) {
      if (H.paused.manual && !H.paused.drops.size) { e.preventDefault(); resumeGame(); }
      return;
    }
    if (primaryBtn && document.body.contains(primaryBtn) && !primaryBtn.disabled && document.activeElement.tagName !== 'BUTTON') {
      e.preventDefault();
      primaryBtn.click();
    }
  }
});
window.addEventListener('beforeunload', (e) => { if (H.phase !== 'setup' && H.players.size) { e.preventDefault(); e.returnValue = ''; } });

/* ======================================================================
   Bordspelquiz: vraag → wie juist is gooit, één voor één (snelste eerst, die met 2 dobbelstenen)
   ====================================================================== */
const BOARD_END = 63;
// t: soort, to: vast doelvakje, step: vooruit/achteruit, skip: beurten wachten
const BOARD_SQ = {};
[[6, 16], [39, 49]].forEach(([i, to]) => { BOARD_SQ[i] = { t: 'tramp', icon: '🤸', to }; });
[[33, 20], [56, 40]].forEach(([i, to]) => { BOARD_SQ[i] = { t: 'slide', icon: '🛝', to, back: true }; });
[3, 11, 25, 38, 43, 57].forEach((i) => { BOARD_SQ[i] = { t: 'fwd', icon: '', step: 2 }; });
[14, 22, 29, 34, 47, 50].forEach((i) => { BOARD_SQ[i] = { t: 'back', icon: '', step: -2 }; });
[31, 53].forEach((i) => { BOARD_SQ[i] = { t: 'again', icon: '🎲' }; });
BOARD_SQ[19] = { t: 'inn', icon: '🍺', skip: 1 };
BOARD_SQ[42] = { t: 'maze', icon: '🌀', to: 30 };
BOARD_SQ[52] = { t: 'prison', icon: '⛓️', skip: 3 };
BOARD_SQ[58] = { t: 'death', icon: '💀', to: 0 };
const BOARD_DEF = { id: 'board', icon: '🎲', nl: 'Bordspelquiz', en: 'Board quiz', types: ['mc', 'mc', 'tf', 'rb', 'ph', 'gs', 'wb'] };
const ROLL_WAIT_MS = 15000;
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function boardIcon(i) {
  if (i === 0) return '🏁';
  if (i === BOARD_END) return '🏆';
  return BOARD_SQ[i] ? BOARD_SQ[i].icon : '';
}
function boardCell(i) { const row = Math.floor(i / 8), c = i % 8; return { row, col: row % 2 ? 7 - c : c }; }

function startBoard() {
  keepAwake();
  ensure3D();
  H.usedThisGame = new Set();
  H.board = { pos: {}, skip: {}, skipWhy: {}, color: {}, fig: {}, st: {}, order: [], turn: null, busy: false, winner: null, anim: {}, gameId: Date.now() };
  ensurePawns();
  [...H.players.values()].forEach((p) => {
    p.score = 0; p.roundStart = 0; p.skipped = false;
    H.board.pos[p.pid] = 0; H.board.skip[p.pid] = 0; H.board.color[p.pid] = PAWN_COLORS[p.color]; H.board.fig[p.pid] = PAWN_FIGS[p.fig];
  });
  H.plan = [{ def: BOARD_DEF, slots: [] }];
  H.r = 0; H.qi = -1;
  renderRules();
}

function boardNext() {
  const b = H.board;
  if (!b || b.winner) return;
  if (H.paused) { b.pending = 'next'; return; }
  clearTimers();
  H.qi++;
  const slot = { pid: null, owner: '', cat: null, joker: null, types: BOARD_DEF.types };
  fillSlot(slot);
  H.plan[0].slots.push(slot);
  const pre = slot.q && slot.q.type === 'ph' ? preloadImages([slot]) : Promise.resolve();
  const n = H.qi + 1;
  countdown({ labelFor: (l) => `🎲 ${tr(l, 'question')} ${n}`, then: () => pre.then(showQuestion) });
}

// Na de vraag: volgorde bepalen (snelste juiste eerst) en beurt per beurt gooien
function boardResult() {
  clearTimers();
  const b = H.board, c = H.cur, done = c.slot.done || { results: new Map(), answers: new Map() };
  H.phase = 'boardroll';
  b.st = {}; b.order = []; b.turn = null; b.busy = false;
  const correct = [];
  for (const p of H.players.values()) {
    const r = done.results.get(p.pid) || {};
    if (b.skip[p.pid] > 0) { b.st[p.pid] = { k: 'skip', left: b.skip[p.pid], why: b.skipWhy[p.pid] }; b.skip[p.pid]--; }
    else if (r.correct && p.connected && !p.skipped) correct.push({ pid: p.pid, t: done.answers.get(p.pid).t, dice: r.fastest ? 2 : 1 });
    else b.st[p.pid] = { k: done.answers.has(p.pid) ? 'wrong' : 'none' };
  }
  correct.sort((x, y) => x.t - y.t);
  correct.forEach((x, i) => { b.st[x.pid] = { k: 'wait', dice: x.dice, place: i + 1 }; b.order.push(x.pid); });
  renderBoardScreen();
  broadcastViews();
  if (b.order.length) H.boardTimer = setTimeout(boardTurn, 1500);
  else H.boardTimer = setTimeout(boardMaybeNext, 4500);
}

function boardTurn() {
  const b = H.board;
  if (!b || H.phase !== 'boardroll' || b.winner) return;
  if (H.paused) { b.pending = 'turn'; return; }
  const pid = b.order.shift();
  if (!pid) { b.turn = null; if (use3d()) Board3D.setTurn(null); updateBoardPanel(); broadcastViews(); H.boardTimer = setTimeout(boardMaybeNext, 2500); return; }
  const p = H.players.get(pid);
  if (!p) { boardTurn(); return; }
  b.turn = pid;
  b.st[pid].k = 'can';
  if (use3d()) Board3D.setTurn(pid);
  Sound.tick();
  updateBoardPanel(); broadcastViews();
  scheduleAutoRoll(ROLL_WAIT_MS);
}

function scheduleAutoRoll(ms) {
  clearTimeout(H.boardTimer);
  H.board.autoAt = Date.now() + ms;
  H.boardTimer = setTimeout(() => { if (!H.board) return; const p = H.players.get(H.board.turn); if (p) boardRoll(p, true); else boardTurn(); }, ms);
  startRollClock();
}
function startRollClock() {
  cancelAnimationFrame(H.timerRaf);
  const step = () => {
    const b = H.board, bar = boardEls && boardEls.panel.querySelector('.broll-fill');
    if (!b || !bar || H.phase !== 'boardroll' || H.paused) return;
    const st = b.st[b.turn];
    if (!st || st.k !== 'can') { bar.style.width = '0%'; return; }
    bar.style.width = Math.max(0, 100 * (b.autoAt - Date.now()) / ROLL_WAIT_MS) + '%';
    H.timerRaf = requestAnimationFrame(step);
  };
  step();
}

function boardRoll(p, auto) {
  const b = H.board;
  if (H.phase !== 'boardroll' || H.paused || !b || b.turn !== p.pid || b.busy) return;
  const st = b.st[p.pid];
  if (!st || st.k !== 'can') return;
  clearTimeout(H.boardTimer);
  const vals = Array.from({ length: st.dice }, () => 1 + Math.floor(Math.random() * 6));
  b.st[p.pid] = Object.assign({}, st, { k: 'rolling', vals, auto: !!auto });
  broadcastViews(); updateBoardPanel();
  playTurn(p, vals);
}

// een animatiefout mag het spel nooit blokkeren
async function safeFx(f) {
  try { await f(); } catch (e) {
    console.warn('animatie', e);
    if (use3d()) { Board3D.failed = true; on3DFail(); }
  }
}
function resetFx() {
  if (!boardEls) return;
  stageOff(); boardEls.stage.replaceChildren(); if (boardEls.fx) boardEls.fx.replaceChildren(); if (boardEls.zoom) boardEls.zoom.style.transform = '';
  for (const pe of Object.values(boardEls.pawnEl)) pe.style.opacity = '';
}
// Een pion komt aan op vakje `at`. Volgorde (zoals afgesproken):
//  1. wie daar al stond, wordt 1 vakje teruggeduwd (enkel de verplaatsing);
//  2. daarna het effect van dit vakje voor wie aankwam (kan doorlopen: vliegtuig, vooruit/achteruit, doolhof);
//  3. pas dan komt de weggeduwde speler aan op zijn nieuwe vakje (en duwt/krijgt op dezelfde manier).
// Elke speler wordt per beurt hoogstens één keer weggeduwd (de speler die gooit nooit): zo stopt het altijd.
async function land(pid, at, effects, seen, depth) {
  const b = H.board;
  if (!b || depth > 40) return { to: at, again: false };
  let to = at, again = false;
  b.pos[pid] = at; delete b.anim[pid]; placePawns();
  let occ = null;
  if (at > 0 && at < BOARD_END) {
    occ = [...H.players.keys()].find((q) => q !== pid && b.pos[q] === at && !seen.has(q)) || null;
    if (occ) {
      seen.add(occ);
      await safeFx(() => bumpFx(pid, occ, at, at - 1));
      if (H.board !== b) return { to, again };
      b.pos[occ] = at - 1; placePawns();
    }
  }
  const sq = at < BOARD_END ? BOARD_SQ[at] : null;
  if (sq) {
    const e = { key: 'eff_' + sq.t, n: sq.step ? Math.abs(sq.step) : sq.to };
    effects.push(e);
    updateBoardPanel();
    let next = null;
    if (sq.step) { next = Math.max(0, Math.min(BOARD_END, at + sq.step)); await safeFx(() => stepFx(pid, at, next, e, sq.step > 0)); }
    else if (sq.t === 'tramp' || sq.t === 'slide') { next = sq.to; await safeFx(() => jumpFx(sq.t, pid, at, sq.to, e)); }
    else if (sq.t === 'maze') { next = sq.to; await safeFx(() => mazeFx(pid, at, sq.to, e)); }
    else if (sq.t === 'death') { next = sq.to; await safeFx(() => deathFx(pid, at, sq.to, e)); }
    else {
      if (sq.t === 'prison') await safeFx(() => prisonFx(pid, at, e));
      if (sq.t === 'inn') await safeFx(() => innFx(pid, at, e));
      if (sq.skip) { b.skip[pid] = sq.skip; b.skipWhy[pid] = sq.t; }
      if (sq.t === 'again') { await safeFx(() => againFx(pid, at, e)); again = true; }
    }
    if (H.board !== b) return { to, again };
    resetFx();
    if (next !== null) { const r = await land(pid, next, effects, seen, depth + 1); to = r.to; again = again || r.again; }
  }
  if (H.board !== b) return { to, again };
  if (occ) {
    const st = b.st[occ] || (b.st[occ] = { k: 'none' });
    st.pushed = at - 1;
    updateBoardPanel(); broadcastViews();
    const eff = [];
    const r2 = await land(occ, at - 1, eff, seen, depth + 1);
    if (H.board !== b) return { to, again };
    if (eff.length) st.pushedEffects = eff;
    st.pushed = r2.to;
    if (r2.again) {
      // weggeduwd op "nog eens gooien": meteen na de huidige speler één extra worp
      b.order.unshift(occ);
      b.st[occ] = Object.assign({}, st, { k: 'wait', dice: st.dice || 1, place: 0, extra: true });
    }
    updateBoardPanel(); broadcastViews();
  }
  if (H.board === b) { resetFx(); placePawns(); }
  return { to, again };
}

async function playTurn(p, vals) {
  const b = H.board, pid = p.pid;
  b.busy = true;
  await safeFx(() => rollDiceFx(p, vals));
  if (H.board !== b) return;
  const sum = vals.reduce((a, x) => a + x, 0);
  const effects = [];
  const first = Math.min(BOARD_END, b.pos[pid] + sum);
  await movePawn(pid, b.pos[pid], first);
  if (H.board !== b) return;
  const r = await land(pid, first, effects, new Set([pid]), 0);
  if (H.board !== b) return;
  const to = r.to, again = r.again;
  if (to >= BOARD_END) { effects.push({ key: 'effWin' }); b.winner = pid; }
  const prev = b.st[pid];
  b.st[pid] = { k: 'done', dice: prev.dice, vals, sum, to, effects, auto: prev.auto, rolls: (prev.rolls || []).concat([vals]) };
  updateBoardPanel(); broadcastViews();
  if (b.winner) {
    clearTimeout(H.boardTimer);
    await safeFx(() => winFx(b.winner));
    b.busy = false;
    if (H.board === b) boardFinish();
    return;
  }
  b.busy = false;
  updateBoardPanel();
  if (again) {
    // nog eens gooien: dezelfde speler is meteen opnieuw aan de beurt
    await sleep(400);
    if (H.board !== b) return;
    b.st[pid] = { k: 'can', dice: prev.dice, again: true, rolls: b.st[pid].rolls, effects };
    if (H.paused) { b.pending = 'again'; return; }
    updateBoardPanel(); broadcastViews();
    scheduleAutoRoll(ROLL_WAIT_MS);
    return;
  }
  H.boardTimer = setTimeout(boardTurn, 1200);
}

function boardMaybeNext() { if (H.phase === 'boardroll' && !H.paused) boardNext(); }
function boardResume() {
  const b = H.board;
  if (!b) return;
  const pend = b.pending; b.pending = null;
  if (pend === 'next') { boardNext(); return; }
  if (pend === 'turn') { boardTurn(); return; }
  if (b.busy) return;
  const st = b.turn && b.st[b.turn];
  if (st && st.k === 'can') { updateBoardPanel(); broadcastViews(); scheduleAutoRoll(Math.max(8000, b.autoLeft || ROLL_WAIT_MS)); return; }
  clearTimeout(H.boardTimer);
  H.boardTimer = setTimeout(b.order.length ? boardTurn : boardMaybeNext, 1500);
}

function boardFinish() {
  for (const p of H.players.values()) p.score = H.board.pos[p.pid] || 0;
  renderStandings(true);
}

/* ---------- tekenen ---------- */
let boardEls = null;
function renderBoardScreen() {
  const b = H.board;
  if (b.use3d === undefined) b.use3d = !!(window.Board3D && Board3D.ready && !Board3D.failed);
  if (use3d()) {
    const panel = el('div', { class: 'bpanel' });
    const holder = el('div', { class: 'board3d' });
    const stage = el('div', { class: 'bstage' });
    app.replaceChildren(el('div', { class: 'bscreen b3' }, panel, holder), stage);
    boardEls = { board: holder, stage, panel, fx: el('div'), zoom: el('div'), cellEl: {}, pawnEl: {}, is3d: true };
    try {
      Board3D.mount(holder, { gameId: b.gameId, squares: BOARD_SQ, end: BOARD_END, prison: 52,
        players: [...H.players.values()].map((p) => ({ pid: p.pid, name: p.name, color: b.color[p.pid], fig: pawnFig(p.pid) })),
        pos: Object.assign({}, b.pos), jailed: Object.keys(b.pos).filter((q) => b.pos[q] === 52) });
      updateBoardPanel();
      return;
    } catch (e) { console.warn('3D mislukt, 2D-bord', e); b.use3d = false; }
  }
  const grid = el('div', { class: 'bgrid' });
  const cellEl = {};
  for (let i = 0; i <= BOARD_END; i++) {
    const { row, col } = boardCell(i);
    const sq = BOARD_SQ[i];
    const kind = i === 0 ? 'start' : i === BOARD_END ? 'end' : sq ? 'sq-' + sq.t : '';
    const extra = sq && sq.to !== undefined ? '→' + sq.to : sq && sq.step ? (sq.step > 0 ? '+' : '−') + Math.abs(sq.step) : sq && sq.skip ? '⏸' + sq.skip : '';
    // pijlen wijzen in de looprichting: op oneven rijen loopt het bord van rechts naar links
    const ico = sq && sq.step ? arrowIcon(sq.step > 0 === (row % 2 === 0)) : el('span', { class: 'bico' }, boardIcon(i));
    cellEl[i] = el('div', { class: 'bcell ' + kind + ((row + col) % 2 ? ' alt' : ''), style: `grid-row:${8 - row};grid-column:${col + 1}` },
      el('span', { class: 'bnum' }, i === 0 ? T('bStart') : String(i)), ico,
      extra ? el('span', { class: 'bextra' }, extra) : null);
    grid.append(cellEl[i]);
  }
  const pawns = el('div', { class: 'bpawns' });
  const zoom = el('div', { class: 'bzoom' }, grid, pawns);
  const fx = el('div', { class: 'bfx' });
  const board = el('div', { class: 'board' }, zoom, fx);
  const panel = el('div', { class: 'bpanel' });
  const stage = el('div', { class: 'bstage' });
  app.replaceChildren(el('div', { class: 'bscreen' }, panel, board), stage);
  boardEls = { board, zoom, fx, stage, pawns, panel, cellEl, pawnEl: {} };
  for (const p of H.players.values()) {
    const pe = el('div', { class: 'pawn', style: `background:${b.color[p.pid]}`, title: p.name }, el('span', { class: 'pfig' }, pawnFig(p.pid)));
    boardEls.pawnEl[p.pid] = pe;
    pawns.append(pe);
  }
  placePawns();
  updateBoardPanel();
}

// blauwe dubbele pijl; wijst naar rechts als right waar is (looprichting volgt het slangpatroon)
function arrowIcon(right) {
  const s = el('span', { class: 'bico barrow' });
  s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true" style="transform:scaleX(${right ? 1 : -1})"><path d="M3 4.5 11.5 12 3 19.5z M12 4.5 20.5 12 12 19.5z" fill="#2f7de1" stroke="#0c447c" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
  return s;
}
function pawnFig(pid) { return (H.board && H.board.fig && H.board.fig[pid]) || '●'; }

function placePawns(only) {
  if (!boardEls || !H.board) return;
  const b = H.board;
  if (use3d()) { const pos = Object.assign({}, b.pos, b.anim); Board3D.place(pos); return; }
  const shown = (pid) => (b.anim[pid] !== undefined ? b.anim[pid] : b.pos[pid]);
  const byCell = {};
  for (const p of H.players.values()) (byCell[shown(p.pid)] = byCell[shown(p.pid)] || []).push(p.pid);
  const OFF = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1.3], [0, 1.3], [-1.4, 0], [1.4, 0], [0, 0], [-0.6, 0], [0.6, 0], [0, 0.5]];
  for (const [cell, pids] of Object.entries(byCell)) {
    const { row, col } = boardCell(Number(cell));
    pids.forEach((pid, k) => {
      const pe = boardEls.pawnEl[pid];
      if (!pe) return;
      const o = pids.length > 1 && pid !== only ? OFF[k % OFF.length] : [0, 0];
      pe.style.left = `calc(${(col + 0.5) * 12.5}% + ${o[0] * 2.6}%)`;
      pe.style.top = `calc(${(7 - row + 0.5) * 12.5}% + ${o[1] * 2.6}%)`;
      pe.classList.toggle('moving', only === pid);
    });
  }
}

async function movePawn(pid, from, to, stepMs) {
  const b = H.board, dir = to >= from ? 1 : -1;
  if (!b) return;
  if (use3d()) { await Board3D.walk(pid, from, to, stepMs); if (H.board === b) { delete b.anim[pid]; b.pos[pid] = to; } await sleep(200); return; }
  for (let i = from + dir; dir > 0 ? i <= to : i >= to; i += dir) {
    if (H.board !== b) return;
    b.anim[pid] = i; placePawns(pid); Sound.urgent();
    await sleep(stepMs || 260);
  }
  delete b.anim[pid]; b.pos[pid] = to; placePawns();
  await sleep(250);
}

/* ---------- animatie-hulpjes ---------- */
// wacht op een Web Animation, met een vangnet als de animatie niet afloopt (bv. element verwijderd)
function anim(node, kf, o) {
  const opts = Object.assign({ fill: 'both' }, o);
  let fin;
  try { fin = node.animate(kf, opts).finished.catch(() => {}); } catch (e) { fin = Promise.resolve(); }
  return Promise.race([fin, sleep((opts.duration || 0) + (opts.delay || 0) + 400)]);
}
function cellCenter(i) {
  const r = boardEls.cellEl[i].getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
}
function bigPawn(pid, size) {
  const p = H.players.get(pid);
  return el('div', { class: 'pawn fxpawn', style: `background:${H.board.color[pid]};width:${size}px;height:${size}px;font-size:${Math.round(size * 0.55)}px` },
    el('span', { class: 'pfig' }, p ? pawnFig(pid) : '?'));
}
function hidePawn(pid, hide) { const pe = boardEls.pawnEl[pid]; if (pe) pe.style.opacity = hide ? '0' : ''; }
function setPawnInstant(pid, to) {
  const pe = boardEls.pawnEl[pid];
  if (pe) pe.classList.add('notrans');
  H.board.pos[pid] = to; delete H.board.anim[pid]; placePawns();
  if (pe) { void pe.offsetWidth; pe.classList.remove('notrans'); }
}
const TR = (x, y, rest) => `translate(${x}px,${y}px) translate(-50%,-50%) ${rest || ''}`;
function pulseCell(i) { const c = boardEls.cellEl[i]; if (c) { c.classList.remove('fx'); void c.offsetWidth; c.classList.add('fx'); } }
// melding groot op het scherm; onderaan als de betrokken vakjes bovenaan liggen (zodat ze niet bedekt worden)
function showCaption(text, good, cells) {
  let low = false;
  if (cells && cells.length && boardEls) {
    const ys = cells.map((i) => cellCenter(i).y);
    low = ys.reduce((a, y) => a + y, 0) / ys.length < innerHeight / 2;
  }
  const cap = el('div', { class: 'bcap ' + (good ? 'good' : 'bad') + (low ? ' low' : '') }, text);
  boardEls.stage.append(cap);
  anim(cap, [{ transform: 'translate(-50%,-40px) scale(.6)', opacity: 0 }, { transform: 'translate(-50%,0) scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'translate(-50%,0) scale(1)', opacity: 1 }], { duration: 450, easing: 'ease-out' });
  return cap;
}
async function hideCaption(cap) { if (!cap) return; await anim(cap, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }); cap.remove(); }
function stageOn(cls) { boardEls.stage.className = 'bstage on ' + (cls || ''); }
function stageOff() { boardEls.stage.className = 'bstage'; }
function vmin(f) { return Math.min(innerWidth, innerHeight) * f; }
// boog van a naar b (voor pion die door de lucht gaat)
function arcFrames(a, b2, lift, rest) {
  const mx = (a.x + b2.x) / 2, my = Math.min(a.y, b2.y) - lift;
  return [{ transform: TR(a.x, a.y, rest) }, { transform: TR(mx, my, rest) }, { transform: TR(b2.x, b2.y, rest) }];
}

/* ---------- botsing: wie er al stond gaat 1 vakje terug ---------- */
async function bumpFx(pusher, pushed, at, back) {
  if (use3d()) { const a = H.players.get(pusher), v = H.players.get(pushed); return Board3D.fx.bump(pusher, pushed, at, back, T('bPush', { a: a ? a.name : '', b: v ? v.name : '' })); }
  const a = H.players.get(pusher), v = H.players.get(pushed);
  await zoomTo([at, back]);
  pulseCell(at);
  const cap = showCaption(T('bPush', { a: a ? a.name : '', b: v ? v.name : '' }), false, [at]);
  Sound.end();
  const pe = boardEls.pawnEl[pushed];
  if (pe) anim(pe, [{ transform: 'translate(-50%,-50%) rotate(0deg)' }, { transform: 'translate(-50%,-85%) rotate(-25deg)' }, { transform: 'translate(-50%,-50%) rotate(0deg)' }], { duration: 600, fill: 'none' });
  await sleep(350);
  await movePawn(pushed, at, back, 520);
  pulseCell(back);
  await sleep(600);
  await hideCaption(cap);
  await zoomOut();
}

/* ---------- dobbelstenen over het bord ---------- */
function fillDie(d, n) {
  const on = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] }[n] || [];
  d.replaceChildren(...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => el('span', { class: on.includes(i) ? 'pip' : '' })));
}
async function rollDiceFx(p, vals) {
  if (use3d()) return Board3D.fx.dice(p.pid, vals);
  if (!boardEls || !H.board) return;
  const fx = boardEls.fx, bs = boardEls.board.clientWidth, size = Math.round(bs * 0.16), n = vals.length;
  const name = el('div', { class: 'bdroller', style: `color:${H.board.color[p.pid]}` }, '🎲 ' + p.name);
  const dice = vals.map(() => el('div', { class: 'die bigdie', style: `width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;padding:${Math.round(size * 0.12)}px` }));
  dice.forEach((d) => fillDie(d, 1 + Math.floor(Math.random() * 6)));
  fx.replaceChildren(name, ...dice);
  anim(name, [{ opacity: 0, transform: 'translate(-50%,-10px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 300 });
  const tumble = setInterval(() => { dice.forEach((d) => fillDie(d, 1 + Math.floor(Math.random() * 6))); Sound.tick(); }, 110);
  const runs = dice.map((d, k) => {
    const sx = bs + size, sy = bs * (0.78 + k * 0.12);
    const ex = bs / 2 + (n === 2 ? (k === 0 ? -0.62 : 0.62) * size : 0), ey = bs / 2;
    const rot = 700 + k * 140;
    return anim(d, [
      { transform: `translate(${sx}px,${sy}px) rotate(0deg)` },
      { transform: `translate(${ex + bs * 0.22}px,${ey + bs * 0.1}px) rotate(${rot * 0.55}deg)`, offset: 0.5 },
      { transform: `translate(${ex + bs * 0.07}px,${ey - bs * 0.07}px) rotate(${rot * 0.85}deg)`, offset: 0.75 },
      { transform: `translate(${ex + bs * 0.015}px,${ey + bs * 0.012}px) rotate(${rot * 0.97}deg)`, offset: 0.9 },
      { transform: `translate(${ex}px,${ey}px) rotate(${rot}deg)` }],
    { duration: 1500 + k * 180, easing: 'cubic-bezier(.25,.8,.35,1)' });
  });
  await Promise.all(runs);
  clearInterval(tumble);
  dice.forEach((d, k) => fillDie(d, vals[k]));
  Sound.go();
  dice.forEach((d) => d.classList.add('landed'));
  if (n > 1) {
    const sum = el('div', { class: 'bdsumbig' }, '= ' + vals.reduce((a, x) => a + x, 0));
    fx.append(sum);
    anim(sum, [{ transform: 'translate(-50%,0) scale(.3)', opacity: 0 }, { transform: 'translate(-50%,0) scale(1)', opacity: 1 }], { duration: 350, easing: 'ease-out' });
  }
  await sleep(1300);
  await Promise.all([...fx.children].map((c) => anim(c, [{ opacity: 1 }, { opacity: 0 }], { duration: 350 })));
  fx.replaceChildren();
}

/* ---------- inzoomen op een stuk van het bord (⏩ / ⏪) ---------- */
async function zoomTo(cells) {
  const z = boardEls.zoom;
  z.style.transform = '';
  const zr = z.getBoundingClientRect(), W = zr.width;
  let cx = 0, cy = 0;
  for (const i of cells) { const r = boardEls.cellEl[i].getBoundingClientRect(); cx += r.left + r.width / 2 - zr.left; cy += r.top + r.height / 2 - zr.top; }
  cx /= cells.length; cy /= cells.length;
  // zo ver inzoomen dat alle vakjes (met wat marge) nog in beeld blijven
  let span = 0;
  for (const i of cells) for (const j of cells) {
    const p1 = boardCell(i), p2 = boardCell(j);
    span = Math.max(span, Math.abs(p1.col - p2.col), Math.abs(p1.row - p2.row));
  }
  const S = Math.max(1.3, Math.min(2.3, 8 / (span + 2.2)));
  const tx = Math.min(0, Math.max(W - S * W, W / 2 - S * cx)), ty = Math.min(0, Math.max(W - S * W, W / 2 - S * cy));
  z.style.transform = `translate(${tx}px,${ty}px) scale(${S})`;
  await sleep(800);
}
async function zoomOut() { if (boardEls) boardEls.zoom.style.transform = ''; await sleep(750); }

async function stepFx(pid, from, to, e, good) {
  if (use3d()) return Board3D.fx.step(pid, from, to, effText(e, H.lang), good);
  await zoomTo([from, to]);
  pulseCell(from);
  const cap = showCaption(effText(e, H.lang), good, [from, to]);
  if (good) Sound.go(); else Sound.end();
  await sleep(1000);
  await movePawn(pid, from, to, 480);
  pulseCell(to);
  await sleep(500);
  await hideCaption(cap);
  await zoomOut();
}

/* ---------- vliegtuig over het scherm ---------- */
// trampoline / glijbaan: in 3D een eigen animatie, in 2D de vlucht over het scherm
async function jumpFx(kind, pid, from, to, e) {
  if (use3d()) return Board3D.fx[kind](pid, from, to, effText(e, H.lang));
  return planeFx(pid, from, to, e, kind === 'tramp' ? '🤸' : '🛝');
}
async function planeFx(pid, from, to, e, emoji) {
  const good = to > from;
  const a = cellCenter(from), b2 = cellCenter(to), size = vmin(0.26);
  pulseCell(from);
  stageOn('dim');
  const cap = showCaption(effText(e, H.lang), good, [from, to]);
  const plane = el('div', { class: 'bplane', style: `font-size:${size}px` }, emoji || '✈️');
  boardEls.stage.append(plane);
  // de emoji wijst naar rechtsboven (-45°); naar links vliegen = gespiegeld
  const rot = (x1, y1, x2, y2) => {
    const t = Math.atan2(y2 - y1, x2 - x1) * 180 / Math.PI;
    return x2 >= x1 ? `rotate(${t + 45}deg)` : `rotate(${t + 135}deg) scaleX(-1)`;
  };
  const hold = size * 0.42;                   // vliegtuig hangt boven de pion
  const sx = good ? -size : innerWidth + size, sy = a.y - innerHeight * 0.35;
  Sound.go();
  await anim(plane, [{ transform: TR(sx, sy, rot(sx, sy, a.x, a.y - hold)) }, { transform: TR(a.x, a.y - hold, rot(sx, sy, a.x, a.y - hold)) }], { duration: 1200, easing: 'ease-out' });
  // pion oppikken
  hidePawn(pid, true);
  const pw = bigPawn(pid, a.w * 0.62);
  boardEls.stage.append(pw);
  await anim(pw, [{ transform: TR(a.x, a.y, 'scale(1)') }, { transform: TR(a.x, a.y - hold * 0.45, 'scale(1.5)') }], { duration: 450, easing: 'ease-out' });
  // meevliegen in een boog
  const lift = innerHeight * 0.22, mx = (a.x + b2.x) / 2, my = Math.min(a.y, b2.y) - lift;
  const r1 = rot(a.x, a.y, mx, my), r2 = rot(mx, my, b2.x, b2.y);
  await Promise.all([
    anim(plane, [{ transform: TR(a.x, a.y - hold, r1) }, { transform: TR(mx, my - hold, r1) }, { transform: TR(b2.x, b2.y - hold, r2) }], { duration: 2000, easing: 'ease-in-out' }),
    anim(pw, [{ transform: TR(a.x, a.y - hold * 0.45, 'scale(1.5)') }, { transform: TR(mx, my - hold * 0.45, 'scale(1.5)') }, { transform: TR(b2.x, b2.y - hold * 0.45, 'scale(1.5)') }], { duration: 2000, easing: 'ease-in-out' }),
  ]);
  // neerzetten
  await anim(pw, [{ transform: TR(b2.x, b2.y - hold * 0.45, 'scale(1.5)') }, { transform: TR(b2.x, b2.y, 'scale(1)') }], { duration: 450, easing: 'ease-in' });
  setPawnInstant(pid, to); hidePawn(pid, false); pw.remove();
  pulseCell(to); Sound.urgent();
  const ex = good ? innerWidth + size : -size, ey = b2.y - innerHeight * 0.5;
  await anim(plane, [{ transform: TR(b2.x, b2.y - hold, rot(b2.x, b2.y, ex, ey)) }, { transform: TR(ex, ey, rot(b2.x, b2.y, ex, ey)) }], { duration: 1000, easing: 'ease-in' });
  plane.remove();
  await hideCaption(cap);
  stageOff();
}

/* ---------- gevangenis: pion wordt de cel in gesleept ---------- */
async function prisonFx(pid, at, e) {
  if (use3d()) return Board3D.fx.prison(pid, at, effText(e, H.lang));
  const a = cellCenter(at), cx = innerWidth / 2, cy = innerHeight / 2, big = vmin(0.42);
  pulseCell(at);
  stageOn('dark');
  Sound.end();
  const cap = showCaption(effText(e, H.lang), false, [at]);
  const cell = el('div', { class: 'bjail', style: `width:${big}px;height:${big}px` }, el('div', { class: 'bjail-bars' }));
  const bars = cell.firstChild;
  boardEls.stage.append(cell);
  await anim(cell, [{ transform: TR(cx, cy, 'scale(.3)'), opacity: 0 }, { transform: TR(cx, cy, 'scale(1)'), opacity: 1 }], { duration: 500, easing: 'ease-out' });
  hidePawn(pid, true);
  const pw = bigPawn(pid, a.w * 0.62);
  const hand = el('div', { class: 'bhand', style: `font-size:${big * 0.3}px` }, '✊');
  boardEls.stage.append(pw, hand);
  const ps = big * 0.38 / (a.w * 0.62);
  // hand pakt de pion en sleept hem naar de cel
  await anim(hand, [{ transform: TR(a.x + 60, a.y - 120), opacity: 0 }, { transform: TR(a.x, a.y - a.w * 0.45), opacity: 1 }], { duration: 450 });
  await Promise.all([
    anim(pw, [{ transform: TR(a.x, a.y, 'scale(1) rotate(0deg)') }, { transform: TR((a.x + cx) / 2, (a.y + cy) / 2 - 40, `scale(${ps * 0.7}) rotate(-12deg)`) }, { transform: TR(cx, cy, `scale(${ps}) rotate(8deg)`) }], { duration: 1300, easing: 'ease-in-out' }),
    anim(hand, [{ transform: TR(a.x, a.y - a.w * 0.45) }, { transform: TR((a.x + cx) / 2, (a.y + cy) / 2 - 40 - big * 0.25) }, { transform: TR(cx, cy - big * 0.3) }], { duration: 1300, easing: 'ease-in-out' }),
  ]);
  anim(hand, [{ opacity: 1 }, { opacity: 0, transform: TR(cx + 80, cy - big * 0.6) }], { duration: 350 });
  // tralies vallen dicht
  await anim(bars, [{ transform: 'translateY(-105%)' }, { transform: 'translateY(0)' }], { duration: 380, easing: 'cubic-bezier(.6,0,1,1)' });
  Sound.end();
  await anim(cell, [{ transform: TR(cx, cy, 'translateX(0)') }, { transform: TR(cx, cy, 'translateX(-8px)') }, { transform: TR(cx, cy, 'translateX(8px)') }, { transform: TR(cx, cy, 'translateX(0)') }], { duration: 300 });
  await sleep(1500);
  await Promise.all([anim(cell, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 }), anim(pw, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 })]);
  cell.remove(); pw.remove(); hand.remove();
  hidePawn(pid, false);
  await hideCaption(cap);
  stageOff();
}

/* ---------- herberg: pion naast een grote pint, zzz ---------- */
async function innFx(pid, at, e) {
  if (use3d()) return Board3D.fx.inn(pid, at, effText(e, H.lang));
  const a = cellCenter(at), cx = innerWidth / 2, cy = innerHeight / 2, big = vmin(0.34);
  pulseCell(at);
  stageOn('dark');
  Sound.end();
  const cap = showCaption(effText(e, H.lang), false, [at]);
  const mug = el('div', { class: 'bbig', style: `font-size:${big}px` }, '🍺');
  boardEls.stage.append(mug);
  await anim(mug, [{ transform: TR(cx - big * 0.35, cy, 'scale(.2) rotate(-30deg)'), opacity: 0 }, { transform: TR(cx - big * 0.35, cy, 'scale(1.1) rotate(8deg)'), opacity: 1, offset: 0.7 }, { transform: TR(cx - big * 0.35, cy, 'scale(1) rotate(0deg)'), opacity: 1 }], { duration: 600 });
  hidePawn(pid, true);
  const pw = bigPawn(pid, a.w * 0.62);
  boardEls.stage.append(pw);
  const ps = big * 0.45 / (a.w * 0.62);
  await anim(pw, arcFrames(a, { x: cx + big * 0.45, y: cy + big * 0.15 }, 120, '').map((f, k) => ({ transform: f.transform + ` scale(${1 + (ps - 1) * k / 2})` })), { duration: 1100, easing: 'ease-in-out' });
  // zzz
  const zs = [0, 1, 2].map((k) => el('div', { class: 'bzzz', style: `font-size:${big * (0.16 + k * 0.05)}px` }, 'z'));
  boardEls.stage.append(...zs);
  zs.forEach((z, k) => anim(z, [{ transform: TR(cx + big * 0.55, cy - big * 0.1), opacity: 0 }, { transform: TR(cx + big * (0.65 + k * 0.12), cy - big * (0.35 + k * 0.18)), opacity: 1 }, { transform: TR(cx + big * (0.75 + k * 0.12), cy - big * (0.55 + k * 0.2)), opacity: 0 }], { duration: 1500, delay: k * 350, iterations: 2 }));
  anim(mug, [{ transform: TR(cx - big * 0.35, cy, 'rotate(0deg)') }, { transform: TR(cx - big * 0.35, cy, 'rotate(-14deg)') }, { transform: TR(cx - big * 0.35, cy, 'rotate(0deg)') }], { duration: 700, iterations: 3 });
  await sleep(2400);
  await Promise.all([mug, pw, ...zs].map((n) => anim(n, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 })));
  [mug, pw, ...zs].forEach((n) => n.remove());
  hidePawn(pid, false);
  await hideCaption(cap);
  stageOff();
}

/* ---------- doolhof: spiraal zuigt de pion op en slingert hem terug ---------- */
async function mazeFx(pid, from, to, e) {
  if (use3d()) return Board3D.fx.maze(pid, from, to, effText(e, H.lang));
  const a = cellCenter(from), b2 = cellCenter(to), cx = innerWidth / 2, cy = innerHeight / 2, big = vmin(0.5);
  pulseCell(from);
  stageOn('dark');
  Sound.end();
  const cap = showCaption(effText(e, H.lang), false, [from]);
  const sp = el('div', { class: 'bbig', style: `font-size:${big}px` }, '🌀');
  boardEls.stage.append(sp);
  anim(sp, [{ transform: TR(cx, cy, 'scale(.2) rotate(0deg)'), opacity: 0 }, { transform: TR(cx, cy, 'scale(1) rotate(-1080deg)'), opacity: 1, offset: 0.25 }, { transform: TR(cx, cy, 'scale(1) rotate(-3240deg)'), opacity: 1 }], { duration: 4200, easing: 'linear' });
  await sleep(700);
  hidePawn(pid, true);
  const pw = bigPawn(pid, a.w * 0.62);
  boardEls.stage.append(pw);
  // in de spiraal gezogen
  const spiral = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12, ang = t * Math.PI * 4, r = (1 - t) * big * 0.45;
    const x = cx + Math.cos(ang) * r + (a.x - cx) * (1 - t) * (1 - t), y = cy + Math.sin(ang) * r + (a.y - cy) * (1 - t) * (1 - t);
    spiral.push({ transform: TR(x, y, `scale(${1 + t * 0.8}) rotate(${t * 720}deg)`) });
  }
  await anim(pw, spiral, { duration: 1600, easing: 'ease-in' });
  await sleep(300);
  // eruit geslingerd naar het doelvakje
  Sound.urgent();
  await anim(pw, arcFrames({ x: cx, y: cy }, b2, innerHeight * 0.25, '').map((f, k) => ({ transform: f.transform + ` scale(${1.8 - k * 0.4}) rotate(${720 + k * 360}deg)` })), { duration: 1300, easing: 'ease-in-out' });
  setPawnInstant(pid, to); hidePawn(pid, false); pw.remove();
  pulseCell(to);
  await anim(sp, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
  sp.remove();
  await hideCaption(cap);
  stageOff();
}

/* ---------- dood: doodskop, pion trilt en vliegt terug naar start ---------- */
async function deathFx(pid, from, to, e) {
  if (use3d()) return Board3D.fx.death(pid, from, to, effText(e, H.lang));
  const a = cellCenter(from), b2 = cellCenter(to), cx = innerWidth / 2, cy = innerHeight / 2, big = vmin(0.45);
  pulseCell(from);
  stageOn('red');
  Sound.end();
  const cap = showCaption(effText(e, H.lang), false, [from]);
  const sk = el('div', { class: 'bbig', style: `font-size:${big}px` }, '💀');
  boardEls.stage.append(sk);
  await anim(sk, [{ transform: TR(cx, cy, 'scale(.1)'), opacity: 0 }, { transform: TR(cx, cy, 'scale(1.15)'), opacity: 1, offset: 0.7 }, { transform: TR(cx, cy, 'scale(1)'), opacity: 1 }], { duration: 700, easing: 'ease-out' });
  hidePawn(pid, true);
  const pw = bigPawn(pid, a.w * 0.62);
  boardEls.stage.append(pw);
  const shake = [];
  for (let k = 0; k <= 10; k++) shake.push({ transform: TR(a.x + (k % 2 ? 7 : -7) * (k < 10 ? 1 : 0), a.y, 'scale(1.3)') });
  await anim(pw, shake, { duration: 900 });
  Sound.end();
  await anim(pw, arcFrames({ x: a.x, y: a.y }, b2, innerHeight * 0.3, 'scale(1.3)'), { duration: 1500, easing: 'ease-in-out' });
  setPawnInstant(pid, to); hidePawn(pid, false); pw.remove();
  pulseCell(to);
  await anim(sk, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
  sk.remove();
  await hideCaption(cap);
  stageOff();
}

/* ---------- nog eens gooien: grote springende dobbelsteen op het bord ---------- */
async function againFx(pid, at, e) {
  if (use3d()) return Board3D.fx.again(pid, at, effText(e, H.lang));
  pulseCell(at);
  const fx = boardEls.fx, bs = boardEls.board.clientWidth, size = Math.round(bs * 0.26);
  const cap = showCaption(effText(e, H.lang), true, [at]);
  Sound.go();
  const d = el('div', { class: 'die bigdie', style: `width:${size}px;height:${size}px;margin:${-size / 2}px 0 0 ${-size / 2}px;padding:${Math.round(size * 0.12)}px` });
  fillDie(d, 6);
  fx.replaceChildren(d);
  const c = bs / 2;
  await anim(d, [
    { transform: `translate(${c}px,${c + bs * 0.3}px) scale(.3) rotate(0deg)`, opacity: 0 },
    { transform: `translate(${c}px,${c - bs * 0.12}px) scale(1.1) rotate(200deg)`, opacity: 1, offset: 0.35 },
    { transform: `translate(${c}px,${c}px) scale(1) rotate(360deg)`, offset: 0.55 },
    { transform: `translate(${c}px,${c - bs * 0.06}px) scale(1.05) rotate(380deg)`, offset: 0.75 },
    { transform: `translate(${c}px,${c}px) scale(1) rotate(360deg)` }], { duration: 1400, easing: 'ease-out' });
  const tumble = setInterval(() => fillDie(d, 1 + Math.floor(Math.random() * 6)), 120);
  await sleep(1000);
  clearInterval(tumble);
  await anim(d, [{ opacity: 1 }, { opacity: 0 }], { duration: 350 });
  fx.replaceChildren();
  await hideCaption(cap);
}

/* ---------- gewonnen: beker + confetti ---------- */
async function winFx(pid) {
  if (use3d()) { const p = H.players.get(pid); return Board3D.fx.win(pid, '🏆 ' + T('bWinnerIs', { name: p ? p.name : '' })); }
  const cx = innerWidth / 2, cy = innerHeight / 2, big = vmin(0.4);
  pulseCell(BOARD_END);
  stageOn('dim');
  Sound.go();
  const p = H.players.get(pid);
  const cap = showCaption('🏆 ' + T('bWinnerIs', { name: p ? p.name : '' }), true, [BOARD_END]);
  const cup = el('div', { class: 'bbig', style: `font-size:${big}px` }, '🏆');
  boardEls.stage.append(cup);
  anim(cup, [{ transform: TR(cx, cy, 'scale(.1) rotate(-20deg)'), opacity: 0 }, { transform: TR(cx, cy, 'scale(1.15) rotate(6deg)'), opacity: 1, offset: 0.6 }, { transform: TR(cx, cy, 'scale(1) rotate(0deg)'), opacity: 1 }], { duration: 800, easing: 'ease-out' });
  const bits = ['🎉', '🎊', '✨', '⭐', '🥳'];
  const conf = [];
  for (let k = 0; k < 36; k++) {
    const c = el('div', { class: 'bconf', style: `font-size:${vmin(0.04 + Math.random() * 0.04)}px` }, bits[k % bits.length]);
    conf.push(c);
    const x0 = cx + (Math.random() - 0.5) * 100, x1 = Math.random() * innerWidth, y1 = innerHeight + 60;
    anim(c, [{ transform: TR(x0, cy, 'rotate(0deg)'), opacity: 1 }, { transform: TR((x0 + x1) / 2, cy - innerHeight * (0.3 + Math.random() * 0.3), `rotate(${Math.random() * 360}deg)`), opacity: 1, offset: 0.35 }, { transform: TR(x1, y1, `rotate(${Math.random() * 720}deg)`), opacity: 0.9 }], { duration: 2200 + Math.random() * 900, delay: Math.random() * 300, easing: 'cubic-bezier(.2,.6,.4,1)' });
  }
  boardEls.stage.append(...conf);
  await sleep(3000);
}

function effText(e, l) { return tr(l, e.key, { n: e.n }); }

function boardStatusText(st, l) {
  if (!st) return '';
  const dice = st.dice === 2 ? tr(l, 'bDice2') : tr(l, 'bDice1');
  const push = st.pushed !== undefined ? ' · ' + tr(l, 'bPushed', { n: st.pushed }) : '';
  if (st.k === 'skip') return tr(l, st.left > 1 ? 'bSkipMore' : 'bSkip', { n: st.left - 1, why: st.why ? tr(l, 'place_' + st.why) : '' }) + push;
  if (st.k === 'wait' && st.extra) return tr(l, 'bExtraRoll') + push;
  if (st.k === 'wait') return tr(l, 'bWaitTurn', { n: st.place }) + ' · ' + dice + push;
  if (st.k === 'can') return (st.again ? tr(l, 'bAgainTurn') : tr(l, 'bYourTurnShort')) + ' · ' + dice;
  if (st.k === 'rolling') return '🎲 …';
  if (st.k === 'wrong') return tr(l, 'bWrong') + push;
  if (st.k === 'none') return tr(l, 'bNone') + push;
  if (st.k === 'done') return (st.rolls || [st.vals]).map((v) => '🎲 ' + v.join(' + ')).join(' · ') + ` → ${tr(l, 'squareN', { n: st.to })}` +
    (st.effects && st.effects.length ? ' · ' + st.effects.map((e) => effText(e, l)).join(' ') : '') + push;
  return '';
}

function updateBoardPanel() {
  if (!boardEls || H.phase !== 'boardroll') return;
  const b = H.board, c = H.cur;
  const tp = b.turn && H.players.get(b.turn);
  const tst = tp && b.st[tp.pid];
  let box = null;
  if (tp && tst && tst.k === 'can') {
    box = el('div', { class: 'bturn', style: `border-color:${b.color[tp.pid]}` },
      el('div', { class: 'bdname', style: `color:${b.color[tp.pid]}` }, (tst.again ? '🎲 ' + T('bAgainTitle', { name: tp.name }) : '👉 ' + T('bTurnOf', { name: tp.name }))),
      el('div', { class: 'muted small' }, '📱 ' + T('bRollOnPhone') + ' · ' + (tst.dice === 2 ? T('bDice2') : T('bDice1'))),
      el('div', { class: 'broll' }, el('div', { class: 'broll-fill' })));
  } else if (!b.turn && !b.order.length && !b.busy && !Object.values(b.st).some((x) => x.k === 'done')) {
    box = el('div', { class: 'bturn muted' }, T('bNobody'));
  }
  // volgorde: eerst wie nog moet gooien (in volgorde), dan de rest volgens positie
  const ps = [...H.players.values()];
  const rank = (p) => { const st = b.st[p.pid] || {}; return st.k === 'can' || st.k === 'rolling' ? 0 : st.k === 'wait' ? st.place : 100; };
  ps.sort((x, y) => rank(x) - rank(y) || (b.pos[y.pid] || 0) - (b.pos[x.pid] || 0));
  const allDone = !b.turn && !b.order.length && !b.busy;
  boardEls.panel.replaceChildren(
    el('div', { class: 'bq' }, el('div', { class: 'muted small' }, `🎲 ${T('question')} ${H.qi + 1}`),
      el('div', { class: 'bqtext' }, c ? c.textFor(H.lang) : ''),
      c ? el('div', { class: 'banswer' }, '✅ ' + c.correctTextFor(H.lang)) : null),
    ...(box ? [box] : []),
    el('div', { class: 'bplayers' }, ps.map((p) => {
      const st = b.st[p.pid];
      return el('div', { class: 'bprow ' + (st ? 'k-' + st.k : '') + (b.winner === p.pid ? ' win' : '') + (b.turn === p.pid ? ' turn' : '') },
        el('span', { class: 'pawn mini', style: `background:${b.color[p.pid]}` }, el('span', { class: 'pfig' }, pawnFig(p.pid))),
        el('span', { class: 'bpname' }, p.name + (p.connected ? '' : ' 💤')),
        el('span', { class: 'bppos' }, String(b.pos[p.pid] || 0)),
        el('div', { class: 'bpst' }, boardStatusText(st, H.lang)));
    })),
    el('div', { class: 'row bbtns' },
      el('button', { class: 'btn ghost', onclick: () => pauseGame('manual') }, '⏸ ' + T('pause')),
      tst && tst.k === 'can' ? el('button', { class: 'btn ghost', onclick: () => boardRoll(tp, true) }, '🎲 ' + T('bRollFor', { name: tp.name })) : null,
      allDone && !b.winner ? el('button', { class: 'btn primary', onclick: () => { clearTimeout(H.boardTimer); boardNext(); } }, T('bNextQ') + ' →') : null));
  const nb = boardEls.panel.querySelector('.bbtns .btn.primary');
  if (nb) setPrimary(nb);
  if (tst && tst.k === 'can') startRollClock();
}

function boardViewFor(p, lang) {
  const b = H.board, st = b.st[p.pid] || {};
  const tp = b.turn && H.players.get(b.turn);
  return { bst: st, bpos: b.pos[p.pid] || 0, bcolor: b.color[p.pid], bfig: b.fig[p.pid], btext: boardStatusText(st, lang),
    correct: H.cur ? H.cur.correctTextFor(lang) : '', won: b.winner === p.pid,
    turnName: tp && tp.pid !== p.pid ? tp.name : null, winnerName: b.winner && H.players.get(b.winner) ? H.players.get(b.winner).name : null };
}
