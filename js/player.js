/* Speler = gsm */
'use strict';

const P = {
  code: null,
  pid: null,
  name: '',
  lang: null,
  peer: null,
  conn: null,
  categories: null,
  available: null,
  topics: null,      // bevestigd door host
  draft: null,       // in bewerking
  editing: false,
  view: null,
  rejected: null,
  retry: 0,
  pendingAnswer: null,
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
  if (saved && saved.pid) {
    P.pid = saved.pid; P.name = saved.name;
    connect();
  } else {
    renderJoin();
  }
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
  conn.on('open', () => {
    P.retry = 0;
    conn.send({ t: 'hello', pid: P.pid, name: P.name, lang: P.lang });
  });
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
    P.name = m.name;
    storeSet('nyq_player_' + P.code, { pid: P.pid, name: P.name });
    if (!P.topics) { P.editing = true; P.draft = null; }
    return;
  }
  if (m.t === 'view') { P.view = m.v; m.v._recv = Date.now(); if (m.v.topics !== undefined) P.topics = m.v.topics; renderView(); }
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

let pTimerRaf = 0;
function renderView() {
  cancelAnimationFrame(pTimerRaf);
  const v = P.view;
  if (!v) return;
  if (v.phase === 'lobby') {
    if (!P.topics || P.editing) return renderTopics();
    return papp.replaceChildren(topBar(), el('div', { class: 'center pwait' },
      el('div', { class: 'big-emoji' }, '⏳'), el('p', { class: 'lead' }, PT('waitHost')),
      el('div', { class: 'mytopics' }, el('h3', null, PT('yourTopics')), P.topics.map((t) => topicLine(t))),
      el('button', { class: 'btn ghost', onclick: () => { P.editing = true; P.draft = null; renderTopics(); } }, PT('editTopics'))));
  }
  if (v.phase === 'roundIntro') {
    return papp.replaceChildren(topBar(), el('div', { class: 'center pwait' },
      el('div', { class: 'muted' }, `${PT('round')} ${v.round} ${PT('of')} ${v.rounds}`),
      el('div', { class: 'big-emoji' }, v.icon), el('h2', null, v.roundName), el('p', null, v.rules),
      el('p', { class: 'muted' }, PT('lookScreen'))));
  }
  if (v.phase === 'question') return renderPQuestion(v);
  if (v.phase === 'reveal') {
    const good = v.pts > 0;
    return papp.replaceChildren(topBar(), el('div', { class: 'center preveal ' + (good ? 'good' : 'bad') },
      el('div', { class: 'big-emoji' }, good ? '🎉' : '😬'),
      el('h1', null, good ? PT('correct') : PT('wrong')),
      v.pts ? el('p', { class: 'lead' }, `+${v.pts} ${PT('pt')}` + (v.fastest ? ` (⚡ ${PT('fastest')})` : '')) : null,
      v.yourText != null ? el('p', null, PT('yourAnswer') + ': ', el('b', null, v.yourText)) : el('p', { class: 'muted' }, PT('noAnswer')),
      el('p', null, PT('correctAnswer') + ': ', el('b', null, v.correctText)),
      el('p', { class: 'muted' }, PT('youScore', { n: v.score }))));
  }
  if (v.phase === 'standings' || v.phase === 'final') {
    const medal = v.phase === 'final' ? (['🥇', '🥈', '🥉'][v.rank - 1] || '🎉') : '📊';
    return papp.replaceChildren(topBar(), el('div', { class: 'center pwait' },
      el('div', { class: 'big-emoji' }, medal),
      el('h1', null, PT('place', { r: v.rank, n: v.total })),
      el('p', { class: 'lead' }, PT('youScore', { n: v.score })),
      v.phase === 'final' ? el('p', null, PT('thanks')) : el('p', { class: 'muted' }, PT('lookScreen'))));
  }
}

function topicLine(t) {
  const cat = P.categories.find((c) => c.id === t.cat);
  if (!cat) return null;
  const chs = (t.choices || []).map((id) => PL(cat.choices.find((c) => c.id === id))).filter(Boolean);
  return el('div', { class: 'tline' }, cat.icon + ' ' + PL(cat) + (chs.length ? ': ' + chs.join(', ') : ''));
}

