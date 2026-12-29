/* Speler = gsm. Toont enkel antwoordknoppen; de vraag staat op het grote scherm. */
'use strict';

const P = {
  code: null, pid: null, name: '', lang: null,
  peer: null, conn: null,
  categories: null, available: null, cats: null, lastHost: 0, mode: 'all', jokerOn: true, randomTopics: false,
  topics: null, joker: null,     // bevestigd door host
  draft: null, draftJoker: null, step: 1, jokerCat: null,
  editing: false,
  view: null, rejected: null, retry: 0,
};
const papp = document.getElementById('app');
const PT = (k, v) => tr(P.lang, k, v);
const PL = (o) => (o && (o[P.lang] || o.nl)) || '';

function playerInit(code) {
  document.body.classList.add('player');
  P.code = String(code).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
  const saved = storeGet('nyq_player_' + P.code, null);
  P.lang = storeGet('nyq_lang', (navigator.language || 'nl').startsWith('nl') ? 'nl' : 'en');
  P.name = storeGet('nyq_name', '');
  if (saved && saved.pid) { P.pid = saved.pid; P.name = saved.name; connect(); }
  else renderJoin();
}

function renderJoin(err) {
  const name = el('input', { class: 'inp', maxlength: 20, placeholder: PT('yourName'), value: P.name, autocomplete: 'nickname' });
  const langBtn = (l, lbl) => el('button', { class: 'btn ' + (P.lang === l ? 'primary' : 'ghost'),
    onclick: () => { P.lang = l; storeSet('nyq_lang', l); P.name = name.value; renderJoin(err); } }, lbl);
  const go = el('button', { class: 'btn primary big', onclick: () => {
    const n = name.value.trim();
    if (!n) { name.focus(); return; }
    P.name = n; storeSet('nyq_name', n);
    P.pid = P.pid || ('p' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
    connect();
  } }, PT('join'));
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
  papp.replaceChildren(el('div', { class: 'pjoin' },
    el('div', { class: 'logo' }, '🎉'),
    el('h1', null, PT('title')),
    el('p', { class: 'muted' }, PT('gameCode') + ': ', el('b', { class: 'mono' }, P.code)),
    err ? el('p', { class: 'error' }, err) : null,
    el('label', { class: 'lbl' }, PT('yourName')), name,
    el('label', { class: 'lbl' }, PT('language')),
    el('div', { class: 'row' }, langBtn('nl', '🇧🇪 Nederlands'), langBtn('en', '🇬🇧 English')),
    go));
}

function status(msg) {
  papp.replaceChildren(el('div', { class: 'center pwait' }, el('div', { class: 'spinner' }), el('p', null, msg)));
}

function connect() {
  keepAwake();
  status(PT('joining'));
  if (P.peer && !P.peer.destroyed) { openConn(); return; }
  P.peer = new Peer(peerOptions());
  P.peer.on('open', openConn);
  P.peer.on('disconnected', () => { setTimeout(() => { if (P.peer && !P.peer.destroyed) P.peer.reconnect(); }, 1500); });
  P.peer.on('error', (err) => {
    console.warn('peer error', err.type);
    if (err.type === 'peer-unavailable') {
      if (P.retry++ < 3) setTimeout(openConn, 2000);
      else { storeSet('nyq_player_' + P.code, null); papp.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, PT('hostGone')))); }
    } else if (err.type === 'network' || err.type === 'server-error' || err.type === 'socket-error') {
      status(PT('disconnected'));
      setTimeout(() => { if (P.peer.disconnected && !P.peer.destroyed) P.peer.reconnect(); }, 2500);
    }
  });
}

function openConn() {
  if (P.rejected) return;
  const conn = P.peer.connect(ID_PREFIX + P.code, { reliable: true, serialization: 'json' });
  P.conn = conn;
  conn.on('open', () => { P.retry = 0; conn.send({ t: 'hello', pid: P.pid, name: P.name, lang: P.lang }); });
  conn.on('data', onHostMsg);
  conn.on('close', () => {
    if (P.rejected || P.conn !== conn) return;
    status(PT('disconnected'));
    setTimeout(() => { if (!P.rejected && P.conn === conn) openConn(); }, 2000);
  });
}

