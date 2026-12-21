/* Speler = gsm. Toont enkel antwoordknoppen; de vraag staat op het grote scherm. */
'use strict';

const P = {
  code: null, pid: null, name: '', lang: null,
  peer: null, conn: null,
  categories: null, available: null,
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

function sendHost(m) { if (P.conn && P.conn.open) P.conn.send(m); }

function onHostMsg(m) {
  if (!m || typeof m !== 'object') return;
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
    P.topics = m.topics || null;
    P.joker = m.joker || null;
    P.name = m.name;
    storeSet('nyq_player_' + P.code, { pid: P.pid, name: P.name });
    if (!P.topics) { P.editing = true; P.draft = null; P.step = 1; }
    return;
  }
  if (m.t === 'view') {
    P.view = m.v; m.v._recv = Date.now();
    if (m.v.topics !== undefined) { P.topics = m.v.topics; P.joker = m.v.joker || null; }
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
    el('span', { class: 'pscore' }, '⭐ ' + (v.score || 0)));
}

function screen(...kids) { papp.replaceChildren(topBar(), el('div', { class: 'center pwait' }, ...kids)); }

let pTimer = 0;
function renderView() {
  cancelAnimationFrame(pTimer); clearTimeout(pTimer);
  const v = P.view;
  if (!v) return;
  if (v.phase === 'lobby') {
    if (!P.topics || P.editing) return renderTopics();
    return screen(el('div', { class: 'big-emoji' }, '⏳'), el('p', { class: 'lead' }, PT('waitHost')),
      el('div', { class: 'mytopics' }, el('h3', null, PT('yourTopics')), P.topics.map((id) => topicLine(id))),
      el('button', { class: 'btn ghost', onclick: () => { P.editing = true; P.draft = null; P.step = 1; renderTopics(); } }, PT('editTopics')));
  }
  if (v.phase === 'rules') {
    return screen(el('div', { class: 'big-emoji' }, '📜'), el('p', { class: 'lead' }, PT('readRules')), readyButton(v, PT('imReady')));
  }
  if (v.phase === 'countdown') {
    const num = el('div', { class: 'cdnum small' });
    screen(el('p', { class: 'lead' }, v.label), el('p', { class: 'muted' }, PT('lookScreen')), num);
    const end = v._recv + v.left;
    const step = () => { const left = end - Date.now(); num.textContent = Math.max(0, Math.ceil(left / 1000)); if (left > 0) pTimer = setTimeout(step, 100); };
    return step();
  }
  if (v.phase === 'question') return renderPQuestion(v);
  if (v.phase === 'review') return screen(el('div', { class: 'big-emoji' }, '🔎'), el('p', { class: 'lead' }, PT('reviewing')), el('p', { class: 'muted' }, PT('lookScreen')));
  if (v.phase === 'standings') {
    return screen(el('div', { class: 'big-emoji' }, '📊'), el('h1', null, PT('place', { r: v.rank, n: v.total })),
      el('p', { class: 'lead' }, PT('youScore', { n: v.score })), readyButton(v, PT('readyNext', { n: v.nextRound })));
  }
  if (v.phase === 'final') {
    const medal = ['🥇', '🥈', '🥉'][v.rank - 1] || '🎉';
    return screen(el('div', { class: 'big-emoji' }, medal), el('h1', null, PT('place', { r: v.rank, n: v.total })),
      el('p', { class: 'lead' }, PT('youScore', { n: v.score })), el('p', null, PT('thanks')));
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
  let s = cat.icon + ' ' + PL(cat);
  if (P.joker && P.joker.cat === id) {
    const ch = cat.choices && cat.choices.find((c) => c.id === P.joker.choice);
    if (ch) s += '  🃏 ' + PL(ch);
  }
  return el('div', { class: 'tline' }, s);
}

/* ---------- stap 1: 5 onderwerpen, stap 2: joker ---------- */
function renderTopics() {
  if (!P.categories) return;
  if (!P.draft) {
    P.draft = P.topics ? P.topics.slice() : [];
    P.draftJoker = P.joker ? Object.assign({}, P.joker) : null;
    P.jokerCat = P.draftJoker ? P.draftJoker.cat : null;
  }
  if (P.step === 2) return renderJoker();
  const d = P.draft;
  const grid = el('div', { class: 'tgrid' }, P.categories.map((cat) => {
    const on = d.includes(cat.id);
    return el('div', { class: 'tcard' + (on ? ' on' : '') + (!on && d.length >= TOPIC_COUNT ? ' disabled' : '') },
      el('button', { class: 'thead', onclick: () => {
        if (on) P.draft = d.filter((x) => x !== cat.id);
        else if (d.length < TOPIC_COUNT) d.push(cat.id);
        renderTopics();
      } }, el('span', { class: 'ticon' }, cat.icon), el('span', null, PL(cat)), el('span', { class: 'tcheck' }, on ? '✓' : '')));
  }));
  const next = el('button', { class: 'btn primary big sticky', disabled: d.length !== TOPIC_COUNT, onclick: () => {
    if (P.draftJoker && !P.draft.includes(P.draftJoker.cat)) { P.draftJoker = null; P.jokerCat = null; }
    P.step = 2; renderTopics();
  } }, PT('nextStep') + ' (' + PT('chosen', { n: d.length }) + ')');
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' }, el('h2', null, PT('chooseTopics')),
    el('p', { class: 'muted' }, PT('chosen', { n: d.length })), grid, next));
}