/* ---------- onderwerpen kiezen ---------- */
function renderTopics() {
  if (!P.categories) return;
  if (!P.draft) P.draft = P.topics ? P.topics.map((t) => ({ cat: t.cat, choices: t.choices.slice() })) : [];
  const d = P.draft;
  const sel = (id) => d.find((t) => t.cat === id);
  const valid = d.length === TOPIC_COUNT && d.every((t) => {
    const cat = P.categories.find((c) => c.id === t.cat);
    return !cat.choices || (t.choices.length >= 1 && t.choices.length <= MAX_CHOICES);
  });
  const grid = el('div', { class: 'tgrid' }, P.categories.map((cat) => {
    const s = sel(cat.id);
    const card = el('div', { class: 'tcard' + (s ? ' on' : '') + (!s && d.length >= TOPIC_COUNT ? ' disabled' : '') });
    card.append(el('button', { class: 'thead', onclick: () => {
      if (s) P.draft = d.filter((t) => t !== s);
      else if (d.length < TOPIC_COUNT) d.push({ cat: cat.id, choices: [] });
      renderTopics();
    } }, el('span', { class: 'ticon' }, cat.icon), el('span', null, PL(cat)), el('span', { class: 'tcheck' }, s ? '✓' : '')));
    if (s && cat.choices) card.append(choicePicker(cat, s));
    return card;
  }));
  const done = el('button', { class: 'btn primary big sticky', disabled: !valid, onclick: () => {
    sendHost({ t: 'topics', topics: P.draft });
    P.topics = P.draft; P.editing = false; P.draft = null;
    renderView();
  } }, PT('done') + ' (' + PT('chosen', { n: d.length }) + ')');
  papp.replaceChildren(topBar(), el('div', { class: 'ptopics' }, el('h2', null, PT('chooseTopics')),
    el('p', { class: 'muted' }, PT('chosen', { n: d.length })), grid, done));
}

function choicePicker(cat, s) {
  const avail = new Set(P.available[cat.id] || []);
  const box = el('div', { class: 'chbox' });
  const chips = el('div', { class: 'chips' });
  const msg = el('div', { class: 'chmsg' });
  const input = el('input', { class: 'inp small', placeholder: PT('searchPh') });
  const draw = () => {
    const q = norm(input.value);
    const match = (c) => !q || norm(c.nl).includes(q) || norm(c.en).includes(q) || (c.alias || []).some((a) => norm(a).includes(q));
    const list = cat.choices.filter((c) => s.choices.includes(c.id) || match(c));
    chips.replaceChildren(...list.map((c) => {
      const on = s.choices.includes(c.id);
      const has = avail.has(c.id);
      return el('button', { class: 'chip' + (on ? ' on' : '') + (has ? '' : ' none'), disabled: !has || (!on && s.choices.length >= MAX_CHOICES),
        onclick: () => {
          if (on) s.choices = s.choices.filter((x) => x !== c.id); else s.choices.push(c.id);
          renderTopics();
        } }, (has ? '✅ ' : '❌ ') + PL(c));
    }));
    msg.textContent = q && !cat.choices.some(match) ? '❌ ' + PT('noQuestionsFor', { x: input.value.trim() }) : '';
  };
  input.addEventListener('input', draw);
  draw();
  box.append(el('div', { class: 'small muted' }, PT('pick13') + ` (${s.choices.length}/3)`), input, msg, chips);
  return box;
}

/* ---------- vraag beantwoorden ---------- */
function renderPQuestion(v) {
  const answered = v.answered !== null && v.answered !== undefined;
  const startLocal = (v._recv || Date.now()) - v.elapsed;
  const tbar = el('div', { class: 'tbar small' }, el('div', { class: 'tfill' }));
  const wrap = el('div', { class: 'pq' });
  wrap.append(el('div', { class: 'pqhead muted' }, `${PT('question')} ${v.qn}/${v.qTotal}`), tbar);
  if (v.emoji) wrap.append(el('div', { class: 'emoji-mid' }, v.emoji));
  if (v.text) wrap.append(el('div', { class: 'pqtext' }, v.text));
  let hintEls = [];
  if (v.hints) {
    hintEls = v.hints.map((h, i) => el('div', { class: 'hint' }, `${i + 1}. ${h}`));
    wrap.append(el('div', { class: 'hints' }, hintEls));
  }
  if (answered) {
    let txt = '';
    if (v.kind === 'number') txt = formatNum(v.answered, P.lang) + (v.unit ? ' ' + v.unit : '');
    else if (v.opts) txt = v.opts[v.answered];
    wrap.append(el('div', { class: 'sent' }, PT('sent')), el('div', { class: 'muted' }, txt));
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
    const el2 = Date.now() - startLocal;
    const left = Math.max(0, v.dur - el2);
    tbar.firstChild.style.width = (100 * left / v.dur) + '%';
    if (v.hintAt) hintEls.forEach((h, i) => h.classList.toggle('shown', el2 / v.dur >= v.hintAt[i] - 0.001));
    if (left <= 0 && !answered) {
      papp.querySelectorAll('.pbtn, .numrow input, .btn.primary').forEach((b) => { b.disabled = true; });
      return;
    }
    pTimerRaf = requestAnimationFrame(step);
  };
  step();
}

function answer(v, val) {
  if (navigator.vibrate) navigator.vibrate(30);
  sendHost({ t: 'answer', key: v.key, val });
  // meteen tonen; host bevestigt met een nieuwe view
  P.view = Object.assign({}, v, { answered: val });
  renderPQuestion(P.view);
}