// waakhond: geen bericht van de laptop meer? dan opnieuw verbinden
setInterval(() => {
  if (!P.conn || P.rejected || !P.lastHost) return;
  if (Date.now() - P.lastHost > DROP_AFTER_MS) {
    P.lastHost = Date.now();
    try { P.conn.close(); } catch (e) { /* */ }
    status(PT('disconnected'));
    openConn();
  }
}, 4000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && P.peer && !P.rejected && P.pid && (!P.conn || !P.conn.open)) {
    if (P.peer.disconnected && !P.peer.destroyed) P.peer.reconnect();
    openConn();
  }
});

function sendHost(m) { if (P.conn && P.conn.open) P.conn.send(m); }

function onHostMsg(m) {
  if (!m || typeof m !== 'object') return;
  P.lastHost = Date.now();
  if (m.t === 'ping') { sendHost({ t: 'pong' }); return; }
  if (m.t === 'reject') {
    const reason = String(m.reason);
    if (reason === 'nameTaken') { P.pid = null; renderJoin(PT('nameTaken')); try { P.conn.close(); } catch (e) { /* */ } P.conn = null; return; }
    P.rejected = reason;
    storeSet('nyq_player_' + P.code, null);
    papp.replaceChildren(el('div', { class: 'center' }, el('p', { class: 'error' }, PT(reason))));
    return;
  }
  if (m.t === 'welcome') {
    P.categories = m.categories;
    P.available = m.available || {};
    P.cats = m.cats || null;
    P.mode = m.mode || 'all';
    P.jokerOn = m.jokerOn !== false;
    P.randomTopics = !!m.randomTopics;
    P.topics = m.topics || null;
    P.joker = m.joker || null;
    P.name = m.name;
    storeSet('nyq_player_' + P.code, { pid: P.pid, name: P.name });
    P.editing = false; P.draft = null; P.step = 1;
    return;
  }
  if (m.t === 'pawnTaken') { P.pawnMsg = PT('pawnTaken'); P.pawnEditing = true; P.pawnDraft = null; return; }
  if (m.t === 'view') {
    P.view = m.v; m.v._recv = Date.now();
    if (m.v.phase === 'lobby') {
      const rnd = !!m.v.randomTopics;
      const changed = rnd !== P.randomTopics || (rnd && JSON.stringify(m.v.topics) !== JSON.stringify(P.topics));
      if (changed) { P.editing = false; P.draft = null; P.draftJoker = null; P.step = 1; }
      P.randomTopics = rnd;
    }
    if (m.v.topics !== undefined) { P.topics = m.v.topics; P.joker = m.v.joker || null; }
    if (m.v.mode) {
      if (m.v.mode !== P.mode || (m.v.jokerOn !== false) !== P.jokerOn) { P.editing = false; P.draft = null; P.draftJoker = null; P.step = 1; }
      P.mode = m.v.mode; P.jokerOn = m.v.jokerOn !== false;
    }
    if (m.v.cats) P.cats = m.v.cats;
    if (m.v.available) P.available = m.v.available;
    renderView();
  }
}

/* ---------- weergaves ---------- */
function topBar() {
  const v = P.view || {};
  return el('div', { class: 'ptop' }, el('span', null, '👤 ' + P.name),
    el('button', { class: 'langsw', onclick: () => {
      P.lang = P.lang === 'nl' ? 'en' : 'nl'; storeSet('nyq_lang', P.lang); sendHost({ t: 'lang', lang: P.lang }); renderView();
    } }, P.lang === 'nl' ? '🇧🇪 NL' : '🇬🇧 EN'),
    el('span', { class: 'pscore' }, v.bpos !== undefined ? '📍 ' + v.bpos : '⭐ ' + (v.score || 0)));
}

function screen(...kids) { papp.replaceChildren(topBar(), el('div', { class: 'center pwait' }, ...kids)); }

