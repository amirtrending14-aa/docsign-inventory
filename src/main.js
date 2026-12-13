import { Preferences } from '@capacitor/preferences';
import { exportPdf, exportWord, exportExcel, HUES, fmt, fmtDate } from './export.js';

const ITEMS_KEY = 'docsign_inventory_items';
const SEED_KEY = 'docsign_inventory_seeded_v2';
const SNAP_KEY = 'docsign_inventory_snapshots';
const MONTH_KEY = 'docsign_inventory_last_month';
const SORT_KEY = 'docsign_inventory_sort';

const now = () => new Date().toISOString();
const monthOf = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
const monthLabel = (m) => { const [y, mo] = m.split('-'); return mo + '.' + y; };

let items = [];
let snapshots = [];
let editingId = null;
let quickId = null;
let flashId = null;
let shownTotal = 0;
let totalRaf = null;
let undoTimer = null;
let search = '';
let sortBy = 'insert';

const $ = (id) => document.getElementById(id);
const els = {
  tbody: $('table-body'), total: $('grand-total'), search: $('search'), sort: $('sort'),
  btnAdd: $('btn-add'), btnTotal: $('btn-total'), btnAnalytics: $('btn-analytics'), btnExport: $('btn-export'), btnClear: $('btn-clear'),
  modal: $('modal'), modalTitle: $('modal-title'), name: $('input-name'), price: $('input-price'), qty: $('input-qty'),
  minus: $('qty-minus'), plus: $('qty-plus'), preview: $('line-preview'), btnSave: $('btn-save'), btnCancel: $('btn-cancel'),
  qmodal: $('qmodal'), qTitle: $('q-title'), qPriceChip: $('q-price-chip'), qDates: $('q-dates'),
  qQty: $('q-qty'), qMinus: $('q-minus'), qPlus: $('q-plus'), qSum: $('q-sum'),
  qUnlock: $('q-unlock'), qFull: $('q-full'), qName: $('q-name'), qPrice: $('q-price'), qSave: $('q-save'), qCancel: $('q-cancel'),
  confirm: $('confirm'), confirmYes: $('btn-confirm-yes'), confirmNo: $('btn-confirm-no'),
  xmodal: $('xmodal'), xPdf: $('x-pdf'), xWord: $('x-word'), xExcel: $('x-excel'), xClose: $('x-close'),
  sheet: $('sheet'), sumPositions: $('sum-positions'), sumUnits: $('sum-units'), sumTotal: $('sum-total'), sheetClose: $('btn-sheet-close'),
  apage: $('apage'), aBack: $('a-back'), aSnapshot: $('a-snapshot'), aSnapshot2: $('a-snapshot-2'),
  aDonut: $('a-donut'), aPos: $('a-pos'), aUnits: $('a-units'), aTotal: $('a-total'), aLegend: $('a-legend'),
  aBars: $('a-bars'), aHistory: $('a-history'), aCompare: $('a-compare'), aCompareBody: $('a-compare-body'),
  snack: $('snack'), snackText: $('snack-text'), snackUndo: $('snack-undo')
};

async function readKey(k) { try { const { value } = await Preferences.get({ key: k }); return value; } catch (e) { return localStorage.getItem(k); } }
async function writeKey(k, v) { try { await Preferences.set({ key: k, value: v }); } catch (e) { localStorage.setItem(k, v); } }
const persist = () => writeKey(ITEMS_KEY, JSON.stringify(items));
const persistSnaps = () => writeKey(SNAP_KEY, JSON.stringify(snapshots));

function newId() { return crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function fmtCell(n) { return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).format(n); }
function parsePrice(v) { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; }
function parseQty(v) { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : NaN; }
const lineSum = (i) => i.price * i.qty;
const grandTotal = () => items.reduce((s, i) => s + lineSum(i), 0);
const totalUnits = () => items.reduce((s, i) => s + i.qty, 0);

function makeSnapshot(month) {
  return {
    month, takenAt: now(),
    total: grandTotal(), units: totalUnits(), pos: items.length,
    items: items.map(i => ({ name: i.name, qty: i.qty, price: i.price, sum: lineSum(i) }))
  };
}
function upsertSnapshot(month) {
  const s = makeSnapshot(month);
  const idx = snapshots.findIndex(x => x.month === month);
  if (idx >= 0) snapshots[idx] = s; else snapshots.push(s);
  snapshots.sort((a, b) => a.month.localeCompare(b.month));
  return persistSnaps();
}

