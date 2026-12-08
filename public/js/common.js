// Ортақ көмекші функциялар (басты бет пен әкімші панелі үшін)

// DOM элементін қауіпсіз құру: мәтін әрқашан textContent арқылы қойылады (XSS жоқ)
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value === null || value === undefined) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style' && typeof value === 'object') {
      for (const [prop, v] of Object.entries(value)) el.style.setProperty(prop, v);
    }
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else el.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

class ApiError extends Error {
  constructor(message, status, fields) {
    super(message);
    this.status = status;
    this.fields = fields || {};
  }
}

async function api(url, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('Серверге қосылу мүмкін болмады', 0);
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `Қате ${res.status}`, res.status, data.fields);
  return data;
}

function toast(message, kind = 'info') {
  let box = document.getElementById('toasts');
  if (!box) {
    box = h('div', { id: 'toasts', 'aria-live': 'polite' });
    document.body.append(box);
  }
  const el = h('div', { class: `toast toast-${kind}` }, message);
  box.append(el);
  setTimeout(() => el.classList.add('hide'), 3500);
  setTimeout(() => el.remove(), 4000);
}

// Форма өрістерінің астына сервер қайтарған қателерді шығару
function showFieldErrors(form, fields = {}) {
  form.querySelectorAll('.field-error').forEach((el) => { el.textContent = ''; });
  for (const [name, message] of Object.entries(fields)) {
    const slot = form.querySelector(`[data-error-for="${name}"]`);
    if (slot) slot.textContent = message;
  }
}

// Пайдаланушы өрісті түзете бастағанда оның қатесін өшіру
document.addEventListener('input', (e) => {
  const field = e.target.closest('label, fieldset');
  const slot = field?.querySelector('.field-error');
  if (slot) slot.textContent = '';
});

function typeBadge(type) {
  return h('span', { class: 'badge', style: { '--c': type.color } }, `${type.icon} ${type.name}`);
}

// SQLite UTC уақытын жергілікті уақытқа айналдыру
function formatDate(sqlUtc) {
  if (!sqlUtc) return '';
  const d = new Date(`${sqlUtc.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? sqlUtc : d.toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
}

function formatDistance(km) {
  return km < 1 ? `${Math.round(km * 1000)} м` : `${km.toFixed(1)} км`;
}

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> қатысушылары';
const AKTAU_CENTER = [43.664, 51.172];