let pTimer = 0;
function renderView() {
  cancelAnimationFrame(pTimer); clearTimeout(pTimer);
  const v = P.view;
  if (!v) return;
  if (v.phase === 'lobby' && P.mode === 'board' && v.pawn) {
    const mine = v.pawn.mine || {};
    if (P.pawnEditing || mine.color === null || mine.fig === null || mine.color === undefined) return renderPawnPick(v);
    return screen(el('div', { class: 'big-emoji' }, '⏳'), el('p', { class: 'lead' }, PT('waitHost')),
      el('p', { class: 'muted' }, PT('yourPawn')), pawnBig(PAWN_COLORS[mine.color], PAWN_FIGS[mine.fig]),
      el('p', { class: 'muted' }, '🎲 ' + PT('boardWait')),
      el('button', { class: 'btn ghost', onclick: () => { P.pawnEditing = true; P.pawnDraft = null; renderView(); } }, '🎨 ' + PT('editPawn')));
  }
  if (v.phase === 'lobby') {
    const ownTopics = P.mode === 'all' && !P.randomTopics;
    const needTopics = ownTopics && !(P.topics && P.topics.length);
    const needJoker = P.jokerOn && !P.joker;
    if (P.editing || needTopics || needJoker) {
      if (!P.editing) { P.editing = true; P.draft = null; P.step = needTopics ? 1 : 2; }
      return renderTopics();
    }
    const canEdit = ownTopics || P.jokerOn;
    return screen(el('div', { class: 'big-emoji' }, '⏳'), el('p', { class: 'lead' }, PT('waitHost')),
      P.mode === 'board' ? el('p', { class: 'muted' }, '🎲 ' + PT('boardWait')) : P.mode === 'all' ? el('div', { class: 'mytopics' }, el('h3', null, P.randomTopics ? '🎲 ' + PT('randomTopics') : PT('yourTopics')), (P.topics || []).map((id) => topicLine(id)),
        P.randomTopics ? el('p', { class: 'muted small' }, PT('randomTopicsInfo')) : null) : el('p', { class: 'muted' }, PT('yearNoTopics')),
      P.jokerOn && P.joker ? el('div', { class: 'mytopics' }, el('h3', null, '🃏 ' + PT('yourJoker')), jokerLine()) : null,
      canEdit ? el('button', { class: 'btn ghost', onclick: () => { P.editing = true; P.draft = null; P.step = ownTopics ? 1 : 2; renderTopics(); } },
        ownTopics ? PT('editTopics') : PT('editJoker')) : null);
  }
  if (v.phase === 'rules') {
    if (v.rules && v.rules.length) {
      return screen(el('h2', null, '📜 ' + PT('rulesTitle')),
        el('ol', { class: 'rlist-rules phone-rules' }, v.rules.map((k) => el('li', null, PT(k)))), readyButton(v, PT('imReady')));
    }
    return screen(el('div', { class: 'big-emoji' }, '📜'), el('p', { class: 'lead' }, PT('readRules')), readyButton(v, PT('imReady')));
  }
  if (v.phase === 'countdown') {
    const num = el('div', { class: 'cdnum small' });
    screen(el('p', { class: 'lead' }, v.label), v.sub ? el('p', { class: 'muted' }, v.sub) : null, el('p', { class: 'muted small' }, v.wait || ''), num);
    const end = v._recv + v.left;
    const step = () => { const left = end - Date.now(); num.textContent = Math.max(0, Math.ceil(left / 1000)); if (left > 0) pTimer = setTimeout(step, 100); };
    return step();
  }
  if (v.phase === 'paused') return screen(el('div', { class: 'big-emoji' }, '⏸'), el('p', { class: 'lead' }, PT('pausedPhone')));
  if (v.phase === 'question') return renderPQuestion(v);
  if (v.phase === 'boardroll') return renderBoardRoll(v);
  if (v.phase === 'review') return screen(el('div', { class: 'big-emoji' }, '🔎'), el('p', { class: 'lead' }, PT('reviewing')), el('p', { class: 'muted' }, PT('lookScreen')));
  if (v.phase === 'standings') {
    return screen(el('div', { class: 'big-emoji' }, '📊'), el('h1', null, PT('place', { r: v.rank, n: v.total })),
      el('p', { class: 'lead' }, PT('youScore', { n: v.score })), readyButton(v, PT('readyNext', { n: v.nextRound })));
  }
  if (v.phase === 'final') {
    const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎉';
    return screen(el('div', { class: 'big-emoji' }, medal), el('h1', null, PT('place', { r: v.rank, n: v.total })),
      el('p', { class: 'lead' }, v.board ? PT('youSquare', { n: v.score }) : PT('youScore', { n: v.score })), el('p', null, PT('thanks')));
  }
}

