// App shell, routing, theme and the landing page.
import { $, $$, api, avatar, burst, esc, modal, readJson, state, toast, writeJson } from './core.js';
import { feed, pawfile, quests, sniff, translator } from './social.js';
import { call, pawramedic, school, sitters, unit, vault } from './care.js';
import { angels, pawther, shop, sos } from './world.js';

const NAV = [
  ['Dreamworld', [['feed', '🌈', 'Dreamfeed'], ['pawfile', '🐾', 'My Pawfile'], ['sniff', '💘', 'Sniff Match'], ['translator', '🔮', 'Bark Translator'], ['quests', '🍖', 'Daily Quests']]],
  ['Care', [['emergency', '🚑', 'Pawramedic AI'], ['unit', '🩺', 'Pet Care Unit'], ['vault', '🛡️', 'Health Vault'], ['school', '🎓', 'Paw School'], ['sitters', '🧑‍🍼', 'Pawsitters']]],
  ['Community', [['shop', '🛍️', 'Treat Bazaar'], ['angels', '💛', 'Paw Angels'], ['sos', '📢', 'Lost Paw SOS']]],
];
const VIEWS = { feed, pawfile, sniff, translator, quests, emergency: pawramedic, unit, vault, school, sitters, shop, angels, sos, pawther, call };
const GUEST_VIEWS = new Set(['emergency', 'call']);

let cleanup = null;
let navToken = 0;

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  writeJson('pawst-theme', theme);
  $('meta[name=theme-color]').content = theme === 'midnight' ? '#0e0830' : '#7a4dff';
  $$('[data-theme-btn]').forEach((b) => { b.textContent = theme === 'midnight' ? '☀️' : '🌙'; b.setAttribute('aria-label', theme === 'midnight' ? 'Switch to Sunrise mode' : 'Switch to Midnight mode'); });
}
const toggleTheme = () => setTheme(document.documentElement.dataset.theme === 'midnight' ? 'sunrise' : 'midnight');
const logo = (small = true) => `<a class="logo" href="#/${state.me ? 'feed' : ''}"><img src="/favicon.svg" alt=""><span><b>PAWST</b>${small ? '<small>PAWSTATION</small>' : ''}</span></a>`;

function shellHtml() {
  const me = state.me;
  const links = NAV.map(([title, items]) => `<div class="nav-title">${title}</div><nav class="nav" aria-label="${title}">${items.map(([route, icon, label]) => `<a href="#/${route}" data-route="${route}" class="${route === 'emergency' ? 'danger' : ''}"><span>${icon}</span><span>${label}</span></a>`).join('')}</nav>`).join('');
  return `<div class="shell">
    <aside class="rail">${logo()}${links}
      ${me.role === 'pawther' ? '<div class="nav-title">Admin</div><nav class="nav" aria-label="Admin"><a href="#/pawther" data-route="pawther"><span>🐆</span><span>PAWTHER Console</span></a></nav>' : ''}
      <div class="rail-foot">
        <a class="me-chip" href="#/pawfile" id="meChip"></a>
        <div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-theme-btn></button><button class="btn sm grow" id="logout">Log out</button></div>
        <div class="powered">Powered by <b>PAWTHER</b> 🐆</div>
      </div>
    </aside>
    <main><div class="topbar">${logo(false)}<div class="row" style="flex-wrap:nowrap;gap:6px"><span class="chip" id="topTreats"></span><button class="btn sm" data-theme-btn></button></div></div><div id="view"></div></main>
    <nav class="tabbar" aria-label="Main">
      <a href="#/feed" data-route="feed"><span>🌈</span>Feed</a><a href="#/sniff" data-route="sniff"><span>💘</span>Sniff</a>
      <a href="#/emergency" class="sos-tab" data-route="emergency"><span>🚑</span>Help</a>
      <a href="#/shop" data-route="shop"><span>🛍️</span>Shop</a><button id="moreBtn" type="button"><span>✨</span>More</button>
    </nav></div>`;
}

function refreshMe() {
  if (!state.me) return;
  const chip = $('#meChip');
  if (chip) chip.innerHTML = `${avatar(state.me.pet, 'sm')}<span class="grow" style="min-width:0"><b>${esc(state.me.pet.name)}</b><span class="small muted">🍖 ${state.me.treats} Treats</span></span>`;
  const top = $('#topTreats');
  if (top) top.textContent = `🍖 ${state.me.treats}`;
}