async function load() {
  const raw = await readKey(ITEMS_KEY);
  let firstRun = false;
  if (raw !== null && raw !== undefined) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) items = arr.filter(i => i && typeof i.name === 'string').map(i => ({
        id: String(i.id || newId()), name: i.name,
        price: Math.max(0, Number(i.price) || 0), qty: Math.max(0, parseInt(i.qty, 10) || 0),
        createdAt: i.createdAt || now(), updatedAt: i.updatedAt || i.createdAt || now()
      }));
    } catch (e) { items = []; }
  } else {
    firstRun = true;
    const d = (days) => new Date(Date.now() - days * 864e5).toISOString();
    items = [
      { id: newId(), name: 'Мука пшеничная, 1 кг', price: 6.5, qty: 40, createdAt: d(41), updatedAt: d(6) },
      { id: newId(), name: 'Сахар, 1 кг', price: 9.8, qty: 25, createdAt: d(38), updatedAt: d(3) },
      { id: newId(), name: 'Масло подсолнечное, 1 л', price: 18, qty: 12, createdAt: d(22), updatedAt: d(2) },
      { id: newId(), name: 'Кола, 0.5 л', price: 5, qty: 20, createdAt: d(9), updatedAt: d(1) }
    ];
    await writeKey(SEED_KEY, '1');
    await persist();
  }
  const sraw = await readKey(SNAP_KEY);
  if (sraw) { try { const a = JSON.parse(sraw); if (Array.isArray(a)) snapshots = a; } catch (e) { } }
  const cur = monthOf(new Date());
  const last = await readKey(MONTH_KEY);
  if (firstRun && snapshots.length === 0) {
    const prev = new Date(); prev.setMonth(prev.getMonth() - 1);
    const pm = monthOf(prev);
    snapshots.push({
      month: pm, takenAt: prev.toISOString(),
      total: items.reduce((s, i) => s + i.price * i.qty, 0) * 0.82,
      units: Math.round(totalUnits() * 0.85), pos: items.length,
      items: items.map(i => ({ name: i.name, qty: Math.max(0, Math.round(i.qty * 0.85)), price: i.price, sum: i.price * Math.max(0, Math.round(i.qty * 0.85)) }))
    });
    snapshots.push(makeSnapshot(cur));
    await persistSnaps();
  } else if (last && last !== cur) {
    if (!snapshots.some(s => s.month === last)) { snapshots.push(makeSnapshot(last)); snapshots.sort((a, b) => a.month.localeCompare(b.month)); }
    await persistSnaps();
  } else if (!snapshots.some(s => s.month === cur)) {
    snapshots.push(makeSnapshot(cur)); snapshots.sort((a, b) => a.month.localeCompare(b.month));
    await persistSnaps();
  }
  await writeKey(MONTH_KEY, cur);
  sortBy = (await readKey(SORT_KEY)) || 'insert';
  els.sort.value = sortBy;
  render();
}

function visibleItems() {
  let list = items.slice();
  if (search) list = list.filter(i => i.name.toLowerCase().includes(search));
  const cmp = {
    insert: null,
    sum: (a, b) => lineSum(b) - lineSum(a),
    qty: (a, b) => b.qty - a.qty,
    price: (a, b) => b.price - a.price,
    name: (a, b) => a.name.localeCompare(b.name, 'ru'),
    date: (a, b) => String(b.createdAt).localeCompare(String(a.createdAt))
  }[sortBy];
  if (cmp) list.sort(cmp);
  return list;
}

function animateTotal(target) {
  if (totalRaf) cancelAnimationFrame(totalRaf);
  const from = shownTotal, diff = target - from, t0 = performance.now(), dur = 350;
  if (Math.abs(diff) < 0.005) { shownTotal = target; els.total.textContent = fmt(target); return; }
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    els.total.textContent = fmt(from + diff * e);
    if (p < 1) totalRaf = requestAnimationFrame(tick); else { shownTotal = target; totalRaf = null; }
  };
  totalRaf = requestAnimationFrame(tick);
}