function readyButton(v, label) {
  if (v.ready) return el('p', { class: 'sent' }, PT('waitOthers'));
  return el('button', { class: 'btn primary big', onclick: (e) => {
    e.target.disabled = true;
    if (navigator.vibrate) navigator.vibrate(30);
    sendHost({ t: 'ready' });
  } }, label);
}

function catOf(id) { return P.categories.find((c) => c.id === id); }

function topicLine(id) {
  const cat = catOf(id);
  if (!cat) return null;
  return el('div', { class: 'tline' }, cat.icon + ' ' + PL(cat));
}

function jokerLine() {
  const cat = catOf(P.joker.cat);
  const ch = cat && cat.choices && cat.choices.find((c) => c.id === P.joker.choice);
  return el('div', { class: 'tline' }, (cat ? cat.icon + ' ' + PL(cat) : '') + (ch ? ' · ' + PL(ch) : ''));
}

/* ---------- stap 1: 5 onderwerpen, stap 2: jokeronderwerp, stap 3: jokerkeuze ---------- */
function renderTopics() {
  if (!P.categories) return;
  if (!P.draft) {
    P.draft = P.mode === 'all' && P.topics ? P.topics.slice() : [];
    P.draftJoker = P.joker ? Object.assign({}, P.joker) : null;
    P.jokerCat = null;
  }
  if (P.step === 2) return renderJokerTopic();
  if (P.step === 3) return renderJokerChoice();
  const d = P.draft;
  const ok = (id) => !P.cats || P.cats.includes(id);
  P.draft = d.filter(ok);
  const grid = el('div', { class: 'tgrid' }, P.categories.map((cat) => {
    const on = P.draft.includes(cat.id);
    const avail = ok(cat.id);
    return el('div', { class: 'tcard' + (on ? ' on' : '') + ((!on && P.draft.length >= TOPIC_COUNT) || !avail ? ' disabled' : '') },
      el('button', { class: 'thead', disabled: !avail, onclick: () => {
        if (on) P.draft = P.draft.filter((x) => x !== cat.id);
        else if (P.draft.length < TOPIC_COUNT) P.draft.push(cat.id);
        renderTopics();
      } }, el('span', { class: 'ticon' }, cat.icon), el('span', null, PL(cat), !avail ? el('small', { class: 'muted' }, ' (' + PT('notInMode') + ')') : null),
      el('span', { class: 'tcheck' }, on ? '✓' : '')));
  }));
  const next = el('button', { class: 'btn primary big sticky', disabled: P.draft.length !== TOPIC_COUNT, onclick: () => {
    if (P.draftJoker && !P.draft.includes(P.draftJoker.cat)) P.draftJoker = null;
    if (P.jokerOn) { P.step = 2; renderTopics(); } else finishTopics();
  } }, (P.jokerOn ? PT('nextStep') : PT('done')) + ' (' + PT('chosen', { n: P.draft.length }) + ')');
  const canCancel = P.topics && P.topics.length && (!P.jokerOn || P.joker);
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' }, el('h2', null, PT('chooseTopics')),
    el('p', { class: 'muted' }, PT('chosen', { n: P.draft.length })), grid,
    canCancel ? el('div', { class: 'row center-row', style: 'margin-top:14px' },
      el('button', { class: 'btn ghost', onclick: () => { P.editing = false; P.draft = null; P.step = 1; renderView(); } }, '← ' + PT('back'))) : null,
    next));
}