function renderJoker() {
  const avail = P.available || {};
  const cards = P.draft.map((id) => {
    const cat = catOf(id);
    const open = P.jokerCat === id;
    const card = el('div', { class: 'tcard' + (P.draftJoker && P.draftJoker.cat === id ? ' on' : '') });
    card.append(el('button', { class: 'thead', onclick: () => { P.jokerCat = open ? null : id; renderTopics(); } },
      el('span', { class: 'ticon' }, cat.icon), el('span', null, PL(cat)),
      el('span', { class: 'tcheck' }, P.draftJoker && P.draftJoker.cat === id ? '🃏' : (open ? '▾' : '▸'))));
    if (open && cat.choices) {
      const ok = new Set(avail[id] || []);
      card.append(el('div', { class: 'chbox' }, el('div', { class: 'chips' }, cat.choices.filter((c) => ok.has(c.id)).map((c) => {
        const sel = P.draftJoker && P.draftJoker.cat === id && P.draftJoker.choice === c.id;
        return el('button', { class: 'chip' + (sel ? ' on' : ''), onclick: () => {
          P.draftJoker = sel ? null : { cat: id, choice: c.id }; renderTopics();
        } }, PL(c));
      }))));
    }
    return card;
  });
  const done = () => {
    sendHost({ t: 'topics', topics: P.draft, joker: P.draftJoker });
    P.topics = P.draft; P.joker = P.draftJoker; P.editing = false; P.draft = null; P.step = 1;
    renderView();
  };
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' },
    el('h2', null, '🃏 ' + PT('chooseJoker')), el('p', { class: 'muted' }, PT('jokerExplain')),
    el('div', { class: 'tgrid' }, cards),
    el('div', { class: 'row', style: 'margin-top:14px' },
      el('button', { class: 'btn ghost', onclick: () => { P.step = 1; renderTopics(); } }, '← ' + PT('back')),
      el('button', { class: 'btn ghost', onclick: () => { P.draftJoker = null; done(); } }, PT('noJoker'))),
    el('button', { class: 'btn primary big sticky', disabled: !P.draftJoker, onclick: done }, PT('done') + ' ✓')));
}

/* ---------- antwoorden ---------- */
function renderPQuestion(v) {
  const answered = v.answered !== null && v.answered !== undefined;
  const startLocal = (v._recv || Date.now()) - v.elapsed;
  const tbar = el('div', { class: 'tbar small' }, el('div', { class: 'tfill' }));
  const wrap = el('div', { class: 'pq' });
  wrap.append(el('div', { class: 'pqhead muted' }, `${PT('question')} ${v.qn}/${v.qTotal} · 👀 ${PT('lookScreen')}`), tbar);
  if (answered) {
    let txt = '';
    if (v.kind === 'number') txt = formatNum(v.answered, P.lang) + (v.unit ? ' ' + v.unit : '');
    else if (v.opts) txt = v.opts[v.answered];
    wrap.append(el('div', { class: 'sent' }, PT('sent')), el('div', { class: 'muted center-txt' }, txt));
  } else if (v.kind === 'number') {
    const inp = el('input', { class: 'inp numinp', type: 'text', inputmode: 'decimal', placeholder: v.unit || '0' });
    const go = el('button', { class: 'btn primary big', onclick: () => {
      const n = Number(inp.value.replace(/\s/g, '').replace(',', '.'));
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
