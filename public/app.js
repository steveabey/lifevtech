import { RoomCore, freshState, normaliseLesson, DEFAULT_DECKS, PROMPTS, AVATARS, OBJECTIVE, CODE_CHARS, cardIn } from './room-core.js';

let DK = DEFAULT_DECKS; // decks for the current lesson
const cardById = (id) => cardIn(DK, id) || { id, t: '?', e: '❔' };
const BLOBS = new Map();
let CLOCK = 0; // server time minus local time

/* ============================== helpers ============================== */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mk = (store) => ({
  get(k) { try { return JSON.parse(store().getItem(k)); } catch { return null; } },
  set(k, v) { try { store().setItem(k, JSON.stringify(v)); } catch {} },
  del(k) { try { store().removeItem(k); } catch {} },
});
const ss = mk(() => sessionStorage);
const lstore = mk(() => localStorage);
const rnd = (n = 8) => Math.random().toString(36).slice(2, 2 + n);
const app = document.getElementById('app');
let MODE = 'live';
const APP_VERSION = 'Version 8.4 · 15 Dec 2026';

const SOFT = ['#FFE3C2', '#D4F5D9', '#D3F1FA', '#E3DBFF', '#FFDDF3', '#FFF4BF', '#D6E6FF', '#FFD9D6'];
const avBg = (av) => SOFT[[...(av || '?')].reduce((a, c) => a + c.codePointAt(0), 0) % SOFT.length];
const hashRot = (id) => ((([...String(id)].reduce((a, c) => a + c.charCodeAt(0), 0)) % 7) - 3) * 0.45;

const VERDICT = {
  yes: { e: '✅', label: 'Works together', cls: 'v-yes' },
  depends: { e: '🤔', label: 'It depends', cls: 'v-dep' },
  no: { e: '⛔', label: 'Doesn’t work together', cls: 'v-no' },
};
const FLASHES = [
  { text: 'Time to listen', e: '👂' },
  { text: 'Eyes on me', e: '👀' },
  { text: 'Hands off the keyboard', e: '🙌' },
  { text: 'Talk to your partner', e: '🗣️' },
  { text: 'Tidy up time', e: '🧺' },
  { text: 'Brilliant work, everyone!', e: '🌟' },
  { text: 'Time’s up!', e: '⏰', hidden: true },
];
const flashEmoji = (t) => (FLASHES.find((f) => f.text === t) || { e: '📣' }).e;
const TYPE_ICON = { arcade: '🕹️', room: '🔐', lock: '🔐', roomwait: '🔐', roomwin: '🔓', roomover: '⏰', review: '📖', cases: '📁', cloud: '☁️', scale: '🎚️', rank: '🔢', sort: '🗂️', draw: '🎨', tap: '👆', quiz: '❓', image: '🖼️', title: '🏁', respond: '💬', poll: '📊', cards: '🃏', deal: '🎴', split: '↔️', task: '⚖️' };
const TYPE_LABEL = { arcade: 'Free play', room: 'Escape room', lock: 'Padlock', roomwait: 'Escape room', roomwin: 'Room cracked!', roomover: 'Time’s up', review: 'The answers', cases: 'Case files', cloud: 'Word cloud', scale: 'Scale', rank: 'Rank it', sort: 'Sort it', draw: 'Draw it', tap: 'Tap the picture', quiz: 'Quiz', image: 'Teaching slide', title: 'Welcome', respond: 'Everyone answers', poll: 'Vote', cards: 'The cards', deal: 'Pair activity', split: 'Sort your answers', task: 'Your task' };

const kindOf = (c) => c.k || (String(c.id)[0] === 'T' ? 'tech' : 'life');
const cardHTML = (c, cls = '') => {
  const k = kindOf(c);
  return `<div class="gcard ${k} ${c.blank ? 'blank' : ''} ${cls}"><span class="gtag">${esc(k === 'life' ? DK.life.name : DK.tech.name)}</span><span class="ge">${c.e}</span><span class="gt">${esc(c.t)}</span></div>`;
};
const chipHTML = (c) => `<span class="chip ${kindOf(c)}">${c.e} ${esc(c.t)}</span>`;
const avHTML = (av, cls = '') => `<span class="av ${cls}" style="--avbg:${avBg(av)}">${av || '🙂'}</span>`;

function toast(msg, kind = '') {
  let t = $('#toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
  t.className = 'show ' + kind;
  t.textContent = msg;
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.className = ''), 2600);
}

let audioCtx = null;
function unlockAudio() {
  try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch {}
}
function chime() {
  if (!audioCtx) return;
  try {
    const now = audioCtx.currentTime;
    [[659.25, 0], [880, 0.16], [1046.5, 0.32]].forEach(([f, d]) => {
      const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
      o.type = 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, now + d);
      g.gain.exponentialRampToValueAtTime(0.22, now + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.7);
      o.connect(g).connect(audioCtx.destination); o.start(now + d); o.stop(now + d + 0.75);
    });
  } catch {}
}

const IS_TOUCH = matchMedia('(hover: none)').matches;
function setTheme(i) { document.body.dataset.theme = String(((i | 0) % 4 + 4) % 4); }
function fullJoinUrl(code) {
  if (MODE === 'live') return location.origin + '/?join=' + code;
  return location.href.split('#')[0].split('?')[0] + '?join=' + code + '#join-' + code;
}
function qrSVG(text) {
  try {
    const q = window.qrcode(0, 'M');
    q.addData(text); q.make();
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true, alt: 'QR code to join the lesson' });
  } catch { return ''; }
}
const _pre = new Set();
function preloadSlides(slides) {
  for (const x of slides || []) if (x.src && !_pre.has(x.src)) { _pre.add(x.src); const im = new Image(); im.decoding = 'async'; im.src = x.src; }
}

/* keyed region: only re-render when key changes */
function region(el, key, html) {
  if (!el) return false;
  if (el._k === key) return false;
  el._k = key;
  el.innerHTML = html;
  return true;
}

/* ============================== transports ============================== */
function liveLink(code, on) {
  let ws, hello = null, closed = false, retry = 0, pingT;
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?code=' + encodeURIComponent(code);
  function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
  function open() {
    on.status('connecting');
    ws = new WebSocket(url);
    ws.onopen = () => { retry = 0; on.status('online'); if (hello) send(hello); clearInterval(pingT); pingT = setInterval(() => send({ t: 'ping' }), 20000); };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } on.msg(m); };
    ws.onclose = () => { clearInterval(pingT); if (closed) return; on.status('offline'); clearTimeout(open._t); open._t = setTimeout(() => { if (!closed && (!ws || ws.readyState === 3)) open(); }, Math.min(8000, 600 * 2 ** retry++)); };
  }
  open();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || closed) return;
    if (!ws || ws.readyState === 3) { retry = 0; open(); }
    else if (ws.readyState === 1) send({ t: 'ping' });
  });
  return { send, hello(o, now = true) { hello = o; if (now) send(o); }, close() { closed = true; try { ws.close(); } catch {} } };
}

function localHostLink(code, key, on, saved, lesson) {
  const bc = new BroadcastChannel('lvt-' + code);
  const seen = new Map();
  const sinks = new Map();
  const core = new RoomCore({
    send: (cid, msg) => {
      if (cid === 'host') on.msg(msg);
      else if (sinks.has(cid)) sinks.get(cid)(msg);
      else bc.postMessage({ to: cid, msg });
    },
    persist: (st) => { if (st.ended) lstore.del('lvt-demo-' + code); else lstore.set('lvt-demo-' + code, st); },
  });
  core.load(saved || freshState(code, key, lesson));
  bc.onmessage = (ev) => {
    const d = ev.data;
    if (!d || !d.from) return;
    if (d.type === 'close') { seen.delete(d.from); core.disconnect(d.from); return; }
    if (!core.clients.has(d.from)) { core.connect(d.from); bc.postMessage({ to: d.from, msg: { t: 'rehello' } }); }
    seen.set(d.from, Date.now());
    if (d.type === 'msg') core.message(d.from, d.msg);
  };
  const hb = setInterval(() => {
    const now = Date.now();
    for (const [cid, t] of seen) if (now - t > 9000) { seen.delete(cid); core.disconnect(cid); }
  }, 3000);
  core.connect('host');
  setTimeout(() => on.status('online'));
  return { core, sinks, send(o) { core.message('host', o); }, hello(o) { core.message('host', o); }, close() { clearInterval(hb); bc.close(); } };
}

function localPupilLink(code, on) {
  const bc = new BroadcastChannel('lvt-' + code);
  const cid = 'p' + rnd(10);
  let hello = null, got = false;
  const post = (type, msg) => { try { bc.postMessage({ from: cid, type, msg }); } catch {} };
  bc.onmessage = (ev) => {
    const d = ev.data;
    if (!d || d.to !== cid) return;
    if (!got) { got = true; on.status('online'); }
    if (d.msg && d.msg.t === 'rehello') { if (hello) post('msg', hello); return; }
    on.msg(d.msg);
  };
  on.status('connecting');
  post('open');
  const t = setInterval(() => { post('msg', { t: 'ping' }); if (!got && hello) post('msg', hello); }, 2500);
  setTimeout(() => { if (!got) on.msg({ t: 'error', e: 'nohost' }); }, 3000);
  addEventListener('pagehide', () => post('close'));
  return { send(o) { post('msg', o); }, hello(o, now = true) { hello = o; if (now) post('msg', o); }, close() { clearInterval(t); post('close'); bc.close(); } };
}

/* ============================== home ============================== */
function showHome(msg = '') {
  document.body.className = 'home-mode';
  setTheme(0);
  const resume = ss.get('lvt-teacher');
  app.innerHTML = `
  <div class="home">
    <div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>
    <div class="home-inner">
      <div class="hero-cards" aria-hidden="true">
        ${cardHTML(DEFAULT_DECKS.life.cards[8], 'tilt-l')}
        <div class="vs">vs</div>
        ${cardHTML(DEFAULT_DECKS.tech.cards[2], 'tilt-r')}
      </div>
      <h1 class="home-title">Live <span>✦</span> Lessons</h1>
      <p class="home-sub">Join your class to answer, vote, sort, draw and play together.</p>
      ${msg ? `<p class="home-msg">${esc(msg)}</p>` : ''}
      <div class="home-btns">
        <button class="hbtn pupil" id="goPupil"><span class="hb-e">🧑‍🤝‍🧑</span><span><b>We’re pupils</b><small>Join with a room code</small></span></button>
        <button class="hbtn teacher" id="goTeacher"><span class="hb-e">🧑‍🏫</span><span><b>I’m the teacher</b><small>Start a lesson</small></span></button>
      </div>
      ${resume && resume.mode === MODE ? `<button class="linkbtn" id="resume">↩ Go back to lesson <b>${esc(resume.code)}</b></button>` : ''}
      <p class="ver">${APP_VERSION}${MODE === 'local' ? ' · demo' : ''}</p>
      ${MODE === 'local' ? `<div class="demo-note"><b>Demo mode.</b> Everything runs inside this browser. Start a lesson as the teacher, then use <i>Open a pupil tab</i> or <i>Add 16 demo pairs</i> to try it out. Put it on Cloudflare for real laptops.</div>` : ''}
    </div>
  </div>`;
  $('#goPupil').onclick = () => showJoin();
  $('#goTeacher').onclick = () => showTeacherGate();
  const r = $('#resume');
  if (r) r.onclick = () => {
    if (MODE === 'local') {
      const saved = lstore.get('lvt-demo-' + resume.code);
      if (!saved) { ss.del('lvt-teacher'); return showHome('That demo lesson has finished.'); }
      startTeacher({ code: resume.code, key: resume.key, saved });
    } else startTeacher(resume);
  };
}

async function loadLessonIndex() {
  if (window.LVT_LESSONS) return window.LVT_LESSONS.index;
  try { const r = await fetch('lessons/index.json', { cache: 'no-store' }); return await r.json(); } catch { return []; }
}
async function loadLesson(id) {
  let raw;
  if (window.LVT_LESSONS) raw = window.LVT_LESSONS.lessons[id];
  else { const r = await fetch('lessons/' + id + '/lesson.json', { cache: 'no-store' }); raw = await r.json(); }
  return normaliseLesson(raw, 'lessons/' + id + '/');
}

/* slides the teacher has chosen to hide, remembered on this device */
const skipKey = (id) => 'lvt-skip-' + id;
const getSkips = (id) => new Set(lstore.get(skipKey(id)) || []);
const setSkips = (id, set) => lstore.set(skipKey(id), [...set]);
const LESSON_CACHE = {};
async function lessonCached(id) { return (LESSON_CACHE[id] ||= await loadLesson(id)); }

async function showTeacherGate() {
  const live = MODE === 'live';
  const m = modal(`
    <h2>Start a lesson</h2>
    <p class="muted">Choose a lesson${live ? ' and enter the teacher code. The code isn’t saved on this device.' : '.'}</p>
    <div class="lpick" id="lpick"><div class="spinner"></div></div>
    <div class="schoose"><button class="ghost" id="chooseBtn" disabled>🗂 Choose slides <span id="scount"></span></button><small class="muted">Untick slides you don’t want. This computer remembers your choice.</small></div>
    <div class="spick" id="spick" hidden></div>
    ${live ? '<input id="tcodeIn" type="password" class="tin" placeholder="Teacher code" autocomplete="off">' : ''}
    <p class="err" id="gerr"></p>
    <div class="mrow"><span class="ver-m">${APP_VERSION}</span><span class="spacer"></span><button class="ghost" data-close>Cancel</button><button class="primary" id="gstart" disabled>Start lesson ➜</button></div>`, 'wide');
  const list = await loadLessonIndex();
  let chosen = list[0] && list[0].id;
  const lp = $('#lpick', m);
  if (!lp) return;
  lp.innerHTML = list.length ? list.map((l) => `<button class="lcard ${l.id === chosen ? 'on' : ''}" data-id="${esc(l.id)}">${l.cover ? `<img src="lessons/${esc(l.cover)}" alt="">` : '<span class="lc-e">📘</span>'}<span class="lc-t"><b>${esc(l.title)}</b><small>${esc(l.subject || '')}</small></span></button>`).join('') : '<p class="err">No lessons found.</p>';
  const sp = $('#spick', m);
  const drawCount = async () => {
    if (!chosen) return;
    try {
      const L = await lessonCached(chosen);
      const sk = getSkips(chosen);
      const on = L.slides.filter((x) => !sk.has(x.id)).length;
      $('#scount', m).textContent = `(${on} of ${L.slides.length})`;
      $('#chooseBtn', m).disabled = false;
      if (!sp.hidden) drawPicker(L);
    } catch {}
  };
  const drawPicker = (L) => {
    const sk = getSkips(chosen);
    sp.innerHTML = `<div class="sp-top"><b>${esc(L.title)}</b><span class="spacer"></span><button class="ghost sm" id="spAll">Show all slides</button><button class="primary sm" id="spDone">Done</button></div>
      <div class="sp-grid">${L.slides.map((x, i) => `<button class="sp-tile ${sk.has(x.id) ? 'off' : ''}" data-id="${esc(x.id)}" title="${esc(x.title)}">
        <span class="sp-n">${i + 1}</span>
        ${x.src && (x.type === 'image' || x.type === 'title') ? `<img src="${esc(x.src)}" alt="" loading="lazy">` : `<span class="sp-ic">${TYPE_ICON[x.type] || '•'}<small>${esc(TYPE_LABEL[x.type] || '')}</small></span>`}
        <span class="sp-t">${esc(x.title)}</span><span class="sp-tick">${sk.has(x.id) ? 'Hidden' : '✓'}</span></button>`).join('')}</div>`;
    $$('.sp-tile', sp).forEach((t) => (t.onclick = () => {
      const s2 = getSkips(chosen);
      if (s2.has(t.dataset.id)) s2.delete(t.dataset.id);
      else { if (L.slides.filter((x) => !s2.has(x.id)).length <= 1) return; s2.add(t.dataset.id); }
      setSkips(chosen, s2); drawCount();
    }));
    $('#spAll', sp).onclick = () => { setSkips(chosen, new Set()); drawCount(); };
    $('#spDone', sp).onclick = () => { sp.hidden = true; };
  };
  $('#chooseBtn', m).onclick = async () => { sp.hidden = !sp.hidden; if (!sp.hidden) drawPicker(await lessonCached(chosen)); };
  $$('.lcard', lp).forEach((b) => (b.onclick = () => { chosen = b.dataset.id; $$('.lcard', lp).forEach((x) => x.classList.toggle('on', x === b)); drawCount(); }));
  drawCount();
  $('#gstart', m).disabled = !chosen;
  const go = async () => {
    if (!chosen) return;
    $('#gstart', m).disabled = true;
    if (!live) {
      try {
        const lesson = await loadLesson(chosen);
        const sk = getSkips(chosen);
        const kept = lesson.slides.filter((x) => !sk.has(x.id));
        if (kept.length) lesson.slides = kept;
        closeModal(); startDemoTeacher(lesson);
      }
      catch { $('#gerr', m).textContent = 'That lesson could not be loaded.'; $('#gstart', m).disabled = false; }
      return;
    }
    const teacherCode = $('#tcodeIn', m).value;
    try {
      const r = await fetch('/api/create', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ teacherCode, lessonId: chosen, skip: [...getSkips(chosen)] }) });
      const j = await r.json();
      if (!r.ok) { $('#gerr', m).textContent = j.error === 'badcode' ? 'That teacher code isn’t right.' : j.error === 'nolesson' ? 'That lesson could not be found.' : 'Could not start a room. Try again.'; $('#gstart', m).disabled = false; return; }
      closeModal();
      startTeacher({ code: j.code, key: j.key });
    } catch { $('#gerr', m).textContent = 'No connection to the server.'; $('#gstart', m).disabled = false; }
  };
  $('#gstart', m).onclick = go;
  const ti = $('#tcodeIn', m);
  if (ti) { ti.onkeydown = (e) => { if (e.key === 'Enter') go(); }; if (!IS_TOUCH) setTimeout(() => ti.focus(), 50); }
}

function startDemoTeacher(lesson) {
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  startTeacher({ code, key: rnd(16), lesson });
}

let modalEl = null;
function modal(html, cls = '') {
  closeModal();
  modalEl = document.createElement('div');
  modalEl.className = 'modal-back';
  modalEl.innerHTML = `<div class="modal ${cls}">${html}</div>`;
  modalEl.addEventListener('click', (e) => { if (e.target === modalEl || e.target.closest('[data-close]')) closeModal(); });
  document.body.appendChild(modalEl);
  return modalEl;
}
function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }

/* ============================== pupil ============================== */
const P = { link: null, view: null, me: null, code: null, mountKey: null, upd: null, lastFlash: null, dealSel: null, taskSel: null };

function showJoin(prefill = '', err = '') {
  document.body.className = 'join-mode';
  setTheme(2);
  const saved = ss.get('lvt-pupil');
  let av = (saved && saved.av) || AVATARS[Math.floor(Math.random() * AVATARS.length)];
  app.innerHTML = `
  <div class="home">
    <div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div>
    <div class="join-card">
      <button class="back" id="jback">← Back</button>
      <h1>Join the lesson</h1>
      <label for="jcode">Room code</label>
      <input id="jcode" class="codein" maxlength="4" autocomplete="off" spellcheck="false" placeholder="ABCD" value="${esc(prefill)}">
      <label for="jname">Your first names</label>
      <input id="jname" class="tin" maxlength="32" autocomplete="off" placeholder="e.g. Amy & Leo" value="${esc(saved && saved.code === prefill ? saved.name : '')}">
      <label>Pick your team animal</label>
      <div class="avpick">${AVATARS.map((a) => `<button type="button" data-av="${a}" class="${a === av ? 'on' : ''}" style="--avbg:${avBg(a)}">${a}</button>`).join('')}</div>
      <p class="err" id="jerr">${esc(err)}</p>
      <button class="primary big" id="jgo">Join ➜</button>
    </div>
  </div>`;
  $('#jback').onclick = () => showHome();
  $$('.avpick button').forEach((b) => (b.onclick = () => { av = b.dataset.av; $$('.avpick button').forEach((x) => x.classList.toggle('on', x === b)); }));
  const ci = $('#jcode');
  ci.oninput = () => { ci.value = ci.value.toUpperCase().replace(/[^A-Z]/g, ''); };
  const go = () => {
    const code = ci.value.trim().toUpperCase();
    const name = $('#jname').value.trim();
    if (!/^[A-Z]{4}$/.test(code)) return ($('#jerr').textContent = 'The room code is 4 letters.');
    if (!name) return ($('#jerr').textContent = 'Type your first names.');
    unlockAudio();
    startPupil({ code, name, av, pairId: null });
  };
  $('#jgo').onclick = go;
  $('#jname').onkeydown = (e) => { if (e.key === 'Enter') go(); };
  if (!IS_TOUCH) (prefill ? $('#jname') : ci).focus();
}

function startPupil(me, stub) {
  P.me = me; P.code = me.code; P.mountKey = null; P.view = null; P.lastFlash = null;
  document.body.className = 'pupil-mode';
  app.innerHTML = `
  <div class="p-app">
    <header class="p-top">
      <div class="me">${avHTML(me.av)}<b>${esc(me.name)}</b></div>
      <div class="p-prog" id="pprog"></div>
      <div class="tmr p" id="ptimer" hidden></div>
      <div class="p-help" id="phelp"><button class="lt green" data-v="green" title="I’m fine">●</button><button class="lt amber" data-v="amber" title="I’m not sure">●</button><button class="lt red" data-v="red" title="I’m stuck">●</button><button class="hand" id="phand" title="Ask for help">✋</button></div>
      <div class="p-status"><span class="dot" id="pdot"></span><span class="rm">Room <b>${esc(me.code)}</b></span><span class="score" id="pscore" hidden></span></div>
    </header>
    <div id="proom"></div>
    <main class="p-main" id="pmain"><div class="waiting"><div class="spinner"></div><p>Joining…</p></div></main>
    <div id="pnav"></div>
    <div id="pover"></div>
  </div>`;
  const on = {
    status: (st) => { const d = $('#pdot'); if (d) d.className = 'dot ' + st; },
    msg: (m) => onPupilMsg(m),
  };
  P.link = stub || (MODE === 'live' ? liveLink(me.code, on) : localPupilLink(me.code, on));
  $$('#phelp .lt').forEach((b) => (b.onclick = () => { const cur = P.view && P.view.me && P.view.me.light; P.link.send({ t: 'act', a: 'light', v: cur === b.dataset.v ? null : b.dataset.v }); }));
  $('#phand').onclick = () => { const on = !(P.view && P.view.me && P.view.me.help); P.link.send({ t: 'act', a: 'help', on }); if (on) toast('Your teacher can see your hand is up ✋', 'good'); };
  P.link.hello({ t: 'hello', role: 'pupil', pairId: me.pairId, name: me.name, av: me.av });
}

function onPupilMsg(m) {
  if (m.t === 'welcome') {
    P.me.pairId = m.pairId; P.me.name = m.name; P.me.av = m.av;
    ss.set('lvt-pupil', P.me);
    P.link.hello({ t: 'hello', role: 'pupil', pairId: m.pairId, name: m.name, av: m.av }, false);
    const nm = $('.p-top .me');
    if (nm) nm.innerHTML = `${avHTML(m.av)}<b>${esc(m.name)}</b>`;
    return;
  }
  if (m.t === 'blob') { BLOBS.set(m.id, m.data); if (P.view) renderPupil(true); return; }
  if (m.t === 'state') { if (m.now) CLOCK = m.now - Date.now(); P.view = m.s; if (m.s.decks) DK = m.s.decks; renderPupil(); return; }
  if (m.t === 'error') {
    if (m.e === 'nohost') {
      if (!P.view) $('#pmain').innerHTML = `<div class="waiting"><div class="spinner"></div><p>Looking for room <b>${esc(P.code)}</b>…</p><small>${MODE === 'local' ? 'Demo mode: the teacher tab must be open in this same browser.' : ''}</small></div>`;
      return;
    }
    const msgs = { noroom: `We couldn’t find room ${P.code}. Check the code with your teacher.`, ended: 'That lesson has finished.', full: 'This room is full.', removed: 'Your teacher took you out of the room. You can join again.', noname: 'Type your first names.' };
    const code = P.code;
    P.link && P.link.close();
    P.link = null;
    if (m.e === 'ended') { ss.del('lvt-pupil'); return showEnded(); }
    if (m.e !== 'noname') ss.del('lvt-pupil');
    showJoin(m.e === 'noroom' ? '' : code, msgs[m.e] || 'Something went wrong. Try again.');
  }
}

function showEnded() {
  document.body.className = 'join-mode';
  app.innerHTML = `<div class="home"><div class="blob b1"></div><div class="blob b2"></div><div class="join-card center"><div class="big-e">🎉</div><h1>Lesson finished</h1><p class="muted">Thank you for joining in. You can close this page.</p><button class="ghost" id="ehome">Back to start</button></div></div>`;
  $('#ehome').onclick = () => showHome();
}