function render() {
  const list = visibleItems();
  els.tbody.innerHTML = '';
  if (list.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="6"><div class="empty">' +
      '<svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>' +
      '<p>' + (search ? 'Ничего не найдено.' : 'Пока пусто. Добавьте первый товар.') + '</p>' +
      (search ? '' : '<button class="btn btn-primary" data-action="add" style="flex:none;padding:11px 22px">+ Товар</button>') + '</div></td>';
    els.tbody.appendChild(tr);
  } else {
    list.forEach((item, idx) => {
      const tr = document.createElement('tr');
      tr.dataset.id = item.id;
      if (item.id === flashId) tr.classList.add('flash');
      tr.innerHTML =
        '<td class="c-num">' + (idx + 1) + '</td>' +
        '<td class="c-name" title="' + esc(item.name) + '">' + esc(item.name) + '</td>' +
        '<td class="c-price">' + fmtCell(item.price) + '</td>' +
        '<td class="c-qty">' + item.qty + '</td>' +
        '<td class="c-sum">' + fmtCell(lineSum(item)) + '</td>' +
        '<td class="c-act"><button class="icon-btn del" data-action="delete" data-id="' + item.id + '" aria-label="Удалить">' +
        '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button></td>';
      els.tbody.appendChild(tr);
    });
  }
  flashId = null;
  animateTotal(grandTotal());
}

function showSnack(text, snap) {
  clearTimeout(undoTimer);
  els.snackText.textContent = text;
  if (snap) {
    els.snackUndo.style.display = '';
    els.snackUndo.onclick = async () => { items = snap; await persist(); render(); hideSnack(); };
  } else {
    els.snackUndo.style.display = 'none';
    els.snackUndo.onclick = null;
  }
  els.snack.classList.add('show');
  undoTimer = setTimeout(hideSnack, 5000);
}
function hideSnack() { clearTimeout(undoTimer); els.snack.classList.remove('show'); }

function updatePreview() {
  const p = parsePrice(els.price.value), q = parseQty(els.qty.value);
  els.preview.textContent = (Number.isFinite(p) && Number.isFinite(q) && p >= 0 && q >= 0) ? fmt(p * q) + ' с.' : '—';
}
function openModal() {
  editingId = null;
  els.modalTitle.textContent = 'Новый товар';
  els.name.value = ''; els.price.value = ''; els.qty.value = '1';
  [els.name, els.price, els.qty].forEach(i => i.classList.remove('error'));
  updatePreview();
  els.modal.classList.add('open');
  setTimeout(() => els.name.focus(), 60);
}
async function saveItem() {
  const name = els.name.value.trim(), price = parsePrice(els.price.value), qty = parseQty(els.qty.value);
  let bad = null;
  if (!name) bad = els.name; else if (!Number.isFinite(price) || price < 0) bad = els.price; else if (!Number.isFinite(qty) || qty < 0) bad = els.qty;
  if (bad) { bad.classList.add('error'); bad.focus(); return; }
  const id = newId();
  items.push({ id, name, price, qty, createdAt: now(), updatedAt: now() });
  flashId = id;
  await persist(); render();
  els.modal.classList.remove('open');
  showSnack('«' + name + '» добавлен', null);
}

function openQuick(id) {
  const it = items.find(i => i.id === id);
  if (!it) return;
  quickId = id;
  els.qTitle.textContent = it.name;
  els.qPriceChip.textContent = 'Цена: ' + fmt(it.price) + ' с.';
  els.qDates.textContent = 'Добавлен ' + fmtDate(it.createdAt) + ' · изм. ' + fmtDate(it.updatedAt);
  els.qQty.value = it.qty;
  els.qName.value = it.name;
  els.qPrice.value = String(it.price).replace('.', ',');
  els.qFull.classList.remove('open');
  [els.qQty, els.qName, els.qPrice].forEach(i => i.classList.remove('error'));
  updateQuick();
  els.qmodal.classList.add('open');
}
function updateQuick() {
  const it = items.find(i => i.id === quickId);
  if (!it) return;
  const q = parseQty(els.qQty.value);
  const p = els.qFull.classList.contains('open') ? parsePrice(els.qPrice.value) : it.price;
  els.qSum.textContent = (Number.isFinite(q) && q >= 0 && Number.isFinite(p) && p >= 0) ? fmt(p * q) + ' с.' : '—';
}
async function saveQuick() {
  const it = items.find(i => i.id === quickId);
  if (!it) return;
  const q = parseQty(els.qQty.value);
  if (!Number.isFinite(q) || q < 0) { els.qQty.classList.add('error'); els.qQty.focus(); return; }
  if (els.qFull.classList.contains('open')) {
    const name = els.qName.value.trim(), p = parsePrice(els.qPrice.value);
    if (!name) { els.qName.classList.add('error'); els.qName.focus(); return; }
    if (!Number.isFinite(p) || p < 0) { els.qPrice.classList.add('error'); els.qPrice.focus(); return; }
    it.name = name; it.price = p;
  }
  it.qty = q; it.updatedAt = now();
  flashId = it.id;
  await persist(); render();
  els.qmodal.classList.remove('open');
  showSnack('«' + it.name + '»: ' + q + ' шт', null);
}