function jokerChoicesFor(catId) {
  const cat = catOf(catId);
  const ok = new Set((P.available || {})[catId] || []);
  return cat && cat.choices ? cat.choices.filter((c) => ok.has(c.id)) : [];
}

function finishTopics() {
  sendHost({ t: 'topics', topics: P.mode === 'all' ? P.draft : [], joker: P.jokerOn ? P.draftJoker : null });
  P.topics = P.draft; P.joker = P.draftJoker; P.editing = false; P.draft = null; P.step = 1;
  renderView();
}

function renderJokerTopic() {
  const cand = P.mode === 'all' ? P.draft : (P.cats || P.categories.map((c) => c.id));
  const cards = cand.map((id) => {
    const cat = catOf(id);
    const has = jokerChoicesFor(id).length > 0;
    const sel = P.draftJoker && P.draftJoker.cat === id;
    return el('div', { class: 'tcard' + (sel ? ' on' : '') + (has ? '' : ' disabled') },
      el('button', { class: 'thead', disabled: !has, onclick: () => { P.jokerCat = id; P.step = 3; renderTopics(); } },
        el('span', { class: 'ticon' }, cat.icon), el('span', null, PL(cat)), el('span', { class: 'tcheck' }, sel ? '🃏' : '›')));
  });
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' },
    el('h2', null, '🃏 ' + PT('chooseJokerTopic')), el('p', { class: 'muted' }, PT('chooseJokerTopicExplain')),
    el('div', { class: 'tgrid' }, cards),
    P.mode === 'all' && !P.randomTopics ? el('div', { class: 'row', style: 'margin-top:14px' },
      el('button', { class: 'btn ghost', onclick: () => { P.step = 1; renderTopics(); } }, '← ' + PT('back'))) : null,
    P.draftJoker ? el('button', { class: 'btn primary big sticky', onclick: finishTopics }, PT('done') + ' ✓') : null));
}

function renderJokerChoice() {
  const id = P.jokerCat;
  const cat = catOf(id);
  const list = jokerChoicesFor(id);
  const btns = list.map((c) => {
    const sel = P.draftJoker && P.draftJoker.cat === id && P.draftJoker.choice === c.id;
    return el('button', { class: 'choicebtn' + (sel ? ' on' : ''), onclick: () => {
      P.draftJoker = { cat: id, choice: c.id }; renderTopics();
    } }, (sel ? '🃏 ' : '') + PL(c));
  });
  const valid = P.draftJoker && P.draftJoker.cat === id;
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' },
    el('h2', null, cat.icon + ' ' + PT('chooseJokerChoice')), el('p', { class: 'muted' }, PL(cat) + ' — ' + PT('jokerChoiceExplain')),
    el('div', { class: 'choicegrid' }, btns),
    el('div', { class: 'row', style: 'margin-top:14px' },
      el('button', { class: 'btn ghost', onclick: () => { P.step = 2; renderTopics(); } }, '← ' + PT('back'))),
    el('button', { class: 'btn primary big sticky', disabled: !valid, onclick: finishTopics }, PT('done') + ' ✓')));
}

