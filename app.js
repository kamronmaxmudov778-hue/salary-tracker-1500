/* ═══════════════════════════════════════════════════════════════
   ОБОРОТ v1.0 · личный учёт доходов и расходов
   Ванильный JS · localStorage · SVG-графики · WebAudio-отклик
   ═══════════════════════════════════════════════════════════════ */
'use strict';

/* ───────────────────────── утилиты ───────────────────────── */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const escReg = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n, forms) => { const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return forms[0];
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return forms[1];
  return forms[2]; };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const REDUCED = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmtMoney(n, sign = '') {
  const abs = Math.abs(n);
  const body = Number.isInteger(abs) ? nf0.format(abs) : nf2.format(abs);
  const pref = sign === '+' ? '+' : (sign === '−' || n < 0) ? '−' : '';
  return `${pref}${body} ₽`;
}
function fmtCompact(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace('.', ',').replace(',0', '') + ' млн';
  if (a >= 1e3) return Math.round(n / 1e3) + 'к';
  return String(Math.round(n));
}
function parseAmount(s) {
  const v = parseFloat(String(s).replace(/[\s\u00A0\u2009]/g, '').replace(',', '.'));
  if (!isFinite(v) || v <= 0 || v > 999999999) return null;
  return Math.round(v * 100) / 100;
}
const pad2 = n => String(n).padStart(2, '0');
const dkey = (y, m, d) => `${y}-${pad2(m)}-${pad2(d)}`;
function todayKey() { const t = new Date(); return dkey(t.getFullYear(), t.getMonth() + 1, t.getDate()); }
function monthKeyOf(dateStr) { return dateStr.slice(0, 7); }
function currentMonthKey() { return todayKey().slice(0, 7); }
function shiftMonth(key, delta) { const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1); return dkey(d.getFullYear(), d.getMonth() + 1, 1).slice(0, 7); }
function monthLabel(key, short = false) { const [y, m] = key.split('-').map(Number);
  const s = new Date(y, m - 1, 1).toLocaleDateString('ru-RU', { month: short ? 'short' : 'long' }).replace('.', '');
  return short ? s : `${cap(s)} ${y}`; }
function daysInMonth(key) { const [y, m] = key.split('-').map(Number); return new Date(y, m, 0).getDate(); }
function fmtDate(dateStr, mode = 'short') {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (mode === 'full') return cap(dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' }));
  if (mode === 'col') return dt.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' }).replace('.', '');
  const opts = { day: 'numeric', month: 'long' };
  if (y !== new Date().getFullYear()) opts.year = 'numeric';
  return dt.toLocaleDateString('ru-RU', opts);
}
function relDayLabel(dateStr) {
  const t = todayKey();
  const y = new Date(); y.setDate(y.getDate() - 1);
  const yk = dkey(y.getFullYear(), y.getMonth() + 1, y.getDate());
  if (dateStr === t) return `Сегодня · ${fmtDate(dateStr)}`;
  if (dateStr === yk) return `Вчера · ${fmtDate(dateStr)}`;
  return cap(fmtDate(dateStr));
}
function fmtStamp(iso) {
  try { return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
  catch (e) { return '—'; }
}

/* ───────────────────────── иконки ───────────────────────── */
const ICONS = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M4 12l5 5L20 7"/>',
  edit: '<path d="M4 20l4-1L20 7l-3-3L5 16l-1 4z"/>',
  trash: '<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13M10 11v6M14 11v6"/>',
  grip: '<g fill="currentColor" stroke="none"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></g>',
  repeat: '<path d="M17 2l4 4-4 4M21 6H8a5 5 0 0 0-5 5M7 22l-4-4 4-4M3 18h13a5 5 0 0 0 5-5"/>',
  upR: '<path d="M7 17L17 7M9 7h8v8"/>',
  downR: '<path d="M7 7l10 10M17 9v8H9"/>',
  undo: '<path d="M8 6L4 10l4 4M4 10h10a5 5 0 0 1 0 10h-3"/>',
  warn: '<path d="M12 3l10 18H2L12 3zM12 10v5M12 18.2v.3"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.8v.3"/>',
  soundOn: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/>',
  soundOff: '<path d="M4 10v4h4l5 4V6L8 10H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'
};
const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;

/* ───────────────────────── категории ───────────────────────── */
const EXPENSE_CATS = [
  { id: 'rent',          name: 'Аренда',            icon: '🏠', color: '#8B7CFF' },
  { id: 'utilities',     name: 'Коммуналка',        icon: '💡', color: '#4DA6FF' },
  { id: 'groceries',     name: 'Продукты',          icon: '🛒', color: '#FFB020' },
  { id: 'subscriptions', name: 'Подписки',          icon: '🔁', color: '#F45BC7' },
  { id: 'transport',     name: 'Транспорт',         icon: '🚇', color: '#2DD4BF' },
  { id: 'cafe',          name: 'Кафе и рестораны',  icon: '☕', color: '#FF7A45' },
  { id: 'health',        name: 'Здоровье',          icon: '💊', color: '#FF5C7A' },
  { id: 'fun',           name: 'Развлечения',       icon: '🎬', color: '#FFDE59' },
  { id: 'other_exp',     name: 'Прочее',            icon: '📦', color: '#93A8B3' }
];
const INCOME_CATS = [
  { id: 'salary',    name: 'Зарплата',    icon: '💼', color: '#B7F542' },
  { id: 'freelance', name: 'Подработка',  icon: '💻', color: '#2DD4BF' },
  { id: 'bonus',     name: 'Премия',      icon: '🎯', color: '#FFDE59' },
  { id: 'invest',    name: 'Инвестиции',  icon: '📈', color: '#4DA6FF' },
  { id: 'gift',      name: 'Подарки',     icon: '🎁', color: '#F45BC7' },
  { id: 'other_inc', name: 'Прочее',      icon: '🧾', color: '#93A8B3' }
];
const CAT_MAP = {};
EXPENSE_CATS.forEach(c => CAT_MAP[c.id] = { ...c, type: 'expense' });
INCOME_CATS.forEach(c => CAT_MAP[c.id] = { ...c, type: 'income' });
const catOf = id => CAT_MAP[id] || { id, name: 'Без категории', icon: '❔', color: '#93A8B3', type: 'expense' };

/* ───────────────────────── хранилище и авторизация (Turso/SQLite API + localStorage) ───────────────────────── */
const KEY = 'oborot-v1';
const USE_API = location.protocol.startsWith('http');
let storageOK = true;
let currentUser = null;
let authMode = 'login';

const storageKey = () => (currentUser ? `${KEY}:${currentUser.id}` : KEY);

function serializeState() {
  return JSON.stringify({
    tx: state.tx, manualOrder: state.manualOrder, views: state.views,
    budget: state.budget, sound: state.sound, sort: state.ui.sort, welcomeSeen: state.welcomeSeen
  });
}
function loadStored() {
  try { const raw = localStorage.getItem(storageKey()); return raw ? JSON.parse(raw) : null; }
  catch (e) { storageOK = false; return null; }
}
async function fetchCurrentUser() {
  if (!USE_API) return null;
  try {
    const res = await fetch('/api/auth/me', { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.user ? data.user : null;
  } catch (e) { return null; }
}
async function loadFromServer() {
  if (!USE_API || !currentUser) return null;
  try {
    const res = await fetch('/api/state', { cache: 'no-store' });
    if (res.status === 401) { showAuthScreen('login'); return null; }
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.state ? data.state : null;
  } catch (e) { return null; }
}
function saveNow() {
  if (USE_API && !currentUser) return Promise.resolve();
  const payload = serializeState();
  try { localStorage.setItem(storageKey(), payload); }
  catch (e) {
    if (storageOK) { storageOK = false; toast('Хранилище недоступно — данные живут только до перезагрузки.', { kind: 'warning', duration: 8000 }); }
  }
  if (USE_API && currentUser) {
    return fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    }).catch(() => {});
  }
  return Promise.resolve();
}
let saveTimer = null;
const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => { saveTimer = null; saveNow(); }, 150); };

/* ───────────────────────── демо-данные ───────────────────────── */
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function buildSeed() {
  const rnd = mulberry32(20261214);
  const ri = (a, b) => Math.round((a + rnd() * (b - a)) / 10) * 10;
  const pick = arr => arr[Math.floor(rnd() * arr.length)];
  const now = new Date(); const tk = todayKey();
  const tx = []; let seq = 0;
  const stores = ['Пятёрочка', 'ВкусВилл', 'Перекрёсток', 'Магнит', 'Лента'];
  const cafes = ['Кофе с собой', 'Бизнес-ланч', 'Пекарня «Булка»', 'Кофейня «Скуратов»', 'Завтрак в кафе'];
  for (let off = -3; off <= 0; off++) {
    const base = new Date(now.getFullYear(), now.getMonth() + off, 1);
    const y = base.getFullYear(), m = base.getMonth() + 1;
    const mName = base.toLocaleDateString('ru-RU', { month: 'long' });
    const add = (day, type, categoryId, title, amount, rec = false, note = '') => {
      const date = dkey(y, m, day);
      if (date > tk) return;
      tx.push({ id: uid(), type, categoryId, title, amount, date, recurring: rec, note,
        createdAt: new Date(y, m - 1, day, 12, seq++ % 55).toISOString(),
        updatedAt: new Date(y, m - 1, day, 12, seq % 55).toISOString() });
    };
    add(1, 'expense', 'rent', 'Аренда квартиры', 45000, true, 'договор до июня 2027');
    add(3, 'expense', 'health', 'Фитнес · абонемент', 2900, true);
    add(5, 'expense', 'subscriptions', 'Яндекс Плюс', 399, true);
    add(7, 'expense', 'utilities', 'Интернет · Ростелеком', 750, true);
    add(10, 'expense', 'utilities', 'ЖКХ · квитанция', ri(7200, 8300), true, `квитанция за ${mName}`);
    add(12, 'expense', 'subscriptions', 'iCloud · 200 ГБ', 149, true);
    add(18, 'expense', 'subscriptions', 'Telegram Premium', 299, true);
    add(22, 'expense', 'subscriptions', 'Литрес · подписка', 349, true);
    add(5, 'income', 'salary', 'Зарплата · аванс', 52000, true);
    add(20, 'income', 'salary', 'Зарплата · вторая часть', 68000, true);
    add(2, 'income', 'other_inc', 'Кэшбэк по карте', ri(700, 1500), false, 'за прошлый месяц');
    [2, 6, 9, 13, 17, 21, 25, 29].forEach((d, i) =>
      add(d, 'expense', 'groceries', `Продукты · ${stores[(i + m) % stores.length]}`, ri(900, 3200), false, i === 2 ? 'по акции' : ''));
    [4, 8, 15, 22, 27].forEach(d => add(d, 'expense', 'cafe', pick(cafes), ri(220, 650)));
    add(6, 'expense', 'transport', 'Тройка · пополнение', 1200);
    [5, 19].forEach(d => add(d, 'expense', 'transport', 'Такси · вечер', ri(350, 750)));
    add(14, 'expense', 'fun', 'Кино · билеты', ri(900, 1400), false, off === 0 ? 'премьера, с Машей' : '');
    if (off === -3 || off === -1) add(23, 'expense', 'fun', 'Книги · Читай-город', ri(620, 980));
    add(9, 'expense', 'health', 'Аптека · витамины', ri(420, 890));
    add(15, 'income', 'invest', 'Дивиденды · брокерский счёт', off === -3 ? 1980 : 2140);
    if (off === -3) add(16, 'income', 'freelance', 'Фриланс · лендинг кофейни', 18000, false, 'проект на 2 недели');
    if (off === -2) { add(19, 'income', 'gift', 'Подарок на день рождения', 5000);
      add(21, 'expense', 'other_exp', 'Одежда · джинсы', 4900); }
    if (off === -1) { add(9, 'income', 'freelance', 'Фриланс · правки сайта', 12500);
      add(14, 'expense', 'other_exp', 'Подарок маме', 3500); }
    if (off === 0) { add(10, 'income', 'bonus', 'Премия · годовая', 30000, false, 'по итогам года 🎄');
      add(11, 'income', 'freelance', 'Консультация · продуктовый дизайн', 8000);
      add(13, 'expense', 'other_exp', 'Подарки · Новый год', 1800); }
  }
  tx.sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  return tx;
}
function defaultViews() {
  return [
    { id: 'v-default', locked: true, name: 'Этот месяц', f: { period: '$current', type: 'all', cat: 'all', q: '', sort: 'date-desc' } },
    { id: 'v-subs', name: 'Подписки', f: { period: 'all', type: 'expense', cat: 'subscriptions', q: '', sort: 'date-desc' } },
    { id: 'v-biginc', name: 'Доходы · крупные', f: { period: 'all', type: 'income', cat: 'all', q: '', sort: 'amount-desc' } }
  ];
}