function renderPupil() {
  const v = P.view;
  if (!v) return;
  if (v.ended) { P.link && P.link.close(); ss.del('lvt-pupil'); return showEnded(); }
  const sl = v.cur;
  setTheme(v.slide);
  const meNow = v.me || {};
  $$('#phelp .lt').forEach((b) => b.classList.toggle('on', meNow.light === b.dataset.v));
  const ph = $('#phand'); if (ph) ph.classList.toggle('on', !!meNow.help);
  const sc = $('#pscore'); if (sc) { sc.hidden = !v.hasQuiz && !v.hasRooms; sc.textContent = '⭐ ' + (v.hasRooms ? v.points || 0 : v.score || 0); }
  paintTimer($('#ptimer'), v.timer);
  preloadSlides(v.preload ? [...v.slides, ...v.preload] : v.slides);
  $('#pprog').innerHTML = `<span class="kind">${TYPE_ICON[sl.type] || '•'} ${TYPE_LABEL[sl.type] || ''}</span><span class="pbar"><i style="width:${Math.round(((v.slide + 1) / v.slides.length) * 100)}%"></i></span><span class="pn">${v.slide + 1} / ${v.slides.length}</span>`;
  const key = sl.id + '|' + sl.type + '|' + sl.title;
  if (key !== P.mountKey) {
    P.mountKey = key;
    const main = $('#pmain');
    main.innerHTML = '';
    main.scrollTop = 0;
    P.upd = PUPIL_MOUNT[sl.type] ? PUPIL_MOUNT[sl.type](main, sl) : PUPIL_MOUNT.title(main, sl);
  }
  P.upd && P.upd(v);
  renderRoomChrome(v);
  arcadeGuard(v);
  renderPupilOverlay(v);
}

function renderPupilOverlay(v) {
  const ov = $('#pover');
  let key = 'none', html = '';
  if (v.flash) {
    key = 'flash' + v.flash.id;
    html = `<div class="ov flash"><div class="rings"><i></i><i></i><i></i></div><div class="fl-in"><div class="fe">${flashEmoji(v.flash.text)}</div><h1>${esc(v.flash.text)}</h1><p>Your teacher has paused the screens</p></div></div>`;
  } else if (v.spot) {
    key = 'spot' + JSON.stringify(v.spot) + BLOBS.size;
    html = `<div class="ov spot"><div class="spot-card"><div class="spot-head"><span class="star">🌟</span> Look at this work from ${avHTML(v.spot.pair.av)} <b>${esc(v.spot.pair.name)}</b></div><div class="spot-body">${renderWork(v.spot, v.cur)}</div></div></div>`;
  } else if (v.board && !v.frozen) {
    key = 'board' + JSON.stringify(v.board);
    html = `<div class="ov board">${lbHTML(v.board)}</div>`;
  } else if (v.frozen) {
    key = 'frozen' + (v.freezeText || '');
    html = v.freezeText
      ? `<div class="ov freeze msg"><div class="fz-top">⏸ Screens paused</div><div class="fz-msg">${esc(v.freezeText)}</div></div>`
      : `<div class="ov freeze"><div class="orb"><span>⏸</span></div><h1>Screens paused</h1><p>Eyes on your teacher</p></div>`;
  }
  if (v.flash && v.flash.id !== P.lastFlash) {
    P.lastFlash = v.flash.id;
    if (v.chime) chime();
  }
  if (!v.flash) P.lastFlash = null;
  if (ov._k !== key) {
    ov._k = key; ov.innerHTML = html;
    document.body.classList.toggle('locked', key !== 'none');
    if (key !== 'none' && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }
}

const questionHead = (sl, extra = '') => `
  <section class="qhead ${sl.ref ? 'has-ref' : ''}">
    <div class="qh-text">
      <div class="qkind">${TYPE_ICON[sl.type] || ''} ${TYPE_LABEL[sl.type] || ''}</div>
      <h1>${esc(sl.title)}</h1>
      ${sl.hint ? `<p class="hint">${esc(sl.hint)}</p>` : ''}
      ${sl.sub ? `<p class="hint">${esc(sl.sub)}</p>` : ''}
      ${extra}
    </div>
    ${sl.ref ? `<button class="qref" type="button" data-ref="${esc(sl.ref)}" title="Look at the slide again"><img src="${esc(sl.ref)}" alt="The slide this question is about"><span>🔍 Tap to look again</span></button>` : ''}
  </section>`;

function lightbox(src) {
  const lb = document.createElement('div');
  lb.className = 'lightbox';
  lb.innerHTML = `<img src="${esc(src)}" alt=""><button class="lb-x" aria-label="Close">✕ Close</button>`;
  lb.onclick = () => lb.remove();
  document.body.appendChild(lb);
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.qref');
  if (b && !document.body.classList.contains('locked')) lightbox(b.dataset.ref);
});

const PUPIL_MOUNT = {
  title(main, sl) {
    main.innerHTML = `
      <div class="p-hero">
        ${sl.src ? `<div class="imgframe"><img src="${esc(sl.src)}" alt="${esc(sl.title)}"></div>` : `<h1>${esc(sl.title)}</h1>`}
        ${sl.sub ? `<p class="obj">${esc(sl.sub)}</p>` : ''}
        <p class="wait-note">✅ You’re in! Your teacher will start soon.</p>
      </div>`;
    return null;
  },
  image(main, sl) {
    main.innerHTML = `<div class="p-image"><div class="imgframe"><img src="${esc(sl.src)}" alt="${esc(sl.title)}"></div><p class="look-note">👀 Look and listen</p></div>`;
    return null;
  },
  cards(main, sl) {
    main.innerHTML = `${questionHead(sl)}
      <h3 class="sec life-h">🟢 ${esc(DK.life.name)} cards</h3><div class="deck">${DK.life.cards.map((c) => cardHTML(c)).join('')}</div>
      <h3 class="sec tech-h">⚫ ${esc(DK.tech.name)} cards</h3><div class="deck">${DK.tech.cards.map((c) => cardHTML(c)).join('')}</div>`;
    return null;
  },
  respond(main, sl) { return mountRespond(main, sl, false); },
  split(main, sl) { return mountRespond(main, sl, true); },
  poll(main, sl) {
    main.innerHTML = `${questionHead(sl)}<div class="opts">${sl.options.map((o, i) => `<button class="opt" data-i="${i}"><span class="fill"></span><span class="ol">${String.fromCharCode(65 + i)}</span><span class="ot">${esc(o)}</span><span class="oc"></span></button>`).join('')}</div><p class="muted center small-note">You can change your vote.</p>`;
    $$('.opt', main).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'vote', slideId: sl.id, opt: +b.dataset.i })));
    return (v) => {
      const mine = v.mine ? v.mine.vote : undefined;
      const total = v.counts ? v.counts.reduce((a, b) => a + b, 0) : 0;
      $$('.opt', main).forEach((b, i) => {
        b.classList.toggle('on', mine === i);
        const fill = $('.fill', b); const oc = $('.oc', b);
        if (v.counts) { const pct = total ? Math.round((v.counts[i] / total) * 100) : 0; fill.style.width = pct + '%'; oc.textContent = v.counts[i]; }
        else { fill.style.width = '0'; oc.textContent = mine === i ? '✓' : ''; }
      });
    };
  },
  deal(main, sl) { return mountDeal(main, sl); },
  task(main, sl) { return mountTask(main, sl); },
};

function mountRespond(main, sl, split) {
  let side = 'left';
  main.innerHTML = `${questionHead(sl)}
    ${split ? `<div class="sidepick"><button data-side="left" class="on">✅ ${esc(sl.left)}</button><button data-side="right">⛔ ${esc(sl.right)}</button></div>` : ''}
    <form class="answer" autocomplete="off">
      <textarea maxlength="160" rows="2" placeholder="Talk with your partner, then type your answer…"></textarea>
      <div class="arow"><span class="count">0 / 160</span><button class="primary" type="submit">Send ➤</button></div>
    </form>
    <h3 class="sec">Your answers <small class="mycount"></small></h3>
    <div class="mylist"></div>
    <div class="wallwrap" hidden><h3 class="sec">Everyone’s answers</h3><div class="pwall ${split ? 'two' : ''}"></div></div>`;
  const ta = $('textarea', main);
  const form = $('form', main);
  ta.oninput = () => ($('.count', main).textContent = ta.value.length + ' / 160');
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = (e) => {
    e.preventDefault();
    const text = ta.value.trim();
    if (!text) return;
    P.link.send({ t: 'act', a: 'respond', slideId: sl.id, text, side });
    ta.value = ''; ta.oninput();
    form.classList.remove('sent'); void form.offsetWidth; form.classList.add('sent');
  };
  $$('.sidepick button', main).forEach((b) => (b.onclick = () => { side = b.dataset.side; $$('.sidepick button', main).forEach((x) => x.classList.toggle('on', x === b)); if (!IS_TOUCH) ta.focus(); }));
  if (!IS_TOUCH) setTimeout(() => ta.focus(), 50);
  return (v) => {
    const mine = (v.mine && v.mine.responses) || [];
    region($('.mylist', main), JSON.stringify(mine), mine.length
      ? mine.map((r) => `<div class="mycard ${r.side || ''}">${split ? `<span class="side">${r.side === 'right' ? '⛔' : '✅'}</span>` : ''}<p>${esc(r.text)}</p><button class="x" data-id="${r.id}" title="Delete">✕</button></div>`).join('')
      : `<p class="muted empty-note">Nothing sent yet.</p>`);
    $$('.mylist .x', main).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'unrespond', slideId: sl.id, id: b.dataset.id })));
    $('.mycount', main).textContent = mine.length ? `${mine.length} of 6` : '';
    const full = mine.length >= 6;
    ta.disabled = full; ta.placeholder = full ? 'That’s the most you can send. Delete one to add another.' : 'Talk with your partner, then type your answer…';
    const ww = $('.wallwrap', main);
    ww.hidden = !v.wall;
    if (v.wall) {
      const pw = $('.pwall', main);
      if (split) {
        region(pw, JSON.stringify(v.wall), ['left', 'right'].map((s) => `<div class="col"><h4>${s === 'left' ? '✅ ' + esc(sl.left) : '⛔ ' + esc(sl.right)}</h4>${v.wall.filter((r) => r.side === s).map(wallItemP).join('')}</div>`).join(''));
      } else region(pw, JSON.stringify(v.wall), v.wall.map(wallItemP).join(''));
      $$('.pwall .heart[data-id]', main).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'like', slideId: sl.id, id: b.dataset.id })));
    }
  };
}
const wallItemP = (r) => `<div class="wcard ${r.mine ? 'mine' : ''}" style="--bg:${avBg(r.av || r.id)};--rot:${hashRot(r.id)}deg">${r.mine ? (r.likes ? `<span class="heart own">❤️ ${r.likes}</span>` : '') : `<button class="heart ${r.liked ? 'on' : ''}" data-id="${r.id}">${r.liked ? '❤️' : '🤍'} ${r.likes || ''}</button>`}<p>${esc(r.text)}</p>${r.name ? `<footer>${r.av} ${esc(r.name)}</footer>` : ''}</div>`;

function mountDeal(main, sl) {
  main.innerHTML = `
    <div class="focus"><span class="lbl">Talk about</span><span class="fq"></span></div>
    <div class="dtable"></div>
    <div class="decide" hidden>
      <div class="step"><span class="n">1</span>Can you do these at the same time? Is it okay?</div>
      <div class="verdicts">${Object.entries(VERDICT).map(([k, x]) => `<button class="vbtn ${x.cls}" data-v="${k}"><span>${x.e}</span>${x.label}</button>`).join('')}</div>
      <div class="step"><span class="n">2</span>Which one is more important?</div>
      <div class="imps"><button data-i="life" class="imp life">🟢 The ${esc(DK.life.name.toLowerCase())} card</button><button data-i="tech" class="imp tech">⚫ The ${esc(DK.tech.name.toLowerCase())} card</button><button data-i="same" class="imp same">⚖️ Both the same</button></div>
      <div class="step"><span class="n">3</span>Why? Explain your thinking.</div>
      <textarea class="why" maxlength="200" rows="2" placeholder="Because…"></textarea>
      <div class="arow"><button class="ghost blankbtn" type="button">✏️ Use a blank card</button><button class="primary add" disabled>Add to our board ➜</button></div>
      <div class="blankform" hidden>
        <select class="bk"><option value="life">Life card</option><option value="tech">Tech card</option></select>
        <input class="bt tin" maxlength="40" placeholder="Write your own activity">
        <button class="primary bgo" type="button">Use it</button>
      </div>
    </div>
    <h3 class="sec">Our board <small class="bcount"></small></h3>
    <div class="board"></div>`;
  let sel = { v: null, i: null, curId: null };
  const dec = $('.decide', main);
  const why = $('.why', dec);
  const addBtn = $('.add', dec);
  const refresh = () => {
    $$('.vbtn', dec).forEach((b) => b.classList.toggle('on', b.dataset.v === sel.v));
    $$('.imp', dec).forEach((b) => b.classList.toggle('on', b.dataset.i === sel.i));
    const ok = sel.v && why.value.trim().length >= 4;
    addBtn.disabled = !ok;
    addBtn.title = ok ? '' : 'Choose an answer and explain why';
  };
  $$('.vbtn', dec).forEach((b) => (b.onclick = () => { sel.v = b.dataset.v; refresh(); }));
  $$('.imp', dec).forEach((b) => (b.onclick = () => { sel.i = b.dataset.i; refresh(); }));
  why.oninput = refresh;
  addBtn.onclick = () => {
    P.link.send({ t: 'act', a: 'decide', verdict: sel.v, important: sel.i, why: why.value.trim() });
    toast('Added to your board ✨', 'good');
  };
  $('.blankbtn', dec).onclick = () => { const f = $('.blankform', dec); f.hidden = !f.hidden; if (!f.hidden) $('.bt', f).focus(); };
  $('.bgo', dec).onclick = () => {
    const t = $('.bt', dec).value.trim();
    if (!t) return;
    P.link.send({ t: 'act', a: 'blank', k: $('.bk', dec).value, text: t });
    $('.bt', dec).value = ''; $('.blankform', dec).hidden = true;
  };
  return (v) => {
    $('.fq', main).textContent = PROMPTS[v.focusQ] || PROMPTS[0];
    const d = v.mine && v.mine.deal;
    const cur = d && d.cur;
    const table = $('.dtable', main);
    if (!cur) {
      region(table, 'deck' + v.dealMode, `
        <div class="piles">
          <div class="pile life"><i></i><i></i><i></i><span>Life</span></div>
          <div class="pile tech"><i></i><i></i><i></i><span>Tech</span></div>
        </div>
        <button class="primary huge dealbtn">🎴 Deal ${v.dealMode === 3 ? 'three' : 'two'} cards</button>
        ${v.dealMode === 3 ? '<p class="muted center">Challenge mode: you get three cards this time.</p>' : ''}`);
      const db = $('.dealbtn', table);
      if (db) db.onclick = () => P.link.send({ t: 'act', a: 'deal' });
      dec.hidden = true;
      sel = { v: null, i: null, curId: null };
    } else {
      if (region(table, 'cur' + cur.id, `<div class="dealt">${cur.cards.map((c, i) => (i ? '<span class="plus">+</span>' : '') + cardHTML(c, 'flip')).join('')}</div>`)) {
        $$('.flip', table).forEach((el, i) => (el.style.animationDelay = i * 0.18 + 's'));
      }
      dec.hidden = false;
      if (sel.curId !== cur.id) { sel = { v: null, i: null, curId: cur.id }; why.value = ''; refresh(); }
    }
    const board = (d && d.board) || [];
    $('.bcount', main).textContent = board.length ? `${board.length} decided` : '';
    region($('.board', main), JSON.stringify(board), boardHTML(board, true));
    $$('.board .x', main).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'unboard', id: b.dataset.id })));
  };
}

function boardHTML(board, editable) {
  return `<div class="lanes">${Object.entries(VERDICT).map(([k, x]) => `
    <div class="lane ${x.cls}"><h4>${x.e} ${x.label}</h4>
      ${board.filter((b) => b.verdict === k).map((b) => `
        <div class="bitem">
          <div class="bcards">${b.cards.map((c) => `<span class="mini ${kindOf(c)} ${b.important && (b.important === kindOf(c) || b.important === 'same') ? 'star' : ''}">${c.e} ${esc(c.t)}</span>`).join('')}</div>
          ${b.why ? `<p>${esc(b.why)}</p>` : ''}
          ${editable ? `<button class="x" data-id="${b.id}" title="Remove">✕</button>` : ''}
        </div>`).join('') || '<div class="lane-empty">—</div>'}
    </div>`).join('')}</div>`;
}

function mountTask(main, sl) {
  const panel = (side) => `
    <div class="tpanel ${side}" data-side="${side}">
      <h2>${side === 'pos' ? '👍 Fit together well' : '👎 Work against each other'}</h2>
      <p class="muted">${side === 'pos' ? `A ${esc(DK.life.name.toLowerCase())} card and a ${esc(DK.tech.name.toLowerCase())} card that can go together in a good way.` : `A ${esc(DK.life.name.toLowerCase())} card and a ${esc(DK.tech.name.toLowerCase())} card that are a bad mix.`}</p>
      <div class="pick-lbl">Life card</div>
      <div class="picker" data-k="life">${DK.life.cards.map((c) => `<button data-id="${c.id}" class="pchip life">${c.e} ${esc(c.t)}</button>`).join('')}</div>
      <div class="pick-lbl">Tech card</div>
      <div class="picker" data-k="tech">${DK.tech.cards.map((c) => `<button data-id="${c.id}" class="pchip tech">${c.e} ${esc(c.t)}</button>`).join('')}</div>
      <div class="pick-lbl">Why?</div>
      <textarea maxlength="240" rows="3" placeholder="${side === 'pos' ? 'They work well together because…' : 'They work against each other because…'}"></textarea>
      <div class="arow"><span class="saved"></span><button class="primary save">Save</button></div>
    </div>`;
  main.innerHTML = `${questionHead(sl)}<div class="task">${panel('pos')}${panel('neg')}</div>`;
  const sel = { pos: { life: null, tech: null, dirty: false }, neg: { life: null, tech: null, dirty: false } };
  $$('.tpanel', main).forEach((pn) => {
    const side = pn.dataset.side;
    const ta = $('textarea', pn);
    const paint = () => {
      $$('.picker', pn).forEach((pk) => $$('button', pk).forEach((b) => b.classList.toggle('on', b.dataset.id === sel[side][pk.dataset.k])));
      $('.save', pn).disabled = !(sel[side].life && sel[side].tech && ta.value.trim().length >= 4);
    };
    pn._paint = paint;
    $$('.picker', pn).forEach((pk) => $$('button', pk).forEach((b) => (b.onclick = () => { sel[side][pk.dataset.k] = b.dataset.id; sel[side].dirty = true; paint(); })));
    ta.oninput = () => { sel[side].dirty = true; paint(); };
    $('.save', pn).onclick = () => {
      P.link.send({ t: 'act', a: 'task', side, life: sel[side].life, tech: sel[side].tech, why: ta.value.trim() });
      sel[side].dirty = false;
      toast('Saved ✓', 'good');
    };
    paint();
  });
  return (v) => {
    const t = (v.mine && v.mine.task) || {};
    $$('.tpanel', main).forEach((pn) => {
      const side = pn.dataset.side;
      const saved = t[side];
      if (saved && !sel[side].dirty) {
        sel[side].life = saved.life; sel[side].tech = saved.tech;
        $('textarea', pn).value = saved.why;
      }
      $('.saved', pn).textContent = saved ? (sel[side].dirty ? 'Not saved yet' : '✓ Saved') : '';
      $('.saved', pn).className = 'saved ' + (saved && !sel[side].dirty ? 'ok' : '');
      pn._paint();
    });
  };
}

/* shared: render one pair's work for spotlight */
function renderWorkBase(w, sl) {
  if (!w) return '<p class="muted center">Nothing yet.</p>';
  const empty = (t) => `<div class="empty-work">${t}</div>`;
  switch (sl.type) {
    case 'respond':
    case 'split':
      return w.responses.length
        ? `<div class="sgrid">${w.responses.map((r) => `<div class="scard" style="--bg:${avBg(w.pair.av)}">${sl.type === 'split' ? `<span class="side">${r.side === 'right' ? '⛔ ' + esc(sl.right) : '✅ ' + esc(sl.left)}</span>` : ''}<p>${esc(r.text)}</p></div>`).join('')}</div>`
        : empty('No answers yet.');
    case 'poll':
      return `<div class="opts static">${sl.options.map((o, i) => `<div class="opt ${w.vote === i ? 'on' : ''}"><span class="ol">${String.fromCharCode(65 + i)}</span><span class="ot">${esc(o)}</span><span class="oc">${w.vote === i ? '✓' : ''}</span></div>`).join('')}</div>`;
    case 'deal': {
      const d = w.deal || { cur: null, board: [] };
      return `${d.cur ? `<div class="sp-sub">Cards on the table now</div><div class="dealt small">${d.cur.cards.map((c, i) => (i ? '<span class="plus">+</span>' : '') + cardHTML(c)).join('')}</div>` : ''}
        <div class="sp-sub">Their board</div>${d.board.length ? boardHTML(d.board, false) : empty('No decisions yet.')}`;
    }
    case 'task': {
      const t = w.task || {};
      const one = (side) => {
        const x = t[side];
        return `<div class="tshow ${side}"><h3>${side === 'pos' ? '👍 Fit together well' : '👎 Work against each other'}</h3>${x ? `<div class="tcards">${cardHTML(cardById(x.life))}<span class="plus">+</span>${cardHTML(cardById(x.tech))}</div><p class="twhy">${esc(x.why)}</p>` : empty('Not done yet.')}</div>`;
      };
      return `<div class="tshow-wrap">${one('pos')}${one('neg')}</div>`;
    }
    default:
      return w.deal && w.deal.board.length ? `<div class="sp-sub">Their card board</div>${boardHTML(w.deal.board, false)}` : empty('Nothing to show on this slide.');
  }
}

/* ============================== teacher ============================== */
const T = { link: null, s: null, code: null, key: null, mountKey: null, upd: null, present: false, matrixSel: null, endArm: false, bots: null };

function startTeacher({ code, key, saved, lesson }) {
  T.code = code; T.key = key; T.mountKey = null; T.s = null;
  ss.set('lvt-teacher', { code, key, mode: MODE });
  document.body.className = 'teacher-mode';
  app.innerHTML = `
  <div class="t-app" id="tapp">
    <header class="t-top">
      <button class="tbtn icon railbtn" id="railbtn" title="Slides">☰</button>
      <div class="brand"><span class="dot" id="tdot"></span><span class="brand-t">Live Lessons</span></div>
      <button class="codepill" id="codepill" title="Show joining instructions">Room <b>${esc(code)}</b></button>
      <div class="tnav"><button class="nbtn" id="prev" title="Previous (←)">◀</button><span id="slideno"></span><button class="nbtn" id="next" title="Next (→)">▶</button></div>
      <button class="tbtn peekbtn" id="peekbtn" title="Look at any slide without changing pupils’ screens">👁<span class="lb"> Look back</span></button>
      <div class="spacer"></div>
      <button class="tbtn" id="reveal" title="Let pupils see everyone’s answers on their laptops">👁<span class="lb"> Answers on laptops</span></button>
      <div class="splitbtn"><button class="tbtn freeze" id="freeze" title="Freeze laptops (F)">❄️<span class="lb"> Freeze</span></button><button class="tbtn freeze caret" id="freezemenu" title="Freeze with a message">▾</button></div>
      <div class="splitbtn"><button class="tbtn flash" id="flash" title="Flash a message and freeze (L)">📣<span class="lb"> Time to listen</span></button><button class="tbtn flash caret" id="flashmenu" title="More messages">▾</button></div>
      <button class="tmr t" id="ttimer" hidden title="Timer controls"></button>
      <button class="tbtn timerbtn" id="timerbtn" title="Timer">⏱<span class="lb"> Timer</span></button>
      <button class="tbtn icon" id="more" title="More">⋯</button>
    </header>
    <aside class="t-rail" id="rail"></aside>
    <div class="rail-scrim" id="rscrim"></div>
    <main class="t-stage" id="stage"></main>
    <footer class="t-roster" id="roster"></footer>
    <div class="frozen-badge" id="fbadge" hidden></div>
    <div class="peek" id="peek" hidden></div>
    <button class="tsuggest" id="tsuggest" hidden></button>
  </div>`;
  const on = { status: (st) => { const d = $('#tdot'); if (d) d.className = 'dot ' + st; }, msg: onTeacherMsg };
  T.link = MODE === 'live' ? liveLink(code, on) : localHostLink(code, key, on, saved, lesson);
  T.link.hello({ t: 'hello', role: 'teacher', key });
  bindTeacher();
}

const act = (a, extra = {}) => T.link && T.link.send({ t: 'act', a, ...extra });

function onTeacherMsg(m) {
  if (m.t === 'blob') { BLOBS.set(m.id, m.data); if (T.s) { T.blobTick = (T.blobTick || 0) + 1; renderTeacher(); } return; }
  if (m.t === 'state') { if (m.now) CLOCK = m.now - Date.now(); T.s = m.s; if (m.s.decks) DK = m.s.decks; renderTeacher(); return; }
  if (m.t === 'error' && (m.e === 'badkey' || m.e === 'noroom' || m.e === 'ended')) {
    T.link && T.link.close(); T.link = null; ss.del('lvt-teacher');
    showHome(m.e === 'ended' ? 'That lesson has ended.' : 'That lesson is no longer available. Start a new one.');
  }
}