async function deleteItem(id) {
  const it = items.find(i => i.id === id);
  if (!it) return;
  const snap = items.slice();
  items = items.filter(i => i.id !== id);
  await persist(); render();
  showSnack('«' + it.name + '» удалён', snap);
}
async function clearAll() {
  const snap = items.slice();
  items = [];
  await persist(); render();
  els.confirm.classList.remove('open');
  showSnack('Таблица очищена', snap);
}

function openSheet() {
  els.sumPositions.textContent = items.length;
  els.sumUnits.textContent = totalUnits();
  els.sumTotal.textContent = fmt(grandTotal()) + ' с.';
  els.sheet.classList.add('open');
}

function donutSvg(parts) {
  const C = 2 * Math.PI * 44;
  let off = 0;
  const segs = parts.map(p => {
    const len = Math.max(0.001, p.share * C);
    const s = '<circle cx="60" cy="60" r="44" fill="none" stroke="' + p.color + '" stroke-width="17" stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 60 60)"><title>' + esc(p.name) + '</title></circle>';
    off += len;
    return s;
  }).join('');
  return '<svg viewBox="0 0 120 120">' + (parts.length ? segs : '<circle cx="60" cy="60" r="44" fill="none" stroke="#e7e0d0" stroke-width="17"/>') +
    '<text x="60" y="57" text-anchor="middle" font-size="15" font-weight="800" fill="#0f1b2d">' + items.length + '</text>' +
    '<text x="60" y="70" text-anchor="middle" font-size="7.5" fill="#6d7688">позиций</text></svg>';
}
function barsSvg(series) {
  const W = 320, H = 150, pad = 26, bw = series.length ? Math.min(40, (W - pad * 2) / series.length * 0.62) : 20;
  const max = Math.max(1, ...series.map(s => s.total));
  const step = series.length ? (W - pad * 2) / series.length : 1;
  let out = '<svg viewBox="0 0 ' + W + ' ' + H + '">';
  out += '<line x1="8" y1="' + (H - 24) + '" x2="' + (W - 8) + '" y2="' + (H - 24) + '" stroke="#d9d2c2" stroke-width="1"/>';
  series.forEach((s, i) => {
    const h = Math.max(3, (s.total / max) * (H - 58));
    const x = pad + i * step + (step - bw) / 2, y = H - 24 - h;
    out += '<rect x="' + x + '" y="' + y + '" width="' + bw + '" height="' + h + '" rx="4" fill="' + (s.live ? '#f59e0b' : '#2563eb') + '"><title>' + monthLabel(s.month) + ': ' + fmt(s.total) + ' с.</title></rect>';
    out += '<text x="' + (x + bw / 2) + '" y="' + (y - 4) + '" text-anchor="middle" font-size="7.5" font-weight="700" fill="#1c2434">' + Math.round(s.total) + '</text>';
    out += '<text x="' + (x + bw / 2) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="7.5" fill="#6d7688">' + monthLabel(s.month) + '</text>';
  });
  return out + '</svg>';
}
function renderAnalytics() {
  const t = grandTotal();
  els.aPos.textContent = items.length;
  els.aUnits.textContent = totalUnits();
  els.aTotal.textContent = fmt(t) + ' с.';
  const bySum = items.slice().sort((a, b) => lineSum(b) - lineSum(a));
  const top = bySum.slice(0, 7);
  const rest = bySum.slice(7);
  const parts = top.map((i, idx) => ({ name: i.name, qty: i.qty, sum: lineSum(i), share: t > 0 ? lineSum(i) / t : 0, color: HUES[idx % HUES.length] }));
  if (rest.length) {
    const rs = rest.reduce((s, i) => s + lineSum(i), 0);
    parts.push({ name: 'Прочее (' + rest.length + ')', qty: rest.reduce((s, i) => s + i.qty, 0), sum: rs, share: t > 0 ? rs / t : 0, color: HUES[7] });
  }
  els.aDonut.innerHTML = donutSvg(parts);
  els.aLegend.innerHTML = parts.map(p =>
    '<div class="leg-row"><span class="leg-dot" style="background:' + p.color + '"></span>' +
    '<span class="leg-name">' + esc(p.name) + '</span><span class="leg-qty">' + p.qty + ' шт</span>' +
    '<span class="leg-sum">' + fmtCell(p.sum) + '</span><span class="leg-pct">' + Math.round(p.share * 100) + '%</span></div>').join('') ||
    '<div class="leg-row"><span class="leg-name">Нет данных</span></div>';
  const cur = monthOf(new Date());
  const series = snapshots.slice(-7).map(s => ({ month: s.month, total: s.total, live: false }));
  if (!series.some(s => s.month === cur)) series.push({ month: cur, total: t, live: true });
  else series[series.findIndex(s => s.month === cur)] = { month: cur, total: t, live: true };
  els.aBars.innerHTML = barsSvg(series);
  els.aHistory.innerHTML = snapshots.slice().reverse().map(s =>
    '<div class="hist-row"><span class="hist-month">' + monthLabel(s.month) + '</span>' +
    '<span class="hist-info">' + s.pos + ' поз. · ' + s.units + ' шт · ' + fmtDate(s.takenAt) + '</span>' +
    '<span class="hist-total">' + fmt(s.total) + ' с.</span></div>').join('') ||
    '<div class="hist-row"><span class="hist-info">Срезов пока нет</span></div>';
  const opts = snapshots.slice().reverse().filter(s => s.month !== cur);
  els.aCompare.innerHTML = opts.length
    ? opts.map(s => '<option value="' + s.month + '">' + monthLabel(s.month) + ' → сейчас</option>').join('')
    : '<option value="">Нет прошлых месяцев</option>';
  renderCompare();
}
function renderCompare() {
  const m = els.aCompare.value;
  const s = snapshots.find(x => x.month === m);
  if (!s) { els.aCompareBody.innerHTML = '<div class="cmp-row"><span class="cmp-name">Сохраните срез месяца, чтобы сравнивать периоды.</span></div>'; return; }
  const t = grandTotal(), u = totalUnits();
  const dT = t - s.total, dU = u - s.units, dP = items.length - s.pos;
  const cls = (d) => d > 0 ? 'up' : d < 0 ? 'down' : 'flat';
  const sign = (d) => (d > 0 ? '+' : '') + fmt(d);
  let html = '<div class="cmp-head">' +
    '<div class="cmp-stat"><span>Стоимость</span><strong class="' + cls(dT) + '">' + sign(dT) + ' с.</strong></div>' +
    '<div class="cmp-stat"><span>Единицы</span><strong class="' + cls(dU) + '">' + (dU > 0 ? '+' : '') + dU + '</strong></div>' +
    '<div class="cmp-stat"><span>Позиции</span><strong class="' + cls(dP) + '">' + (dP > 0 ? '+' : '') + dP + '</strong></div></div>';
  const map = new Map(s.items.map(i => [i.name, i]));
  const changes = [];
  items.forEach(i => {
    const old = map.get(i.name);
    const oq = old ? old.qty : 0;
    if (oq !== i.qty) changes.push({ name: i.name, d: i.qty - oq, now: i.qty });
    map.delete(i.name);
  });
  map.forEach(v => changes.push({ name: v.name, d: -v.qty, now: 0 }));
  changes.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  html += changes.slice(0, 8).map(c =>
    '<div class="cmp-row"><span class="cmp-name">' + esc(c.name) + '</span>' +
    '<span class="cmp-delta ' + cls(c.d) + '">' + (c.d > 0 ? '+' : '') + c.d + ' шт → ' + c.now + '</span></div>').join('') ||
    '<div class="cmp-row"><span class="cmp-name">Количества не изменились</span></div>';
  els.aCompareBody.innerHTML = html;
}
async function saveSnapshot() {
  await upsertSnapshot(monthOf(new Date()));
  renderAnalytics();
  showSnack('Срез месяца сохранён', null);
}