function mountShell() {
  $('#app').innerHTML = shellHtml();
  setTheme(document.documentElement.dataset.theme);
  refreshMe();
  $('#logout').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    state.me = null;
    location.hash = '#/';
    route();
  });
  $$('[data-theme-btn]').forEach((b) => b.addEventListener('click', toggleTheme));
  $('#moreBtn').addEventListener('click', () => {
    const items = NAV.flatMap(([, list]) => list).concat(state.me.role === 'pawther' ? [['pawther', '🐆', 'PAWTHER']] : []);
    modal('All of Pawstation', `<div class="more-grid">${items.map(([r, icon, label]) => `<a href="#/${r}"><span>${icon}</span>${label}</a>`).join('')}</div><button class="btn block" id="sheetLogout" style="margin-top:14px">Log out</button><p class="powered" style="margin-top:10px">Powered by <b>PAWTHER</b> 🐆</p>`, (dialog, close) => {
      $$('a', dialog).forEach((a) => a.addEventListener('click', close));
      $('#sheetLogout', dialog).addEventListener('click', () => { close(); $('#logout').click(); });
    });
  });
}

function landing() {
  const emojis = ['🐶', '🐱', '🐰', '🦜', '🐹', '🐢', '🐠', '🦎'];
  let picked = emojis[0];
  let mode = 'join';
  const features = [['🐾', 'Pawfiles, not profiles'], ['🚑', 'Pawramedic emergency AI'], ['🩺', 'Pet Care Unit vet calls'], ['🛍️', 'Treat Bazaar shop'], ['🎓', 'Paw School tutorials'], ['💛', 'NGOs near you'], ['🧑‍🍼', 'Hire a Pawsitter'], ['💘', 'Sniff Match playdates']];
  $('#app').innerHTML = `<div class="landing">
    <div class="land-nav">${logo()}<div class="row" style="flex-wrap:nowrap"><button class="btn sm" data-theme-btn></button><a class="btn red sm" href="#/emergency">🚑 Emergency</a></div></div>
    <section class="land-hero">
      <div><h1 class="land-title">PAWST<span>Pawstation</span></h1><p class="land-sub">The funky dreamworld where pets run the internet and humans just hold the phone.</p>
        <div class="row"><span class="chip" style="font-size:.9rem;padding:5px 13px;background:var(--lime);color:var(--on-bright)">Pets only. No boring humans.</span><span class="chip" style="font-size:.9rem;padding:5px 13px">Powered by PAWTHER 🐆</span></div></div>
      <div class="card stack" style="box-shadow:var(--shadow-lg)">
        <div class="auth-tabs"><button class="btn sm lime" data-mode="join" type="button">Create Pawfile</button><button class="btn sm" data-mode="login" type="button">Log in</button></div>
        <form class="stack" id="authForm"></form>
      </div>
    </section>
    <section class="feature-strip">${features.map(([e, t]) => `<div class="feature"><span>${e}</span>${t}</div>`).join('')}</section>
  </div>`;
  $$('[data-theme-btn]').forEach((b) => b.addEventListener('click', toggleTheme));
  setTheme(document.documentElement.dataset.theme);
  const form = $('#authForm');
  const draw = () => {
    $$('[data-mode]').forEach((b) => b.classList.toggle('lime', b.dataset.mode === mode));
    form.innerHTML = mode === 'join' ? `
      <div class="field"><b class="small">Choose your pet</b><div class="emoji-picker" role="group" aria-label="Pet emoji">${emojis.map((e) => `<button type="button" class="${e === picked ? 'on' : ''}" data-emoji="${e}" aria-label="${e}">${e}</button>`).join('')}</div></div>
      <div class="form-grid"><label class="field">Pet name<input name="petName" required maxlength="40" placeholder="Sir Barksalot"></label><label class="field">Species<select name="species"><option>Dog</option><option>Cat</option><option>Rabbit</option><option>Bird</option><option>Hamster</option><option>Fish</option><option>Reptile</option><option>Other</option></select></label>
      <label class="field">Your name<input name="ownerName" required maxlength="60" autocomplete="name"></label><label class="field">Breed<input name="breed" maxlength="40" placeholder="Optional"></label></div>
      <label class="field">Email<input type="email" name="email" required maxlength="120" autocomplete="email"></label>
      <label class="field">Password<input type="password" name="password" required minlength="8" maxlength="200" autocomplete="new-password" placeholder="At least 8 characters"></label>
      <button class="btn pink block" type="submit">Enter the dreamworld 🌈</button>` : `
      <label class="field">Email<input type="email" name="email" required maxlength="120" autocomplete="username"></label>
      <label class="field">Password<input type="password" name="password" required maxlength="200" autocomplete="current-password"></label>
      <button class="btn pink block" type="submit">Log in 🐾</button>`;
  };
  $$('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; draw(); }));
  form.addEventListener('click', (event) => {
    const button = event.target.closest('[data-emoji]');
    if (!button) return;
    picked = button.dataset.emoji;
    $$('[data-emoji]', form).forEach((b) => b.classList.toggle('on', b === button));
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = $('[type=submit]', form);
    submit.disabled = true;
    try {
      const values = Object.fromEntries(new FormData(form));
      const { me } = await api(mode === 'join' ? '/api/auth/register' : '/api/auth/login', { method: 'POST', body: mode === 'join' ? { ...values, emoji: picked } : values });
      state.me = me;
      burst(innerWidth / 2, innerHeight / 2);
      location.hash = '#/feed';
      route();
    } catch (error) { toast(error.message, 'bad'); submit.disabled = false; }
  });
  draw();
}

function guestFrame() {
  $('#app').innerHTML = `<div class="landing"><div class="land-nav">${logo()}<button class="btn sm" data-theme-btn></button></div><div id="view"></div></div>`;
  $$('[data-theme-btn]').forEach((b) => b.addEventListener('click', toggleTheme));
  setTheme(document.documentElement.dataset.theme);
}

async function route() {
  const token = ++navToken;
  try { cleanup?.(); } catch (error) { console.error(error); }
  cleanup = null;
  const raw = location.hash.replace(/^#\/?/, '');
  const [pathPart, queryPart] = raw.split('?');
  const [name, arg] = pathPart.split('/');
  const query = new URLSearchParams(queryPart || '');

  if (!state.me) {
    if (!GUEST_VIEWS.has(name)) { landing(); return; }
    guestFrame();
  } else {
    if (!name) { location.replace('#/feed'); return; }
    if (!$('.shell')) mountShell();
  }
  const view = VIEWS[name] || feed;
  $$('[data-route]').forEach((a) => {
    const active = a.dataset.route === name && !(name === 'pawfile' && arg && arg !== state.me?.id);
    a.classList.toggle('on', active);
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  const holder = $('#view');
  const el = document.createElement('div');
  el.className = 'view-in';
  holder.replaceChildren(el);
  scrollTo(0, 0);
  document.title = `${({ feed: 'Dreamfeed', pawfile: 'Pawfile', sniff: 'Sniff Match', translator: 'Bark Translator', quests: 'Quests', emergency: 'Pawramedic', unit: 'Pet Care Unit', vault: 'Health Vault', school: 'Paw School', sitters: 'Pawsitters', shop: 'Treat Bazaar', angels: 'Paw Angels', sos: 'Lost Paw SOS', pawther: 'PAWTHER', call: 'Consult Room' })[name] || 'Dreamfeed'} · PAWST`;
  try {
    const result = await view(el, arg, query);
    if (typeof result === 'function') {
      if (token === navToken) cleanup = result; else result();
    }
  } catch (error) {
    if (token !== navToken) return;
    if (error.status === 401) return;
    el.innerHTML = `<div class="card center stack"><p style="font-size:2.4rem">🙀</p><p>${esc(error.message)}</p><button class="btn" id="retry">Try again</button></div>`;
    $('#retry', el).addEventListener('click', route);
  }
}

async function start() {
  document.documentElement.dataset.theme = readJson('pawst-theme', 'sunrise') === 'midnight' ? 'midnight' : 'sunrise';
  document.addEventListener('pawst:me', refreshMe);
  window.addEventListener('hashchange', route);
  document.addEventListener('click', (event) => {
    if (event.target.closest('a,button,input,select,textarea,label,dialog')) return;
    if (Math.random() < 0.3) burst(event.clientX, event.clientY);
  });
  window.addEventListener('beforeunload', () => { try { cleanup?.(); } catch { /* page is closing */ } });
  try {
    const [config, { me }] = await Promise.all([api('/api/config'), api('/api/me')]);
    state.config = config;
    state.me = me;
  } catch (error) {
    $('#app').innerHTML = `<div class="boot"><span class="boot-paw">🙀</span><p>${esc(error.message)}</p></div>`;
    return;
  }
  route();
}
start();