function bindTeacher() {
  $('#prev').onclick = () => act('goto', { i: T.s.slide - 1 });
  $('#next').onclick = () => act('goto', { i: T.s.slide + 1 });
  $('#freeze').onclick = () => act('freeze', { on: !(T.s.frozen || T.s.flash) });
  $('#freezemenu').onclick = (e) => freezeMenu(e.currentTarget);
  $('#peekbtn').onclick = () => openPeek(T.s.slide);
  $('#flash').onclick = () => act('flash', { text: 'Time to listen' });
  $('#reveal').onclick = () => act('reveal', { on: !T.s.reveal });
  $('#codepill').onclick = () => showJoinInfo();
  $('#timerbtn').onclick = (e) => timerMenu(e.currentTarget);
  $('#ttimer').onclick = (e) => timerMenu(e.currentTarget);
  const toggleRail = (on) => $('#tapp').classList.toggle('rail-open', on);
  $('#railbtn').onclick = () => toggleRail(!$('#tapp').classList.contains('rail-open'));
  $('#rscrim').onclick = () => toggleRail(false);
  $('#flashmenu').onclick = (e) => popMenu(e.currentTarget, `
    ${FLASHES.filter((f) => !f.hidden).map((f) => `<button data-f="${esc(f.text)}"><span>${f.e}</span>${esc(f.text)}</button>`).join('')}
    <div class="mcustom"><input class="tin" id="fcustom" maxlength="60" placeholder="Your own message…"><button class="primary" id="fgo">Flash</button></div>`, (menu) => {
    $$('[data-f]', menu).forEach((b) => (b.onclick = () => { act('flash', { text: b.dataset.f }); closeMenu(); }));
    const go = () => { const t = $('#fcustom', menu).value.trim(); if (t) { act('flash', { text: t }); closeMenu(); } };
    $('#fgo', menu).onclick = go;
    $('#fcustom', menu).onkeydown = (e) => { if (e.key === 'Enter') go(); };
  });
  $('#more').onclick = (e) => popMenu(e.currentTarget, `
    <button data-m="quick"><span>➕</span>Quick question</button>
    <button data-m="names"><span>🙈</span>${T.s && T.s.hideNames ? 'Show pair names' : 'Hide pair names'}</button>
    <button data-m="chime"><span>🔔</span>Chime with flash: ${T.s && T.s.chime ? 'on' : 'off'}</button>
    <button data-m="clear"><span>🧹</span>Clear answers on this slide</button>
    <button data-m="lights"><span>🚦</span>Reset traffic lights and hands</button>
    <button data-m="present"><span>🖥️</span>${T.present ? 'Show controls' : 'Present mode'}</button>
    ${document.fullscreenEnabled ? '<button data-m="full"><span>⛶</span>Full screen</button>' : ''}
    <hr><button data-m="end" class="danger"><span>⏹</span>End lesson and delete answers</button>`, (menu) => {
    $$('[data-m]', menu).forEach((b) => (b.onclick = () => {
      const k = b.dataset.m; closeMenu();
      if (k === 'quick') quickQuestion();
      if (k === 'names') act('hideNames', { on: !T.s.hideNames });
      if (k === 'chime') act('chime', { on: !T.s.chime });
      if (k === 'lights') act('clearLights');
      if (k === 'clear') confirmBox('Clear all answers on this slide?', 'Clear answers', () => act('clearSlide'));
      if (k === 'present') togglePresent();
      if (k === 'full') { try { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen(); } catch {} }
      if (k === 'end') confirmBox('End the lesson? Pupils will be signed out and all answers deleted.', 'End lesson', () => act('end'), true);
    }));
  });
  document.onkeydown = (e) => {
    if (!T.s || document.body.className.indexOf('teacher-mode') < 0) return;
    if (e.target.closest('input,textarea,select') || modalEl) return;
    if (T.peek != null) {
      if (e.key === 'Escape') closePeek();
      if (e.key === 'ArrowRight') { e.preventDefault(); openPeek(T.peek + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); openPeek(T.peek - 1); }
      return;
    }
    if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); act('goto', { i: T.s.slide + 1 }); }
    if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); act('goto', { i: T.s.slide - 1 }); }
    if (e.key === 'f' || e.key === 'F') act('freeze', { on: !(T.s.frozen || T.s.flash) });
    if (e.key === 'l' || e.key === 'L') act('flash', { text: 'Time to listen' });
    if (e.key === 'Escape' && T.present) togglePresent();
  };
}

/* ---------- freeze with a message ---------- */
function freezeMenu(anchor) {
  const recent = lstore.get('lvt-freeze-msgs') || [];
  popMenu(anchor, `
    <div class="tm-head">Freeze with a message</div>
    <div class="fz-in"><textarea class="tin" id="fzText" rows="3" maxlength="240" placeholder="e.g. Talk with your partner: what would you say to Dannaa?">${esc(T.s.freezeText || '')}</textarea>
    <button class="primary" id="fzGo">❄️ Freeze and show it</button></div>
    ${recent.length ? `<div class="tm-head">Recent messages</div>${recent.map((t, i) => `<button data-r="${i}"><span>💬</span>${esc(t)}</button>`).join('')}` : ''}
    <p class="fz-note">The message stays on every screen until you press Unfreeze.</p>`, (menu) => {
    const go = (t) => {
      t = t.trim();
      if (!t) return;
      const list = [t, ...recent.filter((x) => x !== t)].slice(0, 6);
      lstore.set('lvt-freeze-msgs', list);
      act('freeze', { on: true, text: t });
      closeMenu();
    };
    $('#fzGo', menu).onclick = () => go($('#fzText', menu).value);
    $('#fzText', menu).onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(e.target.value); } };
    $$('[data-r]', menu).forEach((b) => (b.onclick = () => go(recent[+b.dataset.r])));
    setTimeout(() => $('#fzText', menu).focus(), 30);
  });
}