async function runExport(kind, btn) {
  const label = btn.innerHTML;
  btn.disabled = true;
  try {
    if (!items.length) { showSnack('Таблица пуста — нечего экспортировать', null); return; }
    const ordered = visibleItems();
    if (kind === 'pdf') await exportPdf(ordered);
    else if (kind === 'word') await exportWord(ordered);
    else await exportExcel(ordered);
    showSnack('Файл готов — выберите принтер или приложение', null);
  } catch (e) {
    showSnack('Не удалось создать файл: ' + (e && e.message ? e.message : e), null);
  } finally {
    btn.disabled = false;
    btn.innerHTML = label;
  }
}

els.btnAdd.addEventListener('click', openModal);
els.btnTotal.addEventListener('click', openSheet);
els.btnAnalytics.addEventListener('click', () => { renderAnalytics(); els.apage.classList.add('open'); });
els.btnExport.addEventListener('click', () => els.xmodal.classList.add('open'));
els.btnClear.addEventListener('click', () => { if (items.length) els.confirm.classList.add('open'); });
els.btnSave.addEventListener('click', saveItem);
els.btnCancel.addEventListener('click', () => els.modal.classList.remove('open'));
els.confirmYes.addEventListener('click', clearAll);
els.confirmNo.addEventListener('click', () => els.confirm.classList.remove('open'));
els.sheetClose.addEventListener('click', () => els.sheet.classList.remove('open'));
els.xClose.addEventListener('click', () => els.xmodal.classList.remove('open'));
els.xPdf.addEventListener('click', () => runExport('pdf', els.xPdf));
els.xWord.addEventListener('click', () => runExport('word', els.xWord));
els.xExcel.addEventListener('click', () => runExport('excel', els.xExcel));
els.aBack.addEventListener('click', () => els.apage.classList.remove('open'));
els.aSnapshot.addEventListener('click', saveSnapshot);
els.aSnapshot2.addEventListener('click', saveSnapshot);
els.aCompare.addEventListener('change', renderCompare);
els.minus.addEventListener('click', () => { const q = parseQty(els.qty.value); els.qty.value = Math.max(0, (Number.isFinite(q) ? q : 0) - 1); updatePreview(); });
els.plus.addEventListener('click', () => { const q = parseQty(els.qty.value); els.qty.value = (Number.isFinite(q) ? q : 0) + 1; updatePreview(); });
els.price.addEventListener('input', updatePreview);
els.qty.addEventListener('input', updatePreview);
els.qMinus.addEventListener('click', () => { const q = parseQty(els.qQty.value); els.qQty.value = Math.max(0, (Number.isFinite(q) ? q : 0) - 1); updateQuick(); });
els.qPlus.addEventListener('click', () => { const q = parseQty(els.qQty.value); els.qQty.value = (Number.isFinite(q) ? q : 0) + 1; updateQuick(); });
els.qQty.addEventListener('input', updateQuick);
els.qPrice.addEventListener('input', updateQuick);
els.qUnlock.addEventListener('click', () => { els.qFull.classList.add('open'); updateQuick(); });
els.qSave.addEventListener('click', saveQuick);
els.qCancel.addEventListener('click', () => els.qmodal.classList.remove('open'));
els.search.addEventListener('input', () => { search = els.search.value.trim().toLowerCase(); render(); });
els.sort.addEventListener('change', async () => { sortBy = els.sort.value; await writeKey(SORT_KEY, sortBy); render(); });

els.tbody.addEventListener('click', (e) => {
  const del = e.target.closest('[data-action="delete"]');
  if (del) { e.stopPropagation(); deleteItem(del.dataset.id); return; }
  const add = e.target.closest('[data-action="add"]');
  if (add) { openModal(); return; }
  const tr = e.target.closest('tr[data-id]');
  if (tr) openQuick(tr.dataset.id);
});

[els.modal, els.qmodal, els.confirm, els.xmodal, els.sheet].forEach(ov => {
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.remove('open'); });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { [els.modal, els.qmodal, els.confirm, els.xmodal, els.sheet].forEach(ov => ov.classList.remove('open')); els.apage.classList.remove('open'); }
  if (e.key === 'Enter' && els.modal.classList.contains('open') && e.target.tagName === 'INPUT') { e.preventDefault(); saveItem(); }
  if (e.key === 'Enter' && els.qmodal.classList.contains('open') && e.target.tagName === 'INPUT') { e.preventDefault(); saveQuick(); }
});

load();