/* ---------- antwoorden ---------- */
function renderPQuestion(v) {
  const answered = v.answered !== null && v.answered !== undefined;
  const startLocal = (v._recv || Date.now()) - v.elapsed;
  const tbar = el('div', { class: 'tbar small' }, el('div', { class: 'tfill' }));
  const wrap = el('div', { class: 'pq' });
  wrap.append(el('div', { class: 'pqhead muted' }, `${PT('question')} ${v.qn}${v.qTotal ? '/' + v.qTotal : ''}` + (v.qtext ? '' : ` · 👀 ${PT('lookScreen')}`)), tbar);
  let hintEls = [];
  if (v.qtext) {
    const box = el('div', { class: 'pqbox' });
    if (v.img) box.append(el('img', { class: 'pqimg', src: v.img, alt: '' }));
    if (v.emoji) box.append(el('div', { class: 'pqemoji' }, v.emoji));
    if (v.qsub) box.append(el('div', { class: 'muted small' }, v.qsub));
    box.append(el('div', { class: 'pqtext' }, v.qtext));
    if (v.hints) {
      hintEls = v.hints.map((h, i) => el('div', { class: 'pqhint' }, `${i + 1}. ${h}`));
      box.append(el('div', { class: 'pqhints' }, hintEls));
    }
    wrap.append(box);
  }
  if (answered) {
    let txt = '';
    if (v.kind === 'number') txt = formatNum(v.answered, P.lang) + (v.unit ? ' ' + v.unit : '');
    else if (v.opts) txt = v.opts[v.answered];
    wrap.append(el('div', { class: 'sent' }, PT('sent')), el('div', { class: 'muted center-txt' }, txt));
  } else if (v.kind === 'number') {
    const inp = el('input', { class: 'inp numinp', type: 'text', inputmode: 'decimal', placeholder: v.unit || '0' });
    const go = el('button', { class: 'btn primary big', onclick: () => {
      let raw = inp.value.replace(/\s/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(raw)) raw = raw.replace(/\./g, ''); const n = Number(raw.replace(',', '.'));
      if (!inp.value.trim() || !Number.isFinite(n)) { inp.focus(); return; }
      answer(v, n);
    } }, PT('send'));
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go.click(); });
    wrap.append(el('div', { class: 'numrow' }, inp, v.unit ? el('span', null, v.unit) : null), go);
    setTimeout(() => inp.focus(), 50);
  } else {
    wrap.append(el('div', { class: 'pbtns n' + v.opts.length }, v.opts.map((o, i) => el('button', {
      class: 'pbtn ' + OPT_STYLE[i].cls, onclick: () => answer(v, i) },
    el('span', { class: 'shape' }, v.kind === 'tf' ? (i === 0 ? '✔' : '✘') : OPT_STYLE[i].shape), el('span', null, o)))));
  }
  papp.replaceChildren(topBar(), wrap);
  const step = () => {
    const left = Math.max(0, v.dur - (Date.now() - startLocal));
    tbar.firstChild.style.width = (100 * left / v.dur) + '%';
    if (hintEls.length) hintEls.forEach((h, i) => { h.style.display = (v.dur - left) / v.dur >= v.hintAt[i] - 0.001 ? '' : 'none'; });
    if (left <= 0) {
      if (!answered) papp.querySelectorAll('.pbtn, .numrow input, .pq .btn.primary').forEach((b) => { b.disabled = true; });
      return;
    }
    pTimer = requestAnimationFrame(step);
  };
  step();
}

function answer(v, val) {
  if (navigator.vibrate) navigator.vibrate(30);
  sendHost({ t: 'answer', key: v.key, val });
  P.view = Object.assign({}, v, { answered: val });
  renderPQuestion(P.view);
}