/* ───────────────────────── состояние ───────────────────────── */
const state = {
  tx: [], manualOrder: [], views: [], budget: 100000, sound: true, welcomeSeen: false,
  ui: { page: 'home', period: currentMonthKey(), type: 'all', cat: 'all', q: '', sort: 'date-desc',
        donutMode: 'expense', subsExpanded: false, selected: new Set(), drawerId: null }
};
let lastVisible = [], flashId = null, suppressClick = 0, editingId = null;
let formType = 'expense', formCat = 'groceries', drag = null;

/* ───────────────────────── звук ───────────────────────── */
const sfx = (() => {
  let ctx = null, master = null;
  function ensure() {
    if (!state.sound) return null;
    try {
      if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        ctx = new AC(); master = ctx.createGain(); master.gain.value = .85; master.connect(ctx.destination); }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }
  function tone(f, { type = 'sine', dur = .15, vol = .15, slide = null, delay = 0 } = {}) {
    const c = ensure(); if (!c) return;
    try {
      const t0 = c.currentTime + delay;
      const o = c.createOscillator(), g = c.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t0);
      if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + dur);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(vol, t0 + .012);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
      o.connect(g); g.connect(master); o.start(t0); o.stop(t0 + dur + .05);
    } catch (e) {}
  }
  return {
    tick: () => tone(1500, { type: 'square', dur: .03, vol: .04 }),
    open: () => tone(540, { slide: 860, dur: .1, vol: .07 }),
    close: () => tone(760, { slide: 520, dur: .09, vol: .06 }),
    income: () => { tone(1046, { dur: .12, vol: .16 }); tone(1568, { dur: .14, vol: .14, delay: .07 }); tone(2093, { dur: .2, vol: .1, delay: .14 }); },
    expense: () => { tone(220, { slide: 140, dur: .2, vol: .2 }); tone(110, { type: 'triangle', dur: .22, vol: .12, delay: .02 }); },
    del: () => tone(340, { slide: 150, type: 'sawtooth', dur: .16, vol: .07 }),
    undo: () => { tone(523, { dur: .1, vol: .12 }); tone(659, { dur: .1, vol: .12, delay: .07 }); tone(784, { dur: .18, vol: .12, delay: .14 }); },
    err: () => { tone(170, { type: 'square', dur: .09, vol: .09 }); tone(140, { type: 'square', dur: .12, vol: .09, delay: .11 }); },
    pop: () => tone(880, { slide: 1320, dur: .09, vol: .09 })
  };
})();

/* ───────────────────────── тосты ───────────────────────── */
const KIND_ICON = { success: 'check', expense: 'downR', info: 'info', warning: 'warn', danger: 'trash' };
function toast(msg, { kind = 'info', action = null, duration = 5200 } = {}) {
  const holder = $('toasts');
  const el = document.createElement('div');
  el.className = `toast t-${kind}`;
  el.innerHTML = `<span class="toast-icon">${icon(KIND_ICON[kind] || 'info')}</span>
    <div class="toast-msg">${msg}</div>
    ${action ? `<button class="toast-action" type="button">${esc(action.label)}</button>` : ''}
    <button class="toast-close" type="button" aria-label="Закрыть">${icon('x')}</button>
    <i class="toast-bar" style="animation-duration:${duration}ms"></i>`;
  holder.appendChild(el);
  while (holder.children.length > 4) holder.firstChild.remove();
  let remaining = duration, start = Date.now();
  const dismiss = () => { el.classList.add('out'); setTimeout(() => el.remove(), 220); };
  let timer = setTimeout(dismiss, remaining);
  el.addEventListener('mouseenter', () => { clearTimeout(timer); remaining -= Date.now() - start; el.classList.add('paused'); });
  el.addEventListener('mouseleave', () => { start = Date.now(); timer = setTimeout(dismiss, Math.max(remaining, 600)); el.classList.remove('paused'); });
  el.querySelector('.toast-close').addEventListener('click', () => { clearTimeout(timer); dismiss(); });
  if (action) el.querySelector('.toast-action').addEventListener('click', () => { clearTimeout(timer); dismiss(); action.fn(); });
  return el;
}

/* ───────────────────────── выборки ───────────────────────── */
const byId = id => state.tx.find(t => t.id === id);
function matches(t, q) {
  const s = q.toLowerCase();
  return t.title.toLowerCase().includes(s) || (t.note || '').toLowerCase().includes(s) ||
    catOf(t.categoryId).name.toLowerCase().includes(s);
}
function getVisible() {
  const ui = state.ui;
  let rows = state.tx.filter(t =>
    (ui.period === 'all' || monthKeyOf(t.date) === ui.period) &&
    (ui.type === 'all' || t.type === ui.type) &&
    (ui.cat === 'all' || t.categoryId === ui.cat) &&
    (!ui.q || matches(t, ui.q)));
  const byDate = (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt);
  switch (ui.sort) {
    case 'date-asc': rows.sort((a, b) => -byDate(a, b)); break;
    case 'amount-desc': rows.sort((a, b) => b.amount - a.amount || byDate(a, b)); break;
    case 'amount-asc': rows.sort((a, b) => a.amount - b.amount || byDate(a, b)); break;
    case 'category': rows.sort((a, b) => catOf(a.categoryId).name.localeCompare(catOf(b.categoryId).name, 'ru') || byDate(a, b)); break;
    case 'manual': { const idx = new Map(state.manualOrder.map((id, i) => [id, i]));
      rows.sort((a, b) => (idx.get(a.id) ?? 1e9) - (idx.get(b.id) ?? 1e9) || byDate(a, b)); break; }
    default: rows.sort(byDate);
  }
  return rows;
}
function monthsList() {
  const set = new Set(state.tx.map(t => monthKeyOf(t.date)));
  set.add(currentMonthKey());
  return [...set].sort();
}
function totalsFor(period) {
  let inc = 0, exp = 0;
  state.tx.forEach(t => { if (period === 'all' || monthKeyOf(t.date) === period)
    t.type === 'income' ? inc += t.amount : exp += t.amount; });
  return { inc, exp, bal: inc - exp };
}
function monthTotals(key) { return totalsFor(key); }
function breakdown(type, period) {
  const map = new Map();
  state.tx.forEach(t => { if (t.type === type && (period === 'all' || monthKeyOf(t.date) === period))
    map.set(t.categoryId, (map.get(t.categoryId) || 0) + t.amount); });
  return [...map.entries()].map(([id, sum]) => ({ cat: catOf(id), sum })).sort((a, b) => b.sum - a.sum);
}
function ensureVisible(t) {
  const ui = state.ui;
  if (ui.period !== 'all' && ui.period !== monthKeyOf(t.date)) ui.period = monthKeyOf(t.date);
  if (ui.type !== 'all' && ui.type !== t.type) ui.type = 'all';
  if (ui.cat !== 'all' && ui.cat !== t.categoryId) ui.cat = 'all';
  if (ui.q && !matches(t, ui.q)) ui.q = '';
}

/* ───────────────────────── анимация чисел ───────────────────────── */
function animateNumber(el, to, sign = '') {
  const from = el._val || 0; el._val = to;
  if (el._raf) cancelAnimationFrame(el._raf);
  if (REDUCED || from === to) { el.textContent = fmtMoney(to, sign); return; }
  const t0 = performance.now(), dur = 520;
  const step = now => {
    const p = clamp((now - t0) / dur, 0, 1), e = 1 - Math.pow(1 - p, 3);
    el.textContent = fmtMoney(from + (to - from) * e, sign);
    if (p < 1) el._raf = requestAnimationFrame(step); else el._raf = 0;
  };
  el._raf = requestAnimationFrame(step);
}

