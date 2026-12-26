// Shared helpers for every PAWST view.
export const state = { me: null, config: { oauth: {}, currency: '₹' }, cart: readJson('pawst-cart', {}) };

export function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
export function writeJson(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
}

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);
export const money = (n) => `${state.config.currency}${Number(n).toLocaleString('en-IN')}`;
export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

// "once" is a key that lets the server spot a repeated request and return the first result.
export async function api(path, { method = 'GET', body, once } = {}) {
  const headers = {};
  if (once) headers['Idempotency-Key'] = once;
  if (method !== 'GET') headers['X-Pawst'] = '1';
  if (body) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(path, { method, headers, credentials: 'same-origin', body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error('Cannot reach Pawstation. Check your connection.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Something went wrong.');
    error.status = response.status;
    if (response.status === 401 && state.me && !path.startsWith('/api/auth')) {
      state.me = null;
      location.hash = '#/';
    }
    throw error;
  }
  return data;
}

export const onceKey = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');

export function debounce(run, wait = 250) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => run(...args), wait); };
}

export function toast(message, tone = '') {
  const node = document.createElement('div');
  node.className = `toast ${tone}`;
  node.textContent = message;
  $('#toasts').append(node);
  setTimeout(() => node.remove(), tone === 'bad' ? 5200 : 3200);
}

export function reward(earned) {
  if (!earned) return;
  toast(`Quest complete! +${earned} Treats 🍖`, 'treat');
  if (state.me) state.me.treats += earned;
  document.dispatchEvent(new CustomEvent('pawst:me'));
}

export function burst(x, y, glyph = '🐾') {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < 7; i += 1) {
    const paw = document.createElement('span');
    paw.className = 'paw-burst';
    paw.textContent = glyph;
    const angle = (i / 7) * Math.PI * 2;
    paw.style.cssText = `left:${x - 10}px;top:${y - 10}px;--x:${Math.cos(angle) * 62}px;--y:${Math.sin(angle) * 62}px;--r:${i * 50}deg`;
    document.body.append(paw);
    setTimeout(() => paw.remove(), 780);
  }
}

export function zoomies() {
  const dog = document.createElement('div');
  dog.className = 'zoomie';
  dog.textContent = state.me?.pet.emoji || '🐕';
  document.body.append(dog);
  setTimeout(() => dog.remove(), 1750);
}

export const avatar = (pet, size = '', id = null) => {
  const inner = esc(pet.emoji || '🐾');
  const cls = `avatar ${size} aura-${esc(pet.aura || 'cotton')}`;
  return id ? `<a class="${cls}" href="#/pawfile/${esc(id)}" aria-label="${esc(pet.name)}'s Pawfile">${inner}</a>` : `<span class="${cls}" aria-hidden="true">${inner}</span>`;
};

export function ago(timestamp) {
  const seconds = Math.max(1, (Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  return new Date(timestamp).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export const pageHead = (title, subtitle, extra = '') => `<header class="page-head"><div><h1>${title}</h1>${subtitle ? `<p>${subtitle}</p>` : ''}</div>${extra}</header>`;
// Loading placeholders. Shapes: post, grid and rows, matching the content that replaces them.
const bone = {
  post: '<div class="card bone"><div class="bone-head"><i class="bone-dot"></i><i class="bone-line"></i></div><i class="bone-art"></i><i class="bone-line"></i></div>',
  grid: '<div class="card bone"><i class="bone-art"></i><i class="bone-line"></i><i class="bone-line short"></i></div>',
  rows: '<div class="card bone"><i class="bone-line"></i><i class="bone-line short"></i></div>',
};
export const loading = (label = 'Sniffing around…', shape = '') => (shape
  ? `<div class="bones ${shape === 'grid' ? 'grid' : 'stack-lg'}" role="status"><span class="sr">${esc(label)}</span>${bone[shape].repeat(shape === 'grid' ? 6 : 3)}</div>`
  : `<div class="skeleton" role="status">${esc(label)}</div>`);
export const empty = (emoji, message) => `<div class="empty"><span>${emoji}</span>${esc(message)}</div>`;

// Delegated click actions. Each view gets a fresh root, so listeners never pile up.
export function actions(root, map) {
  root.addEventListener('click', async (event) => {
    const target = event.target.closest('[data-a]');
    if (!target || !root.contains(target)) return;
    const handler = map[target.dataset.a];
    if (!handler) return;
    event.preventDefault();
    if (target.dataset.busy) return;
    target.dataset.busy = '1';
    try { await handler(target, event); } catch (error) { toast(error.message, 'bad'); } finally { delete target.dataset.busy; }
  });
}

export function forms(root, map) {
  root.addEventListener('submit', async (event) => {
    const form = event.target.closest('form[data-f]');
    if (!form || !map[form.dataset.f]) return;
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button) button.disabled = true;
    try { await map[form.dataset.f](Object.fromEntries(new FormData(form)), form); } catch (error) { toast(error.message, 'bad'); } finally { if (button) button.disabled = false; }
  });
}

// For forms inside dialogs: blocks a second click while saving, and marks every try as the same request.
export function onSubmit(form, handler, once = onceKey()) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = form.querySelector('[type=submit]');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try { await handler(new FormData(form), once); } catch (error) { toast(error.message, 'bad'); } finally { if (button) button.disabled = false; }
  });
}

export function modal(title, html, setup) {
  const dialog = document.createElement('dialog');
  dialog.innerHTML = `<div class="dialog-head"><h2>${title}</h2><button class="close" type="button" aria-label="Close">✕</button></div>${html}`;
  document.body.append(dialog);
  const close = () => dialog.close();
  $('.close', dialog).addEventListener('click', close);
  dialog.addEventListener('click', (event) => { if (event.target === dialog) close(); });
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
  setup?.(dialog, close);
  return dialog;
}

export function locate() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Location is not available here. Search by city instead.')); return; }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lon: coords.longitude }),
      () => reject(new Error('Location is off. Search by city instead.')),
      { enableHighAccuracy: false, timeout: 9000, maximumAge: 300000 },
    );
  });
}

export function resizeImage(file, maxSide = 1400) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { reject(new Error('Use a JPG, PNG or WebP photo.')); return; }
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(image.width * scale);
      canvas.height = Math.round(image.height * scale);
      canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      const webp = canvas.toDataURL('image/webp', 0.82);
      // Browsers that cannot write WebP return a PNG instead, so use JPEG there.
      resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', 0.84));
    };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Could not read that photo.')); };
    image.src = url;
  });
}

export const cartCount = () => Object.values(state.cart).reduce((sum, qty) => sum + qty, 0);
export function saveCart() {
  writeJson('pawst-cart', state.cart);
  document.dispatchEvent(new CustomEvent('pawst:me'));
}