/* ---------- look back: teacher-only view of any slide ---------- */
function openPeek(i, src) {
  const s = T.s;
  if (!s) return;
  const pk = $('#peek');
  if (src) {
    T.peek = -1;
    pk.innerHTML = `<div class="pk-bar"><span class="pk-tag">👁 Only on your screen · pupils are still on slide ${s.slide + 1}</span><span class="spacer"></span><button class="primary pk-back">↩ Back to live slide</button></div><div class="pk-body"><img src="${esc(src)}" alt=""></div>`;
  } else {
    i = Math.max(0, Math.min(s.slides.length - 1, i));
    T.peek = i;
    const sl = s.slides[i];
    const pic = sl.src && ['image', 'title', 'tap'].includes(sl.type) ? sl.src : null;
    const opts = sl.options || sl.items || (sl.cases ? sl.cases.map((c) => c.name + ': ' + c.text) : null);
    pk.innerHTML = `
      <div class="pk-bar">
        <span class="pk-tag">👁 Only on your screen · pupils are still on slide ${s.slide + 1}</span>
        <button class="nbtn pk-prev" ${i === 0 ? 'disabled' : ''}>◀</button><b class="pk-n">${i + 1} / ${s.slides.length}</b><button class="nbtn pk-next" ${i === s.slides.length - 1 ? 'disabled' : ''}>▶</button>
        <span class="spacer"></span>
        ${i !== s.slide ? '<button class="ghost pk-go">Move everyone to this slide</button>' : ''}
        <button class="primary pk-back">↩ Back to live slide</button>
      </div>
      <div class="pk-body">${pic ? `<img src="${esc(pic)}" alt="">` : `<div class="pk-card"><div class="st-kind">${TYPE_ICON[sl.type] || ''} ${TYPE_LABEL[sl.type] || ''}</div><h1>${esc(sl.title)}</h1>${sl.hint ? `<p class="st-hint">${esc(sl.hint)}</p>` : ''}${opts ? `<ul>${opts.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}${sl.ref ? `<img class="pk-ref" src="${esc(sl.ref)}" alt="">` : ''}</div>`}</div>
      <div class="pk-strip">${s.slides.map((x, j) => `<button class="pk-th ${j === i ? 'on' : ''} ${j === s.slide ? 'live' : ''}" data-j="${j}" title="${esc(x.title)}">${x.src && ['image', 'title', 'tap'].includes(x.type) ? `<img src="${esc(x.src)}" alt="" loading="lazy">` : `<span>${TYPE_ICON[x.type] || '•'}</span>`}<i>${j + 1}</i></button>`).join('')}</div>`;
    $('.pk-prev', pk).onclick = () => openPeek(i - 1);
    $('.pk-next', pk).onclick = () => openPeek(i + 1);
    const g = $('.pk-go', pk); if (g) g.onclick = () => { act('goto', { i }); closePeek(); };
    $$('.pk-th', pk).forEach((b) => (b.onclick = () => openPeek(+b.dataset.j)));
    const on = $('.pk-th.on', pk), strip = $('.pk-strip', pk);
    if (on) requestAnimationFrame(() => { strip.scrollLeft = on.offsetLeft - strip.clientWidth / 2 + on.offsetWidth / 2; });
  }
  $('.pk-back', pk).onclick = closePeek;
  pk.hidden = false;
  $('#peekbtn').classList.add('on');
}
function closePeek() {
  T.peek = null;
  const pk = $('#peek'); if (pk) { pk.hidden = true; pk.innerHTML = ''; }
  const b = $('#peekbtn'); if (b) b.classList.remove('on');
}
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('.st-ref');
  if (b) openPeek(null, b.dataset.src);
});

function rosterChip(p, s, sl, online, showDone) {
  return `<button class="rchip ${online.has(p.id) ? '' : 'off'} ${showDone && didSlide(s, p.id, sl) ? 'done' : ''} ${s.spotlight === p.id ? 'spot' : ''} ${p.light ? 'lt-' + p.light : ''} ${p.help ? 'hand' : ''}" data-pid="${p.id}" title="Show this pair’s screen">${avHTML(p.av)}<span>${esc(p.name)}</span>${p.help ? '<b class="hb">✋</b>' : ''}<i class="tick">✓</i></button>`;
}

function removeSlideAsk(id) {
  const sl = T.s.slides.find((x) => x.id === id);
  if (!sl) return;
  if (sl.quick) return act('removeSlide', { id });
  confirmBox(`Remove “${sl.title}”? It will also be hidden the next time you start this lesson on this computer. Bring it back with “Choose slides”.`, 'Remove slide', () => {
    act('removeSlide', { id });
    if (T.s.lessonId) { const set = getSkips(T.s.lessonId); set.add(id); setSkips(T.s.lessonId, set); }
    toast('Slide removed');
  }, true);
}

function togglePresent() { T.present = !T.present; $('#tapp').classList.toggle('present', T.present); }

let menuEl = null;
function popMenu(anchor, html, bind) {
  closeMenu();
  menuEl = document.createElement('div');
  menuEl.className = 'popmenu';
  menuEl.innerHTML = html;
  document.body.appendChild(menuEl);
  const r = anchor.getBoundingClientRect();
  menuEl.style.top = r.bottom + 8 + 'px';
  menuEl.style.right = Math.max(8, innerWidth - r.right) + 'px';
  bind && bind(menuEl);
  const mh = menuEl.offsetHeight;
  if (r.bottom + 8 + mh > innerHeight && r.top - 8 - mh > 0) menuEl.style.top = r.top - 8 - mh + 'px';
  else if (r.bottom + 8 + mh > innerHeight) { menuEl.style.top = '8px'; menuEl.style.maxHeight = innerHeight - 16 + 'px'; menuEl.style.overflow = 'auto'; }
  setTimeout(() => document.addEventListener('pointerdown', outside), 0);
}
function outside(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; } document.removeEventListener('pointerdown', outside); }

function confirmBox(text, btn, fn, danger) {
  const m = modal(`<h2>${esc(text)}</h2><div class="mrow"><button class="ghost" data-close>Cancel</button><button class="${danger ? 'dangerbtn' : 'primary'}" id="cok">${esc(btn)}</button></div>`);
  $('#cok', m).onclick = () => { closeModal(); fn(); };
}

function joinUrl() { return MODE === 'live' ? location.host : 'this page (demo)'; }

function showJoinInfo() {
  modal(`<div class="joininfo"><div class="ji-grid"><div class="ji-qr">${qrSVG(fullJoinUrl(T.code))}<small>Scan to join</small></div><div><p>Or go to</p><div class="jurl">${esc(joinUrl())}</div><p>choose <b>We’re pupils</b> and type</p><div class="jcode">${T.code.split('').map((c) => `<span>${c}</span>`).join('')}</div></div></div><button class="primary" data-close>Done</button></div>`, 'wide');
}

function quickQuestion() {
  const m = modal(`
    <h2>Quick question</h2>
    <p class="muted">Adds a new slide after this one and sends it to every laptop.</p>
    <input class="tin" id="qq" maxlength="160" placeholder="Type your question…">
    <div class="seg" id="qtype"><button data-t="respond" class="on">💬 Typed answers</button><button data-t="poll">📊 Vote</button><button data-t="cloud">☁️ Word cloud</button><button data-t="scale">🎚️ Scale 1–10</button></div>
    <div id="qopts" hidden><textarea class="tin" id="qo" rows="4" placeholder="One option per line&#10;Yes&#10;No&#10;Not sure"></textarea></div>
    <div class="mrow"><button class="ghost" data-close>Cancel</button><button class="primary" id="qgo">Ask now ➜</button></div>`);
  let type = 'respond';
  $$('#qtype button', m).forEach((b) => (b.onclick = () => { type = b.dataset.t; $$('#qtype button', m).forEach((x) => x.classList.toggle('on', x === b)); $('#qopts', m).hidden = type !== 'poll'; }));
  $('#qgo', m).onclick = () => {
    const title = $('#qq', m).value.trim();
    if (!title) return $('#qq', m).focus();
    act('quickQ', { title, type, options: $('#qo', m).value.split('\n') });
    closeModal();
  };
  setTimeout(() => $('#qq', m).focus(), 50);
}

const pairWork = (s, pid, sl) => ({
  pair: s.pairs[pid],
  drawing: s.drawings && s.drawings[sl.id] && s.drawings[sl.id][pid] ? s.drawings[sl.id][pid].id : null,
  casework: s.cases && s.cases[pid] && s.cases[pid].slide === sl.id ? s.cases[pid] : null,
  responses: (s.responses[sl.id] || []).filter((r) => r.pairId === pid),
  vote: s.polls[sl.id] ? s.polls[sl.id][pid] : undefined,
  deal: s.deals[pid] || null,
  task: s.tasks[pid] || null,
});

function didSlide(s, pid, sl) {
  switch (sl.type) {
    case 'respond': case 'split': case 'cloud': return (s.responses[sl.id] || []).some((r) => r.pairId === pid);
    case 'poll': case 'scale': case 'rank': case 'sort': case 'tap': case 'quiz': return !!(s.polls[sl.id] && s.polls[sl.id][pid] !== undefined);
    case 'draw': return !!(s.drawings[sl.id] && s.drawings[sl.id][pid]);
    case 'cases': { const w = s.cases && s.cases[pid]; return !!(w && w.slide === sl.id && (w.dos.length || w.donts.length)); }
    case 'deal': return !!(s.deals[pid] && s.deals[pid].board.length);
    case 'task': return !!(s.tasks[pid] && (s.tasks[pid].pos || s.tasks[pid].neg));
    case 'room': return !!(s.rp && s.rp[pid] && s.rp[pid][sl.id] && s.rp[pid][sl.id].cracked);
    default: return false;
  }
}

function renderTeacher() {
  const s = T.s;
  if (!s) return;
  if (s.ended) { T.link && T.link.close(); T.link = null; ss.del('lvt-teacher'); return showHome('Lesson ended. All pupil answers have been deleted.'); }
  const sl = s.slides[s.slide];
  setTheme(s.slide);
  preloadSlides(s.slides);
  const bt = $('.brand .brand-t'); if (bt && s.lessonTitle && bt.textContent !== s.lessonTitle) { bt.textContent = s.lessonTitle; bt.title = s.lessonTitle; }
  $('#slideno').textContent = `${s.slide + 1} / ${s.slides.length}`;
  $('#prev').disabled = s.slide === 0;
  $('#next').disabled = s.slide === s.slides.length - 1;
  const locked = s.frozen || s.flash;
  $('#freeze').classList.toggle('on', !!locked);
  $('#freeze').innerHTML = locked ? '▶️<span class="lb"> Unfreeze</span>' : '❄️<span class="lb"> Freeze</span>';
  $('#reveal').classList.toggle('on', s.reveal);
  $('#reveal').hidden = !['respond', 'split', 'poll', 'cloud', 'scale', 'rank', 'sort', 'tap', 'cases'].includes(sl.type);
  const sug = $('#tsuggest');
  const running = s.timer && !s.timer.done;
  sug.hidden = true;
  const tb = $('#timerbtn');
  const suggest = sl.timer && !running && sl.type !== 'room';
  const tl = suggest ? `⏱<span class="lb"> ${fmtTime(sl.timer * 1000)} timer</span>` : '⏱<span class="lb"> Timer</span>';
  if (tb.innerHTML !== tl) tb.innerHTML = tl;
  tb.classList.toggle('suggest', !!suggest);
  paintTimer($('#ttimer'), s.timer);
  const fb = $('#fbadge');
  fb.hidden = !locked;
  if (locked) fb.innerHTML = `${s.flash ? `${flashEmoji(s.flash.text)} Laptops showing “${esc(s.flash.text)}”` : s.freezeText ? `❄️ Frozen: “${esc(s.freezeText.length > 50 ? s.freezeText.slice(0, 50) + '…' : s.freezeText)}”` : '❄️ Laptops frozen'} ${s.timer && s.timer.done ? '<button id="tplus">+30 sec</button>' : ''}<button id="unfz">Unfreeze</button>`;
  const tp = $('#tplus'); if (tp) tp.onclick = () => act('timerAdd', { sec: 30 });
  if (locked) $('#unfz').onclick = () => act('freeze', { on: false });

  // rail
  const online = new Set(s.online);
  region($('#rail'), JSON.stringify([s.slide, s.slides.map((x) => x.id + x.title), MODE, Object.keys(s.pairs).length]), `
    <div class="rail-h">Lesson</div>
    <ol class="slist">${s.slides.map((x, i) => `<li class="${i === s.slide ? 'on' : ''}" data-i="${i}"><span class="si">${TYPE_ICON[x.type]}</span><span class="st">${esc(x.type === 'title' ? x.title : x.title)}</span>${s.slides.length > 1 ? `<button class="x" data-rm="${x.id}" title="Remove this slide">✕</button>` : ''}</li>`).join('')}</ol>
    <button class="ghost wide" id="addq">➕ Quick question</button>
    ${MODE === 'local' ? `<div class="demo-tools"><div class="rail-h">Demo tools</div><a class="ghost wide" href="?join=${esc(T.code)}#join-${esc(T.code)}" target="_blank" rel="noopener">🧑‍💻 Open a pupil tab</a><button class="ghost wide" id="bots">🤖 ${T.bots ? 'Stop demo pairs' : 'Add 16 demo pairs'}</button></div>` : ''}`);
  $$('#rail .slist li').forEach((li) => (li.onclick = (e) => { if (e.target.dataset.rm) return removeSlideAsk(e.target.dataset.rm); act('goto', { i: +li.dataset.i }); $('#tapp').classList.remove('rail-open'); }));
  const onli = $('#rail .slist li.on'); if (onli && $('#rail')._scrolledTo !== s.slide) { $('#rail')._scrolledTo = s.slide; onli.scrollIntoView({ block: 'nearest' }); }
  const aq = $('#addq'); if (aq) aq.onclick = quickQuestion;
  const bb = $('#bots'); if (bb) bb.onclick = () => { T.bots ? stopBots() : startBots(16); $('#rail')._k = null; renderTeacher(); };

  // roster
  const pairs = Object.values(s.pairs).sort((a, b) => a.joined - b.joined);
  const doneN = pairs.filter((p) => didSlide(s, p.id, sl)).length;
  const showDone = ['respond', 'split', 'poll', 'deal', 'task', 'cloud', 'scale', 'rank', 'sort', 'tap', 'quiz', 'draw', 'cases', 'room'].includes(sl.type);
  const lights = { green: 0, amber: 0, red: 0 };
  let hands = 0;
  for (const p of pairs) { if (p.light) lights[p.light]++; if (p.help) hands++; }
  region($('#roster'), JSON.stringify([pairs, s.online, showDone && pairs.map((p) => didSlide(s, p.id, sl)), s.spotlight, s.hideNames]), `
    <div class="r-sum"><b>${online.size}</b> of ${pairs.length} pairs online${showDone ? ` · <b>${doneN}</b> ${sl.type === 'room' ? 'cracked it' : 'taken part'}` : ''}
      ${lights.green + lights.amber + lights.red || hands ? `<div class="r-lights"><span class="lg-dot green"></span>${lights.green}<span class="lg-dot amber"></span>${lights.amber}<span class="lg-dot red"></span>${lights.red}${hands ? `<span class="r-hands">✋ ${hands}</span>` : ''}</div>` : ''}</div>
    <div class="r-chips">${hands ? pairs.filter((p) => p.help).map((p) => rosterChip(p, s, sl, online, showDone)).join('') : `<span class="r-quiet">${pairs.length ? 'Pairs who put their hand up ✋ appear here.' : 'Pairs appear in the list as they join.'}</span>`}</div>
    <span class="spacer"></span>
    <button class="tbtn allpairs" id="allPairs" ${pairs.length ? '' : 'disabled'}>👥 All pairs</button>`);
  $$('#roster .rchip').forEach((b) => (b.onpointerdown = (e) => { if (e.button === 0) openSpotlight(b.dataset.pid); }));
  const ap = $('#allPairs');
  if (ap) ap.onclick = () => popMenu(ap, `<div class="tm-head">All pairs · click one to show their screen</div><div class="r-chips pairs-pop">${pairs.map((p) => rosterChip(p, T.s, sl, new Set(T.s.online), showDone)).join('')}</div>`, (menu) => {
    $$('.rchip', menu).forEach((b) => (b.onpointerdown = (e) => { if (e.button !== 0) return; closeMenu(); openSpotlight(b.dataset.pid); }));
  });

  // stage
  const key = sl.id + '|' + sl.type + '|' + sl.title;
  if (key !== T.mountKey) {
    T.mountKey = key; T.matrixSel = null;
    const st = $('#stage');
    st.innerHTML = '';
    st.scrollTop = 0;
    T.upd = (TEACHER_MOUNT[sl.type] || TEACHER_MOUNT.title)(st, sl);
  }
  T.upd && T.upd(s, sl);

  if (T.spotOpen) renderSpotlight();
}

const stageHead = (sl, metaId = true) => `
  <div class="st-head ${sl.ref ? 'has-ref' : ''}">
    ${sl.ref ? `<button class="st-ref" type="button" data-src="${esc(sl.ref)}" title="Show this picture big (pupils’ screens don’t change)"><img src="${esc(sl.ref)}" alt=""><span>🔍</span></button>` : ''}
    <div class="st-kind">${TYPE_ICON[sl.type]} ${TYPE_LABEL[sl.type]}${sl.anon ? ' <span class="anon-b">🕶 Anonymous</span>' : ''}</div>
    <h1>${esc(sl.title)}</h1>
    ${sl.hint ? `<p class="st-hint">${esc(sl.hint)}</p>` : ''}
    ${sl.sub && sl.type !== 'title' ? `<p class="st-hint">${esc(sl.sub)}</p>` : ''}
    ${metaId ? '<div class="st-meta"></div>' : ''}
  </div>`;

function syncWall(box, items, s, opt = {}) {
  box._map ||= new Map();
  const map = box._map;
  const ids = new Set(items.map((r) => r.id));
  for (const [id, el] of map) if (!ids.has(id)) { el.remove(); map.delete(id); }
  if (!items.length && !$('.wall-empty', box)) box.insertAdjacentHTML('beforeend', `<div class="wall-empty">Answers will pop up here as pairs send them…</div>`);
  if (items.length) { const e = $('.wall-empty', box); if (e) e.remove(); }
  for (const r of items) {
    const p = s.pairs[r.pairId] || {};
    let el = map.get(r.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'wcard pop';
      el.style.setProperty('--bg', avBg(p.av || r.id));
      el.style.setProperty('--rot', hashRot(r.id) + 'deg');
      el.innerHTML = `<p>${esc(r.text)}</p><footer></footer><button class="hidebtn" title="Hide or show this answer">🙈</button>`;
      $('.hidebtn', el).onclick = () => act('hideResp', { slideId: s.slides[s.slide].id, id: r.id });
      box.appendChild(el);
      map.set(r.id, el);
      setTimeout(() => el.classList.remove('pop'), 700);
    }
    el.classList.toggle('hidden-card', !!r.hidden);
    const nl = (r.likes || []).length;
    const foot = (s.hideNames || opt.anon ? '' : `${p.av || ''} ${esc(p.name || '')}`) + (nl ? ` <span class="likes">❤️ ${nl}</span>` : '');
    const f = $('footer', el);
    if (f.innerHTML !== foot) f.innerHTML = foot;
  }
  if (opt.byLikes) {
    const sorted = items.slice().sort((a, b) => (b.likes || []).length - (a.likes || []).length || a.at - b.at);
    const order = sorted.map((r) => r.id).join();
    if (box._order !== order) { box._order = order; for (const r of sorted) box.appendChild(map.get(r.id)); }
  }
}

const TEACHER_MOUNT = {
  title(st, sl) {
    st.innerHTML = `
      <div class="t-hero">
        <div class="hero-img">${sl.src ? `<div class="imgframe"><img src="${esc(sl.src)}" alt="${esc(sl.title)}"></div>` : `<h1 class="mega">${esc(sl.title)}</h1>`}
          <p class="obj">${esc(sl.sub || T.s.objective || '')}</p></div>
        <div class="join-card-t">
          <div class="jc-h">Join the lesson</div>
          <div class="jc-qr">${qrSVG(fullJoinUrl(T.code))}</div>
          <div class="jc-or">Scan, or go to <b>${esc(joinUrl())}</b></div>
          <div class="jcode sm">${T.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
          <div class="jc-count"></div>
        </div>
      </div>
      <div class="joined-cloud"></div>`;
    return (s) => {
      const pairs = Object.values(s.pairs).sort((a, b) => a.joined - b.joined);
      $('.jc-count', st).textContent = pairs.length ? `${pairs.length} pair${pairs.length === 1 ? '' : 's'} joined` : 'Waiting for pairs…';
      region($('.joined-cloud', st), JSON.stringify(pairs.map((p) => p.id + p.name) + s.hideNames), pairs.map((p) => `<span class="jpair">${avHTML(p.av)}${s.hideNames ? '' : esc(p.name)}</span>`).join(''));
    };
  },
  image(st, sl) {
    st.innerHTML = `<div class="t-image"><div class="imgframe"><img src="${esc(sl.src)}" alt="${esc(sl.title)}"></div></div>`;
    return null;
  },
  cards(st, sl) {
    st.innerHTML = `${stageHead(sl, false)}
      <div class="deck-wrap"><h3 class="sec life-h">🟢 ${esc(DK.life.name)} cards</h3><div class="deck big">${DK.life.cards.map((c) => cardHTML(c)).join('')}</div>
      <h3 class="sec tech-h">⚫ ${esc(DK.tech.name)} cards</h3><div class="deck big">${DK.tech.cards.map((c) => cardHTML(c)).join('')}</div></div>`;
    return null;
  },
  respond(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="wall"></div>`;
    const wall = $('.wall', st);
    return (s) => {
      const items = s.responses[sl.id] || [];
      const pairsN = new Set(items.map((r) => r.pairId)).size;
      $('.st-meta', st).innerHTML = `<span class="pillc">💬 ${items.filter((r) => !r.hidden).length} answers</span><span class="pillc">🧑‍🤝‍🧑 ${pairsN} pairs</span>`;
      const vis = items.filter((r) => !r.hidden).length;
      wall.classList.toggle('dense', vis > 12);
      wall.classList.toggle('denser', vis > 28);
      syncWall(wall, items, s, { anon: sl.anon, byLikes: s.reveal });
    };
  },
  split(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="splitwall"><div class="col left"><h2>✅ ${esc(sl.left)}</h2><div class="wall" data-s="left"></div></div><div class="col right"><h2>⛔ ${esc(sl.right)}</h2><div class="wall" data-s="right"></div></div></div>`;
    return (s) => {
      const items = s.responses[sl.id] || [];
      $('.st-meta', st).innerHTML = `<span class="pillc">💬 ${items.filter((r) => !r.hidden).length} answers</span>`;
      syncWall($('[data-s=left]', st), items.filter((r) => r.side !== 'right'), s);
      syncWall($('[data-s=right]', st), items.filter((r) => r.side === 'right'), s);
    };
  },
  poll(st, sl) {
    const many = sl.options.length > 6;
    st.innerHTML = `${stageHead(sl)}<div class="bars ${many ? 'many' : ''}">${sl.options.map((o, i) => `<div class="bar" style="--c:var(--c${i % 8})"><div class="bl">${esc(o)}</div><div class="bt"><div class="bf"></div><span class="bn">0</span></div></div>`).join('')}</div>`;
    return (s) => {
      const votes = Object.values(s.polls[sl.id] || {});
      const counts = sl.options.map((_, i) => votes.filter((v) => v === i).length);
      const max = Math.max(1, ...counts);
      $$('.bar', st).forEach((b, i) => {
        $('.bf', b).style.width = (counts[i] / max) * 100 + '%';
        $('.bn', b).textContent = counts[i];
        b.classList.toggle('top', counts[i] === max && counts[i] > 0);
      });
      $('.st-meta', st).innerHTML = `<span class="pillc">🗳️ ${votes.length} of ${Object.keys(s.pairs).length} pairs voted</span>`;
    };
  },
  deal(st, sl) {
    st.innerHTML = `
      <div class="deal-top">
        <div class="focus big"><span class="lbl">Talk about</span><span class="fq"></span></div>
        <div class="deal-ctrls">
          <div class="ctrl-l">Question for pairs</div>
          <div class="fqchips">${PROMPTS.map((p, i) => `<button data-i="${i}" title="${esc(p)}">${i + 1}</button>`).join('')}</div>
          <div class="ctrl-l">Cards dealt</div>
          <div class="seg" id="dmode"><button data-n="2">2 cards</button><button data-n="3">3 cards · challenge</button></div>
        </div>
      </div>
      <div class="deal-grid">
        <div class="panel"><div class="panel-h"><h3>Class decisions</h3><div class="legend"><span class="lg v-yes">✅ Works</span><span class="lg v-dep">🤔 Depends</span><span class="lg v-no">⛔ Doesn’t</span></div></div><div class="matrix-wrap"></div></div>
        <div class="panel"><div class="panel-h"><h3 class="feed-h">Latest decisions</h3></div><div class="feed"></div></div>
      </div>`;
    $$('.fqchips button', st).forEach((b) => (b.onclick = () => act('focusQ', { i: +b.dataset.i })));
    $$('#dmode button', st).forEach((b) => (b.onclick = () => act('dealMode', { n: +b.dataset.n })));
    return (s) => {
      $('.fq', st).textContent = PROMPTS[s.focusQ];
      $$('.fqchips button', st).forEach((b) => b.classList.toggle('on', +b.dataset.i === s.focusQ));
      $$('#dmode button', st).forEach((b) => b.classList.toggle('on', +b.dataset.n === s.dealMode));
      const all = [];
      for (const [pid, d] of Object.entries(s.deals)) for (const b of d.board) all.push({ ...b, pid });
      all.sort((a, b) => b.at - a.at);
      // matrix
      const cell = {};
      for (const b of all) {
        if (b.hidden) continue;
        const ls = b.cards.filter((c) => kindOf(c) === 'life' && !c.blank);
        const ts = b.cards.filter((c) => kindOf(c) === 'tech' && !c.blank);
        for (const l of ls) for (const t of ts) { const k = l.id + '|' + t.id; (cell[k] ||= { yes: 0, depends: 0, no: 0 })[b.verdict]++; }
      }
      region($('.matrix-wrap', st), JSON.stringify([cell, T.matrixSel]), `
        <table class="matrix"><thead><tr><th></th>${DK.tech.cards.map((t) => `<th title="${esc(t.t)}"><span>${t.e}</span><small>${esc(t.t)}</small></th>`).join('')}</tr></thead>
        <tbody>${DK.life.cards.map((l) => `<tr><th title="${esc(l.t)}"><span>${l.e}</span>${esc(l.t)}</th>${DK.tech.cards.map((t) => {
          const c = cell[l.id + '|' + t.id];
          if (!c) return `<td class="mt-empty"></td>`;
          const n = c.yes + c.depends + c.no;
          const top = c.yes >= c.depends && c.yes >= c.no ? 'v-yes' : c.no >= c.depends ? 'v-no' : 'v-dep';
          const mixed = [c.yes, c.depends, c.no].filter(Boolean).length > 1;
          const sel = T.matrixSel === l.id + '|' + t.id;
          return `<td class="mt ${top} ${mixed ? 'mixed' : ''} ${sel ? 'sel' : ''}" data-k="${l.id}|${t.id}" title="${esc(l.t)} + ${esc(t.t)}: ✅${c.yes} 🤔${c.depends} ⛔${c.no}"><b>${n}</b></td>`;
        }).join('')}</tr>`).join('')}</tbody></table>`);
      $$('.matrix td.mt', st).forEach((td) => (td.onclick = () => { T.matrixSel = T.matrixSel === td.dataset.k ? null : td.dataset.k; renderTeacher(); }));
      // feed
      let list = all;
      if (T.matrixSel) {
        const [L, Tt] = T.matrixSel.split('|');
        list = all.filter((b) => b.cards.some((c) => c.id === L) && b.cards.some((c) => c.id === Tt));
      }
      $('.feed-h', st).innerHTML = T.matrixSel ? `${cardById(T.matrixSel.split('|')[0]).e} + ${cardById(T.matrixSel.split('|')[1]).e} decisions <button class="linkbtn" id="fall">show all</button>` : `Latest decisions <small>${all.length}</small>`;
      const fa = $('#fall', st); if (fa) fa.onclick = () => { T.matrixSel = null; renderTeacher(); };
      region($('.feed', st), JSON.stringify([list.slice(0, 30), s.hideNames]), list.length ? list.slice(0, 30).map((b) => {
        const p = s.pairs[b.pid] || {};
        return `<div class="fitem ${b.hidden ? 'hidden-card' : ''}">
          ${avHTML(p.av)}
          <div class="fbody"><div class="fcards">${b.cards.map(chipHTML).join('<span class="fplus">+</span>')}</div>${b.why ? `<p>“${esc(b.why)}”</p>` : ''}${s.hideNames ? '' : `<small>${esc(p.name || '')}</small>`}</div>
          <span class="vpill ${VERDICT[b.verdict].cls}">${VERDICT[b.verdict].e} ${VERDICT[b.verdict].label}</span>
          <button class="hidebtn" data-pid="${b.pid}" data-id="${b.id}" title="Hide or show">🙈</button>
        </div>`;
      }).join('') : `<div class="wall-empty">Decisions appear here as pairs add cards to their boards…</div>`);
      $$('.feed .hidebtn', st).forEach((b) => (b.onclick = () => act('hideBoard', { pairId: b.dataset.pid, id: b.dataset.id })));
    };
  },
  task(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="taskwall"><div class="col pos"><h2>👍 Fit together well</h2><div class="tlist" data-s="pos"></div></div><div class="col neg"><h2>👎 Work against each other</h2><div class="tlist" data-s="neg"></div></div></div>`;
    return (s) => {
      let n = 0;
      for (const side of ['pos', 'neg']) {
        const items = Object.entries(s.tasks).filter(([, t]) => t[side]).map(([pid, t]) => ({ pid, ...t[side] })).sort((a, b) => a.at - b.at);
        n += items.length;
        region($(`[data-s=${side}]`, st), JSON.stringify([items, s.hideNames]), items.length ? items.map((x) => {
          const p = s.pairs[x.pid] || {};
          return `<div class="titem pop"><div class="tchips">${chipHTML(cardById(x.life))}<span class="fplus">+</span>${chipHTML(cardById(x.tech))}</div><p>${esc(x.why)}</p>${s.hideNames ? '' : `<small>${p.av || ''} ${esc(p.name || '')}</small>`}</div>`;
        }).join('') : `<div class="wall-empty">Waiting for pairs…</div>`);
      }
      $('.st-meta', st).innerHTML = `<span class="pillc">📝 ${n} examples</span>`;
    };
  },
};

/* spotlight */
function openSpotlight(pid) { T.spotOpen = pid; act('spotlight', { pairId: pid }); renderSpotlight(); }
function closeSpotlight() { T.spotOpen = null; act('spotlight', { pairId: null }); closeModal(); }

function renderSpotlight() {
  const s = T.s;
  const pid = T.spotOpen;
  if (!s || !pid || !s.pairs[pid]) { if (T.spotOpen) { T.spotOpen = null; closeModal(); } return; }
  let sl = s.slides[s.slide];
  if (sl.type === 'room') sl = sl.steps[((s.roomProg || {})[pid] || {}).pos || 0] || sl.steps[0];
  const p = s.pairs[pid];
  const pairs = Object.values(s.pairs).sort((a, b) => a.joined - b.joined);
  const idx = pairs.findIndex((x) => x.id === pid);
  const online = s.online.includes(pid);
  const tab = T.spotTab || 'screen';
  if (!modalEl || !modalEl._isSpot) {
    modal(`<div class="spot-top"></div>
      <div class="spot-tabs"><button data-tab="screen">📺 Their screen, live</button><button data-tab="work">📝 Their answer, big</button></div>
      <div class="spot-screen"><div class="mir-wrap"><iframe class="mirror" src="${esc(location.pathname)}?mirror=1" title="Pupil screen" tabindex="-1"></iframe><div class="mir-load">Connecting to their screen…</div></div></div>
      <div class="spot-body big"></div>
      <div class="spot-foot"></div>`, 'spotmodal');
    modalEl._isSpot = true;
    modalEl.addEventListener('click', (e) => { const me = e.currentTarget; if (e.target === me || e.target.closest('[data-close]')) { T.spotOpen = null; T.kickArm = null; act('spotlight', { pairId: null }); } }, true);
    $$('.spot-tabs button', modalEl).forEach((b) => (b.onclick = () => { T.spotTab = b.dataset.tab; renderSpotlight(); }));
    const scr = $('.spot-screen', modalEl);
    const fit = () => { const w = scr.clientWidth; if (!w) return; const k = Math.min(w / 1280, (innerHeight - 250) / 800); scr.style.setProperty('--k', k.toFixed(4)); };
    if (window.ResizeObserver) new ResizeObserver(fit).observe(scr); fit();
  }
  $$('.spot-tabs button', modalEl).forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  $('.spot-screen', modalEl).hidden = tab !== 'screen';
  $('.spot-body', modalEl).hidden = tab !== 'work';
  region($('.spot-top', modalEl), JSON.stringify([pid, p, online, s.share, s.hideNames, sl.title, idx, pairs.length]), `
      <button class="nbtn" id="sprev" ${idx <= 0 ? 'disabled' : ''} title="Previous pair">◀</button>
      <div class="spot-who">${avHTML(p.av, 'lg')}<div><h2>${s.hideNames ? 'A pair' : esc(p.name)}</h2><small><span class="dot ${online ? 'online' : 'offline'}"></span>${online ? 'Online' : 'Offline'} · ${esc(sl.title)}</small></div></div>
      <button class="nbtn" id="snext" ${idx >= pairs.length - 1 ? 'disabled' : ''} title="Next pair">▶</button>
      <div class="spacer"></div>
      <button class="tbtn ${s.share ? 'on' : ''}" id="sshare">${s.share ? '📡 Showing on all laptops' : '📡 Show on all laptops'}</button>
      <button class="tbtn icon" data-close title="Close">✕</button>`);
  if (tab === 'work') region($('.spot-body', modalEl), JSON.stringify([pid, pairWork(s, pid, sl), sl.id, T.blobTick, s.quizReveal && s.quizReveal[sl.id]]), renderWork(pairWork(s, pid, sl), sl));
  region($('.spot-foot', modalEl), JSON.stringify([pid, p.help, p.light, T.kickArm]), `${p.help ? '<button class="tbtn helpclr" id="shelp">✋ Asked for help · mark as helped</button>' : ''}${p.light ? `<span class="spot-light lt-${p.light}">${{ green: 'Feeling fine', amber: 'Not sure', red: 'Stuck' }[p.light]}</span>` : ''}<span class="spacer"></span><button class="linkbtn danger" id="skick">${T.kickArm === pid ? 'Click again to remove this pair' : 'Remove this pair from the room'}</button>`);
  $('#sprev').onclick = () => { T.kickArm = null; openSpotlight(pairs[idx - 1].id); };
  $('#snext').onclick = () => { T.kickArm = null; openSpotlight(pairs[idx + 1].id); };
  $('#sshare').onclick = () => act('share', { on: !s.share });
  const sh = $('#shelp'); if (sh) sh.onclick = () => act('clearHelp', { pairId: pid });
  $('#skick').onclick = () => {
    if (T.kickArm === pid) { T.kickArm = null; act('kick', { pairId: pid }); T.spotOpen = null; closeModal(); return; }
    T.kickArm = pid; renderSpotlight();
  };
  postMirror();
}

/* live copy of a pupil's screen inside the spotlight */
function postMirror() {
  const s = T.s, pid = T.spotOpen;
  if (!modalEl || !modalEl._isSpot || !s) return;
  const f = $('iframe.mirror', modalEl);
  const ok = s.spotPid === pid && s.spotView;
  const ld = $('.mir-load', modalEl); if (ld) ld.hidden = !!(ok && f && f._ready);
  if (!ok || !f || !f._ready || !f.contentWindow) return;
  const vj = JSON.stringify(s.spotView);
  const blobs = {};
  for (const [k, v] of BLOBS) if (vj.includes(k)) blobs[k] = v;
  const p = s.pairs[pid];
  f.contentWindow.postMessage({ lvtMirror: true, view: s.spotView, clock: CLOCK, blobs, code: T.code, pair: { name: s.hideNames ? 'A pair' : p.name, av: p.av } }, '*');
}
addEventListener('message', (e) => {
  if (!e.data || !e.data.lvtMirrorReady || !modalEl) return;
  const f = $('iframe.mirror', modalEl);
  if (f && e.source === f.contentWindow) { f._ready = true; postMirror(); }
});
function startMirror() {
  document.documentElement.classList.add('mirror');
  app.innerHTML = '<div class="waiting"><div class="spinner"></div></div>';
  let started = false;
  addEventListener('message', (e) => {
    const d = e.data;
    if (!d || !d.lvtMirror || e.source !== parent) return;
    CLOCK = d.clock || 0;
    if (d.blobs) for (const [k, v] of Object.entries(d.blobs)) BLOBS.set(k, v);
    if (d.view.decks) DK = d.view.decks;
    if (!started) { started = true; startPupil({ code: d.code, name: d.pair.name, av: d.pair.av, pairId: 'mirror' }, { send() {}, hello() {}, close() {} }); }
    if (P.me && (P.me.name !== d.pair.name || P.me.av !== d.pair.av)) {
      P.me.name = d.pair.name; P.me.av = d.pair.av; P.mountKey = null; ROOM.msgSeen = null;
      const nm = $('.p-top .me'); if (nm) nm.innerHTML = `${avHTML(d.pair.av)}<b>${esc(d.pair.name)}</b>`;
    }
    P.view = d.view;
    renderPupil();
  });
  parent.postMessage({ lvtMirrorReady: true }, '*');
}

/* ============================== timer ============================== */
const srvNow = () => Date.now() + CLOCK;
function fmtTime(ms) {
  const t = Math.max(0, Math.ceil(ms / 1000));
  return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0');
}
function timerLeft(t) {
  if (!t) return 0;
  if (t.done) return 0;
  if (t.paused) return t.left || 0;
  return Math.max(0, t.end - srvNow());
}
function paintTimer(el, t) {
  if (!el) return;
  if (el.id === 'ptimer') document.body.classList.toggle('has-timer', !!t);
  if (!t) { el.hidden = true; el._id = null; return; }
  el.hidden = false;
  if (el._id !== t.id) {
    el._id = t.id;
    el.innerHTML = `<span class="tm-ic">⏱</span><span class="tm-t"></span><span class="tm-bar"><i></i></span>`;
  }
  const left = timerLeft(t);
  const frac = t.dur ? Math.min(1, left / t.dur) : 0;
  $('.tm-t', el).textContent = t.done ? 'Time’s up!' : fmtTime(left) + (t.paused ? ' paused' : '');
  $('.tm-bar i', el).style.width = (frac * 100).toFixed(1) + '%';
  el.classList.toggle('warn', !t.done && (frac < 0.25 || left < 30000));
  el.classList.toggle('last', !t.done && !t.paused && left <= 10000);
  el.classList.toggle('done', !!t.done);
  el.classList.toggle('paused', !!t.paused);
}
setInterval(() => {
  if (P.view && $('#ptimer')) paintTimer($('#ptimer'), P.view.timer);
  if (T.s && $('#ttimer')) paintTimer($('#ttimer'), T.s.timer);
}, 200);

function timerMenu(anchor) {
  const t = T.s && T.s.timer;
  const running = t && !t.done;
  popMenu(anchor, `
    ${running ? `
      <div class="tm-head">⏱ ${fmtTime(timerLeft(t))} left${t.paused ? ' (paused)' : ''}</div>
      <button data-t="pause"><span>${t.paused ? '▶️' : '⏸'}</span>${t.paused ? 'Carry on' : 'Pause'}</button>
      <button data-t="add30"><span>➕</span>Add 30 seconds</button>
      <button data-t="add60"><span>➕</span>Add 1 minute</button>
      <button data-t="cancel" class="danger"><span>✕</span>Stop the timer</button><hr>` : ''}
    ${!running && T.s.slides[T.s.slide].timer ? `<button data-sec="${T.s.slides[T.s.slide].timer}" class="tm-sugg"><span>▶️</span>Start ${fmtTime(T.s.slides[T.s.slide].timer * 1000)} (suggested for this slide)</button><hr>` : ''}
    <div class="tm-head">${running ? 'Start a new timer' : 'Start a timer'}</div>
    <div class="tm-presets">${[30, 60, 120, 180, 300, 600].map((sec) => `<button data-sec="${sec}">${sec < 60 ? sec + ' s' : sec / 60 + ' min'}</button>`).join('')}</div>
    <div class="mcustom"><input class="tin" id="tmin" type="number" min="0" max="60" inputmode="numeric" placeholder="min"><input class="tin" id="tsec" type="number" min="0" max="59" inputmode="numeric" placeholder="sec"><button class="primary" id="tgo">Start</button></div>
    <label class="tm-check"><input type="checkbox" id="tfreeze" checked> Freeze screens when time is up</label>`, (menu) => {
    const fr = () => $('#tfreeze', menu).checked;
    $$('[data-sec]', menu).forEach((b) => (b.onclick = () => { act('timer', { sec: +b.dataset.sec, freeze: fr() }); closeMenu(); }));
    $('#tgo', menu).onclick = () => {
      const sec = (+$('#tmin', menu).value || 0) * 60 + (+$('#tsec', menu).value || 0);
      if (sec >= 5) { act('timer', { sec, freeze: fr() }); closeMenu(); }
    };
    $$('[data-t]', menu).forEach((b) => (b.onclick = () => {
      const k = b.dataset.t;
      if (k === 'pause') act('timerPause');
      if (k === 'add30') act('timerAdd', { sec: 30 });
      if (k === 'add60') act('timerAdd', { sec: 60 });
      if (k === 'cancel') act('timerCancel');
      closeMenu();
    }));
  });
}

/* ============================== result renderers (shared) ============================== */
const PALETTE = ['#1E6FD9', '#E63946', '#1FA055', '#F6A800', '#8A5CF6', '#F2569B', '#14A3A3', '#FF7A1A'];

function cloudHTML(texts, opt = {}) {
  const counts = new Map();
  for (const t of texts) {
    const k = t.trim().toLowerCase();
    if (!k) continue;
    const e = counts.get(k) || { word: t.trim(), n: 0 };
    e.n++; counts.set(k, e);
  }
  const arr = [...counts.values()].sort((a, b) => b.n - a.n || a.word.localeCompare(b.word));
  if (!arr.length) return `<div class="wall-empty">Words will appear here…</div>`;
  const max = arr[0].n;
  const laid = [];
  arr.forEach((w, i) => (i % 2 ? laid.push(w) : laid.unshift(w)));
  const big = opt.big ? 1 : 0.62;
  return `<div class="cloud">${laid.map((w) => {
    const f = (20 + (w.n / max) * 70) * big;
    const c = PALETTE[[...w.word.toLowerCase()].reduce((a, ch) => a + ch.charCodeAt(0), 0) % PALETTE.length];
    return `<span class="cw" ${opt.teacher ? `data-w="${esc(w.word)}" title="Click to hide"` : ''} style="font-size:${f.toFixed(0)}px;color:${c}">${esc(w.word)}${w.n > 1 ? `<sup>${w.n}</sup>` : ''}</span>`;
  }).join('')}</div>`;
}

function scaleResultHTML(sl, vals, mineVal) {
  const lo = sl.min, hi = sl.max, span = hi - lo;
  const buckets = span <= 10 ? span + 1 : 10;
  const bw = (span + 1) / buckets;
  const counts = Array(buckets).fill(0);
  for (const v of vals) counts[Math.min(buckets - 1, Math.floor((v - lo) / bw))]++;
  const max = Math.max(1, ...counts);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
  return `<div class="scale-res">
    <div class="sr-bars">${counts.map((c, i) => {
      const label = span <= 10 ? lo + i : Math.round(lo + i * bw) + '–' + Math.round(lo + (i + 1) * bw - 1);
      const hue = 210 - (i / Math.max(1, buckets - 1)) * 205;
      return `<div class="sr-col"><span class="sr-n">${c || ''}</span><div class="sr-well"><div class="sr-bar" style="height:${(c / max) * 100}%;background:hsl(${hue} 75% 52%)"></div></div><span class="sr-l ${mineVal != null && Math.min(buckets - 1, Math.floor((mineVal - lo) / bw)) === i ? 'mine' : ''}">${label}</span></div>`;
    }).join('')}</div>
    <div class="sr-ends"><span>${esc(sl.left || '')}</span><span>${esc(sl.right || '')}</span></div>
    ${avg != null ? `<div class="sr-avg">Class average <b>${avg.toFixed(1)}</b> · ${vals.length} pair${vals.length === 1 ? '' : 's'}</div>` : ''}
  </div>`;
}

function rankResultHTML(sl, orders) {
  const n = sl.items.length;
  const sum = Array(n).fill(0), firsts = Array(n).fill(0);
  for (const o of orders) o.forEach((item, pos) => { sum[item] += pos + 1; if (pos === 0) firsts[item]++; });
  if (!orders.length) return `<div class="wall-empty">Rankings will appear here…</div>`;
  const rows = sl.items.map((t, i) => ({ t, i, avg: sum[i] / orders.length, first: firsts[i] })).sort((a, b) => a.avg - b.avg);
  return `<ol class="rank-res">${rows.map((r, k) => `<li style="--c:${PALETTE[k % PALETTE.length]}"><span class="rr-pos">${k + 1}</span><span class="rr-t">${esc(r.t)}</span><span class="rr-bar"><i style="width:${((n - r.avg + 1) / n) * 100}%"></i></span><span class="rr-avg">avg ${r.avg.toFixed(1)}${r.first ? ` · top for ${r.first}` : ''}</span></li>`).join('')}</ol>`;
}

function sortResultHTML(sl, arrs) {
  if (!arrs.length) return `<div class="wall-empty">Sorting results will appear here…</div>`;
  const G = sl.groups.length;
  if (sl.items.length > 8) {
    const cols = sl.groups.map(() => []);
    const split = [];
    sl.items.forEach((it, i) => {
      const c = Array(G).fill(0);
      let tot = 0;
      for (const a of arrs) if (a[i] >= 0) { c[a[i]]++; tot++; }
      if (!tot) return;
      const top = Math.max(...c);
      const g = c.indexOf(top);
      if (tot >= 2 && top / tot < 0.7) split.push({ it, c, tot });
      else cols[g].push({ it, n: top, tot });
    });
    return `<div class="sort-compact">${sl.groups.map((g, gi) => `<div class="sc-col" style="--c:${PALETTE[gi % PALETTE.length]}"><h4>${esc(g)}</h4><div class="sc-items">${cols[gi].map((x) => `<span class="sc-chip">${esc(x.it)}<small>${x.n}/${x.tot}</small></span>`).join('') || '<span class="muted">—</span>'}</div></div>`).join('')}</div>
      ${split.length ? `<div class="sc-split"><h4>🤔 The class is split on…</h4><div class="sc-items">${split.map((x) => `<span class="sc-chip split">${esc(x.it)}<span class="sc-bar">${x.c.map((n, gi) => `<i style="flex:${n};background:${PALETTE[gi % PALETTE.length]}" title="${esc(sl.groups[gi])}: ${n}"></i>`).join('')}</span></span>`).join('')}</div></div>` : ''}`;
  }
  return `<table class="sort-res"><thead><tr><th></th>${sl.groups.map((g) => `<th>${esc(g)}</th>`).join('')}</tr></thead><tbody>${sl.items.map((it, i) => {
    const c = Array(G).fill(0);
    let tot = 0;
    for (const a of arrs) if (a[i] >= 0) { c[a[i]]++; tot++; }
    const top = Math.max(...c);
    return `<tr><th>${esc(it)}</th>${c.map((x, g) => `<td class="${x && x === top ? 'top' : ''}" style="--a:${tot ? (x / tot).toFixed(2) : 0};--c:${PALETTE[g % PALETTE.length]}"><b>${x || ''}</b></td>`).join('')}</tr>`;
  }).join('')}</tbody></table>`;
}

function tapDotsHTML(points, opt = {}) {
  return points.map((p) => `<span class="tdot ${p.mine ? 'mine' : ''}" style="left:${p.x * 100}%;top:${p.y * 100}%;${p.c ? `--c:${p.c}` : ''}">${p.av ? `<i>${p.av}</i>` : ''}</span>`).join('');
}

/* ============================== shared work view (spotlight) ============================== */
function renderWork(w, sl) {
  if (!w) return '<p class="muted center">Nothing yet.</p>';
  const empty = (t) => `<div class="empty-work">${t}</div>`;
  switch (sl.type) {
    case 'cloud':
      return w.responses.length ? cloudHTML(w.responses.map((r) => r.text), { big: true }) : empty('No words yet.');
    case 'scale':
      return w.vote == null ? empty('Not answered yet.') : `<div class="scale-show"><div class="ss-v">${w.vote}</div><div class="ss-track"><i style="left:${((w.vote - sl.min) / (sl.max - sl.min)) * 100}%"></i></div><div class="sr-ends"><span>${sl.min} ${esc(sl.left || '')}</span><span>${esc(sl.right || '')} ${sl.max}</span></div></div>`;
    case 'rank':
      return w.vote == null ? empty('Not sent yet.') : `<ol class="rank-res">${w.vote.map((i, k) => `<li style="--c:${PALETTE[k % PALETTE.length]}"><span class="rr-pos">${k + 1}</span><span class="rr-t">${esc(sl.items[i])}</span></li>`).join('')}</ol>`;
    case 'sort':
      return w.vote == null ? empty('Not sorted yet.') : `<div class="sort-show">${sl.groups.map((g, gi) => `<div class="ssg" style="--c:${PALETTE[gi % PALETTE.length]}"><h4>${esc(g)}</h4>${sl.items.map((it, i) => (w.vote[i] === gi ? `<span class="schip">${esc(it)}</span>` : '')).join('')}</div>`).join('')}</div>`;
    case 'tap':
      if (sl.targets || (w.vote && w.vote.found)) {
        const f = w.vote && w.vote.found ? w.vote.found.map((k) => (typeof k === 'number' ? sl.targets[k] : k)) : [];
        return `<div class="tapwrap static"><img src="${esc(sl.src)}" alt=""><div class="tfounds">${f.map((t) => `<span class="tfound" style="left:${t.x * 100}%;top:${t.y * 100}%">✓</span>`).join('')}</div></div><p class="muted center">${f.length} clue${f.length === 1 ? '' : 's'} found${w.vote ? ` · ${w.vote.miss || 0} wrong taps` : ''}</p>`;
      }
      return `<div class="tapwrap static"><img src="${esc(sl.src)}" alt="">${w.vote ? tapDotsHTML([{ ...w.vote, mine: true, av: w.pair && w.pair.av }]) : ''}</div>${w.vote ? '' : empty('No tap yet.')}`;
    case 'quiz': {
      const rev = sl.answer != null && (T.s ? T.s.quizReveal && T.s.quizReveal[sl.id] : P.view && P.view.quizReveal);
      return `<div class="opts static">${sl.options.map((o, i) => `<div class="opt ${w.vote === i ? 'on' : ''} ${rev && i === sl.answer ? 'right' : ''} ${rev && w.vote === i && i !== sl.answer ? 'wrong' : ''}"><span class="ol">${String.fromCharCode(65 + i)}</span><span class="ot">${esc(o)}</span><span class="oc">${w.vote === i ? '✓' : ''}</span></div>`).join('')}</div>`;
    }
    case 'cases':
      return caseWorkHTML(sl, w.casework);
    case 'draw':
      return w.drawing ? (BLOBS.get(w.drawing) ? `<div class="draw-show"><img src="${BLOBS.get(w.drawing)}" alt="Drawing"></div>` : `<div class="waiting"><div class="spinner"></div></div>`) : empty('No drawing sent yet.');
    default:
      return renderWorkBase(w, sl);
  }
}

/* ============================== pupil: new activities ============================== */
Object.assign(PUPIL_MOUNT, {
  cloud(main, sl) {
    const max = sl.max || 3;
    main.innerHTML = `${questionHead(sl)}
      <form class="answer cloud-in" autocomplete="off">
        <input class="tin big-in" maxlength="25" placeholder="Type a word…" enterkeyhint="send">
        <button class="primary" type="submit">Add ➤</button>
      </form>
      <h3 class="sec">Your words <small class="mycount"></small></h3>
      <div class="mywords"></div>
      <div class="wallwrap" hidden><h3 class="sec">The class cloud</h3><div class="pcloud panel-w"></div></div>`;
    const inp = $('input', main);
    const form = $('form', main);
    form.onsubmit = (e) => {
      e.preventDefault();
      const t = inp.value.trim();
      if (!t) return;
      P.link.send({ t: 'act', a: 'respond', slideId: sl.id, text: t });
      inp.value = '';
      form.classList.remove('sent'); void form.offsetWidth; form.classList.add('sent');
    };
    if (!IS_TOUCH) setTimeout(() => inp.focus(), 50);
    return (v) => {
      const mine = (v.mine && v.mine.responses) || [];
      region($('.mywords', main), JSON.stringify(mine), mine.length ? mine.map((r) => `<span class="wchip">${esc(r.text)}<button class="x" data-id="${r.id}">✕</button></span>`).join('') : '<p class="empty-note">No words yet.</p>');
      $$('.mywords .x', main).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'unrespond', slideId: sl.id, id: b.dataset.id })));
      $('.mycount', main).textContent = `${mine.length} of ${max}`;
      const full = mine.length >= max;
      inp.disabled = full; inp.placeholder = full ? 'All your words are in!' : 'Type a word…';
      const ww = $('.wallwrap', main);
      ww.hidden = !v.wall;
      if (v.wall) region($('.pcloud', main), JSON.stringify(v.wall.map((r) => r.text)), cloudHTML(v.wall.map((r) => r.text)));
    };
  },

  scale(main, sl) {
    const mid = Math.round((sl.min + sl.max) / 2);
    main.innerHTML = `${questionHead(sl)}
      <div class="scale-p">
        <div class="sp-val"><span class="sp-num">${mid}</span></div>
        <input type="range" class="sp-range" min="${sl.min}" max="${sl.max}" step="1" value="${mid}">
        <div class="sr-ends"><span>${sl.min} · ${esc(sl.left || '')}</span><span>${esc(sl.right || '')} · ${sl.max}</span></div>
        <div class="arow"><span class="saved"></span><button class="primary send">Send ➤</button></div>
      </div>
      <div class="wallwrap" hidden><h3 class="sec">The class</h3><div class="panel-w pres"></div></div>`;
    const rg = $('.sp-range', main);
    let touched = false;
    const paint = () => {
      $('.sp-num', main).textContent = rg.value;
      const f = (rg.value - sl.min) / (sl.max - sl.min);
      rg.style.setProperty('--f', f);
      $('.sp-val', main).style.setProperty('--f', f);
    };
    rg.oninput = () => { touched = true; paint(); $('.saved', main).textContent = 'Not sent yet'; $('.saved', main).className = 'saved'; };
    $('.send', main).onclick = () => { P.link.send({ t: 'act', a: 'vote', slideId: sl.id, value: +rg.value }); touched = false; };
    paint();
    return (v) => {
      const mv = v.mine ? v.mine.vote : undefined;
      if (mv != null && !touched) { rg.value = mv; paint(); }
      const sv = $('.saved', main);
      if (mv != null && !touched) { sv.textContent = '✓ Sent: ' + mv; sv.className = 'saved ok'; }
      $('.wallwrap', main).hidden = !v.agg;
      if (v.agg) region($('.pres', main), JSON.stringify([v.agg, mv]), scaleResultHTML(sl, v.agg, mv));
    };
  },

  rank(main, sl) {
    let order = sl.items.map((_, i) => i);
    main.innerHTML = `${questionHead(sl)}
      <ul class="rank-p"></ul>
      <div class="arow"><span class="saved"></span><button class="primary send">Send our order ➤</button></div>
      <div class="wallwrap" hidden><h3 class="sec">The class order</h3><div class="panel-w pres"></div></div>`;
    const ul = $('.rank-p', main);
    let dirty = false;
    const mark = () => { dirty = true; const sv = $('.saved', main); sv.textContent = 'Not sent yet'; sv.className = 'saved'; };
    const draw = () => {
      ul.innerHTML = order.map((i, k) => `<li data-i="${i}" style="--c:${PALETTE[k % PALETTE.length]}"><span class="rk-handle" title="Drag">⠿</span><span class="rk-pos">${k + 1}</span><span class="rk-t">${esc(sl.items[i])}</span><button class="rk-b up" ${k === 0 ? 'disabled' : ''}>▲</button><button class="rk-b dn" ${k === order.length - 1 ? 'disabled' : ''}>▼</button></li>`).join('');
      $$('li', ul).forEach((li, k) => {
        $('.up', li).onclick = () => { [order[k - 1], order[k]] = [order[k], order[k - 1]]; mark(); draw(); };
        $('.dn', li).onclick = () => { [order[k + 1], order[k]] = [order[k], order[k + 1]]; mark(); draw(); };
      });
    };
    let drag = null;
    ul.addEventListener('pointerdown', (e) => {
      const h = e.target.closest('.rk-handle');
      if (!h) return;
      const li = h.closest('li');
      e.preventDefault();
      try { li.setPointerCapture(e.pointerId); } catch {}
      drag = { li };
      li.classList.add('dragging');
    });
    ul.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const others = [...ul.children].filter((x) => x !== drag.li);
      let before = null;
      for (const it of others) { const r = it.getBoundingClientRect(); if (e.clientY < r.top + r.height / 2) { before = it; break; } }
      if (before !== drag.li.nextSibling) ul.insertBefore(drag.li, before);
    });
    const end = () => {
      if (!drag) return;
      drag.li.classList.remove('dragging');
      drag = null;
      const next = [...ul.children].map((li) => +li.dataset.i);
      if (next.join() !== order.join()) { order = next; mark(); }
      draw();
    };
    ul.addEventListener('pointerup', end);
    ul.addEventListener('pointercancel', end);
    $('.send', main).onclick = () => { P.link.send({ t: 'act', a: 'vote', slideId: sl.id, order }); dirty = false; };
    draw();
    return (v) => {
      const mv = v.mine ? v.mine.vote : undefined;
      if (Array.isArray(mv) && !dirty && !drag && mv.join() !== order.join()) { order = mv.slice(); draw(); }
      if (Array.isArray(mv) && !dirty) { const sv = $('.saved', main); sv.textContent = '✓ Sent'; sv.className = 'saved ok'; }
      $('.wallwrap', main).hidden = !v.agg;
      if (v.agg) region($('.pres', main), JSON.stringify(v.agg), rankResultHTML(sl, v.agg));
    };
  },

  sort(main, sl) {
    let groups = sl.items.map(() => -1);
    let sel = null;
    main.innerHTML = `${questionHead(sl)}
      <div class="sort-tray"><div class="st-l">Cards to sort</div><div class="st-items"></div></div>
      <div class="sort-groups">${sl.groups.map((g, gi) => `<div class="sgz" data-g="${gi}" style="--c:${PALETTE[gi % PALETTE.length]}"><h4>${esc(g)}</h4><div class="sgz-items"></div></div>`).join('')}</div>
      <div class="arow"><span class="saved"></span></div>
      <div class="wallwrap" hidden><h3 class="sec">The class</h3><div class="panel-w pres"></div></div>`;
    let lastLocal = 0;
    const send = () => { lastLocal = Date.now(); P.link.send({ t: 'act', a: 'vote', slideId: sl.id, groups }); };
    const chip = (i) => `<button class="schip ${sel === i ? 'sel' : ''}" data-i="${i}">${esc(sl.items[i])}</button>`;
    const draw = () => {
      $('.st-items', main).innerHTML = sl.items.map((_, i) => (groups[i] === -1 ? chip(i) : '')).join('') || '<span class="st-done">✅ All sorted! Tap a card to move it.</span>';
      $$('.sgz', main).forEach((z) => { const g = +z.dataset.g; $('.sgz-items', z).innerHTML = sl.items.map((_, i) => (groups[i] === g ? chip(i) : '')).join(''); z.classList.toggle('ready', sel != null); });
      $('.sort-tray', main).classList.toggle('ready', sel != null && groups[sel] !== -1);
      const sv0 = $('.saved', main);
      if (sv0 && sv0.classList.contains('ok')) sv0.textContent = `✓ Saved · ${groups.filter((g) => g >= 0).length} of ${sl.items.length} sorted`;
      $$('.schip', main).forEach((b) => (b.onclick = (e) => {
        e.stopPropagation();
        const i = +b.dataset.i;
        const zone = b.closest('.sgz');
        if (sel != null && sel !== i && zone) { groups[sel] = +zone.dataset.g; sel = null; draw(); send(); return; }
        if (sel != null && sel !== i && b.closest('.sort-tray') && groups[sel] !== -1) { groups[sel] = -1; sel = null; draw(); send(); return; }
        sel = sel === i ? null : i; draw();
      }));
    };
    $$('.sgz', main).forEach((z) => (z.onclick = () => { if (sel == null) return; groups[sel] = +z.dataset.g; sel = null; draw(); send(); }));
    $('.sort-tray', main).onclick = () => { if (sel == null || groups[sel] === -1) return; groups[sel] = -1; sel = null; draw(); send(); };
    draw();
    return (v) => {
      const mv = v.mine ? v.mine.vote : undefined;
      if (Array.isArray(mv) && sel == null && Date.now() - lastLocal > 1500 && mv.join() !== groups.join()) { groups = mv.slice(); draw(); }
      const placed = groups.filter((g) => g >= 0).length;
      const sv = $('.saved', main);
      sv.textContent = Array.isArray(mv) ? `✓ Saved · ${placed} of ${sl.items.length} sorted` : 'Tap a card, then tap the group it belongs in.';
      sv.className = 'saved ' + (Array.isArray(mv) ? 'ok' : '');
      $('.wallwrap', main).hidden = !v.agg;
      if (v.agg) region($('.pres', main), JSON.stringify(v.agg), sortResultHTML(sl, v.agg));
    };
  },

  tap(main, sl) {
    if (sl.find) return mountTapFind(main, sl);
    main.innerHTML = `${questionHead(sl)}<div class="tapwrap"><img src="${esc(sl.src)}" alt="${esc(sl.title)}" draggable="false"><div class="tdots"></div></div><p class="look-note tap-note">👆 Tap the picture</p>`;
    const wrap = $('.tapwrap', main);
    const img = $('img', wrap);
    wrap.onclick = (e) => {
      const r = img.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      P.link.send({ t: 'act', a: 'vote', slideId: sl.id, x, y });
    };
    return (v) => {
      const mv = v.mine ? v.mine.vote : undefined;
      const pts = v.agg ? v.agg.map((p) => ({ ...p, av: p.mine ? v.me.av : '' })) : mv ? [{ ...mv, mine: true, av: v.me.av }] : [];
      region($('.tdots', main), JSON.stringify(pts), tapDotsHTML(pts));
      $('.tap-note', main).textContent = mv ? '✓ Got it! Tap somewhere else to move your dot.' : '👆 Tap the picture';
    };
  },

  quiz(main, sl) {
    main.innerHTML = `${questionHead(sl)}<div class="opts">${sl.options.map((o, i) => `<button class="opt" data-i="${i}"><span class="fill"></span><span class="ol">${String.fromCharCode(65 + i)}</span><span class="ot">${esc(o)}</span><span class="oc"></span></button>`).join('')}</div><div class="quiz-msg"></div>`;
    $$('.opt', main).forEach((b) => (b.onclick = () => { if (!P.view.quizReveal) P.link.send({ t: 'act', a: 'vote', slideId: sl.id, opt: +b.dataset.i }); }));
    return (v) => {
      const mine = v.mine ? v.mine.vote : undefined;
      const rev = v.quizReveal;
      const ans = v.cur.answer;
      const total = v.counts ? v.counts.reduce((a, b) => a + b, 0) : 0;
      $$('.opt', main).forEach((b, i) => {
        b.classList.toggle('on', mine === i);
        b.classList.toggle('right', rev && i === ans);
        b.classList.toggle('wrong', rev && mine === i && i !== ans);
        b.disabled = !!rev;
        $('.fill', b).style.width = rev && v.counts ? (total ? (v.counts[i] / total) * 100 : 0) + '%' : '0';
        $('.oc', b).textContent = rev && v.counts ? v.counts[i] : mine === i ? '✓' : '';
      });
      const msg = $('.quiz-msg', main);
      const html = !rev
        ? `<p class="empty-note center">${mine == null ? 'Choose your answer.' : v.room ? '👍 Now press ✓ Check my answer.' : 'Answer locked in. You can change it until your teacher shows the answer.'}</p>`
        : `<div class="qres ${mine === ans ? 'good' : 'bad'}"><b>${mine === ans ? '🎉 Correct!' : mine == null ? 'The answer is ' + String.fromCharCode(65 + ans) : '❌ Not this time'}</b>${v.cur.explain ? `<p>${esc(v.cur.explain)}</p>` : ''}</div>`;
      region(msg, html, html);
    };
  },

  draw(main, sl) {
    const COLS = ['#1D2846', '#E63946', '#1E6FD9', '#1FA055', '#F6A800', '#8A5CF6', '#F2569B', '#8B5A2B'];
    main.innerHTML = `${questionHead(sl)}
      <div class="draw-p">
        <div class="draw-tools">
          ${COLS.map((c, i) => `<button class="dcol ${i === 0 ? 'on' : ''}" data-c="${c}" style="--c:${c}" title="Colour"></button>`).join('')}
          <span class="dsep"></span>
          ${[4, 10, 22].map((w, i) => `<button class="dsize ${i === 1 ? 'on' : ''}" data-w="${w}" title="Pen size"><i style="width:${w / 1.4 + 4}px;height:${w / 1.4 + 4}px"></i></button>`).join('')}
          <span class="dsep"></span>
          <button class="dtool" data-t="text" title="Add words: tap where you want them">🔤</button>
          <button class="dtool" data-t="eraser" title="Rubber">🧽</button>
          <button class="dtool" data-t="undo" title="Undo">↩️</button>
          <button class="dtool" data-t="clear" title="Clear">🗑️</button>
        </div>
        <div class="dwrap"><canvas class="dcanvas" width="1000" height="700"></canvas></div>
        <p class="dtip" hidden>🔤 Tap the picture where you want your words to go.</p>
        <div class="arow"><span class="saved"></span><button class="primary send">Send our drawing ➤</button></div>
      </div>`;
    const cv = $('canvas', main);
    const ctx = cv.getContext('2d');
    const fill = () => { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); };
    fill();
    let col = COLS[0], w = 10, eraser = false, textMode = false, drawing = null, dirty = false, loadedOwn = false;
    const dwrap = $('.dwrap', main);
    const setText = (on) => { textMode = on; $('.dtool[data-t=text]', main).classList.toggle('on', on); $('.dtip', main).hidden = !on; cv.classList.toggle('texting', on); };
    const placeText = (p) => {
      const old = $('.dtext', dwrap); if (old) old.remove();
      const r = cv.getBoundingClientRect();
      const k = r.width / cv.width;
      const fs = { 4: 30, 10: 46, 22: 76 }[w] || 46;
      const inp = document.createElement('input');
      inp.className = 'dtext'; inp.maxLength = 60; inp.placeholder = 'Type, then press Enter';
      inp.style.left = p.x * k + 'px'; inp.style.top = (p.y * k - (fs * k) / 2) + 'px';
      inp.style.fontSize = Math.max(14, fs * k) + 'px'; inp.style.color = col;
      dwrap.appendChild(inp);
      inp.focus();
      setTimeout(() => { if (document.activeElement !== inp && inp.isConnected) inp.focus(); }, 0);
      let done = false;
      const commit = () => {
        if (done) return; done = true;
        const t = inp.value.trim();
        inp.remove();
        if (!t) return;
        snap();
        ctx.font = `800 ${fs}px Nunito, 'Segoe UI', sans-serif`;
        ctx.fillStyle = col; ctx.textBaseline = 'middle';
        const maxX = cv.width - 10;
        let x = Math.min(p.x, Math.max(10, maxX - ctx.measureText(t).width));
        ctx.fillText(t, x, p.y);
        mark();
      };
      inp.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } if (e.key === 'Escape') { done = true; inp.remove(); } };
      inp.onblur = commit;
    };
    const hist = [];
    const snap = () => { try { hist.push(ctx.getImageData(0, 0, cv.width, cv.height)); if (hist.length > 20) hist.shift(); } catch {} };
    const mark = () => { dirty = true; const sv = $('.saved', main); sv.textContent = 'Not sent yet'; sv.className = 'saved'; };
    const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * cv.width, y: ((e.clientY - r.top) / r.height) * cv.height }; };
    cv.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (textMode) { placeText(pos(e)); return; }
      try { cv.setPointerCapture(e.pointerId); } catch {}
      snap();
      const p = pos(e);
      drawing = p;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.strokeStyle = eraser ? '#fff' : col;
      ctx.lineWidth = (eraser ? w * 2.2 : w) * (e.pressure && e.pointerType === 'pen' ? 0.5 + e.pressure : 1);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + 0.1, p.y + 0.1); ctx.stroke();
      mark();
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drawing) return;
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const ev of evs) {
        const p = pos(ev);
        if (ev.pointerType === 'pen' && ev.pressure) ctx.lineWidth = (eraser ? w * 2.2 : w) * (0.5 + ev.pressure);
        ctx.beginPath(); ctx.moveTo(drawing.x, drawing.y); ctx.lineTo(p.x, p.y); ctx.stroke();
        drawing = p;
      }
    });
    const up = () => { drawing = null; };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);
    $$('.dcol', main).forEach((b) => (b.onclick = () => { col = b.dataset.c; eraser = false; $$('.dcol,.dtool[data-t=eraser]', main).forEach((x) => x.classList.toggle('on', x === b)); const ti = $('.dtext', dwrap); if (ti) ti.style.color = col; }));
    $$('.dsize', main).forEach((b) => (b.onclick = () => { w = +b.dataset.w; $$('.dsize', main).forEach((x) => x.classList.toggle('on', x === b)); }));
    $$('.dtool', main).forEach((b) => (b.onclick = () => {
      const t = b.dataset.t;
      if (t === 'text') { setText(!textMode); if (textMode && eraser) { eraser = false; $('.dtool[data-t=eraser]', main).classList.remove('on'); } return; }
      if (t === 'eraser') { setText(false); eraser = !eraser; b.classList.toggle('on', eraser); $$('.dcol', main).forEach((x) => x.classList.toggle('on', !eraser && x.dataset.c === col)); }
      if (t === 'undo' && hist.length) { ctx.putImageData(hist.pop(), 0, 0); mark(); }
      if (t === 'clear') { snap(); fill(); mark(); }
    }));
    $('.send', main).onclick = () => {
      let data = cv.toDataURL('image/jpeg', 0.72);
      if (data.length > 420000) data = cv.toDataURL('image/jpeg', 0.5);
      P.link.send({ t: 'act', a: 'draw', slideId: sl.id, data });
      dirty = false;
      toast('Drawing sent 🎨', 'good');
    };
    return (v) => {
      const id = v.mine && v.mine.drawing;
      if (id && !loadedOwn && !dirty && BLOBS.get(id)) {
        loadedOwn = true;
        const im = new Image();
        im.onload = () => { if (!dirty) ctx.drawImage(im, 0, 0, cv.width, cv.height); };
        im.src = BLOBS.get(id);
      }
      if (id && !dirty) { const sv = $('.saved', main); sv.textContent = '✓ Sent. You can keep drawing and send again.'; sv.className = 'saved ok'; }
    };
  },
});