/* ---------- bordspelquiz: gooien (één voor één) ---------- */
function renderBoardRoll(v) {
  const st = v.bst || {};
  const kids = [pawnBig(v.bcolor || '#888', v.bfig || '●')];
  if (v.won) kids.push(el('div', { class: 'big-emoji' }, '🏆'), el('h1', null, PT('effWin')));
  else if (v.winnerName) kids.push(el('h2', null, '🏆 ' + PT('bWinnerIs', { name: v.winnerName })));
  if (st.k === 'can') {
    kids.push(el('h2', { class: 'yourturn' }, st.again ? PT('bAgainPhone') : PT('bYourTurn')),
      el('p', { class: 'muted' }, st.dice === 2 ? PT('bDice2') : PT('bDice1')),
      el('button', { class: 'btn primary big rollbtn', onclick: (e) => {
        e.target.disabled = true; e.target.textContent = '🎲 …';
        if (navigator.vibrate) navigator.vibrate([40, 30, 40]);
        sendHost({ t: 'roll' });
      } }, PT('bRollBtn') + (st.dice === 2 ? ' 🎲🎲' : '')));
  } else if (st.k === 'rolling') {
    kids.push(el('div', { class: 'big-emoji spin-dice' }, '🎲'), el('p', { class: 'lead' }, PT('lookScreen')));
  } else if (st.k === 'wait') {
    kids.push(el('p', { class: 'lead' }, '✅ ' + PT('bYouAreN', { n: st.place })), el('p', { class: 'muted' }, st.dice === 2 ? PT('bDice2') : PT('bDice1')));
    if (v.turnName) kids.push(el('p', { class: 'muted' }, '🎲 ' + PT('bTurnNow', { name: v.turnName })));
  } else {
    kids.push(el('p', { class: 'lead' }, v.btext || ''));
    if (v.turnName) kids.push(el('p', { class: 'muted' }, '🎲 ' + PT('bTurnNow', { name: v.turnName })));
    else kids.push(el('p', { class: 'muted small' }, PT('bWaitOthers')));
  }
  if (v.correct) kids.push(el('p', { class: 'muted small' }, PT('bCorrectWas', { a: v.correct })));
  kids.push(el('p', { class: 'muted' }, PT('bYourPos', { n: v.bpos || 0 })));
  return screen(...kids);
}

/* ---------- bordspelquiz: pion kiezen (kleur + figuur) ---------- */
function pawnBig(color, fig) {
  return el('div', { class: 'bpawnbig', style: `background:${color}` }, el('span', { class: 'pfig' }, fig));
}
function renderPawnPick(v) {
  const info = v.pawn || {}, mine = info.mine || {};
  const tc = new Set(info.takenColors || []), tf = new Set(info.takenFigs || []);
  const firstFree = (n, taken) => { for (let i = 0; i < n; i++) if (!taken.has(i)) return i; return 0; };
  if (!P.pawnDraft) {
    P.pawnDraft = {
      color: Number.isInteger(mine.color) && !tc.has(mine.color) ? mine.color : firstFree(PAWN_COLORS.length, tc),
      fig: Number.isInteger(mine.fig) && !tf.has(mine.fig) ? mine.fig : firstFree(PAWN_FIGS.length, tf),
    };
  }
  const d = P.pawnDraft;
  if (tc.has(d.color)) d.color = firstFree(PAWN_COLORS.length, tc);
  if (tf.has(d.fig)) d.fig = firstFree(PAWN_FIGS.length, tf);
  const colors = el('div', { class: 'pawn-grid' }, PAWN_COLORS.map((c, i) => el('button', {
    class: 'pawn-sw' + (i === d.color ? ' sel' : '') + (tc.has(i) ? ' taken' : ''), style: `background:${c}`, disabled: tc.has(i),
    'aria-label': PT('pawnColor') + ' ' + (i + 1), onclick: () => { d.color = i; P.pawnMsg = ''; renderView(); } })));
  const figs = el('div', { class: 'pawn-grid' }, PAWN_FIGS.map((f, i) => el('button', {
    class: 'pawn-fig' + (i === d.fig ? ' sel' : '') + (tf.has(i) ? ' taken' : ''), disabled: tf.has(i),
    onclick: () => { d.fig = i; P.pawnMsg = ''; renderView(); } }, f)));
  papp.replaceChildren(topBar(), el('div', { class: 'ppawn' },
    el('h2', null, '🎨 ' + PT('choosePawn')),
    pawnBig(PAWN_COLORS[d.color], PAWN_FIGS[d.fig]),
    P.pawnMsg ? el('p', { class: 'warn' }, P.pawnMsg) : null,
    el('h3', null, PT('pawnColor')), colors,
    el('h3', null, PT('pawnFig')), figs,
    el('button', { class: 'btn primary big sticky', onclick: () => {
      sendHost({ t: 'pawn', color: d.color, fig: d.fig }); P.pawnEditing = false; P.pawnMsg = '';
    } }, PT('pawnOk'))));
}