/* ───────────────────────── спарклайны ───────────────────────── */
function spark(el, values, color, area = true) {
  const W = 120, H = 36, P = 3;
  if (!values.length) values = [0, 0];
  if (values.length === 1) values = [values[0], values[0]];
  const min = Math.min(...values, 0), max = Math.max(...values, 1);
  const span = max - min || 1;
  const pts = values.map((v, i) => [P + i * (W - 2 * P) / (values.length - 1), H - P - (v - min) / span * (H - 2 * P)]);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
  const gid = el.id + '-g';
  el.innerHTML = `
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${color}" stop-opacity=".35"/><stop offset="1" stop-color="${color}" stop-opacity="0"/>
    </linearGradient></defs>
    ${area ? `<path d="${line}L${pts[pts.length - 1][0].toFixed(1)},${H}L${pts[0][0].toFixed(1)},${H}Z" fill="url(#${gid})"/>` : ''}
    <path d="${line}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
}

/* ───────────────────────── рендер: сводка ───────────────────────── */
function renderStats() {
  const ui = state.ui, cur = currentMonthKey();
  const t = totalsFor(ui.period);
  const label = ui.period === 'all' ? 'Всё время' : monthLabel(ui.period);
  document.querySelectorAll('.js-period').forEach(el => el.textContent = label);
  animateNumber($('stat-income'), t.inc);
  animateNumber($('stat-expense'), t.exp);
  const balEl = $('stat-balance');
  balEl.classList.toggle('pos', t.bal >= 0); balEl.classList.toggle('neg', t.bal < 0);
  animateNumber(balEl, t.bal, t.bal > 0 ? '+' : '');
  const sav = $('stat-savings');
  if (t.inc > 0 && t.bal >= 0) sav.innerHTML = `<span class="delta-good">Норма сбережений ${Math.round(t.bal / t.inc * 100)}%</span>`;
  else if (t.bal < 0) sav.innerHTML = `<span class="delta-bad">Перерасход ${fmtMoney(-t.bal)}</span>`;
  else sav.innerHTML = `<span class="delta-neutral">${t.exp > 0 ? 'Нет доходов в периоде' : 'Нет операций в периоде'}</span>`;

  const deltaHTML = (curV, prevV, goodWhenUp) => {
    if (ui.period === 'all') return `<span class="delta-neutral">за всё время</span>`;
    const prevKey = shiftMonth(ui.period, -1);
    if (prevV <= 0) return `<span class="delta-neutral">в прошлом месяце — нет данных</span>`;
    const pct = (curV - prevV) / prevV * 100;
    if (Math.abs(pct) < .05) return `<span class="delta-neutral">на уровне прошлого месяца</span>`;
    const up = pct > 0, good = up === goodWhenUp;
    return `<span class="${good ? 'delta-good' : 'delta-bad'}">${icon(up ? 'upR' : 'downR')}${up ? '+' : '−'}${Math.abs(pct).toFixed(1).replace('.', ',')}%</span>
      <span class="delta-neutral">к ${monthLabel(prevKey, true)}</span>`;
  };
  if (ui.period === 'all') {
    $('delta-income').innerHTML = `<span class="delta-neutral">за всё время</span>`;
    $('delta-expense').innerHTML = `<span class="delta-neutral">за всё время</span>`;
  } else {
    const prev = monthTotals(shiftMonth(ui.period, -1));
    $('delta-income').innerHTML = deltaHTML(t.inc, prev.inc, true);
    $('delta-expense').innerHTML = deltaHTML(t.exp, prev.exp, false);
  }

  const months = monthsList().slice(-6);
  spark($('spark-income'), months.map(k => monthTotals(k).inc), '#4B79B8');
  spark($('spark-expense'), months.map(k => monthTotals(k).exp), '#BA4A48');
  spark($('spark-balance'), dailyBalance(), '#8AB24C');

  /* мини-кольца в KPI (как в референсе) */
  const expPct = t.inc > 0 ? clamp(t.exp / t.inc * 100, 0, 100) : (t.exp > 0 ? 100 : 0);
  const savPct = t.inc > 0 && t.bal > 0 ? clamp(t.bal / t.inc * 100, 0, 100) : 0;
  const miniRing = (pct, color, txtColor = color) => {
    const r = 18, c = 2 * Math.PI * r, dash = (pct / 100) * c;
    return `<svg viewBox="0 0 46 46" class="mr-svg"><circle cx="23" cy="23" r="${r}" fill="none" stroke="#E8EFF3" stroke-width="5"/><circle cx="23" cy="23" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-dasharray="${dash.toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 23 23)" stroke-linecap="round"/></svg><span class="mr-txt mono" style="color:${txtColor}">${pct.toFixed(1).replace('.', ',')}%</span>`;
  };
  if ($('ring-expense')) $('ring-expense').innerHTML = miniRing(expPct, '#BA4A48');
  if ($('ring-balance')) $('ring-balance').innerHTML = miniRing(savPct, t.bal >= 0 ? '#8AB24C' : '#BA4A48', t.bal >= 0 ? '#557A20' : '#BA4A48');

  /* горизонтальная диаграмма сравнения Доходы / Расходы / Баланс */
  const hbar = $('hbar-chart');
  if (hbar) {
    const maxH = Math.max(1, t.inc, t.exp, Math.abs(t.bal));
    const rows = [
      { label: 'Доходы', val: t.inc, color: '#4B79B8', text: fmtMoney(t.inc) },
      { label: 'Расходы', val: t.exp, color: '#BA4A48', text: fmtMoney(t.exp) },
      { label: 'Баланс', val: Math.max(0, t.bal), color: t.bal >= 0 ? '#8AB24C' : '#BA4A48', text: fmtMoney(t.bal, t.bal > 0 ? '+' : '') }
    ];
    hbar.innerHTML = rows.map(r => `<div class="hbar-row">
      <span class="hbar-lbl">${r.label}</span>
      <div class="hbar-track"><i style="width:${(r.val / maxH * 100).toFixed(1)}%;background:${r.color}"></i></div>
      <span class="hbar-val mono">${r.text}</span>
    </div>`).join('');
  }

  /* бюджет — всегда текущий месяц */
  const spent = monthTotals(cur).exp, limit = state.budget;
  $('budget-month').textContent = monthLabel(cur, true);
  $('budget-spent').textContent = fmtMoney(spent);
  $('budget-limit').textContent = fmtMoney(limit);
  const pct = limit > 0 ? spent / limit * 100 : 0;
  const fill = $('budget-fill');
  fill.style.width = clamp(pct, 0, 100) + '%';
  fill.classList.toggle('warn', pct >= 75 && pct < 100);
  fill.classList.toggle('over', pct >= 100);
  const card = fill.closest('.budget-inline, .stat-card'); if (card) card.classList.toggle('over', pct >= 100);
  const daysLeft = daysInMonth(cur) - new Date().getDate() + 1;
  $('budget-note').innerHTML = pct >= 100
    ? `Превышение на ${fmtMoney(spent - limit)}`
    : `Осталось ${fmtMoney(limit - spent)} · ${daysLeft} дн.`;
}
function dailyBalance() {
  const ui = state.ui, tk = todayKey();
  let key = ui.period === 'all' ? currentMonthKey() : ui.period;
  const dim = daysInMonth(key);
  const lastDay = key === currentMonthKey() ? new Date().getDate() : dim;
  const sums = new Array(lastDay).fill(0);
  state.tx.forEach(t => { if (monthKeyOf(t.date) === key) {
    const d = parseInt(t.date.slice(8), 10);
    if (d <= lastDay) sums[d - 1] += t.type === 'income' ? t.amount : -t.amount; } });
  let acc = 0; return sums.map(v => acc += v);
}

/* ───────────────────────── рендер: денежный поток ───────────────────────── */
let cfMonths = [];
function renderCashflow() {
  const svg = $('cashflow');
  svg.classList.remove('grown');
  cfMonths = monthsList().slice(-6);
  const data = cfMonths.map(k => ({ key: k, ...monthTotals(k) }));
  $('cashflow-sub').textContent = cfMonths.length
    ? `${monthLabel(cfMonths[0], true)} — ${monthLabel(cfMonths[cfMonths.length - 1], true)} ${cfMonths[cfMonths.length - 1].slice(0, 4)}` : '';
  const W = 560, H = 240, L = 46, R = 10, T = 24, B = 30;
  const pw = W - L - R, ph = H - T - B;
  const max = Math.max(1, ...data.map(d => Math.max(d.inc, d.exp))) * 1.12;
  const slot = pw / Math.max(data.length, 1);
  const bw = Math.min(20, slot * .22);
  let g = `<defs>
    <linearGradient id="gInc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5B89C7"/><stop offset="1" stop-color="#3E6BA8"/></linearGradient>
    <linearGradient id="gExp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#C95957"/><stop offset="1" stop-color="#A83E3C"/></linearGradient>
  </defs>`;
  for (let s = 0; s <= 4; s++) {
    const y = T + ph - ph * s / 4;
    g += `<line class="cf-grid" x1="${L}" y1="${y}" x2="${W - R}" y2="${y}"/>
      <text class="cf-label" x="${L - 7}" y="${y + 3}" text-anchor="end">${fmtCompact(max * s / 4)}</text>`;
  }
  const linePts = [];
  data.forEach((d, i) => {
    const cx = L + slot * i + slot / 2;
    const hI = d.inc / max * ph, hE = d.exp / max * ph;
    const balClamped = Math.max(0, d.bal);
    const py = T + ph - (balClamped / max * ph);
    linePts.push([cx, py, d.bal]);
    const active = state.ui.period === d.key;
    g += `<rect class="cf-col" data-i="${i}" x="${L + slot * i}" y="${T}" width="${slot}" height="${ph + B - 6}" tabindex="0" role="button" aria-label="${monthLabel(d.key)}: доходы ${fmtMoney(d.inc)}, расходы ${fmtMoney(d.exp)}"/>
      <rect class="cf-bar" style="--bd:${i * .07}s" x="${cx - bw - 2}" y="${T + ph - hI}" width="${bw}" height="${Math.max(hI, 0)}" rx="3" fill="url(#gInc)"/>
      <rect class="cf-bar" style="--bd:${i * .07 + .04}s" x="${cx + 2}" y="${T + ph - hE}" width="${bw}" height="${Math.max(hE, 0)}" rx="3" fill="url(#gExp)"/>
      <text class="cf-val" x="${cx - bw / 2 - 2}" y="${T + ph - hI - 5}" text-anchor="middle">${d.inc ? fmtCompact(d.inc) : ''}</text>
      <text class="cf-val" x="${cx + bw / 2 + 2}" y="${T + ph - hE - 5}" text-anchor="middle">${d.exp ? fmtCompact(d.exp) : ''}</text>
      <text class="cf-month${active ? ' active' : ''}" x="${cx}" y="${H - 8}" text-anchor="middle">${monthLabel(d.key, true)}</text>
      ${active ? `<circle cx="${cx}" cy="${H - 2.5}" r="2.5" fill="#4B79B8"/>` : ''}`;
  });
  if (linePts.length > 1) {
    const pathD = linePts.map((pt, idx) => `${idx ? 'L' : 'M'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ');
    g += `<path d="${pathD}" fill="none" stroke="#8AB24C" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  linePts.forEach(([cx, py]) => {
    g += `<circle cx="${cx.toFixed(1)}" cy="${py.toFixed(1)}" r="3.5" fill="#FFFFFF" stroke="#8AB24C" stroke-width="2"/>`;
  });
  svg.innerHTML = g;
  requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add('grown')));
}
function cfTipShow(i, x, y) {
  const d = cfMonths[i] ? { key: cfMonths[i], ...monthTotals(cfMonths[i]) } : null;
  if (!d) return;
  const tip = $('cashflow-tip'), wrap = $('cashflow-wrap');
  tip.innerHTML = `<b>${monthLabel(d.key)}</b><br>
    <span class="ti">Доходы&nbsp;&nbsp;${fmtMoney(d.inc)}</span><br>
    <span class="te">Расходы&nbsp;${fmtMoney(d.exp)}</span><br>
    Итог&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;<b>${fmtMoney(d.bal, d.bal > 0 ? '+' : '')}</b>`;
  tip.hidden = false;
  const wr = wrap.getBoundingClientRect();
  tip.style.left = clamp(x - wr.left - 85, 4, wr.width - 182) + 'px';
  tip.style.top = clamp(y - wr.top - tip.offsetHeight - 12, 2, wr.height - 40) + 'px';
}

/* ───────────────────────── рендер: структура ───────────────────────── */
function renderDonut() {
  const mode = state.ui.donutMode;
  $('donut-title').textContent = mode === 'expense' ? 'Структура расходов' : 'Структура доходов';
  $('donut-seg').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
  const rows = breakdown(mode, state.ui.period);
  const total = rows.reduce((s, r) => s + r.sum, 0);
  const svg = $('donut'), C = 2 * Math.PI * 74;
  const periodShort = state.ui.period === 'all' ? 'всё время' : monthLabel(state.ui.period, true);
  $('donut-total').textContent = fmtMoney(total);
  $('donut-label').textContent = (mode === 'expense' ? 'расходы' : 'доходы') + ' · ' + periodShort;
  if (!total) {
    svg.innerHTML = `<circle cx="100" cy="100" r="74" fill="none" stroke="#E5ECF0" stroke-width="26"/>`;
    $('donut-legend').innerHTML = `<div class="dl-empty">Нет ${mode === 'expense' ? 'расходов' : 'доходов'} в этом периоде</div>`;
    $('donut-total').textContent = '0 ₽';
    return;
  }
  let acc = 0, g = '<g transform="rotate(-90 100 100)">';
  rows.forEach(r => {
    const len = r.sum / total * C;
    const gap = rows.length > 1 && len > 7 ? 2.5 : 0;
    const seg = Math.max(len - gap, .6);
    const active = state.ui.cat === r.cat.id;
    g += `<circle class="donut-seg${active ? ' hl' : ''}" data-cat="${r.cat.id}" cx="100" cy="100" r="74" fill="none"
      stroke="${r.cat.color}" stroke-dasharray="${seg.toFixed(2)} ${(C - seg).toFixed(2)}" stroke-dashoffset="${(-acc).toFixed(2)}"/>`;
    acc += len;
  });
  svg.innerHTML = g + '</g>';
  svg.classList.toggle('dimmed', state.ui.cat !== 'all' && rows.some(r => r.cat.id === state.ui.cat));
  $('donut-legend').innerHTML = rows.map(r => {
    const pct = r.sum / total * 100;
    return `<button class="dl-row${state.ui.cat === r.cat.id ? ' active' : ''}" type="button" data-cat="${r.cat.id}">
      <i class="dl-dot" style="background:${r.cat.color}"></i>
      <span class="dl-name">${r.cat.icon} ${esc(r.cat.name)}</span>
      <span class="dl-sum">${fmtMoney(r.sum)}</span>
      <span class="dl-pct">${pct.toFixed(pct < 10 ? 1 : 0).replace('.', ',')}%</span>
    </button>`;
  }).join('');
}
function donutHover(catId) {
  const svg = $('donut');
  const mode = state.ui.donutMode;
  const rows = breakdown(mode, state.ui.period);
  const total = rows.reduce((s, r) => s + r.sum, 0);
  svg.querySelectorAll('.donut-seg').forEach(s => s.classList.toggle('hl', s.dataset.cat === catId));
  if (catId && total) {
    const r = rows.find(x => x.cat.id === catId);
    if (r) { $('donut-total').textContent = fmtMoney(r.sum);
      $('donut-label').textContent = `${r.cat.name} · ${(r.sum / total * 100).toFixed(1).replace('.', ',')}%`; return; }
  }
  $('donut-total').textContent = fmtMoney(total);
  $('donut-label').textContent = (mode === 'expense' ? 'расходы' : 'доходы') + ' · ' +
    (state.ui.period === 'all' ? 'всё время' : monthLabel(state.ui.period, true));
}

/* ───────────────────────── рендер: подписки ───────────────────────── */
function renderSubs() {
  const key = state.ui.period === 'all' ? currentMonthKey() : state.ui.period;
  const items = state.tx.filter(t => t.type === 'expense' && t.recurring && monthKeyOf(t.date) === key)
    .sort((a, b) => parseInt(a.date.slice(8)) - parseInt(b.date.slice(8)));
  const total = items.reduce((s, t) => s + t.amount, 0);
  $('subs-count').textContent = items.length;
  $('subs-total').textContent = fmtMoney(total);
  const expanded = state.ui.subsExpanded;
  const shown = expanded ? items : items.slice(0, 5);
  $('subs-list').innerHTML = shown.length ? shown.map(t => {
    const c = catOf(t.categoryId);
    return `<button class="subs-item" type="button" data-id="${t.id}">
      <span class="tx-icon" style="background:${rgba(c.color, .13)};border-color:${rgba(c.color, .4)}">${c.icon}</span>
      <span style="min-width:0"><span class="subs-name">${esc(t.title)}</span><br><span class="subs-day">${parseInt(t.date.slice(8), 10)}-го числа</span></span>
      <span class="subs-amt">−${fmtMoney(t.amount)}</span>
    </button>`;
  }).join('') : `<div class="subs-empty">Нет регулярных платежей в этом месяце. Отметьте операцию переключателем «Регулярный платёж».</div>`;
  const more = $('subs-more');
  if (items.length > 5) { more.hidden = false;
    more.textContent = expanded ? 'Свернуть' : `Показать ещё ${items.length - 5}`; }
  else more.hidden = true;
}

/* ───────────────────────── рендер: список ───────────────────────── */
function highlight(text, q) {
  if (!q) return esc(text);
  const parts = String(text).split(new RegExp('(' + escReg(q) + ')', 'ig'));
  return parts.map((p, i) => i % 2 ? `<mark>${esc(p)}</mark>` : esc(p)).join('');
}
function rowHTML(t, i) {
  const c = catOf(t.categoryId);
  const sel = state.ui.selected.has(t.id);
  const note = t.note ? ` · ${esc(t.note)}` : '';
  return `<div class="tx-row${sel ? ' selected' : ''}" data-id="${t.id}" role="listitem" tabindex="0" style="--i:${Math.min(i, 12)}"
      aria-label="${esc(t.title)}, ${t.type === 'income' ? 'доход' : 'расход'} ${fmtMoney(t.amount)}">
    <button class="grip" type="button" data-grip="${t.id}" aria-label="Перетащить для изменения порядка" title="Перетащить">${icon('grip')}</button>
    <label class="check"><input type="checkbox" data-check="${t.id}" ${sel ? 'checked' : ''} aria-label="Выбрать операцию"><span></span></label>
    <span class="tx-icon" style="background:${rgba(c.color, .13)};border-color:${rgba(c.color, .4)}">${c.icon}</span>
    <span class="tx-main">
      <span class="tx-title">${highlight(t.title, state.ui.q)}
        ${t.recurring ? `<span class="rec-badge" title="Регулярный платёж">${icon('repeat')}</span>` : ''}</span>
      <span class="tx-sub"><span class="m-date">${fmtDate(t.date, 'col')} · </span><span class="tx-cat-label" style="color:${c.color}">${esc(c.name)}</span>${note}</span>
    </span>
    <span class="tx-date">${fmtDate(t.date, 'col')}</span>
    <span class="tx-amount ${t.type === 'income' ? 'inc' : 'exp'}">${t.type === 'income' ? '+' : '−'}${fmtMoney(t.amount)}</span>
    <span class="tx-actions">
      <button class="row-btn" type="button" data-act="edit" data-id="${t.id}" title="Редактировать">${icon('edit')}</button>
      <button class="row-btn del" type="button" data-act="del" data-id="${t.id}" title="Удалить">${icon('trash')}</button>
    </span>
  </div>`;
}
function renderList() {
  const list = $('tx-list'), empty = $('empty');
  const rows = getVisible();
  lastVisible = rows;
  $('ops-count').textContent = rows.length;
  if (!rows.length) {
    list.innerHTML = '';
    empty.hidden = false;
    if (!state.tx.length) {
      empty.innerHTML = `<span class="empty-icon">👛</span><h4>Пока пусто</h4>
        <p>Добавьте первую операцию вручную или загрузите демо-данные, чтобы посмотреть, как всё работает.</p>
        <div class="empty-actions"><button class="btn btn-primary" type="button" data-empty="add">＋ Добавить операцию</button>
        <button class="btn btn-ghost" type="button" data-empty="demo">Загрузить демо</button></div>`;
    } else {
      empty.innerHTML = `<span class="empty-icon">🔍</span><h4>Ничего не найдено</h4>
        <p>Попробуйте изменить запрос, период или фильтры — операции на месте.</p>
        <div class="empty-actions"><button class="btn btn-ghost" type="button" data-empty="reset">Сбросить фильтры</button></div>`;
    }
  } else {
    empty.hidden = true;
    let html = '';
    if (state.ui.sort === 'date-desc' || state.ui.sort === 'date-asc') {
      const dayNet = new Map();
      rows.forEach(t => dayNet.set(t.date, (dayNet.get(t.date) || 0) + (t.type === 'income' ? t.amount : -t.amount)));
      let curDate = null;
      rows.forEach((t, i) => {
        if (t.date !== curDate) { curDate = t.date; const net = dayNet.get(t.date);
          html += `<div class="group-head"><span>${relDayLabel(t.date)}</span><span class="mono">${fmtMoney(net, net > 0 ? '+' : '')}</span></div>`; }
        html += rowHTML(t, i);
      });
    } else html = rows.map((t, i) => rowHTML(t, i)).join('');
    list.innerHTML = html;
  }
  if (flashId) {
    const el = list.querySelector(`.tx-row[data-id="${flashId}"]`);
    if (el) { el.classList.add('flash'); el.scrollIntoView({ block: 'nearest', behavior: REDUCED ? 'auto' : 'smooth' }); }
    flashId = null;
  }
  const net = rows.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
  $('foot-count').textContent = `Показано ${rows.length} из ${state.tx.length} ${plural(state.tx.length, ['операции', 'операций', 'операций'])}`;
  const fn = $('foot-net');
  fn.textContent = `Нетто: ${fmtMoney(net, net > 0 ? '+' : '')}`;
  fn.classList.toggle('pos', net >= 0); fn.classList.toggle('neg', net < 0);
  updateSelectionUI();
}
function updateSelectionUI() {
  const sel = state.ui.selected, vis = lastVisible;
  const visSel = vis.filter(t => sel.has(t.id)).length;
  const all = $('check-all');
  all.checked = vis.length > 0 && visSel === vis.length;
  all.indeterminate = visSel > 0 && visSel < vis.length;
  $('bulk-bar').hidden = sel.size === 0;
  $('bulk-count').textContent = sel.size;
}
function clearSelection() { state.ui.selected.clear(); }

/* ───────────────────────── рендер: чипы и контролы ───────────────────────── */
function renderPeriodChips() {
  const months = monthsList();
  const holder = $('period-chips');
  const cur = state.ui.period;
  holder.innerHTML = `<button class="chip${cur === 'all' ? ' active' : ''}" type="button" data-period="all">Весь период</button>` +
    months.map(k => `<button class="chip${cur === k ? ' active' : ''}" type="button" data-period="${k}">${monthLabel(k, true)}${k.slice(0, 4) !== currentMonthKey().slice(0, 4) ? ' ' + k.slice(2, 4) : ''}</button>`).join('');
  const act = holder.querySelector('.chip.active');
  if (act) act.scrollIntoView({ block: 'nearest', inline: 'center', behavior: REDUCED ? 'auto' : 'smooth' });
}
function viewMatches(v) {
  const f = v.f, ui = state.ui;
  const p = f.period === '$current' ? currentMonthKey() : f.period;
  return p === ui.period && f.type === ui.type && f.cat === ui.cat && (f.q || '') === ui.q && f.sort === ui.sort;
}
function renderViews() {
  $('views-chips').innerHTML = state.views.map(v =>
    `<span class="chip${viewMatches(v) ? ' active' : ''}" role="button" tabindex="0" data-view="${v.id}" title="${esc(viewSummary(v.f))}">
      ${esc(v.name)}${v.locked ? '' : `<button class="chip-x" type="button" data-view-del="${v.id}" aria-label="Удалить вид">×</button>`}
    </span>`).join('');
}
function viewSummary(f) {
  const p = f.period === '$current' ? 'этот месяц' : f.period === 'all' ? 'всё время' : monthLabel(f.period);
  const t = f.type === 'all' ? 'все типы' : f.type === 'income' ? 'доходы' : 'расходы';
  const c = f.cat === 'all' ? 'все категории' : catOf(f.cat).name;
  const sorts = { 'date-desc': 'сначала новые', 'date-asc': 'сначала старые', 'amount-desc': 'сумма ↓', 'amount-asc': 'сумма ↑', 'category': 'по категории', 'manual': 'вручную' };
  return `${t} · ${c} · ${p} · ${sorts[f.sort] || f.sort}${f.q ? ` · поиск «${f.q}»` : ''}`;
}
function isDefaultFilters() {
  const ui = state.ui;
  return ui.period === currentMonthKey() && ui.type === 'all' && ui.cat === 'all' && !ui.q && ui.sort === 'date-desc';
}
function syncControls() {
  const ui = state.ui;
  $('type-seg').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.type === ui.type));
  $('sort').value = ui.sort;
  if ($('search').value !== ui.q) $('search').value = ui.q;
  $('search-clear').hidden = !ui.q;
  $('cat-filter').value = ui.cat;
  $('cat-dot').style.background = ui.cat === 'all' ? 'var(--grad-brand)' : catOf(ui.cat).color;
  $('filters-reset').hidden = isDefaultFilters();
  const dInd = $('lh-date').querySelector('.sort-ind'), aInd = $('lh-amount').querySelector('.sort-ind');
  $('lh-date').classList.toggle('active', ui.sort.startsWith('date'));
  $('lh-amount').classList.toggle('active', ui.sort.startsWith('amount'));
  dInd.textContent = ui.sort === 'date-asc' ? '▲' : ui.sort === 'date-desc' ? '▼' : '';
  aInd.textContent = ui.sort === 'amount-asc' ? '▲' : ui.sort === 'amount-desc' ? '▼' : '';
}
function setPage(page, { pushHash = true } = {}) {
  const valid = ['home', 'transactions', 'analytics'].includes(page) ? page : 'home';
  state.ui.page = valid;
  ['home', 'transactions', 'analytics'].forEach(p => {
    const sec = $('page-' + p);
    if (sec) sec.hidden = p !== valid;
  });
  $('top-nav').querySelectorAll('.nav-tab').forEach(b => {
    const act = b.dataset.page === valid;
    b.classList.toggle('active', act);
    act ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current');
  });
  if (pushHash && location.hash !== '#' + valid) {
    history.replaceState(null, '', '#' + valid);
  }
  if (valid === 'home') { renderStats(); renderHomeOverview(); }
  else if (valid === 'transactions') { renderPeriodChips(); renderList(); syncControls(); }
  else if (valid === 'analytics') { renderCashflow(); renderDonut(); renderSubs(); }
  window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
}

function renderHomeOverview() {
  const p = state.ui.period;
  const recent = state.tx
    .filter(t => p === 'all' || monthKeyOf(t.date) === p)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 6);
  const recEl = $('home-recent');
  if (recEl) {
    recEl.innerHTML = recent.length
      ? recent.map(t => {
          const c = catOf(t.categoryId);
          return `<div class="home-row" role="button" tabindex="0" data-id="${t.id}">
            <div class="tx-icon" style="background:${rgba(c.color, .13)};border-color:${rgba(c.color, .4)}">${c.icon}</div>
            <div class="home-row-meta">
              <div class="home-row-title">${esc(t.title)}</div>
              <div class="home-row-sub"><span style="color:${c.color}">${esc(c.name)}</span> · ${fmtDate(t.date, 'col')}</div>
            </div>
            <div class="tx-amount ${t.type === 'income' ? 'inc' : 'exp'}">${t.type === 'income' ? '+' : '−'}${fmtMoney(t.amount)}</div>
          </div>`;
        }).join('')
      : `<div class="sub-empty">За выбранный период операций нет.</div>`;
  }

  const sumEl = $('home-summary');
  if (sumEl) {
    const items = breakdown('expense', p);
    const total = items.reduce((s, x) => s + x.sum, 0);
    const top = items.slice(0, 6);
    sumEl.innerHTML = top.length
      ? `<div class="cat-tbl">
          <div class="cat-tbl-head"><span>КАТЕГОРИЯ</span><span>%</span><span>СУММА</span></div>
          ${top.map(x => {
            const pct = total ? Math.round((x.sum / total) * 100) : 0;
            return `<div class="cat-tbl-row">
              <span class="cat-tbl-name"><i class="cat-ico-sm" style="background:${x.cat.color}">${x.cat.icon}</i><span>${esc(x.cat.name)}</span></span>
              <span class="cat-tbl-pct mono">${pct}%</span>
              <span class="cat-tbl-amt mono">${fmtMoney(x.sum)}</span>
            </div>`;
          }).join('')}
          <div class="cat-tbl-foot"><span>ИТОГО</span><span>100%</span><span class="mono">${fmtMoney(total)}</span></div>
        </div>`
      : `<div class="sub-empty">Расходов за выбранный период пока нет.</div>`;
  }
}

function renderAll({ charts = true } = {}) {
  const pText = state.ui.period === 'all' ? 'Весь период' : monthLabel(state.ui.period);
  document.querySelectorAll('.js-period-full').forEach(el => el.textContent = pText);
  document.querySelectorAll('.js-p-all').forEach(b => b.classList.toggle('active', state.ui.period === 'all'));
  const navCount = $('nav-tx-count');
  if (navCount) navCount.textContent = state.tx.length;

  renderPeriodChips(); renderViews(); renderStats(); renderHomeOverview();
  if (charts) { renderCashflow(); renderDonut(); }
  renderSubs(); renderList(); syncControls();
}

/* ───────────────────────── мутации ───────────────────────── */
function addTx(data) {
  const now = new Date().toISOString();
  const t = { id: uid(), ...data, createdAt: now, updatedAt: now };
  state.tx.push(t);
  state.manualOrder.unshift(t.id);
  flashId = t.id; ensureVisible(t);
  save(); renderAll();
  t.type === 'income' ? sfx.income() : sfx.expense();
  toast(`${t.type === 'income' ? 'Доход добавлен' : 'Расход добавлен'} · <b>${t.type === 'income' ? '+' : '−'}${fmtMoney(t.amount)}</b>`,
    { kind: t.type === 'income' ? 'success' : 'expense' });
}
function updateTx(id, data) {
  const t = byId(id); if (!t) return;
  Object.assign(t, data, { updatedAt: new Date().toISOString() });
  flashId = id; ensureVisible(t);
  save(); renderAll();
  if (state.ui.drawerId === id) fillDrawer(t);
  sfx.pop();
  toast('Изменения сохранены', { kind: 'success' });
}
function restoreRemoved(removed, oldOrder) {
  const removedIds = new Set(removed.map(t => t.id));
  removed.forEach(t => { if (!byId(t.id)) state.tx.push(t); });
  const existing = new Set(state.tx.map(t => t.id));
  const base = oldOrder.filter(id => existing.has(id));
  const baseSet = new Set(base);
  const extra = state.manualOrder.filter(id => !baseSet.has(id) && existing.has(id));
  state.manualOrder = [...extra, ...base];
  save(); renderAll(); sfx.undo();
  toast(`Восстановлено: ${removed.length} ${plural(removed.length, ['операция', 'операции', 'операций'])}`, { kind: 'success' });
}
function deleteTx(ids, label = 'Удалено') {
  const idSet = new Set(ids);
  const removed = state.tx.filter(t => idSet.has(t.id));
  if (!removed.length) return;
  const oldOrder = [...state.manualOrder];
  state.tx = state.tx.filter(t => !idSet.has(t.id));
  state.manualOrder = state.manualOrder.filter(id => !idSet.has(id));
  ids.forEach(id => state.ui.selected.delete(id));
  if (state.ui.drawerId && idSet.has(state.ui.drawerId)) closeDrawer();
  save(); renderAll(); sfx.del();
  toast(`${label}: ${removed.length} ${plural(removed.length, ['операция', 'операции', 'операций'])}`,
    { kind: 'danger', duration: 6000, action: { label: 'Отменить', fn: () => restoreRemoved(removed, oldOrder) } });
}
function duplicateTx(id) {
  const t = byId(id); if (!t) return;
  addTx({ type: t.type, categoryId: t.categoryId, title: t.title, amount: t.amount,
    note: t.note, recurring: t.recurring, date: todayKey() });
}
function loadDemo() {
  const prevTx = [...state.tx], prevOrder = [...state.manualOrder];
  state.tx = buildSeed();
  state.manualOrder = [...state.tx].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).map(t => t.id);
  clearSelection(); closeDrawer();
  state.ui.period = currentMonthKey();
  save(); renderAll(); sfx.undo();
  toast(`Демо-данные загружены: ${state.tx.length} ${plural(state.tx.length, ['операция', 'операции', 'операций'])}`,
    { kind: 'info', duration: 6000, action: { label: 'Отменить', fn: () => {
      state.tx = prevTx; state.manualOrder = prevOrder; save(); renderAll(); sfx.undo(); toast('Прежние данные возвращены', { kind: 'success' }); } } });
}
function clearAll() {
  if (!state.tx.length) { toast('Данные и так пусты', { kind: 'info' }); return; }
  const prevTx = [...state.tx], prevOrder = [...state.manualOrder];
  state.tx = []; state.manualOrder = []; clearSelection(); closeDrawer();
  save(); renderAll(); sfx.del();
  toast('Все данные удалены', { kind: 'danger', duration: 7000,
    action: { label: 'Отменить', fn: () => { state.tx = prevTx; state.manualOrder = prevOrder; save(); renderAll(); sfx.undo(); toast('Данные восстановлены', { kind: 'success' }); } } });
}
function downloadBlob(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function exportCSV(rows, suffix = '') {
  if (!rows.length) { toast('Нет операций для экспорта', { kind: 'warning' }); return; }
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Дата', 'Тип', 'Категория', 'Название', 'Сумма, ₽', 'Регулярный', 'Заметка'].map(q).join(';');
  const body = rows.map(t => [t.date, t.type === 'income' ? 'Доход' : 'Расход', catOf(t.categoryId).name,
    t.title, String(t.amount).replace('.', ','), t.recurring ? 'да' : 'нет', t.note || ''].map(q).join(';')).join('\r\n');
  downloadBlob('\uFEFF' + head + '\r\n' + body, 'text/csv;charset=utf-8', `oborot_${todayKey()}${suffix}.csv`);
  sfx.pop();
  toast(`Экспортировано: ${rows.length} ${plural(rows.length, ['операция', 'операции', 'операций'])} → CSV`, { kind: 'success' });
}

/* ───────────────────────── сеттеры фильтров ───────────────────────── */
function setPeriod(p) { state.ui.period = p; clearSelection(); save(); renderAll(); sfx.tick(); }
function setType(t) { state.ui.type = t;
  if (state.ui.cat !== 'all' && catOf(state.ui.cat).type !== t && t !== 'all') state.ui.cat = 'all';
  clearSelection(); renderAll({ charts: false }); sfx.tick(); }
function setCat(c) { state.ui.cat = c;
  if (c !== 'all') { const ct = catOf(c).type;
    if (state.ui.type !== 'all' && state.ui.type !== ct) state.ui.type = ct; }
  clearSelection(); renderDonut(); renderAll({ charts: false }); sfx.tick(); }
function setSort(s) { state.ui.sort = s; save(); renderList(); syncControls(); renderViews(); sfx.tick(); }
function resetFilters() {
  Object.assign(state.ui, { period: currentMonthKey(), type: 'all', cat: 'all', q: '', sort: 'date-desc' });
  clearSelection(); save(); renderAll(); sfx.pop();
}

/* ───────────────────────── модальная форма ───────────────────────── */
const txModal = $('tx-modal'), viewModal = $('view-modal'), prdModal = $('prd-modal');
function patchDialog(dlg) {
  if (typeof dlg.showModal === 'function') return;
  dlg.showModal = () => { dlg.setAttribute('open', ''); dlg.classList.add('fallback'); $('modal-scrim').hidden = false; lockScroll(); };
  dlg.close = () => { dlg.removeAttribute('open'); dlg.classList.remove('fallback'); $('modal-scrim').hidden = true;
    dlg.dispatchEvent(new Event('close')); lockScroll(); };
}
function lockScroll() {
  const anyOpen = [txModal, viewModal, prdModal].some(d => d.hasAttribute('open')) || $('drawer').classList.contains('open');
  document.documentElement.classList.toggle('lock', anyOpen);
}
function openDlg(dlg) { if (!dlg.hasAttribute('open')) dlg.showModal(); lockScroll(); }
function closeDlg(dlg) { if (dlg.hasAttribute('open')) dlg.close(); lockScroll(); }

function renderFormType() {
  $('f-type-seg').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.t === formType));
  const acc = formType === 'income' ? '#B7F542' : '#FF6B6B';
  txModal.style.setProperty('--acc', acc);
  $('f-submit').textContent = editingId ? 'Сохранить изменения' : formType === 'income' ? 'Добавить доход' : 'Добавить расход';
}
function renderFormCats() {
  const cats = formType === 'income' ? INCOME_CATS : EXPENSE_CATS;
  if (!cats.some(c => c.id === formCat)) formCat = cats[0].id;
  $('f-cats').innerHTML = cats.map(c =>
    `<button class="cat-opt${c.id === formCat ? ' active' : ''}" type="button" data-cat="${c.id}" aria-pressed="${c.id === formCat}"
      style="${c.id === formCat ? `border-color:${c.color};background:${rgba(c.color, .13)};box-shadow:0 0 12px ${rgba(c.color, .2)}` : ''}">
      ${c.icon}<span>${esc(c.name)}</span></button>`).join('');
}
function clearErrors() {
  ['e-amount', 'e-title', 'e-cat', 'e-date'].forEach(id => { $(id).textContent = ''; $(id).classList.remove('show'); });
  ['f-amount', 'f-title', 'f-date'].forEach(id => $(id).removeAttribute('aria-invalid'));
}
function setError(field, errId, msg) {
  $(errId).textContent = msg; $(errId).classList.add('show');
  if ($(field)) $(field).setAttribute('aria-invalid', 'true');
}
function refreshDatalist() {
  const titles = [...new Set(state.tx.map(t => t.title))].slice(0, 40);
  $('titles-list').innerHTML = titles.map(t => `<option value="${esc(t)}">`).join('');
}
function openTxModal(id = null) {
  editingId = id;
  const t = id ? byId(id) : null;
  formType = t ? t.type : 'expense';
  formCat = t ? t.categoryId : 'groceries';
  $('f-amount').value = t ? String(t.amount).replace('.', ',') : '';
  $('f-title').value = t ? t.title : '';
  $('f-date').value = t ? t.date : todayKey();
  $('f-recurring').checked = t ? !!t.recurring : false;
  $('f-note').value = t ? (t.note || '') : '';
  $('tx-modal-title').textContent = t ? 'Редактировать операцию' : 'Новая операция';
  renderFormType(); renderFormCats(); clearErrors(); refreshDatalist();
  openDlg(txModal); sfx.open();
  setTimeout(() => { $('f-amount').focus(); $('f-amount').select(); }, 60);
}
function submitTxForm(e) {
  e.preventDefault();
  clearErrors();
  let ok = true, first = null;
  const amount = parseAmount($('f-amount').value);
  if (amount === null) { setError('f-amount', 'e-amount', 'Введите сумму больше нуля, например 1 250'); ok = false; first = first || 'f-amount'; }
  const title = $('f-title').value.trim();
  if (!title) { setError('f-title', 'e-title', 'Дайте операции название'); ok = false; first = first || 'f-title'; }
  const date = $('f-date').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < '2000-01-01' || date > '2100-12-31') {
    setError('f-date', 'e-date', 'Укажите корректную дату'); ok = false; first = first || 'f-date'; }
  if (!CAT_MAP[formCat] || CAT_MAP[formCat].type !== formType) {
    $('e-cat').textContent = 'Выберите категорию'; $('e-cat').classList.add('show'); ok = false; }
  if (!ok) {
    const card = txModal.querySelector('.modal-card');
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    sfx.err(); if (first) $(first).focus(); return;
  }
  const data = { type: formType, categoryId: formCat, title, amount, date,
    recurring: $('f-recurring').checked, note: $('f-note').value.trim() };
  const wasEdit = editingId;
  closeDlg(txModal);
  wasEdit ? updateTx(editingId, data) : addTx(data);
  editingId = null;
}

/* ───────────────────────── шторка деталей ───────────────────────── */
function fillDrawer(t) {
  const c = catOf(t.categoryId);
  const badge = $('dw-type');
  badge.textContent = t.type === 'income' ? '↗ Доход' : '↘ Расход';
  badge.className = 'dw-badge ' + (t.type === 'income' ? 'inc' : 'exp');
  const amt = $('dw-amount');
  amt.textContent = (t.type === 'income' ? '+' : '−') + fmtMoney(t.amount);
  amt.className = 'dw-amount mono ' + (t.type === 'income' ? 'inc' : 'exp');
  $('dw-title').textContent = t.title;
  $('dw-cat').innerHTML = `<span class="dw-cat-chip" style="color:${c.color}">${c.icon} ${esc(c.name)}</span>`;
  $('dw-date').textContent = fmtDate(t.date, 'full');
  $('dw-rec').hidden = !t.recurring;
  $('dw-note-wrap').hidden = !t.note;
  $('dw-note').textContent = t.note || '';
  $('dw-meta').innerHTML = `Создано: ${fmtStamp(t.createdAt)}<br>Изменено: ${fmtStamp(t.updatedAt)}`;
  const ids = lastVisible.map(x => x.id), i = ids.indexOf(t.id);
  $('dw-prev').disabled = i <= 0;
  $('dw-next').disabled = i < 0 || i >= ids.length - 1;
}
function openDrawer(id) {
  const t = byId(id); if (!t) return;
  state.ui.drawerId = id;
  fillDrawer(t);
  $('drawer').classList.add('open');
  $('drawer').setAttribute('aria-hidden', 'false');
  $('drawer-scrim').hidden = false;
  lockScroll(); sfx.open();
  $('dw-close').focus();
}
function closeDrawer() {
  if (!$('drawer').classList.contains('open')) { state.ui.drawerId = null; return; }
  const id = state.ui.drawerId;
  state.ui.drawerId = null;
  $('drawer').classList.remove('open');
  $('drawer').setAttribute('aria-hidden', 'true');
  $('drawer-scrim').hidden = true;
  lockScroll(); sfx.close();
  const row = $('tx-list').querySelector(`.tx-row[data-id="${id}"]`);
  if (row) row.focus({ preventScroll: true });
}
function drawerNav(dir) {
  const ids = lastVisible.map(x => x.id);
  const i = ids.indexOf(state.ui.drawerId);
  const next = ids[i + dir];
  if (next) { state.ui.drawerId = next; fillDrawer(byId(next)); sfx.tick(); }
}

/* ───────────────────────── drag & drop ───────────────────────── */
const txList = $('tx-list'), txScroll = $('tx-scroll');
const dragRows = () => [...txList.querySelectorAll('.tx-row')];
function startDrag(e, id) {
  if (drag) return;
  const row = txList.querySelector(`.tx-row[data-id="${id}"]`);
  if (!row) return;
  e.preventDefault();
  const r = row.getBoundingClientRect();
  const ghost = row.cloneNode(true);
  ghost.className = 'tx-row drag-ghost';
  ghost.style.width = r.width + 'px';
  ghost.style.left = r.left + 'px';
  ghost.style.top = r.top + 'px';
  document.body.appendChild(ghost);
  row.classList.add('drag-src');
  document.documentElement.classList.add('is-dragging');
  drag = { id, row, ghost, startY: e.clientY, lastY: e.clientY, moved: false, idx: null, raf: 0, dir: 0 };
  window.addEventListener('pointermove', dragMove);
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragCancel);
}
function dragMove(e) {
  if (!drag) return;
  drag.lastY = e.clientY;
  const dy = e.clientY - drag.startY;
  if (Math.abs(dy) > 4) drag.moved = true;
  drag.ghost.style.transform = `translateY(${dy}px) rotate(.5deg)`;
  dragUpdate();
  const sr = txScroll.getBoundingClientRect();
  drag.dir = e.clientY < sr.top + 44 ? -1 : e.clientY > sr.bottom - 44 ? 1 : 0;
  if (drag.dir && !drag.raf) dragLoop();
}
function dragUpdate() {
  const rows = dragRows();
  let idx = rows.length;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i].getBoundingClientRect();
    if (drag.lastY < r.top + r.height / 2) { idx = i; break; }
  }
  rows.forEach(r => r.classList.remove('drop-before', 'drop-after'));
  if (idx < rows.length) rows[idx].classList.add('drop-before');
  else if (rows.length) rows[rows.length - 1].classList.add('drop-after');
  drag.idx = idx;
}
function dragLoop() {
  if (!drag) return;
  drag.raf = requestAnimationFrame(() => {
    if (!drag) return;
    drag.raf = 0;
    if (drag.dir) { txScroll.scrollTop += drag.dir * 10; dragUpdate(); dragLoop(); }
  });
}
function dragCleanup() {
  window.removeEventListener('pointermove', dragMove);
  window.removeEventListener('pointerup', dragEnd);
  window.removeEventListener('pointercancel', dragCancel);
  if (drag) {
    cancelAnimationFrame(drag.raf);
    drag.ghost.remove();
    drag.row.classList.remove('drag-src');
    dragRows().forEach(r => r.classList.remove('drop-before', 'drop-after'));
    document.documentElement.classList.remove('is-dragging');
  }
}
function dragCancel() { dragCleanup(); drag = null; }
function dragEnd() {
  if (!drag) return;
  const { id, idx, moved } = drag;
  dragCleanup(); drag = null;
  suppressClick = Date.now();
  if (!moved || idx == null) return;
  const vis = lastVisible.map(t => t.id);
  const from = vis.indexOf(id);
  if (from < 0) return;
  let to = idx; if (to > from) to--;
  if (to === from) { renderList(); return; }
  vis.splice(from, 1); vis.splice(to, 0, id);
  const visSet = new Set(vis);
  const rest = state.manualOrder.filter(x => !visSet.has(x));
  const restSet = new Set(rest);
  const missing = state.tx.map(t => t.id).filter(x => !visSet.has(x) && !restSet.has(x));
  state.manualOrder = [...vis, ...rest, ...missing];
  state.ui.sort = 'manual';
  save(); renderList(); syncControls(); renderViews(); sfx.pop();
  toast('Порядок сохранён · сортировка переключена в «Вручную»', { kind: 'info' });
}

/* ───────────────────────── saved views ───────────────────────── */
function applyView(id) {
  const v = state.views.find(x => x.id === id); if (!v) return;
  const f = v.f;
  Object.assign(state.ui, {
    period: f.period === '$current' ? currentMonthKey() : f.period,
    type: f.type, cat: f.cat, q: f.q || '', sort: f.sort
  });
  clearSelection(); save(); renderAll(); sfx.tick();
}
function openViewModal() {
  const ui = state.ui;
  const parts = [
    ui.type === 'income' ? 'Доходы' : ui.type === 'expense' ? 'Расходы' : 'Все',
    ui.cat !== 'all' ? catOf(ui.cat).name : null,
    ui.period === 'all' ? 'всё время' : monthLabel(ui.period, true)
  ].filter(Boolean);
  $('v-name').value = parts.join(' · ');
  $('v-summary').textContent = 'Будет сохранено: ' + viewSummary({ period: ui.period === currentMonthKey() ? '$current' : ui.period, type: ui.type, cat: ui.cat, q: ui.q, sort: ui.sort });
  $('e-vname').classList.remove('show');
  openDlg(viewModal); sfx.open();
  setTimeout(() => { $('v-name').focus(); $('v-name').select(); }, 60);
}
function submitViewForm(e) {
  e.preventDefault();
  const name = $('v-name').value.trim();
  if (!name) { $('e-vname').textContent = 'Введите название вида'; $('e-vname').classList.add('show'); sfx.err(); return; }
  const ui = state.ui;
  state.views.push({ id: uid(), name, f: {
    period: ui.period === currentMonthKey() ? '$current' : ui.period,
    type: ui.type, cat: ui.cat, q: ui.q, sort: ui.sort } });
  save(); renderViews(); closeDlg(viewModal); sfx.pop();
  toast(`Вид «${esc(name)}» сохранён`, { kind: 'success' });
}
function deleteView(id) {
  const i = state.views.findIndex(v => v.id === id);
  if (i < 0 || state.views[i].locked) return;
  const [v] = state.views.splice(i, 1);
  save(); renderViews(); sfx.del();
  toast(`Вид «${esc(v.name)}» удалён`, { kind: 'danger', action: { label: 'Отменить', fn: () => {
    state.views.splice(Math.min(i, state.views.length), 0, v); save(); renderViews(); sfx.undo(); } } });
}

/* ───────────────────────── PRD ───────────────────────── */
const PRD_MD = [
'# PRD · «Оборот» v1.0 — веб-приложение учёта доходов и расходов',
'',
'**Статус:** реализовано в поставке (index.html + styles.css + app.js).',
'',
'## 1. Обзор продукта',
'«Оборот» — приложение для личного учёта финансов с ручным вводом. Отвечает: сколько пришло, сколько ушло, куда именно ушло — за месяц и за всё время. Данные локальные (localStorage), работает офлайн, три статических файла без сборки и бэкенда.',
'',
'## 2. Цели и метрики',
'- Ввод операции ≤ 10 секунд и ≤ 4 действия.',
'- Состояние месяца читается с первого экрана (1440×900, без скролла).',
'- 0 ошибок консоли на полном сценарии; данные переживают перезагрузку.',
'- Любое удаление обратимо (undo, 5 секунд).',
'- 60 fps при 1 000+ операций.',
'',
'## 3. Аудитория и сценарии',
'Персонажи: Аня (27, маркетолог — подписки и кафе), Дмитрий (34, фрилансер — нерегулярные доходы), семья Ивановых (аренда, коммуналка, бюджет месяца).',
'Сценарии: быстрый ввод расхода; отметка регулярных платежей; фильтр кликом по диаграмме; массовое удаление с undo; сохранённые виды; экспорт CSV в Excel.',
'',
'## 4. Функциональные требования (все ✓ в v1.0)',
'| № | Требование | Приоритет |',
'|---|---|---|',
'| FR-01 | Ручное добавление: тип, сумма, категория, дата, название, заметка, регулярность; валидация | P0 |',
'| FR-02 | Редактирование, дублирование, удаление; детальная карточка с навигацией ←/→ | P0 |',
'| FR-03 | Undo: одиночное/массовое удаление, сброс, замена демо | P0 |',
'| FR-04 | Категории расходов: аренда, коммуналка, продукты, подписки, транспорт, кафе, здоровье, развлечения, прочее | P0 |',
'| FR-05 | Категории доходов: зарплата, подработка, премия, инвестиции, подарки, прочее | P0 |',
'| FR-06 | Сводка: доходы, расходы, баланс, норма сбережений, динамика к прошлому месяцу, спарклайны | P0 |',
'| FR-07 | Поиск, фильтры (тип/категория/месяц), сортировка (дата/сумма/категория/вручную) | P0 |',
'| FR-08 | Графики: поток по месяцам (клик = месяц), кольцевая структура (клик = фильтр) | P0 |',
'| FR-09 | Бюджет месяца: лимит, прогресс, остаток, превышение | P1 |',
'| FR-10 | Регулярные платежи + панель «Подписки и регулярные» | P1 |',
'| FR-11 | Массовый выбор, удаление, экспорт выбранных | P1 |',
'| FR-12 | Сохранённые виды (именованные наборы фильтров) | P1 |',
'| FR-13 | Ручной порядок drag-and-drop (мышь и touch) | P2 |',
'| FR-14 | Экспорт CSV (BOM, «;», кириллица): фильтрованные/все/выбранные | P1 |',
'| FR-15 | localStorage, демо при первом запуске, сброс | P0 |',
'| FR-16 | Звуковой отклик, вкл. по умолчанию, один выключатель в шапке | P2 |',
'| FR-17 | Горячие клавиши: N, /, Esc, ←/→ | P2 |',
'',
'## 5. Модель данных',
'Transaction: id (string), type (income|expense), amount (number>0), categoryId, title (≤80), note (≤200), date (YYYY-MM-DD), recurring (bool), createdAt/updatedAt (ISO).',
'Дополнительно: manualOrder[], views[{id,name,filters}], budget, sound, sort. Ключ: oborot-v1.',
'',
'## 6. Категории',
'Расходы (9): 🏠 Аренда, 💡 Коммуналка, 🛒 Продукты, 🔁 Подписки, 🚇 Транспорт, ☕ Кафе, 💊 Здоровье, 🎬 Развлечения, 📦 Прочее.',
'Доходы (6): 💼 Зарплата, 💻 Подработка, 🎯 Премия, 📈 Инвестиции, 🎁 Подарки, 🧾 Прочее. У каждой — цвет и иконка.',
'',
'## 7. UX-требования',
'Оптимистичные обновления; подсветка новой записи; раздельные пустые состояния; инлайн-валидация; undo-тосты с паузой при наведении; группировка по дням с итогом; адаптив ≥360px; контраст AA; клавиатура; prefers-reduced-motion.',
'',
'## 8. Нефункциональные требования',
'3 файла, ванильный JS; шрифты с фолбэками; нулевая передача данных; SVG-графики; делегирование событий; дебаунс; актуальные Chrome/Edge/Firefox/Safari; до ~10 000 операций.',
'',
'## 9. Ограничения v1',
'Одна валюта (₽); без синхронизации и импорта; регулярные не создаются автоматически (флаг + панель + дублирование); без пароля.',
'',
'## 10. Roadmap',
'v1.1: импорт CSV, автоповтор регулярных, фильтр по суммам/датам, свои категории.',
'v2.0: мультивалютность, цели накопления, PWA, опциональная синхронизация, светлая тема.',
'',
'## 11. Критерии приёмки',
'- Добавление расхода меняет баланс и оба графика без перезагрузки.',
'- Undo восстанавливает записи и порядок.',
'- Поиск/фильтры/сортировки комбинируются; вид воспроизводит их точно.',
'- Drag меняет порядок и переживает перезагрузку.',
'- CSV открывается в Excel с кириллицей.',
'- Перезагрузка сохраняет данные, бюджет, виды, звук.',
'- 360px без горизонтального скролла; консоль чистая.',
''
].join('\n');
function openPrd() { openDlg(prdModal); sfx.open(); $('prd-body').scrollTop = 0; }

/* ───────────────────────── звук: кнопка ───────────────────────── */
function updateSoundBtn() {
  const btn = $('btn-sound');
  btn.setAttribute('aria-pressed', String(state.sound));
  $('sound-icon').innerHTML = icon(state.sound ? 'soundOn' : 'soundOff');
  $('sound-label').textContent = state.sound ? 'Звук вкл.' : 'Звук выкл.';
  btn.title = state.sound ? 'Выключить звук интерфейса' : 'Включить звук интерфейса';
}

/* ───────────────────────── привязка событий ───────────────────────── */
function bind() {
  /* шапка и навигация по страницам */
  $('brand').addEventListener('click', e => { e.preventDefault(); setPage('home'); sfx.tick(); });
  $('top-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-page]');
    if (b) { setPage(b.dataset.page); sfx.tick(); }
  });
  document.addEventListener('click', e => {
    const g = e.target.closest('[data-goto]');
    if (g) { setPage(g.dataset.goto); sfx.tick(); }
  });
  $('home-recent').addEventListener('click', e => {
    const row = e.target.closest('.home-row[data-id]');
    if (row) openDrawer(row.dataset.id);
  });
  $('home-recent').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') {
      const row = e.target.closest('.home-row[data-id]');
      if (row) { e.preventDefault(); openDrawer(row.dataset.id); }
    }
  });
  $('btn-prd').addEventListener('click', openPrd);
  $('footer-prd').addEventListener('click', openPrd);
  $('welcome-open').addEventListener('click', () => { openPrd(); });
  $('welcome-close').addEventListener('click', () => { $('welcome').hidden = true; state.welcomeSeen = true; save(); sfx.tick(); });
  $('btn-sound').addEventListener('click', () => { state.sound = !state.sound; save(); updateSoundBtn(); if (state.sound) sfx.pop(); });
  $('btn-add-top').addEventListener('click', () => openTxModal());
  $('btn-add').addEventListener('click', () => openTxModal());
  $('fab').addEventListener('click', () => openTxModal());

  /* тулбар */
  const doSearch = debounce(v => { state.ui.q = v.trim(); clearSelection(); renderAll({ charts: false }); }, 120);
  $('search').addEventListener('input', e => doSearch(e.target.value));
  $('search-clear').addEventListener('click', () => { $('search').value = ''; state.ui.q = ''; clearSelection(); renderAll({ charts: false }); $('search').focus(); });
  $('type-seg').addEventListener('click', e => { const b = e.target.closest('[data-type]'); if (b) setType(b.dataset.type); });
  $('sort').addEventListener('change', e => setSort(e.target.value));
  $('cat-filter').addEventListener('change', e => setCat(e.target.value));
  $('lh-date').addEventListener('click', () => setSort(state.ui.sort === 'date-desc' ? 'date-asc' : 'date-desc'));
  $('lh-amount').addEventListener('click', () => setSort(state.ui.sort === 'amount-desc' ? 'amount-asc' : 'amount-desc'));
  $('filters-reset').addEventListener('click', resetFilters);
  $('period-chips').addEventListener('click', e => { const b = e.target.closest('[data-period]'); if (b) setPeriod(b.dataset.period); });
  const periodStep = dir => {
    const order = ['all', ...monthsList()];
    const i = order.indexOf(state.ui.period);
    setPeriod(order[(i + dir + order.length) % order.length]);
  };
  $('period-prev').addEventListener('click', () => periodStep(-1));
  $('period-next').addEventListener('click', () => periodStep(1));
  document.querySelectorAll('.js-p-prev').forEach(b => b.addEventListener('click', () => periodStep(-1)));
  document.querySelectorAll('.js-p-next').forEach(b => b.addEventListener('click', () => periodStep(1)));
  document.querySelectorAll('.js-p-all').forEach(b => b.addEventListener('click', () => setPeriod(state.ui.period === 'all' ? currentMonthKey() : 'all')));

  /* виды */
  $('views-chips').addEventListener('click', e => {
    const del = e.target.closest('[data-view-del]');
    if (del) { e.stopPropagation(); deleteView(del.dataset.viewDel); return; }
    const chip = e.target.closest('[data-view]');
    if (chip) applyView(chip.dataset.view);
  });
  $('views-chips').addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { const chip = e.target.closest('[data-view]');
      if (chip) { e.preventDefault(); applyView(chip.dataset.view); } }
  });
  $('view-save').addEventListener('click', openViewModal);
  $('view-form').addEventListener('submit', submitViewForm);
  $('v-cancel').addEventListener('click', () => closeDlg(viewModal));
  $('view-close').addEventListener('click', () => closeDlg(viewModal));

  /* экспорт и меню */
  $('btn-export').addEventListener('click', () => exportCSV(lastVisible));
  const menu = $('menu');
  $('btn-menu').addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; sfx.tick(); });
  document.addEventListener('click', e => { if (!menu.hidden && !e.target.closest('.menu-wrap')) menu.hidden = true; });
  $('menu-export-all').addEventListener('click', () => { menu.hidden = true; exportCSV([...state.tx].sort((a, b) => a.date.localeCompare(b.date)), '_all'); });
  $('menu-demo').addEventListener('click', () => { menu.hidden = true; loadDemo(); });
  $('menu-clear').addEventListener('click', () => { menu.hidden = true; clearAll(); });

  /* массовые операции */
  $('check-all').addEventListener('change', e => {
    if (e.target.checked) lastVisible.forEach(t => state.ui.selected.add(t.id));
    else lastVisible.forEach(t => state.ui.selected.delete(t.id));
    renderList(); sfx.tick();
  });
  $('bulk-delete').addEventListener('click', () => deleteTx([...state.ui.selected], 'Удалено массово'));
  $('bulk-export').addEventListener('click', () => exportCSV(state.tx.filter(t => state.ui.selected.has(t.id)), '_selected'));
  $('bulk-clear').addEventListener('click', () => { clearSelection(); renderList(); sfx.tick(); });

  /* список: клики, чекбоксы, drag, клавиатура */
  txList.addEventListener('click', e => {
    if (Date.now() - suppressClick < 250) return;
    const act = e.target.closest('[data-act]');
    if (act) {
      const id = act.dataset.id;
      act.dataset.act === 'edit' ? openTxModal(id) : deleteTx([id]);
      return;
    }
    if (e.target.closest('.check') || e.target.closest('.grip')) return;
    const row = e.target.closest('.tx-row');
    if (row) openDrawer(row.dataset.id);
  });
  txList.addEventListener('change', e => {
    const c = e.target.closest('input[data-check]');
    if (!c) return;
    const id = c.dataset.check;
    c.checked ? state.ui.selected.add(id) : state.ui.selected.delete(id);
    const row = c.closest('.tx-row');
    if (row) row.classList.toggle('selected', c.checked);
    updateSelectionUI(); sfx.tick();
  });
  txList.addEventListener('pointerdown', e => {
    const g = e.target.closest('.grip');
    if (g) startDrag(e, g.dataset.grip);
  });
  txList.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tx-row')) {
      e.preventDefault(); openDrawer(e.target.dataset.id);
    }
  });
  $('empty').addEventListener('click', e => {
    const b = e.target.closest('[data-empty]');
    if (!b) return;
    if (b.dataset.empty === 'add') openTxModal();
    else if (b.dataset.empty === 'demo') loadDemo();
    else resetFilters();
  });

  /* шторка */
  $('dw-close').addEventListener('click', closeDrawer);
  $('drawer-scrim').addEventListener('click', closeDrawer);
  $('dw-prev').addEventListener('click', () => drawerNav(-1));
  $('dw-next').addEventListener('click', () => drawerNav(1));
  $('dw-edit').addEventListener('click', () => { const id = state.ui.drawerId; closeDrawer(); openTxModal(id); });
  $('dw-dup').addEventListener('click', () => { const id = state.ui.drawerId; closeDrawer(); duplicateTx(id); });
  $('dw-del').addEventListener('click', () => { const id = state.ui.drawerId; deleteTx([id]); });

  /* форма операции */
  $('tx-form').addEventListener('submit', submitTxForm);
  $('tx-close').addEventListener('click', () => closeDlg(txModal));
  $('f-cancel').addEventListener('click', () => closeDlg(txModal));
  $('f-type-seg').addEventListener('click', e => {
    const b = e.target.closest('[data-t]');
    if (b && b.dataset.t !== formType) { formType = b.dataset.t; renderFormType(); renderFormCats(); sfx.tick(); }
  });
  $('f-cats').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (b) { formCat = b.dataset.cat; renderFormCats(); $('e-cat').classList.remove('show'); sfx.tick(); }
  });
  txModal.querySelectorAll('.amt-chip[data-add]').forEach(b => b.addEventListener('click', () => {
    const cur = parseAmount($('f-amount').value) || 0;
    $('f-amount').value = String(cur + Number(b.dataset.add)).replace('.', ',');
    $('f-amount').focus(); sfx.tick();
  }));
  txModal.querySelectorAll('.date-chip').forEach(b => b.addEventListener('click', () => {
    const d = new Date(); d.setDate(d.getDate() + Number(b.dataset.day));
    $('f-date').value = dkey(d.getFullYear(), d.getMonth() + 1, d.getDate());
    $('e-date').classList.remove('show'); $('f-date').removeAttribute('aria-invalid'); sfx.tick();
  }));
  [txModal, viewModal, prdModal].forEach(dlg => {
    dlg.addEventListener('click', e => { if (e.target === dlg) closeDlg(dlg); });
    dlg.addEventListener('close', lockScroll);
  });
  $('modal-scrim').addEventListener('click', () => [prdModal, viewModal, txModal].forEach(d => { if (d.hasAttribute('open')) closeDlg(d); }));

  /* бюджет */
  $('budget-edit').addEventListener('click', () => {
    $('budget-form').hidden = false;
    $('budget-input').value = state.budget;
    $('budget-input').focus(); $('budget-input').select(); sfx.open();
  });
  $('budget-cancel').addEventListener('click', () => { $('budget-form').hidden = true; sfx.close(); });
  $('budget-form').addEventListener('submit', e => {
    e.preventDefault();
    const v = parseAmount($('budget-input').value);
    if (v === null) { $('budget-input').setAttribute('aria-invalid', 'true'); sfx.err();
      const card = $('budget-form').closest('.stat-card');
      card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); return; }
    $('budget-input').removeAttribute('aria-invalid');
    state.budget = v; $('budget-form').hidden = true;
    save(); renderStats(); sfx.pop();
    toast(`Бюджет месяца: <b>${fmtMoney(v)}</b>`, { kind: 'success' });
  });

  /* графики */
  const cf = $('cashflow');
  cf.addEventListener('mousemove', e => { const col = e.target.closest('.cf-col');
    if (col) cfTipShow(Number(col.dataset.i), e.clientX, e.clientY); else $('cashflow-tip').hidden = true; });
  cf.addEventListener('mouseleave', () => { $('cashflow-tip').hidden = true; });
  cf.addEventListener('click', e => { const col = e.target.closest('.cf-col');
    if (col && cfMonths[Number(col.dataset.i)]) setPeriod(cfMonths[Number(col.dataset.i)]); });
  cf.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('cf-col')) {
      e.preventDefault(); const k = cfMonths[Number(e.target.dataset.i)]; if (k) setPeriod(k); }
  });
  $('donut-seg').addEventListener('click', e => {
    const b = e.target.closest('[data-mode]');
    if (b) { state.ui.donutMode = b.dataset.mode; renderDonut(); sfx.tick(); }
  });
  const donutClick = e => {
    const el = e.target.closest('[data-cat]');
    if (!el) return;
    const id = el.dataset.cat;
    setCat(state.ui.cat === id ? 'all' : id);
  };
  $('donut').addEventListener('click', donutClick);
  $('donut-legend').addEventListener('click', donutClick);
  $('donut').addEventListener('mouseover', e => { const s = e.target.closest('.donut-seg'); if (s) donutHover(s.dataset.cat); });
  $('donut').addEventListener('mouseleave', () => donutHover(state.ui.cat !== 'all' ? state.ui.cat : null));
  $('donut-legend').addEventListener('mouseover', e => { const r = e.target.closest('[data-cat]'); if (r) donutHover(r.dataset.cat); });
  $('donut-legend').addEventListener('mouseleave', () => donutHover(state.ui.cat !== 'all' ? state.ui.cat : null));

  /* подписки */
  $('subs-list').addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) openDrawer(b.dataset.id); });
  $('subs-more').addEventListener('click', () => { state.ui.subsExpanded = !state.ui.subsExpanded; renderSubs(); sfx.tick(); });

  /* PRD */
  $('prd-close').addEventListener('click', () => closeDlg(prdModal));
  $('prd-download').addEventListener('click', () => {
    downloadBlob(PRD_MD, 'text/markdown;charset=utf-8', 'PRD-Oborot-v1.0.md');
    sfx.pop(); toast('PRD сохранён в Markdown', { kind: 'success' });
  });
  document.querySelector('.prd-toc').addEventListener('click', e => {
    const b = e.target.closest('[data-target]');
    if (b) { const sec = $(b.dataset.target); if (sec) sec.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'start' }); sfx.tick(); }
  });

  /* клавиатура */
  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (!$('auth-screen').hidden) return;
    const dlgOpen = [txModal, viewModal, prdModal].some(d => d.hasAttribute('open'));
    if (e.key === 'Escape') {
      if (drag) { dragCancel(); return; }
      if (dlgOpen) return; /* native dialog cancel */
      if (!$('menu').hidden) { $('menu').hidden = true; return; }
      if ($('drawer').classList.contains('open')) { closeDrawer(); return; }
      if (state.ui.selected.size) { clearSelection(); renderList(); return; }
      return;
    }
    if (dlgOpen) return;
    if ($('drawer').classList.contains('open')) {
      if (e.key === 'ArrowLeft') { drawerNav(-1); return; }
      if (e.key === 'ArrowRight') { drawerNav(1); return; }
    }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyN') { e.preventDefault(); openTxModal(); }
    else if (e.code === 'Slash') { e.preventDefault(); if (state.ui.page !== 'transactions') setPage('transactions'); $('search').focus(); }
  });
  window.addEventListener('hashchange', () => {
    const h = location.hash.slice(1);
    if (['home', 'transactions', 'analytics'].includes(h) && h !== state.ui.page) setPage(h, { pushHash: false });
  });

  /* параллакс фона */
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking || REDUCED) return;
    ticking = true;
    requestAnimationFrame(() => { $('bg-shift').style.transform = `translateY(${window.scrollY * .06}px)`; ticking = false; });
  }, { passive: true });

  window.addEventListener('resize', () => { if (drag) dragCancel(); $('menu').hidden = true; });
  window.addEventListener('beforeunload', saveNow);

  /* авторизация */
  $('auth-tabs').addEventListener('click', e => {
    const b = e.target.closest('[data-auth-mode]');
    if (b) setAuthMode(b.dataset.authMode);
  });
  $('auth-form').addEventListener('submit', submitAuth);
  $('btn-logout').addEventListener('click', logout);
}

/* ───────────────────────── авторизация и старт ───────────────────────── */
function setAuthMode(mode) {
  authMode = mode === 'register' ? 'register' : 'login';
  $('auth-tabs').querySelectorAll('.seg-btn').forEach(b => b.classList.toggle('active', b.dataset.authMode === authMode));
  $('auth-name-wrap').hidden = authMode !== 'register';
  $('auth-pass').setAttribute('autocomplete', authMode === 'register' ? 'new-password' : 'current-password');
  $('auth-submit').textContent = authMode === 'register' ? 'Создать аккаунт' : 'Войти';
  $('auth-error').hidden = true;
}

function showAuthScreen(mode = 'login') {
  setAuthMode(mode);
  $('app-shell').hidden = true;
  $('auth-screen').hidden = false;
  $('auth-pass').value = '';
  setTimeout(() => $('auth-user').focus(), 40);
}

async function submitAuth(e) {
  e.preventDefault();
  const username = $('auth-user').value.trim();
  const password = $('auth-pass').value;
  const displayName = $('auth-name').value.trim();
  const errEl = $('auth-error');
  errEl.hidden = true;

  if (username.length < 3) {
    errEl.textContent = 'Логин должен быть минимум 3 символа';
    errEl.hidden = false;
    $('auth-user').focus();
    return;
  }
  if (password.length < 4) {
    errEl.textContent = 'Пароль должен быть минимум 4 символа';
    errEl.hidden = false;
    $('auth-pass').focus();
    return;
  }

  const btn = $('auth-submit');
  btn.disabled = true;
  try {
    const endpoint = authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, displayName })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user) {
      errEl.textContent = data.error || 'Ошибка авторизации';
      errEl.hidden = false;
      sfx.err();
      return;
    }
    sfx.undo();
    await enterApp(data.user);
  } catch {
    errEl.textContent = 'Не удалось подключиться к серверу';
    errEl.hidden = false;
    sfx.err();
  } finally {
    btn.disabled = false;
  }
}

async function logout() {
  if ($('drawer').classList.contains('open')) closeDrawer();
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  await saveNow();
  try { await fetch('/api/auth/logout', { method: 'POST' }); } catch {}
  currentUser = null;
  state.tx = [];
  state.manualOrder = [];
  state.ui.selected.clear();
  state.ui.q = '';
  state.ui.cat = 'all';
  state.ui.type = 'all';
  $('side-user').hidden = true;
  sfx.close();
  showAuthScreen('login');
}

async function enterApp(user) {
  currentUser = user || null;
  $('auth-screen').hidden = true;
  $('app-shell').hidden = false;

  if (currentUser) {
    const name = currentUser.displayName || currentUser.username;
    $('user-avatar').textContent = name.charAt(0).toUpperCase();
    $('user-display').textContent = name;
    $('user-handle').textContent = '@' + currentUser.username;
    $('side-user').hidden = false;
  } else {
    $('side-user').hidden = true;
  }

  const serverStored = await loadFromServer();
  const stored = serverStored || loadStored();
  if (stored && Array.isArray(stored.tx)) {
    state.tx = stored.tx.filter(t => t && t.id && CAT_MAP[t.categoryId]);
    state.manualOrder = Array.isArray(stored.manualOrder) ? stored.manualOrder : [];
    state.views = Array.isArray(stored.views) && stored.views.length ? stored.views : defaultViews();
    state.budget = typeof stored.budget === 'number' && stored.budget > 0 ? stored.budget : 100000;
    state.sound = stored.sound !== false;
    state.welcomeSeen = !!stored.welcomeSeen;
    state.ui.sort = ['date-desc','date-asc','amount-desc','amount-asc','category','manual'].includes(stored.sort) ? stored.sort : 'date-desc';
    if (USE_API && !serverStored) await saveNow();
  } else {
    state.tx = buildSeed();
    state.manualOrder = [...state.tx].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).map(t => t.id);
    state.views = defaultViews();
    await saveNow();
  }
  const known = new Set(state.manualOrder);
  state.tx.forEach(t => { if (!known.has(t.id)) state.manualOrder.unshift(t.id); });

  updateSoundBtn();
  $('welcome').hidden = state.welcomeSeen;
  const initPage = ['home', 'transactions', 'analytics'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  setPage(initPage, { pushHash: false });
  renderAll();
}

/* ───────────────────────── инициализация ───────────────────────── */
async function init() {
  [txModal, viewModal, prdModal].forEach(patchDialog);

  /* статические опции категорий */
  const catSel = $('cat-filter');
  const ogE = document.createElement('optgroup'); ogE.label = 'Расходы';
  EXPENSE_CATS.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = `${c.icon} ${c.name}`; ogE.appendChild(o); });
  const ogI = document.createElement('optgroup'); ogI.label = 'Доходы';
  INCOME_CATS.forEach(c => { const o = document.createElement('option'); o.value = c.id; o.textContent = `${c.icon} ${c.name}`; ogI.appendChild(o); });
  catSel.appendChild(ogE); catSel.appendChild(ogI);

  bind();
  $('year').textContent = new Date().getFullYear();

  if (USE_API) {
    const user = await fetchCurrentUser();
    if (user) {
      await enterApp(user);
    } else {
      showAuthScreen('login');
    }
  } else {
    await enterApp(null);
  }

  requestAnimationFrame(() => document.body.classList.add('ready'));
  setTimeout(() => txList.classList.remove('boot'), 900);
  if (!storageOK) toast('localStorage недоступен — изменения не сохранятся после перезагрузки.', { kind: 'warning', duration: 9000 });
}
init();