/* ============================== teacher: new activities ============================== */
const votesOf = (s, sl) => Object.entries(s.polls[sl.id] || {});
const metaPill = (st, html) => { const m = $('.st-meta', st); if (m && m.innerHTML !== html) m.innerHTML = html; };

Object.assign(TEACHER_MOUNT, {
  cloud(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="panel-w tcloud"></div><div class="hidden-words"></div>`;
    return (s) => {
      const items = s.responses[sl.id] || [];
      const vis = items.filter((r) => !r.hidden);
      metaPill(st, `<span class="pillc">☁️ ${vis.length} words</span><span class="pillc">🧑‍🤝‍🧑 ${new Set(items.map((r) => r.pairId)).size} pairs</span>`);
      region($('.tcloud', st), JSON.stringify(vis.map((r) => r.text)), cloudHTML(vis.map((r) => r.text), { big: true, teacher: true }));
      $$('.tcloud .cw', st).forEach((w) => (w.onclick = () => act('hideWord', { slideId: sl.id, word: w.dataset.w })));
      const hidden = [...new Set(items.filter((r) => r.hidden).map((r) => r.text.toLowerCase()))];
      region($('.hidden-words', st), JSON.stringify(hidden), hidden.length ? `Hidden: ${hidden.map((w) => `<button data-w="${esc(w)}">${esc(w)} ↺</button>`).join('')}` : '');
      $$('.hidden-words button', st).forEach((b) => (b.onclick = () => act('hideWord', { slideId: sl.id, word: b.dataset.w, show: true })));
    };
  },
  scale(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="panel-w tscale"></div>`;
    return (s) => {
      const vals = votesOf(s, sl).map(([, v]) => v);
      metaPill(st, `<span class="pillc">🎚️ ${vals.length} of ${Object.keys(s.pairs).length} pairs</span>`);
      region($('.tscale', st), JSON.stringify(vals), scaleResultHTML(sl, vals));
    };
  },
  rank(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="panel-w trank"></div>`;
    return (s) => {
      const vals = votesOf(s, sl).map(([, v]) => v);
      metaPill(st, `<span class="pillc">🔢 ${vals.length} of ${Object.keys(s.pairs).length} pairs</span>`);
      region($('.trank', st), JSON.stringify(vals), rankResultHTML(sl, vals));
    };
  },
  sort(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="panel-w tsort"></div>`;
    return (s) => {
      const vals = votesOf(s, sl).map(([, v]) => v);
      metaPill(st, `<span class="pillc">🗂️ ${vals.length} of ${Object.keys(s.pairs).length} pairs</span>`);
      region($('.tsort', st), JSON.stringify(vals), sortResultHTML(sl, vals));
    };
  },
  tap(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="tapwrap big"><img src="${esc(sl.src)}" alt=""><div class="tdots"></div></div>`;
    return (s) => {
      const vals = votesOf(s, sl);
      metaPill(st, `<span class="pillc">👆 ${vals.length} of ${Object.keys(s.pairs).length} pairs</span>`);
      const pts = vals.map(([pid, v]) => ({ ...v, av: s.hideNames ? '' : (s.pairs[pid] || {}).av, c: PALETTE[[...pid].reduce((a, c) => a + c.charCodeAt(0), 0) % PALETTE.length] }));
      region($('.tdots', st), JSON.stringify(pts), tapDotsHTML(pts));
    };
  },
  quiz(st, sl) {
    st.innerHTML = `${stageHead(sl)}
      <div class="panel-w tquiz"><div class="bars"></div>
        <div class="tq-row"><button class="primary huge revealbtn"></button></div>
        <div class="tq-explain"></div></div>
      <div class="panel-w leader" hidden></div>`;
    $('.revealbtn', st).onclick = () => act('quizReveal', { on: !(T.s.quizReveal && T.s.quizReveal[sl.id]) });
    return (s) => {
      const rev = !!(s.quizReveal && s.quizReveal[sl.id]);
      const votes = votesOf(s, sl).map(([, v]) => v);
      const counts = sl.options.map((_, i) => votes.filter((v) => v === i).length);
      const max = Math.max(1, ...counts);
      metaPill(st, `<span class="pillc">❓ ${votes.length} of ${Object.keys(s.pairs).length} pairs answered</span>`);
      region($('.tquiz .bars', st), JSON.stringify([counts, rev]), sl.options.map((o, i) => `<div class="bar ${rev && i === sl.answer ? 'right' : ''} ${rev && i !== sl.answer ? 'faded' : ''}" style="--c:var(--c${i % 8})"><div class="bl">${String.fromCharCode(65 + i)}. ${esc(o)}${rev && i === sl.answer ? ' ✅' : ''}</div><div class="bt"><div class="bf" style="width:${rev ? (counts[i] / max) * 100 : 0}%"></div><span class="bn">${rev ? counts[i] : ''}</span></div></div>`).join(''));
      $('.revealbtn', st).textContent = rev ? '🙈 Hide the answer' : '✨ Show the answer';
      region($('.tq-explain', st), String(rev), rev && sl.explain ? `<p>💡 ${esc(sl.explain)}</p>` : '');
      const lb = $('.leader', st);
      lb.hidden = !rev;
      if (rev) {
        const score = {};
        for (const x of s.slides) if (x.type === 'quiz' && s.quizReveal[x.id]) for (const [pid, v] of Object.entries(s.polls[x.id] || {})) if (v === x.answer) score[pid] = (score[pid] || 0) + 1;
        const top = Object.entries(score).filter(([pid]) => s.pairs[pid]).sort((a, b) => b[1] - a[1]).slice(0, 5);
        region(lb, JSON.stringify([top, s.hideNames]), `<h3>🏆 Quiz scores so far</h3>${top.length ? `<ol class="lb-list">${top.map(([pid, n]) => `<li>${avHTML(s.pairs[pid].av)}<span>${s.hideNames ? '' : esc(s.pairs[pid].name)}</span><b>⭐ ${n}</b></li>`).join('')}</ol>` : '<p class="muted">No correct answers yet.</p>'}`);
      }
    };
  },
  draw(st, sl) {
    st.innerHTML = `${stageHead(sl)}<div class="gallery"></div>`;
    return (s) => {
      const map = (s.drawings && s.drawings[sl.id]) || {};
      const list = Object.entries(map).filter(([pid]) => s.pairs[pid]).sort((a, b) => a[1].at - b[1].at);
      metaPill(st, `<span class="pillc">🎨 ${list.length} of ${Object.keys(s.pairs).length} drawings</span>`);
      region($('.gallery', st), JSON.stringify([list, s.hideNames, T.blobTick]), list.length ? list.map(([pid, d]) => {
        const p = s.pairs[pid];
        const src = BLOBS.get(d.id);
        return `<div class="gcardd ${d.hidden ? 'hidden-card' : ''}" data-pid="${pid}">${src ? `<img src="${src}" alt="">` : '<div class="spinner"></div>'}<footer>${s.hideNames ? '' : `${p.av} ${esc(p.name)}`}</footer><button class="hidebtn" data-hide="${pid}" title="Hide or show">🙈</button></div>`;
      }).join('') : `<div class="wall-empty">Drawings appear here when pairs press Send…</div>`);
      $$('.gallery .gcardd', st).forEach((c) => (c.onpointerdown = (e) => { if (e.target.dataset.hide) return act('hideDrawing', { slideId: sl.id, pairId: e.target.dataset.hide }); openSpotlight(c.dataset.pid); }));
    };
  },
});

/* ============================== case files ============================== */
const SEV_COL = ['#1FA055', '#8BC34A', '#F6A800', '#FF7A1A', '#E63946'];
const caseOf = (sl, id) => sl.cases.find((c) => c.id === id) || { name: '?', e: '📁', text: '' };
function sevHTML(avg, n) {
  if (avg == null) return `<div class="sevm empty">No ratings yet</div>`;
  const pct = ((avg - 1) / 4) * 100;
  return `<div class="sevm"><div class="sev-track"><i style="left:${pct}%"></i></div><b style="color:${SEV_COL[Math.min(4, Math.round(avg) - 1)]}">${avg.toFixed(1)}</b><small>${n} rating${n === 1 ? '' : 's'}</small></div>`;
}
function caseWorkHTML(sl, w) {
  if (!w) return `<div class="empty-work">No case chosen yet.</div>`;
  const c = caseOf(sl, w.c);
  return `<div class="cw-show">
    <div class="case-card big"><span class="cc-e">${c.e}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.text)}</p></div></div>
    <div class="cw-sev">${w.sev ? `<span class="sevpill" style="--c:${SEV_COL[w.sev - 1]}">${w.sev} · ${esc(sl.scaleLabels[w.sev - 1])}</span>` : '<span class="muted">Not rated yet</span>'}</div>
    <div class="dd-cols"><div class="dd do"><h4>✅ DO</h4>${w.dos.map((x) => `<p>${esc(x.t)}</p>`).join('') || '<p class="muted">—</p>'}</div><div class="dd dont"><h4>⛔ DON'T</h4>${w.donts.map((x) => `<p>${esc(x.t)}</p>`).join('') || '<p class="muted">—</p>'}</div></div>
  </div>`;
}
function caseBoardHTML(sl, board, teacher) {
  return `<div class="case-board">${board.map((b) => {
    const c = caseOf(sl, b.id);
    const item = (x, kind) => `<li class="${x.hidden ? 'hidden-card' : ''}">${esc(x.t)}${x.name ? `<small>${x.av || ''} ${esc(x.name)}</small>` : ''}${teacher ? `<button class="hidebtn sm" data-pid="${x.pid}" data-id="${x.id}" data-kind="${kind}" title="Hide or show">🙈</button>` : ''}</li>`;
    return `<div class="cb-col">
      <div class="cb-head"><span class="cc-e">${c.e}</span><div><h3>${esc(c.name)}</h3><small>${b.n} pair${b.n === 1 ? '' : 's'}${b.avs ? ' ' + b.avs : ''}</small></div></div>
      ${sevHTML(b.avg, b.nr != null ? b.nr : b.n)}
      <div class="cb-dd do"><h4>✅ DO</h4><ul>${b.dos.map((x) => item(x, 'do')).join('') || '<li class="none">—</li>'}</ul></div>
      <div class="cb-dd dont"><h4>⛔ DON'T</h4><ul>${b.donts.map((x) => item(x, 'dont')).join('') || '<li class="none">—</li>'}</ul></div>
    </div>`;
  }).join('')}</div>`;
}

PUPIL_MOUNT.cases = function (main, sl) {
  main.innerHTML = `${questionHead(sl)}<div class="cases-p"></div><div class="wallwrap" hidden><h3 class="sec">The class case board</h3><div class="pboard"></div></div>`;
  const box = $('.cases-p', main);
  let curCase = undefined;
  const send = (o) => P.link.send({ t: 'act', ...o });
  return (v) => {
    const w = v.mine && v.mine.casework;
    const key = w ? w.c : null;
    if (key !== curCase) {
      curCase = key;
      if (!w) {
        box.innerHTML = `<h3 class="sec">Choose your case file</h3><div class="case-pick">${sl.cases.map((c) => `<button class="case-card" data-id="${c.id}"><span class="cc-e">${c.e}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.text)}</p></div></button>`).join('')}</div>`;
        $$('.case-pick .case-card', box).forEach((b) => (b.onclick = () => send({ a: 'casePick', id: b.dataset.id })));
      } else {
        const c = caseOf(sl, w.c);
        box.innerHTML = `
          <div class="case-card big"><span class="cc-e">${c.e}</span><div><h3>${esc(c.name)}</h3><p>${esc(c.text)}</p></div><button class="linkbtn dark changecase">Change case</button></div>
          <div class="case-talk"><span class="lbl">Talk about</span><ol>${sl.prompts.map((q) => `<li>${esc(q)}</li>`).join('')}</ol></div>
          <div class="step-card">
            <div class="step"><span class="n">1</span>How serious is it?</div>
            <div class="sev-btns">${sl.scaleLabels.map((l, i) => `<button data-v="${i + 1}" style="--c:${SEV_COL[i]}"><b>${i + 1}</b><span>${esc(l)}</span></button>`).join('')}</div>
            <div class="step"><span class="n">2</span>What should people DO, and NOT do?</div>
            <div class="dd-cols">
              ${['do', 'dont'].map((k) => `<div class="dd ${k}"><h4>${k === 'do' ? '✅ DO' : '⛔ DON’T'}</h4><div class="dd-list"></div><form class="dd-in" data-k="${k}" autocomplete="off"><input class="tin" maxlength="120" placeholder="${k === 'do' ? 'e.g. Listen and help them report it' : 'e.g. Reply with something mean'}"><button class="primary" type="submit">Add</button></form></div>`).join('')}
            </div>
          </div>`;
        $('.changecase', box).onclick = () => send({ a: 'caseUnpick' });
        $$('.sev-btns button', box).forEach((b) => (b.onclick = () => send({ a: 'caseSev', v: +b.dataset.v })));
        $$('.dd-in', box).forEach((f) => (f.onsubmit = (e) => {
          e.preventDefault();
          const inp = $('input', f);
          const t = inp.value.trim();
          if (!t) return;
          send({ a: 'caseAdd', kind: f.dataset.k, text: t });
          inp.value = '';
        }));
      }
    }
    if (w) {
      $$('.sev-btns button', box).forEach((b) => b.classList.toggle('on', +b.dataset.v === w.sev));
      const cc = $('.changecase', box); if (cc) cc.hidden = !!(w.dos.length || w.donts.length);
      for (const k of ['do', 'dont']) {
        const list = k === 'do' ? w.dos : w.donts;
        const el = $(`.dd.${k} .dd-list`, box);
        region(el, JSON.stringify(list), list.map((x) => `<p class="dd-item">${esc(x.t)}<button class="x" data-id="${x.id}">✕</button></p>`).join(''));
        $$('.x', el).forEach((b) => (b.onclick = () => send({ a: 'caseDel', kind: k, id: b.dataset.id })));
        const inp = $(`.dd-in[data-k=${k}] input`, box);
        if (inp) inp.disabled = list.length >= 5;
      }
    }
    $('.wallwrap', main).hidden = !v.caseBoard;
    if (v.caseBoard) region($('.pboard', main), JSON.stringify(v.caseBoard), caseBoardHTML(sl, v.caseBoard.filter((b) => b.n), false));
  };
};

TEACHER_MOUNT.cases = function (st, sl) {
  st.innerHTML = `${stageHead(sl)}<div class="case-ctrl"><button class="tbtn assign">🎲 Share out cases to pairs who haven’t chosen</button><span class="case-ctrl-n"></span></div><div class="tboard"></div>`;
  $('.assign', st).onclick = () => act('caseAssign');
  return (s) => {
    const ws = Object.entries(s.cases || {}).filter(([k, w]) => w.slide === sl.id && s.pairs[k]);
    const total = Object.keys(s.pairs).length;
    metaPill(st, `<span class="pillc">📁 ${ws.length} of ${total} pairs have a case</span><span class="pillc">✍️ ${ws.filter(([, w]) => w.dos.length || w.donts.length).length} writing</span>`);
    $('.assign', st).hidden = ws.length >= total || !total;
    const board = sl.cases.map((c) => {
      const mine = ws.filter(([, w]) => w.c === c.id);
      const sevs = mine.map(([, w]) => w.sev).filter((x) => x);
      const nm = (k) => (s.hideNames ? {} : { name: s.pairs[k].name, av: s.pairs[k].av });
      return {
        id: c.id, n: mine.length, nr: sevs.length,
        avg: sevs.length ? sevs.reduce((a, b) => a + b, 0) / sevs.length : null,
        avs: s.hideNames ? '' : mine.map(([k]) => s.pairs[k].av).join(''),
        dos: mine.flatMap(([k, w]) => w.dos.map((x) => ({ ...x, pid: k, ...nm(k) }))),
        donts: mine.flatMap(([k, w]) => w.donts.map((x) => ({ ...x, pid: k, ...nm(k) }))),
      };
    });
    region($('.tboard', st), JSON.stringify(board), caseBoardHTML(sl, board, true));
    $$('.tboard .hidebtn', st).forEach((b) => (b.onclick = () => act('caseHide', { pairId: b.dataset.pid, id: b.dataset.id, kind: b.dataset.kind })));
  };
};

/* ============================== demo pairs (demo mode only) ============================== */
const BOT_NAMES = ['Ava & Theo', 'Mia & Jack', 'Ruby & Leo', 'Isla & Noah', 'Freya & Alfie', 'Poppy & Oscar', 'Ella & Finn', 'Lily & Max', 'Grace & Sam', 'Evie & Harry', 'Daisy & Archie', 'Rosie & Ted', 'Millie & Arlo', 'Zara & Kai', 'Maya & Reuben', 'Esme & Jude'];
const BOT_SAY = {
  s2: ['Playing Minecraft', 'Fortnite', 'Coding in Scratch', 'Typing a story', 'Watching a how-to video', 'FIFA', 'Maths games on the iPad', 'Reading on a Kindle'],
  s3: ['If you stop concentrating you lose the game', 'You have to listen to the instructions', 'You can’t really talk to people at the same time', 'You might miss something important', 'I can listen to music while I draw'],
  s5: ['Playing outside', 'Seeing their friends', 'Getting enough sleep', 'Their homework', 'Family time', 'Football practice', 'Reading books', 'Eating proper meals'],
  s10: { left: ['Listen to music', 'Eat a snack', 'Talk to my mum', 'Relax on the sofa'], right: ['Swimming', 'Sleeping', 'Riding my bike', 'Having a shower', 'Playing football'] },
  s12: ['Homework comes first', 'I check what time it is', 'I ask my parents', 'I think about what I need to do first', 'If it helps me learn'],
  any: ['I think so', 'Not sure', 'Sometimes', 'It depends on the day'],
};
const BOT_WHY = {
  yes: ['You can listen to music while you relax', 'It helps if it is research for homework', 'You can do both easily', 'It can help you calm down'],
  depends: ['Only if it is for a short time', 'If your parents say it is okay', 'It depends if you are being careful', 'Only if your friends want to as well'],
  no: ['You might get hurt', 'Your device could get wet', 'Your friends would feel ignored', 'You need to concentrate on both', 'It is rude at the dinner table', 'You would not get to sleep'],
};
const pickOne = (a) => a[Math.floor(Math.random() * a.length)];
function botDrawing() {
  const c = () => pickOne(['#E63946', '#1E6FD9', '#1FA055', '#F6A800', '#8A5CF6', '#F2569B']);
  const sx = 120 + Math.random() * 760;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 700'><rect width='1000' height='700' fill='#fff'/><circle cx='${sx}' cy='140' r='70' fill='#F6C23D'/><rect x='0' y='520' width='1000' height='180' fill='#9BD47A'/><rect x='${200 + Math.random() * 200}' y='330' width='170' height='190' fill='${c()}' stroke='#1D2846' stroke-width='8'/><path d='M${180 + Math.random() * 200} 330 l105 -110 l105 110z' fill='${c()}' stroke='#1D2846' stroke-width='8'/><rect x='${600 + Math.random() * 120}' y='400' width='190' height='120' rx='14' fill='#1D2846'/><rect x='${612 + Math.random() * 120}' y='412' width='166' height='90' rx='8' fill='${c()}'/><path d='M${100 + Math.random() * 100} 560 q60 -90 120 0' stroke='${c()}' stroke-width='14' fill='none' stroke-linecap='round'/></svg>`;
  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

function startBots(n) {
  const core = T.link && T.link.core;
  if (!core) return;
  const bots = [];
  for (let i = 0; i < n; i++) {
    const cid = 'bot' + i + rnd(4);
    const bot = { cid, pid: null };
    T.link.sinks.set(cid, (m) => { if (m.t === 'welcome') bot.pid = m.pairId; });
    core.connect(cid);
    core.message(cid, { t: 'hello', role: 'pupil', name: BOT_NAMES[i % BOT_NAMES.length], av: AVATARS[i % AVATARS.length] });
    bots.push(bot);
  }
  const timer = setInterval(() => {
    const s = core.state;
    if (!s || s.frozen || s.flash || s.ended) return;
    const sl = s.slides[s.slide];
    for (const b of bots) {
      if (!b.pid || !s.pairs[b.pid] || Math.random() > (sl.type === 'room' ? 0.45 : 0.16)) continue;
      const send = (o) => core.message(b.cid, { t: 'act', ...o });
      if (sl.type === 'room') { botRoom(core, s, sl, b, send); continue; }
      const mine = (s.responses[sl.id] || []).filter((r) => r.pairId === b.pid).length;
      if (sl.type === 'respond' && mine < 2) send({ a: 'respond', slideId: sl.id, text: pickOne(BOT_SAY[sl.id] || BOT_SAY.any) });
      if (sl.type === 'split' && mine < 3) { const side = Math.random() < 0.5 ? 'left' : 'right'; send({ a: 'respond', slideId: sl.id, side, text: pickOne(BOT_SAY.s10[side]) }); }
      if (sl.type === 'poll' && !(s.polls[sl.id] && s.polls[sl.id][b.pid] !== undefined)) send({ a: 'vote', slideId: sl.id, opt: Math.min(sl.options.length - 1, Math.floor(Math.random() ** 1.4 * sl.options.length)) });
      if (sl.type === 'deal') {
        const d = s.deals[b.pid];
        if (!d || !d.cur) { if (!d || d.board.length < 6) send({ a: 'deal' }); }
        else {
          const ids = d.cur.cards.map((c) => c.id);
          const risky = ids.some((x) => ['L2', 'L5', 'L8', 'L3'].includes(x));
          const v = risky ? (Math.random() < 0.75 ? 'no' : 'depends') : pickOne(['yes', 'yes', 'depends', 'no']);
          send({ a: 'decide', verdict: v, important: pickOne(['life', 'life', 'tech', 'same']), why: pickOne(BOT_WHY[v]) });
        }
      }
      if (Math.random() < 0.03) send({ a: 'light', v: pickOne(['green', 'green', 'green', 'amber', 'red']) });
      if (Math.random() < 0.004) send({ a: 'help', on: true });
      const hasVote = s.polls[sl.id] && s.polls[sl.id][b.pid] !== undefined;
      if (sl.type === 'cloud' && mine < 2) send({ a: 'respond', slideId: sl.id, text: pickOne(['annoyed', 'sad', 'grumpy', 'fine', 'cross', 'okay', 'frustrated', 'annoyed', 'sad', 'happy', 'bored']) });
      if (sl.type === 'scale' && !hasVote) send({ a: 'vote', slideId: sl.id, value: Math.round(sl.min + (sl.max - sl.min) * Math.min(1, Math.max(0, 0.65 + (Math.random() - 0.5) * 0.7))) });
      if (sl.type === 'rank' && !hasVote) { const o = sl.items.map((_, i) => i); for (let i = o.length - 1; i > 0; i--) { if (Math.random() < 0.45) { const j = Math.floor(Math.random() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } } send({ a: 'vote', slideId: sl.id, order: o }); }
      if (sl.type === 'sort' && !hasVote) send({ a: 'vote', slideId: sl.id, groups: sl.items.map((_, i) => (Math.random() < 0.7 ? [0, 1, 0, 1, 0, 1, 2][i % 7] : Math.floor(Math.random() * sl.groups.length))) });
      if (sl.type === 'tap' && !hasVote) { const spots = [[0.47, 0.43], [0.38, 0.68], [0.5, 0.82], [0.2, 0.62], [0.75, 0.3]]; const [x, y] = pickOne(spots); send({ a: 'vote', slideId: sl.id, x: x + (Math.random() - 0.5) * 0.06, y: y + (Math.random() - 0.5) * 0.06 }); }
      if (sl.type === 'quiz' && !hasVote && !(s.quizReveal && s.quizReveal[sl.id])) send({ a: 'vote', slideId: sl.id, opt: Math.random() < 0.7 ? sl.answer : Math.floor(Math.random() * sl.options.length) });
      if (sl.type === 'draw' && !(s.drawings[sl.id] && s.drawings[sl.id][b.pid])) send({ a: 'draw', slideId: sl.id, data: botDrawing() });
      if (sl.type === 'cases') {
        const w = s.cases && s.cases[b.pid];
        const DOS = ['Tell a trusted adult', 'Listen to your friend', 'Report it', 'Ask before posting photos', 'Keep your password secret', 'Send a kind private message', 'Block the person'];
        const DONTS = ['Reply with something mean', 'Join in', 'Share the photo', 'Give out your password', 'Snoop on their phone', 'Ignore your friend', 'Pass on their nickname'];
        if (!w || w.slide !== sl.id) send({ a: 'casePick', id: pickOne(sl.cases).id });
        else if (!w.sev) send({ a: 'caseSev', v: 2 + Math.floor(Math.random() * 4) });
        else if (w.dos.length < 2) send({ a: 'caseAdd', kind: 'do', text: pickOne(DOS) });
        else if (w.donts.length < 2) send({ a: 'caseAdd', kind: 'dont', text: pickOne(DONTS) });
      }
      if (sl.type === 'task') {
        const t = s.tasks[b.pid] || {};
        if (!t.pos) send({ a: 'task', side: 'pos', life: pickOne(['L1', 'L4', 'L10', 'L7']), tech: pickOne(['T1', 'T7', 'T6']), why: pickOne(BOT_WHY.yes) });
        else if (!t.neg) send({ a: 'task', side: 'neg', life: pickOne(['L2', 'L5', 'L8', 'L9', 'L6']), tech: pickOne(['T2', 'T3', 'T8', 'T5', 'T4']), why: pickOne(BOT_WHY.no) });
      }
    }
  }, 700);
  T.bots = { bots, timer };
}
function stopBots() {
  if (!T.bots) return;
  clearInterval(T.bots.timer);
  const core = T.link && T.link.core;
  for (const b of T.bots.bots) { if (core) { if (b.pid) core.message('host', { t: 'act', a: 'kick', pairId: b.pid }); core.disconnect(b.cid); } T.link.sinks.delete(b.cid); }
  T.bots = null;
}

/* ============================== escape rooms (pupil) ============================== */
const ROOM = { msgSeen: null };
const fmtMS = (ms) => { const t = Math.max(0, Math.round((ms || 0) / 1000)); return Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'); };
const lettersHTML = (r) => (r && r.letters && r.letters.length ? `<div class="pw-strip" title="${esc(r.group)} password"><span class="pw-l">${esc(r.group)}</span>${r.letters.map((l) => `<span class="pw-box ${l.got ? 'got' : ''} ${l.id === r.id ? 'here' : ''}">${l.got ? esc(l.got) : '?'}</span>`).join('')}</div>` : '');

function renderRoomChrome(v) {
  const bar = $('#proom'), nav = $('#pnav');
  if (!bar || !nav) return;
  const r = v.room;
  const playing = r && !['roomwait', 'roomwin', 'roomover', 'review'].includes(v.cur.type);
  document.body.classList.toggle('in-room', !!r);
  if (!r) { region(bar, '', ''); region(nav, '', ''); return; }
  const cur = r.steps[r.pos] || {};
  const hint = playing && cur.hint;
  region(bar, JSON.stringify([r, playing, v.cur.type]), `
    <div class="rb">
      <div class="rb-t">🔐 <b>${esc(r.title)}</b></div>
      ${playing && r.steps.length > 1 ? `<div class="rb-steps">${r.steps.map((st, i) => `<button class="rb-s ${i === r.pos ? 'on' : ''} ${st.done ? 'done' : ''}" data-i="${i}" ${i > r.reach ? 'disabled' : ''} title="${esc(st.title)}">${st.done ? '✓' : i > r.reach ? '🔒' : i + 1}</button>`).join('')}</div>` : '<span class="spacer"></span>'}
      ${lettersHTML(r)}
      ${playing ? `<button class="rb-hint" id="rhint" ${!cur.scored || cur.hint || !r.hintsLeft ? 'disabled' : ''} title="${cur.scored ? 'Costs 15 points' : 'Hints only work on questions The Glitch checks'}">❄️ Hint <span class="hn">${'❄'.repeat(r.hintsLeft)}${'·'.repeat(Math.max(0, 3 - r.hintsLeft))}</span></button>` : ''}
    </div>
    ${hint ? `<div class="rb-hintmsg">❄️ <b>Snowflake Hint:</b> ${esc(hint.text)}</div>` : ''}`);
  $$('.rb-s', bar).forEach((b) => (b.onclick = () => P.link.send({ t: 'act', a: 'rgo', i: +b.dataset.i })));
  const hb = $('#rhint', bar);
  if (hb) hb.onclick = () => confirmPupil('Use a Snowflake Hint on this question? It costs 15 points.', 'Use a hint ❄️', () => P.link.send({ t: 'act', a: 'hint' }));
  // struck quiz option from a hint
  if (hint && hint.remove != null) { const o = $$('#pmain .opt')[hint.remove]; if (o) { o.classList.add('struck'); o.disabled = true; } }
  // a question already checked and correct is locked
  const locked = playing && cur.done;
  document.body.classList.toggle('steplocked', !!locked);
  const pm = $('#pmain');
  let lb = $('.step-ok', pm);
  const okText = cur.scored ? '✅ Correct! This one is locked in.' : '✓ Answer sent. This one is locked in.';
  if (locked && !lb) pm.insertAdjacentHTML('afterbegin', `<div class="step-ok">${okText}</div>`);
  else if (locked && lb) lb.textContent = okText;
  else if (!locked && lb) lb.remove();
  // navigation
  const isLock = v.cur.type === 'lock';
  const last = r.pos >= r.steps.length - 1;
  const label = cur.done ? (last ? '' : 'Next ▶') : last ? (cur.scored ? '✓ Check & unlock 🔓' : '🔓 Unlock the room') : cur.scored ? '✓ Check my answer' : 'Next ▶';
  region(nav, JSON.stringify([playing, r.pos, r.steps.length, r.msg, isLock, cur.done, cur.answered, label]), playing ? `
    <div class="pn">
      ${r.steps.length > 1 ? `<button class="ghost" id="rback" ${r.pos === 0 ? 'disabled' : ''}>◀ Back</button>` : ''}
      <div class="pn-msg">${isLock && !r.msg ? '<span class="muted">Tap the tiles or type the code, then press Try the code.</span>' : roomMsgHTML(r, cur)}</div>
      ${isLock || !label ? '' : `<button class="primary ${last && !cur.done ? 'unlock' : ''} ${cur.scored && !cur.done ? 'check' : ''}" id="rnext" ${!cur.done && !cur.answered ? 'disabled title="Answer the question first"' : ''}>${label}</button>`}
    </div>` : '');
  const rb = $('#rback', nav); if (rb) rb.onclick = () => P.link.send({ t: 'act', a: 'rgo', i: r.pos - 1 });
  const rn = $('#rnext', nav); if (rn) rn.onclick = () => P.link.send({ t: 'act', a: cur.done ? 'rgo' : 'next', i: r.pos + 1 });
  if (r.msg && r.msg.id !== ROOM.msgSeen) {
    ROOM.msgSeen = r.msg.id;
    if (r.msg.kind === 'fail' || r.msg.kind === 'wrongcode' || r.msg.kind === 'wrongq' || r.msg.kind === 'wrongsort') { const pm = $('#pmain'); pm.classList.remove('shake'); void pm.offsetWidth; pm.classList.add('shake'); }
  }
  // arcade only while cracked and allowed
  if (ARC.open && !(v.cur.type === 'roomwin' && r.arcade && !v.frozen && !v.flash)) closeArcade();
}
function arcadeGuard(v) { if (ARC.open && !v.room && !(v.cur.type === 'arcade' && v.freePlay && !v.frozen && !v.flash)) closeArcade(); }

function roomMsgHTML(r, cur) {
  const m = r.msg;
  const left = r.steps.filter((x) => !x.done).length;
  const plain = cur && cur.done ? `<span class="ok">${cur.scored ? '✓ Already correct' : '✓ Answer sent'}</span>` : cur && !cur.answered ? `<span class="muted">Question ${r.pos + 1} of ${r.steps.length} · answer it${cur.type === 'scale' || cur.type === 'respond' || cur.type === 'cloud' ? ' and press Send' : ''} to carry on</span>` : `<span class="muted">Question ${r.pos + 1} of ${r.steps.length}${left > 1 ? ` · ${left} to go` : ' · last one!'}</span>`;
  if (!m) return plain;
  if (m.kind === 'correct') return `<span class="flashok">✅ Question ${r.pos} was correct! Now question ${r.pos + 1}.</span>${plain}`;
  if (m.kind === 'todo1') return '<span class="warn">Answer this question first.</span>';
  if (m.kind === 'needmore') return `<span class="warn">🔍 Keep looking: find ${m.n} more clue${m.n === 1 ? '' : 's'}.</span>`;
  if (m.kind === 'wrongq') return '<span class="bad">❌ Not quite! Have another think. <small>(−10 points)</small></span>';
  if (m.kind === 'wrongsort') return `<span class="bad">❌ ${m.ok} of ${m.of} cards are right, you need ${m.need}. Look again! <small>(−10 points)</small></span>`;
  if (m.kind === 'todo') return `<span class="warn">Answer every question first: ${m.n} left.</span>`;
  if (m.kind === 'fail') return `<span class="bad">🔒 The Glitch blocked you! Only ${m.ok} of ${m.of} checks passed. Find the mistake. <small>(−10 points)</small></span>`;
  if (m.kind === 'wrongcode') return `<span class="bad">❌ Wrong code! <small>(−10 points)</small></span>`;
  if (m.kind === 'nohint') return `<span class="warn">No Snowflake Hints left.</span>`;
  if (m.kind === 'already') return `<span class="ok">That one is already right, so your hint was not used.</span>`;
  return '';
}

function confirmPupil(text, btn, fn) { confirmBox(text, btn, fn); }

function mountTapFind(main, sl) {
  main.innerHTML = `${questionHead(sl)}
    <div class="tapwrap find"><img src="${esc(sl.src)}" alt="${esc(sl.title)}" draggable="false"><div class="tdots"></div><div class="tcool" hidden><div>🥶 The Glitch froze your taps!<b></b></div></div></div>
    <div class="find-row"><div class="find-count"></div><div class="find-miss"></div></div>
    <div class="found-list"></div>`;
  const wrap = $('.tapwrap', main);
  const img = $('img', wrap);
  let cool = 0;
  wrap.onclick = (e) => {
    if (Date.now() + CLOCK < cool) return;
    const r = img.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    if (x < 0 || x > 1 || y < 0 || y > 1) return;
    const rp = document.createElement('span'); rp.className = 'tripple'; rp.style.left = x * 100 + '%'; rp.style.top = y * 100 + '%';
    wrap.appendChild(rp); setTimeout(() => rp.remove(), 650);
    P.link.send({ t: 'act', a: 'vote', slideId: sl.id, x, y });
  };
  let ct = null;
  return (v) => {
    const mv = (v.mine && v.mine.vote) || { found: [], miss: 0, cool: 0 };
    region($('.tdots', main), JSON.stringify(mv.found), mv.found.map((t) => `<span class="tfound" style="left:${t.x * 100}%;top:${t.y * 100}%">✓</span>`).join(''));
    $('.find-count', main).innerHTML = `🔍 <b>${mv.found.length}</b> of ${sl.find} clues found <small>· you need ${sl.need}</small>`;
    $('.find-miss', main).textContent = mv.miss ? `❌ ${mv.miss} wrong tap${mv.miss === 1 ? '' : 's'}` : '';
    region($('.found-list', main), JSON.stringify(mv.found), mv.found.map((t) => `<span class="fchip">✓ ${esc(t.label)}</span>`).join(''));
    cool = mv.cool || 0;
    const tc = $('.tcool', main);
    clearInterval(ct);
    const tick = () => { const left = cool - (Date.now() + CLOCK); tc.hidden = left <= 0; if (left > 0) $('b', tc).textContent = ` ${Math.ceil(left / 1000)}`; else clearInterval(ct); };
    tick(); if (cool > Date.now() + CLOCK) ct = setInterval(tick, 250);
  };
}

Object.assign(PUPIL_MOUNT, {
  lock(main, sl) {
    main.innerHTML = `
      <div class="lockp">
        <div class="lk-icon">🔐</div>
        <h1>${esc(sl.title)}</h1>
        ${sl.riddle ? `<p class="lk-riddle">${esc(sl.riddle)}</p>` : ''}
        ${sl.tiles ? `<div class="lk-tiles">${[...sl.tiles].map((c, i) => `<button class="lk-tile" data-i="${i}">${esc(c)}</button>`).join('')}</div>` : ''}
        <form class="lk-form" autocomplete="off">
          <input class="lk-in" maxlength="${Math.max(4, (sl.tiles || '').length + 2)}" placeholder="Type the code" autocapitalize="characters" spellcheck="false" enterkeyhint="go">
          <button type="button" class="ghost lk-clr" title="Clear">⌫</button>
          <button class="primary huge" type="submit">🔓 Try the code</button>
        </form>
        <p class="muted small-note">Careful: every wrong code costs 10 points.</p>
      </div>`;
    const inp = $('.lk-in', main);
    const used = new Set();
    const sync = () => $$('.lk-tile', main).forEach((t) => t.classList.toggle('used', used.has(+t.dataset.i)));
    $$('.lk-tile', main).forEach((t) => (t.onclick = () => { const i = +t.dataset.i; if (used.has(i)) return; used.add(i); inp.value = (inp.value + t.textContent).toUpperCase(); sync(); }));
    $('.lk-clr', main).onclick = () => { inp.value = ''; used.clear(); sync(); };
    inp.oninput = () => { inp.value = inp.value.toUpperCase(); if (!inp.value) { used.clear(); sync(); } };
    $('form', main).onsubmit = (e) => { e.preventDefault(); const g = inp.value.trim(); if (!g) return; P.link.send({ t: 'act', a: 'unlock', guess: g }); };
    return null;
  },
  arcade(main, sl) {
    main.innerHTML = `<div class="roomscr freeplay"><div class="rs-kicker">🕹️ ${esc(sl.title || 'Elf Arcade free play')}</div>${sl.sub ? `<p class="rs-note">${esc(sl.sub)}</p>` : ''}<div class="arc-pick"></div></div>`;
    return (v) => {
      region($('.arc-pick', main), String(v.freePlay), v.freePlay ? `<div class="arc-tiles">${ARC_GAMES.map((g) => `<button class="arc-tile" data-g="${g.id}" style="--c:${g.c}"><span class="ae">${g.e}</span><b>${g.name}</b><small>${g.sub}</small></button>`).join('')}</div>` : `<p class="rs-note">The arcade is closed for now.</p>`);
      $$('.arc-tile', main).forEach((b) => (b.onclick = () => openArcade(b.dataset.g)));
    };
  },
  roomwait(main, sl) {
    main.innerHTML = `<div class="roomscr wait"><div class="rs-big">🔐</div><h1>${esc(sl.title)}</h1>${sl.sub ? `<p class="obj">${esc(sl.sub)}</p>` : ''}<p class="rs-note">Get ready! Your teacher will start the room. Then the clock starts ticking…</p><div class="rs-letters"></div></div>`;
    return (v) => region($('.rs-letters', main), JSON.stringify(v.room.letters), lettersHTML(v.room));
  },
  roomwin(main, sl) {
    main.innerHTML = `<div class="roomscr win"><div class="confetti">${Array.from({ length: 26 }, (_, i) => `<i style="--x:${Math.random() * 100}%;--d:${(Math.random() * 1.6).toFixed(2)}s;--c:${PALETTE[i % PALETTE.length]}"></i>`).join('')}</div><div class="rs-body"></div><div class="arc-pick"></div></div>`;
    return (v) => {
      const r = v.room;
      region($('.rs-body', main), JSON.stringify([r.letter, r.time, r.pts, r.letters]), `
        <div class="rs-kicker">🔓 Room cracked!</div>
        ${r.letter ? `<div class="bigletter"><span>${esc(r.letter)}</span></div><p class="rs-note">Your ${/\d/.test(r.letter) ? 'number' : 'letter'} is <b>${esc(r.letter)}</b>. Remember it!</p>` : `<h1 class="rs-unl">Unlocked!</h1>`}
        <div class="rs-stats"><span>⏱ ${fmtMS(r.time)}</span><span>⭐ +${r.pts} points</span></div>
        ${lettersHTML(r)}`);
      region($('.arc-pick', main), String(r.arcade), r.arcade ? `<h3>🕹️ Elf Arcade <small>while you wait for the others</small></h3><div class="arc-tiles">${ARC_GAMES.map((g) => `<button class="arc-tile" data-g="${g.id}" style="--c:${g.c}"><span class="ae">${g.e}</span><b>${g.name}</b><small>${g.sub}</small></button>`).join('')}</div>` : `<p class="rs-note">Sit tight. The other teams are still working.</p>`);
      $$('.arc-tile', main).forEach((b) => (b.onclick = () => openArcade(b.dataset.g)));
    };
  },
  roomover(main, sl) {
    main.innerHTML = `<div class="roomscr over"><div class="rs-big">⏰</div><h1>Time’s up!</h1><div class="rs-body"></div></div>`;
    return (v) => {
      const r = v.room;
      region($('.rs-body', main), JSON.stringify([r.letter, r.letters]), `${r.letter ? `<p class="rs-note">The Glitch kept you out this time, so no points. But you still get the ${/\d/.test(r.letter) ? 'number' : 'letter'}:</p><div class="bigletter grey"><span>${esc(r.letter)}</span></div>` : `<p class="rs-note">No points this time. Watch the board to see the answer.</p>`}${lettersHTML(r)}`);
    };
  },
  review(main, sl) {
    main.innerHTML = `
      <div class="reviewp panel-w">
        <div class="rv-n">📖 Answer ${sl.n} of ${sl.of}</div>
        <h1>${esc(sl.title)}</h1>
        ${sl.answer ? `<div class="rv-ans"><h3>✅ The answer</h3><ul>${sl.answer.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : `<div class="rv-ans open"><h3>💭 No single right answer</h3><p>Be ready to explain your thinking.</p></div>`}
        ${sl.explain ? `<p class="rv-ex">💡 ${esc(sl.explain)}</p>` : ''}
        ${sl.mineOk == null ? '' : `<div class="qres ${sl.mineOk ? 'good' : 'bad'}"><b>${sl.mineOk ? '🎉 You got this one right!' : '❌ Not this time. What would you change?'}</b></div>`}
      </div>`;
    return null;
  },
});

/* ============================== leaderboards ============================== */
function lbHTML(b, big) {
  if (!b) return '';
  const medal = ['🥇', '🥈', '🥉'];
  if (b.kind === 'room') {
    const podium = [1, 0, 2].map((k) => b.rows[k] ? `<div class="pod p${k + 1}"><div class="pod-av">${avHTML(b.rows[k].av, 'lg')}</div><b>${esc(b.rows[k].name)}</b><span>${medal[k]} ${fmtMS(b.rows[k].time)}</span><div class="pod-col">${k + 1}</div></div>` : `<div class="pod p${k + 1} empty"><div class="pod-col">${k + 1}</div></div>`).join('');
    const you = b.you ? (b.you.pos ? `You cracked it in <b>${fmtMS(b.you.time)}</b>: <b>${ordinal(b.you.pos)}</b> of ${b.you.of}.` : 'You didn’t crack this room in time. There’s still everything to play for!') : `${b.cracked} team${b.cracked === 1 ? '' : 's'} cracked it.`;
    return `<div class="lb-card ${big ? 'big' : ''}"><div class="lb-k">🏆 Fastest to crack</div><h2>${esc(b.title)}</h2>${b.rows.length ? `<div class="podium">${podium}</div>` : '<p class="muted">Nobody cracked this room this time.</p>'}${b.you || b.rows.length ? `<p class="lb-you">${you}</p>` : ''}</div>`;
  }
  const you = b.you ? (b.you.pos ? `You’re <b>${ordinal(b.you.pos)}</b> with <b>${b.you.pts}</b> points${b.you.gap ? ` · ${b.you.gap} behind 5th place` : ''}.` : `You have <b>${b.you.pts}</b> points so far.`) : '';
  return `<div class="lb-card ${big ? 'big' : ''}"><div class="lb-k">🏆 Leaderboard</div><h2>Top Digital Elves</h2>${b.rows.length ? `<ol class="lb-rows">${b.rows.map((x, k) => `<li class="${x.mine ? 'mine' : ''}"><span class="lb-pos">${medal[k] || k + 1}</span>${avHTML(x.av)}<span class="lb-n">${esc(x.name)}</span><b>⭐ ${x.pts}</b></li>`).join('')}</ol>` : '<p class="muted">No points yet.</p>'}${you ? `<p class="lb-you">${you}</p>` : ''}</div>`;
}
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/* ============================== free play (teacher) ============================== */
TEACHER_MOUNT.arcade = (st, sl) => {
  st.innerHTML = `${stageHead(sl)}<div class="troom"><div class="tr-ctl"></div><div class="tr-body"></div></div>`;
  return (s) => {
    metaPill(st, `<span class="pillc">🕹️ Every pair can play the Elf Arcade</span>`);
    region($('.tr-ctl', st), JSON.stringify([s.arcade, s.board]), `<button class="tbtn ${s.arcade !== false ? 'on' : ''}" data-a="arcade">🕹️ Arcade ${s.arcade !== false ? 'open' : 'closed'}</button>${s.boardView !== undefined ? `<button class="tbtn ${s.board === 'total' ? 'on' : ''}" data-a="total">🏆 Final leaderboard</button>` : ''}<span class="muted pillc">Use Freeze or Time to listen to stop everyone at once.</span>`);
    $$('.tr-ctl [data-a]', st).forEach((b) => (b.onclick = () => { if (b.dataset.a === 'arcade') act('arcade', { on: s.arcade === false }); else act('board', { kind: s.board === 'total' ? null : 'total' }); }));
    const body = $('.tr-body', st);
    if (s.board && s.boardView) region(body, 'b' + JSON.stringify(s.boardView), lbHTML(s.boardView, true));
    else region(body, 'g', `<div class="arc-tiles big">${ARC_GAMES.map((g) => `<div class="arc-tile" style="--c:${g.c}"><span class="ae">${g.e}</span><b>${g.name}</b><small>${g.sub}</small></div>`).join('')}</div>`);
  };
};

/* ============================== escape rooms (teacher) ============================== */
TEACHER_MOUNT.room = (st, sl) => {
  st.innerHTML = `${stageHead(sl)}<div class="troom"><div class="tr-ctl"></div><div class="tr-body"></div></div>`;
  return (s) => {
    const R = (s.rooms || {})[sl.id];
    const prog = s.roomProg || {};
    const pairs = Object.values(s.pairs);
    const cracked = pairs.filter((p) => prog[p.id] && prog[p.id].cracked).length;
    metaPill(st, `<span class="pillc">🔐 ${sl.steps.length} question${sl.steps.length === 1 ? '' : 's'}</span>${sl.letter ? `<span class="pillc">Hidden ${/\d/.test(sl.letter) ? 'number' : 'letter'}: <b>${T.peekAns ? esc(sl.letter) : '?'}</b></span>` : ''}<span class="pillc">🔓 ${cracked} of ${pairs.length} cracked</span>`);
    const state = !R ? 'ready' : R.done ? 'done' : 'live';
    region($('.tr-ctl', st), JSON.stringify([state, s.arcade, s.board, s.review, sl.timer]), `
      ${state === 'ready' ? `<button class="primary huge" data-a="start">▶ Start the room · ${fmtMS(sl.timer * 1000)}</button><span class="pillc">⏱ The clock starts on every screen</span>` : ''}
      ${state === 'live' ? `<button class="tbtn" data-a="add">+1 min</button><button class="tbtn ${s.arcade !== false ? 'on' : ''}" data-a="arcade">🕹️ Arcade ${s.arcade !== false ? 'on' : 'off'}</button><span class="spacer"></span><button class="tbtn danger" data-a="end">⏹ End the room now</button>` : ''}
      ${state === 'done' ? `<button class="tbtn ${s.review ? 'on' : ''}" data-a="review">📖 Go through the answers</button><button class="tbtn ${s.board === 'room' ? 'on' : ''}" data-a="podium">🏆 Room podium</button><button class="tbtn ${s.board === 'total' ? 'on' : ''}" data-a="total">🏆 Leaderboard</button><span class="spacer"></span><button class="tbtn" data-a="add">↻ Reopen for 1 min</button>` : ''}`);
    $$('.tr-ctl [data-a]', st).forEach((b) => (b.onclick = () => {
      const a = b.dataset.a;
      if (a === 'start') act('roomStart');
      if (a === 'add') act('timerAdd', { sec: 60 });
      if (a === 'end') confirmBox('End the room now? Pairs who haven’t cracked it get the letter but no points.', 'End the room', () => act('roomEnd'), true);
      if (a === 'arcade') act('arcade', { on: s.arcade === false });
      if (a === 'review') act('review', { i: s.review ? -1 : 0 });
      if (a === 'podium') act('board', { kind: s.board === 'room' ? null : 'room' });
      if (a === 'total') act('board', { kind: s.board === 'total' ? null : 'total' });
    }));
    const body = $('.tr-body', st);
    if (s.board && s.boardView) {
      region(body, 'b' + JSON.stringify(s.boardView), `${lbHTML(s.boardView, true)}<p class="center"><span class="pillc">👀 Every pair can see their own place on their screen</span></p>`);
      return;
    }
    if (s.review && s.review.room === sl.id) {
      const i = s.review.i, stp = sl.steps[i];
      region(body, 'r' + JSON.stringify([i, s.answers && s.answers[i], s.passRates && s.passRates[i], s.polls[stp.id], s.responses[stp.id]]), reviewTeacherHTML(s, sl, i));
      const pv = $('#rvprev', body); if (pv) pv.onclick = () => act('review', { i: i - 1 });
      const nx = $('#rvnext', body); if (nx) nx.onclick = () => act('review', { i: i + 1 });
      return;
    }
    if (state === 'ready') {
      region(body, 'q' + sl.id + T.peekAns, `<div class="panel-w tr-crib"><div class="crib-top"><h3>Questions in this room</h3><button class="tbtn peekans ${T.peekAns ? 'on' : ''}" id="peekans">${T.peekAns ? '👁 Answers showing' : '🙈 Hold to peek at answers'}</button></div><ol>${sl.steps.map((x, k) => `<li><b>${TYPE_ICON[x.type] || ''} ${esc(x.title)}</b>${s.answers && s.answers[k] ? `<div class="crib-a ${T.peekAns ? '' : 'hid'}">${T.peekAns ? '✅ ' + s.answers[k].map(esc).join(' · ') : '🔒 Answer hidden'}</div>` : '<div class="crib-a muted">No marking: thinking question</div>'}</li>`).join('')}</ol>${sl.need ? `<p class="muted">Pairs need ${sl.need} marked questions right to crack it.</p>` : ''}</div>`);
      const pk = $('#peekans', body);
      if (pk) {
        const show = (on) => { if (!!T.peekAns === on) return; T.peekAns = on; renderTeacher(); };
        pk.onpointerdown = (e) => { e.preventDefault(); show(true); const up = () => { show(false); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); }; addEventListener('pointerup', up); addEventListener('pointercancel', up); };
      }
      return;
    }
    const order = pairs.slice().sort((a, b) => {
      const A = prog[a.id] || {}, B = prog[b.id] || {};
      if (A.cracked !== B.cracked) return A.cracked ? -1 : 1;
      if (A.cracked) return A.time - B.time;
      return (B.done || []).filter(Boolean).length - (A.done || []).filter(Boolean).length;
    });
    region(body, 'g' + JSON.stringify([order.map((p) => [p.id, prog[p.id]]), s.hideNames, s.online]), order.length ? `<div class="tr-grid">${order.map((p) => {
      const g = prog[p.id] || { done: [], pos: 0 };
      const rank = g.cracked ? order.filter((x) => prog[x.id] && prog[x.id].cracked).indexOf(p) + 1 : 0;
      return `<button class="trc ${g.cracked ? 'won' : ''} ${s.online.includes(p.id) ? '' : 'off'}" data-pid="${p.id}">
        <div class="trc-top">${avHTML(p.av)}<b>${s.hideNames ? 'A pair' : esc(p.name)}</b>${g.cracked ? `<span class="trc-rank">${['🥇', '🥈', '🥉'][rank - 1] || '#' + rank}</span>` : ''}</div>
        ${g.cracked ? `<div class="trc-won">🔓 ${fmtMS(g.time)} · +${g.pts}</div>` : `<div class="trc-dots">${sl.steps.map((_, k) => `<i class="${(g.done || [])[k] ? 'd' : ''} ${k === g.pos ? 'c' : ''}"></i>`).join('')}</div>`}
        <div class="trc-meta">${g.hints ? `<span>❄️ ${g.hints}</span>` : ''}${g.fails ? `<span class="bad">🔒✗ ${g.fails}</span>` : ''}</div>
      </button>`;
    }).join('')}</div>` : `<div class="wall-empty">No pairs have joined yet.</div>`);
    $$('.trc', body).forEach((b) => (b.onpointerdown = (e) => { if (e.button === 0) openSpotlight(b.dataset.pid); }));
  };
};

function reviewTeacherHTML(s, sl, i) {
  const stp = sl.steps[i];
  const ans = s.answers && s.answers[i];
  const pr = s.passRates && s.passRates[i];
  const votes = Object.entries(s.polls[stp.id] || {}).filter(([pid]) => s.pairs[pid]).map(([, v]) => v);
  let res = '';
  if (stp.type === 'quiz' || stp.type === 'poll') {
    const counts = stp.options.map((_, k) => votes.filter((v) => v === k).length);
    const max = Math.max(1, ...counts);
    res = `<div class="bars">${stp.options.map((o, k) => `<div class="bar ${stp.type === 'quiz' && k === stp.answer ? 'right' : ''}" style="--c:var(--c${k % 8})"><div class="bl">${String.fromCharCode(65 + k)}. ${esc(o)}${stp.type === 'quiz' && k === stp.answer ? ' ✅' : ''}</div><div class="bt"><div class="bf" style="width:${(counts[k] / max) * 100}%"></div><span class="bn">${counts[k]}</span></div></div>`).join('')}</div>`;
  } else if (stp.type === 'sort' && stp.answers) {
    res = `<div class="rv-items">${stp.items.map((it, k) => { const n = votes.filter((v) => v && v[k] === stp.answers[k]).length; return `<div class="rv-it"><span>${esc(it)}</span><b>${esc(stp.groups[stp.answers[k]])}</b><em>${votes.length ? Math.round((n / votes.length) * 100) : 0}% right</em></div>`; }).join('')}</div>`;
  } else if (stp.type === 'tap' && stp.targets) {
    res = `<div class="tapwrap big static"><img src="${esc(stp.src)}" alt=""><div class="tfounds">${stp.targets.map((t, k) => { const n = votes.filter((v) => v && v.found.includes(k)).length; return `<span class="tfound big" style="left:${t.x * 100}%;top:${t.y * 100}%">${votes.length ? Math.round((n / votes.length) * 100) : 0}%</span>`; }).join('')}</div></div>`;
  } else if (stp.type === 'sort') res = sortResultHTML(stp, votes);
  else if (stp.type === 'rank') res = rankResultHTML(stp, votes);
  else if (stp.type === 'scale') res = scaleResultHTML(stp, votes);
  else if (stp.type === 'cloud') res = cloudHTML((s.responses[stp.id] || []).filter((r) => !r.hidden).map((r) => r.text), { big: true });
  else if (stp.type === 'respond') { const rs = (s.responses[stp.id] || []).filter((r) => !r.hidden && s.pairs[r.pairId]).slice(-12); res = rs.length ? `<div class="rv-resp">${rs.map((r) => `<div class="rv-r">${esc(r.text)}${s.hideNames ? '' : `<small>${s.pairs[r.pairId].av} ${esc(s.pairs[r.pairId].name)}</small>`}</div>`).join('')}</div>` : '<p class="muted">No answers.</p>'; }
  return `<div class="panel-w tr-review">
    <div class="rv-top"><button class="nbtn" id="rvprev" ${i === 0 ? 'disabled' : ''}>◀</button><span>📖 Answer ${i + 1} of ${sl.steps.length}</span><button class="nbtn" id="rvnext" ${i >= sl.steps.length - 1 ? 'disabled' : ''}>▶</button>${pr && pr.n ? `<span class="rv-rate">${Math.round((pr.ok / pr.n) * 100)}% of pairs got it right</span>` : ''}</div>
    <h2>${TYPE_ICON[stp.type] || ''} ${esc(stp.title)}</h2>
    ${ans ? `<div class="rv-ans"><h3>✅ The answer</h3><ul>${ans.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : '<div class="rv-ans open"><h3>💭 No single right answer. Ask pairs to explain.</h3></div>'}
    ${stp.explain ? `<p class="rv-ex">💡 ${esc(stp.explain)}</p>` : ''}
    <div class="rv-res">${res}</div></div>`;
}

/* demo pairs inside rooms */
function botRoom(core, s, sl, b, send) {
  const R = (s.rooms || {})[sl.id];
  if (!R || R.done) return;
  const rec = core.rec(b.pid, sl.id);
  if (rec.cracked) return;
  b.skill ??= 0.55 + Math.random() * 0.4;
  const st = sl.steps[rec.pos];
  const good = () => Math.random() < b.skill + (rec.fails || 0) * 0.15;
  if (st.type === 'lock') { send({ a: 'unlock', guess: good() ? st.answer : [...st.answer].reverse().join('') }); return; }
  const wrong = core.scored(st) && !core.stepPass(b.pid, st);
  const missed = rec.msg && (rec.msg.kind === 'wrongq' || rec.msg.kind === 'wrongsort' || rec.msg.kind === 'needmore');
  if (!core.stepDone(b.pid, st) || (wrong && st.type === 'tap') || (wrong && missed && good())) {
    if (st.type === 'quiz') send({ a: 'vote', slideId: st.id, opt: good() ? st.answer : Math.floor(Math.random() * st.options.length) });
    else if (st.type === 'poll') send({ a: 'vote', slideId: st.id, opt: Math.floor(Math.random() * st.options.length) });
    else if (st.type === 'sort') send({ a: 'vote', slideId: st.id, groups: st.items.map((_, k) => (st.answers && good() ? st.answers[k] : Math.floor(Math.random() * st.groups.length))) });
    else if (st.type === 'rank') { const o = st.answer && good() ? st.answer.slice() : st.items.map((_, k) => k).sort(() => Math.random() - 0.5); send({ a: 'vote', slideId: st.id, order: o }); }
    else if (st.type === 'scale') send({ a: 'vote', slideId: st.id, value: st.min + Math.floor(Math.random() * (st.max - st.min + 1)) });
    else if (st.type === 'tap' && st.targets) { const t = pickOne(st.targets); send({ a: 'vote', slideId: st.id, x: good() ? t.x : Math.random(), y: good() ? t.y : Math.random() }); return; }
    else if (st.type === 'cloud') send({ a: 'respond', slideId: st.id, text: pickOne(['tired', 'grumpy', 'buzzy', 'fine', 'sleepy', 'headachey', 'happy']) });
    else if (st.type === 'respond') send({ a: 'respond', slideId: st.id, text: pickOne(['Tell a trusted adult first.', 'I would ask before posting.', 'Because it could hurt their feelings.', 'Keep personal details private.', 'Say no kindly and suggest a different game.']) });
    else if (st.type === 'draw') send({ a: 'draw', slideId: st.id, data: botDrawing() });
    return;
  }
  send({ a: 'next' });
}

/* ============================== Elf Arcade (filler games, pupil only) ============================== */
const ARC = { open: null, stop: null };
const ARC_GAMES = [
  { id: 'catch', name: 'Present Catch', e: '🎁', sub: 'Catch the presents, dodge the coal', c: '#E63946' },
  { id: 'pairs', name: 'Snowflake Pairs', e: '❄️', sub: 'Find the matching cards', c: '#1E6FD9' },
  { id: 'ttt', name: 'Noughts & Crosses v Santa', e: '🎅', sub: 'Can you beat Santa?', c: '#1FA055' },
  { id: 'whack', name: 'Whack-a-Glitch', e: '👾', sub: 'Bop the Glitch, not the elves', c: '#8A5CF6' },
];
const arcBest = (id) => +(lstore.get('lvt-arc-' + id) || 0);
const arcSetBest = (id, v, lower) => { const b = arcBest(id); if (!b || (lower ? v < b : v > b)) { lstore.set('lvt-arc-' + id, v); return true; } return false; };

function openArcade(id) {
  closeArcade();
  const g = ARC_GAMES.find((x) => x.id === id);
  if (!g) return;
  const el = document.createElement('div');
  el.className = 'arcade';
  el.innerHTML = `<div class="arc-card" style="--c:${g.c}"><header><span class="arc-e">${g.e}</span><b>${g.name}</b><span class="arc-score"></span><span class="spacer"></span><button class="arc-x">✕ Back</button></header><div class="arc-stage"></div></div>`;
  document.body.appendChild(el);
  ARC.open = id;
  $('.arc-x', el).onclick = closeArcade;
  const stage = $('.arc-stage', el);
  const score = (t) => ($('.arc-score', el).innerHTML = t);
  ARC.stop = ({ catch: gameCatch, pairs: gamePairs, ttt: gameTTT, whack: gameWhack })[id](stage, score);
}
function closeArcade() {
  if (ARC.stop) { try { ARC.stop(); } catch {} }
  ARC.stop = null; ARC.open = null;
  const el = $('.arcade'); if (el) el.remove();
}

/* ---- Present Catch ---- */
function gameCatch(stage, score) {
  stage.innerHTML = `<canvas class="arc-cv"></canvas><div class="arc-ctl"><button class="arc-btn" data-d="-1">◀</button><button class="arc-btn" data-d="1">▶</button></div><div class="arc-over" hidden></div>`;
  const cv = $('canvas', stage), ctx = cv.getContext('2d');
  let W = 0, H = 0, raf = 0, last = 0, dir = 0, target = null;
  const fit = () => { const r = cv.getBoundingClientRect(); const d = Math.min(2, window.devicePixelRatio || 1); cv.width = r.width * d; cv.height = r.height * d; ctx.setTransform(d, 0, 0, d, 0, 0); W = r.width; H = r.height; };
  let st;
  const reset = () => { st = { x: 0.5, items: [], t: 0, spawn: 0, pts: 0, lives: 3, speed: 1, over: false }; $('.arc-over', stage).hidden = true; };
  const ICONS = ['🎁', '🎁', '🎁', '⭐', '🍪', '🎄'];
  const SNOW = Array.from({ length: 46 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, v: 0.03 + Math.random() * 0.09, w: Math.random() * 6 }));
  const loop = (ts) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (ts - (last || ts)) / 1000); last = ts;
    if (!W) fit();
    if (st.over) return;
    st.t += dt;
    st.speed = 1 + st.pts / 18;
    if (target != null) st.x += Math.max(-1, Math.min(1, (target - st.x) * 10)) * dt * 1.6;
    st.x = Math.max(0.06, Math.min(0.94, st.x + dir * dt * 0.9));
    st.spawn -= dt;
    if (st.spawn <= 0) {
      const coal = Math.random() < Math.min(0.38, 0.12 + st.pts / 120);
      st.items.push({ x: 0.06 + Math.random() * 0.88, y: -0.05, v: (0.18 + Math.random() * 0.1) * st.speed, coal, e: coal ? '' : pickOne(ICONS) });
      st.spawn = Math.max(0.28, 1.05 - st.pts / 45) * (0.7 + Math.random() * 0.6);
    }
    for (const it of st.items) it.y += it.v * dt;
    const ex = st.x * W, ey = H - 46;
    for (const it of st.items) {
      if (it.done) continue;
      const ix = it.x * W, iy = it.y * H;
      if (Math.abs(ix - ex) < 42 && Math.abs(iy - ey) < 34) { it.done = true; if (it.coal) { st.lives--; flashMsg('Coal! 💥'); } else { st.pts++; } }
      else if (iy > H + 30) { it.done = true; if (!it.coal) { st.lives--; flashMsg('Missed one!'); } }
    }
    st.items = st.items.filter((x) => !x.done);
    if (st.lives <= 0) return gameOver();
    // draw
    ctx.clearRect(0, 0, W, H);
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#16203F'); g.addColorStop(1, '#2B3F7A'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.7)';
    for (const f of SNOW) { f.y = (f.y + f.v * dt) % 1; const sx = (f.x + Math.sin(st.t + f.w) * 0.01) * W; ctx.beginPath(); ctx.arc(sx, f.y * H, f.r, 0, 7); ctx.fill(); }
    ctx.fillStyle = '#EAF3FF'; ctx.fillRect(0, H - 14, W, 14);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const it of st.items) {
      const ix = it.x * W, iy = it.y * H;
      if (it.coal) { ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(ix, iy, 15, 0, 7); ctx.fill(); ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(ix - 4, iy - 4, 5, 0, 7); ctx.fill(); }
      else { ctx.font = '34px serif'; ctx.fillText(it.e, ix, iy); }
    }
    ctx.font = '54px serif'; ctx.fillText('🧝', ex, ey - 4);
    ctx.font = '30px serif'; ctx.fillText('🛷', ex, ey + 22);
    score(`🎁 ${st.pts} · ${'❤️'.repeat(st.lives)}${'🤍'.repeat(3 - st.lives)}`);
  };
  let msgT = 0;
  const flashMsg = (t) => { clearTimeout(msgT); score(t); };
  const gameOver = () => {
    st.over = true;
    const nb = arcSetBest('catch', st.pts);
    const o = $('.arc-over', stage); o.hidden = false;
    o.innerHTML = `<div><h2>Game over!</h2><p>You caught <b>${st.pts}</b> present${st.pts === 1 ? '' : 's'}.</p><p>${nb ? '🏆 New best!' : `Best: ${arcBest('catch')}`}</p><button class="primary">Play again</button></div>`;
    $('button', o).onclick = reset;
  };
  const pos = (e) => { const r = cv.getBoundingClientRect(); target = (e.clientX - r.left) / r.width; };
  cv.onpointerdown = (e) => { pos(e); cv.setPointerCapture(e.pointerId); };
  cv.onpointermove = (e) => { if (e.buttons || e.pointerType === 'mouse') pos(e); };
  cv.onpointerup = () => (target = null);
  $$('.arc-btn', stage).forEach((b) => { b.onpointerdown = () => { dir = +b.dataset.d; target = null; }; b.onpointerup = b.onpointerleave = () => (dir = 0); });
  const kd = (e) => { if (e.key === 'ArrowLeft') { dir = -1; target = null; } if (e.key === 'ArrowRight') { dir = 1; target = null; } };
  const ku = (e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') dir = 0; };
  addEventListener('keydown', kd); addEventListener('keyup', ku); addEventListener('resize', fit);
  reset(); raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('resize', fit); };
}

/* ---- Snowflake Pairs ---- */
function gamePairs(stage, score) {
  const E = ['🎄', '🎅', '⛄', '🦌', '🔔', '🎁', '⭐', '🍪'];
  let cards, open, moves, matched, lock, t0, tick;
  const start = () => {
    cards = [...E, ...E].map((e, i) => ({ e, i })).sort(() => Math.random() - 0.5);
    open = []; moves = 0; matched = new Set(); lock = false; t0 = Date.now();
    draw();
  };
  const draw = () => {
    stage.innerHTML = `<div class="pairs-g">${cards.map((c, k) => `<button class="pc ${open.includes(k) || matched.has(c.e) ? 'up' : ''} ${matched.has(c.e) ? 'm' : ''}" data-k="${k}"><span class="pc-b">❄️</span><span class="pc-f">${c.e}</span></button>`).join('')}</div>`;
    $$('.pc', stage).forEach((b) => (b.onclick = () => flip(+b.dataset.k)));
    score(`Moves: ${moves} · Pairs: ${matched.size}/8`);
    if (matched.size === 8) {
      const nb = arcSetBest('pairs', moves, true);
      stage.insertAdjacentHTML('beforeend', `<div class="arc-over"><div><h2>All matched! 🎉</h2><p><b>${moves}</b> moves in ${fmtMS(Date.now() - t0)}.</p><p>${nb ? '🏆 New best!' : `Best: ${arcBest('pairs')} moves`}</p><button class="primary">Play again</button></div></div>`);
      $('.arc-over button', stage).onclick = start;
    }
  };
  const flip = (k) => {
    if (lock || open.includes(k) || matched.has(cards[k].e)) return;
    open.push(k);
    if (open.length === 2) {
      moves++;
      const [a, b] = open;
      if (cards[a].e === cards[b].e) { matched.add(cards[a].e); open = []; }
      else { lock = true; setTimeout(() => { open = []; lock = false; draw(); }, 800); }
    }
    draw();
  };
  start();
  return () => clearInterval(tick);
}

/* ---- Noughts & Crosses v Santa ---- */
function gameTTT(stage, score) {
  const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  const win = (b) => { for (const [a, c, d] of LINES) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a]; return b.every(Boolean) ? 'draw' : null; };
  const mm = (b, me) => {
    const w = win(b);
    if (w === 'S') return { s: 10 }; if (w === 'E') return { s: -10 }; if (w === 'draw') return { s: 0 };
    let best = null;
    for (let i = 0; i < 9; i++) if (!b[i]) {
      b[i] = me; const r = mm(b, me === 'S' ? 'E' : 'S'); b[i] = null;
      const sc = r.s * 0.9;
      if (!best || (me === 'S' ? sc > best.s : sc < best.s)) best = { s: sc, i };
    }
    return best;
  };
  let b, mode = 'elf', turn, done, tally = { w: 0, d: 0, l: 0 }, first = 'E';
  const start = () => { b = Array(9).fill(null); done = null; turn = first; first = first === 'E' ? 'S' : 'E'; draw(); if (turn === 'S') setTimeout(santa, 500); };
  const santa = () => {
    if (done) return;
    const free = b.map((x, i) => (x ? null : i)).filter((x) => x != null);
    const i = mode === 'santa' || Math.random() < 0.45 ? mm(b.slice(), 'S').i : pickOne(free);
    b[i] = 'S'; turn = 'E'; check(); draw();
  };
  const check = () => {
    const w = win(b);
    if (!w) return;
    done = w;
    if (w === 'E') tally.w++; else if (w === 'S') tally.l++; else tally.d++;
  };
  const draw = () => {
    stage.innerHTML = `<div class="ttt">
      <div class="ttt-mode"><button class="${mode === 'elf' ? 'on' : ''}" data-m="elf">🧝 Elf mode</button><button class="${mode === 'santa' ? 'on' : ''}" data-m="santa">🎅 Santa mode (unbeatable!)</button></div>
      <div class="ttt-b">${b.map((x, i) => `<button class="ttt-c" data-i="${i}" ${x || done || turn !== 'E' ? 'disabled' : ''}>${x === 'E' ? '🧝' : x === 'S' ? '🎅' : ''}</button>`).join('')}</div>
      <p class="ttt-msg">${done ? (done === 'E' ? '🎉 You beat Santa!' : done === 'S' ? '🎅 Ho ho ho! Santa wins.' : '🤝 A draw! Well played.') + ' <button class="primary" id="tagain">Play again</button>' : turn === 'E' ? 'Your turn: you are 🧝' : 'Santa is thinking…'}</p></div>`;
    $$('.ttt-c', stage).forEach((c) => (c.onclick = () => { if (done || turn !== 'E') return; b[+c.dataset.i] = 'E'; turn = 'S'; check(); draw(); if (!done) setTimeout(santa, 450); }));
    $$('.ttt-mode button', stage).forEach((m) => (m.onclick = () => { mode = m.dataset.m; start(); }));
    const ag = $('#tagain', stage); if (ag) ag.onclick = start;
    score(`You ${tally.w} · Draws ${tally.d} · Santa ${tally.l}`);
  };
  start();
  return () => {};
}

/* ---- Whack-a-Glitch ---- */
function gameWhack(stage, score) {
  let pts, left, holes, timers = [], tickT, spawnT, over;
  const start = () => {
    pts = 0; left = 30; over = false; holes = Array(9).fill(null);
    stage.innerHTML = `<div class="whack">${holes.map((_, i) => `<button class="wh" data-i="${i}"><span class="wh-in"></span></button>`).join('')}</div>`;
    $$('.wh', stage).forEach((h) => (h.onpointerdown = () => hit(+h.dataset.i)));
    tickT = setInterval(() => { left--; paint(); if (left <= 0) end(); }, 1000);
    spawn(); paint();
  };
  const paint = () => {
    score(`👾 ${pts} · ⏱ ${left}s`);
    $$('.wh', stage).forEach((h, i) => { const x = holes[i]; h.classList.toggle('up', !!x); $('.wh-in', h).textContent = x === 'g' ? '👾' : x === 'e' ? '🧝' : x === 'hit' ? '💥' : x === 'oops' ? '😵' : ''; });
  };
  const spawn = () => {
    if (over) return;
    const free = holes.map((x, i) => (x ? null : i)).filter((x) => x != null);
    if (free.length) {
      const i = pickOne(free);
      holes[i] = Math.random() < 0.72 ? 'g' : 'e';
      const stay = Math.max(520, 1100 - (30 - left) * 18);
      timers.push(setTimeout(() => { if (holes[i] === 'g' || holes[i] === 'e') { holes[i] = null; paint(); } }, stay));
      paint();
    }
    spawnT = setTimeout(spawn, Math.max(330, 760 - (30 - left) * 14));
  };
  const hit = (i) => {
    if (over) return;
    const x = holes[i];
    if (x === 'g') { pts++; holes[i] = 'hit'; } else if (x === 'e') { pts = Math.max(0, pts - 2); holes[i] = 'oops'; } else return;
    paint();
    timers.push(setTimeout(() => { if (holes[i] === 'hit' || holes[i] === 'oops') { holes[i] = null; paint(); } }, 300));
  };
  const end = () => {
    over = true; clearInterval(tickT); clearTimeout(spawnT); timers.forEach(clearTimeout);
    const nb = arcSetBest('whack', pts);
    stage.insertAdjacentHTML('beforeend', `<div class="arc-over"><div><h2>Time!</h2><p>You bopped <b>${pts}</b> Glitch${pts === 1 ? '' : 'es'}.</p><p>${nb ? '🏆 New best!' : `Best: ${arcBest('whack')}`}</p><button class="primary">Play again</button></div></div>`);
    $('.arc-over button', stage).onclick = start;
  };
  start();
  return () => { over = true; clearInterval(tickT); clearTimeout(spawnT); timers.forEach(clearTimeout); };
}

/* ============================== boot ============================== */
async function detectMode() {
  if (window.LVT_FORCE_LOCAL) return 'local';
  if (location.protocol === 'file:') return 'local';
  try {
    const ctl = new AbortController();
    const to = setTimeout(() => ctl.abort(), 2500);
    const r = await fetch('/api/ping', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(to);
    const j = await r.json();
    return j && j.app === 'lifevtech' ? 'live' : 'local';
  } catch { return 'local'; }
}

(async function boot() {
  MODE = await detectMode();
  document.documentElement.dataset.mode = MODE;
  const q = new URLSearchParams(location.search);
  if (q.get('mirror')) return startMirror();
  const hj = (location.hash.match(/^#join-([a-z]{4})$/i) || [])[1] || '';
  const join = (q.get('join') || hj).toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  const savedP = ss.get('lvt-pupil');
  if (savedP && savedP.pairId && (!join || join === savedP.code)) return startPupil(savedP);
  if (join) return showJoin(join);
  showHome();
})();
