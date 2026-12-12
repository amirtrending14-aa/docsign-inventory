import { Preferences } from '@capacitor/preferences';

const ITEMS_KEY = 'docsign_inventory_items';
const SEED_KEY = 'docsign_inventory_seeded_v1';

const SEED = [
  { name: 'Мука пшеничная, 1 кг', price: 6.5, qty: 40 },
  { name: 'Сахар, 1 кг', price: 9.8, qty: 25 },
  { name: 'Масло подсолнечное, 1 л', price: 18, qty: 12 },
  { name: 'Рис, 1 кг', price: 14.5, qty: 30 }
];

let items = [];
let editingId = null;
let undoSnapshot = null;
let undoTimer = null;
let flashId = null;
let shownTotal = 0;
let totalRaf = null;

const $ = (id) => document.getElementById(id);
const els = {
  tbody: $('table-body'), total: $('grand-total'),
  btnAdd: $('btn-add'), btnTotal: $('btn-total'), btnClear: $('btn-clear'),
  modal: $('modal'), modalTitle: $('modal-title'),
  name: $('input-name'), price: $('input-price'), qty: $('input-qty'),
  minus: $('qty-minus'), plus: $('qty-plus'), preview: $('line-preview'),
  btnSave: $('btn-save'), btnCancel: $('btn-cancel'),
  confirm: $('confirm'), confirmYes: $('btn-confirm-yes'), confirmNo: $('btn-confirm-no'),
  sheet: $('sheet'), sumPositions: $('sum-positions'), sumUnits: $('sum-units'),
  sumTotal: $('sum-total'), sheetClose: $('btn-sheet-close'),
  snack: $('snack'), snackText: $('snack-text'), snackUndo: $('snack-undo')
};

async function readKey(key) {
  try { const { value } = await Preferences.get({ key }); return value; }
  catch (e) { return localStorage.getItem(key); }
}
async function writeKey(key, value) {
  try { await Preferences.set({ key, value }); }
  catch (e) { localStorage.setItem(key, value); }
}
async function persist() { await writeKey(ITEMS_KEY, JSON.stringify(items)); }

function newId() {
  return (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
}
function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmt(n) {
  return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function parsePrice(v) { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? n : NaN; }
function parseQty(v) { const n = parseInt(String(v), 10); return Number.isFinite(n) ? n : NaN; }
function lineSum(i) { return i.price * i.qty; }
function grandTotal() { return items.reduce((s, i) => s + lineSum(i), 0); }

async function load() {
  const raw = await readKey(ITEMS_KEY);
  if (raw !== null && raw !== undefined) {
    try {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        items = arr.filter(i => i && typeof i.name === 'string')
          .map(i => ({ id: String(i.id || newId()), name: i.name, price: Math.max(0, Number(i.price) || 0), qty: Math.max(0, parseInt(i.qty, 10) || 0) }));
      }
    } catch (e) { items = []; }
  } else if (!(await readKey(SEED_KEY))) {
    items = SEED.map(i => ({ id: newId(), ...i }));
    await writeKey(SEED_KEY, '1');
    await persist();
  }
  render();
}

function animateTotal(target) {
  if (totalRaf) cancelAnimationFrame(totalRaf);
  const from = shownTotal, diff = target - from, t0 = performance.now(), dur = 350;
  if (Math.abs(diff) < 0.005) { shownTotal = target; els.total.textContent = fmt(target); return; }
  const tick = (t) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    els.total.textContent = fmt(from + diff * e);
    if (p < 1) totalRaf = requestAnimationFrame(tick);
    else { shownTotal = target; totalRaf = null; }
  };
  totalRaf = requestAnimationFrame(tick);
}

function render() {
  els.tbody.innerHTML = '';
  if (items.length === 0) {
    const tr = document.createElement('tr');
    tr.innerHTML = '<td colspan="6"><div class="empty">' +
      '<svg viewBox="0 0 24 24" width="46" height="46" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>' +
      '<p>Пока пусто. Добавьте первый товар.</p>' +
      '<button class="btn btn-primary" data-action="add" style="flex:none;padding:11px 22px">+ Товар</button></div></td>';
    els.tbody.appendChild(tr);
  } else {
    items.forEach((item, idx) => {
      const tr = document.createElement('tr');
      tr.dataset.id = item.id;
      if (item.id === flashId) tr.classList.add('flash');
      tr.innerHTML =
        '<td class="c-num">' + (idx + 1) + '</td>' +
        '<td class="c-name" title="' + esc(item.name) + '">' + esc(item.name) + '</td>' +
        '<td class="c-price">' + fmt(item.price) + '</td>' +
        '<td class="c-qty">' + item.qty + '</td>' +
        '<td class="c-sum">' + fmt(lineSum(item)) + '</td>' +
        '<td class="c-act">' +
          '<button class="icon-btn edit" data-action="edit" data-id="' + item.id + '" aria-label="Редактировать">' +
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg></button>' +
          '<button class="icon-btn del" data-action="delete" data-id="' + item.id + '" aria-label="Удалить">' +
            '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg></button>' +
        '</td>';
      els.tbody.appendChild(tr);
    });
  }
  flashId = null;
  animateTotal(grandTotal());
}

function updatePreview() {
  const p = parsePrice(els.price.value), q = parseQty(els.qty.value);
  els.preview.textContent = (Number.isFinite(p) && Number.isFinite(q) && p >= 0 && q >= 0) ? fmt(p * q) + ' с.' : '—';
}
function openModal(id) {
  editingId = id || null;
  els.name.classList.remove('error'); els.price.classList.remove('error'); els.qty.classList.remove('error');
  if (editingId) {
    const it = items.find(i => i.id === editingId);
    if (!it) return;
    els.modalTitle.textContent = 'Редактировать товар';
    els.name.value = it.name; els.price.value = String(it.price).replace('.', ','); els.qty.value = it.qty;
  } else {
    els.modalTitle.textContent = 'Новый товар';
    els.name.value = ''; els.price.value = ''; els.qty.value = '1';
  }
  updatePreview();
  els.modal.classList.add('open');
  setTimeout(() => els.name.focus(), 60);
}
function closeModal() { els.modal.classList.remove('open'); editingId = null; }

async function saveItem() {
  const name = els.name.value.trim();
  const price = parsePrice(els.price.value);
  const qty = parseQty(els.qty.value);
  let bad = null;
  if (!name) bad = els.name;
  else if (!Number.isFinite(price) || price < 0) bad = els.price;
  else if (!Number.isFinite(qty) || qty < 0) bad = els.qty;
  if (bad) { bad.classList.add('error'); bad.focus(); return; }
  if (editingId) {
    const it = items.find(i => i.id === editingId);
    if (it) { it.name = name; it.price = price; it.qty = qty; flashId = it.id; }
  } else {
    const id = newId();
    items.push({ id, name, price, qty });
    flashId = id;
  }
  await persist(); render(); closeModal();
}

function showSnack(text, onUndo) {
  clearTimeout(undoTimer);
  undoSnapshot = items.slice();
  els.snackText.textContent = text;
  els.snackUndo.onclick = async () => {
    items = undoSnapshot; await persist(); render(); hideSnack();
  };
  els.snack.classList.add('show');
  undoTimer = setTimeout(hideSnack, 5000);
}
function hideSnack() { clearTimeout(undoTimer); els.snack.classList.remove('show'); }

async function deleteItem(id) {
  const it = items.find(i => i.id === id);
  if (!it) return;
  const snap = items.slice();
  items = items.filter(i => i.id !== id);
  await persist(); render();
  undoSnapshot = snap;
  clearTimeout(undoTimer);
  els.snackText.textContent = '«' + it.name + '» удалён';
  els.snackUndo.onclick = async () => { items = snap; await persist(); render(); hideSnack(); };
  els.snack.classList.add('show');
  undoTimer = setTimeout(hideSnack, 5000);
}

async function clearAll() {
  const snap = items.slice();
  items = [];
  await persist(); render();
  els.confirm.classList.remove('open');
  undoSnapshot = snap;
  clearTimeout(undoTimer);
  els.snackText.textContent = 'Таблица очищена';
  els.snackUndo.onclick = async () => { items = snap; await persist(); render(); hideSnack(); };
  els.snack.classList.add('show');
  undoTimer = setTimeout(hideSnack, 5000);
}

function openSheet() {
  els.sumPositions.textContent = items.length;
  els.sumUnits.textContent = items.reduce((s, i) => s + i.qty, 0);
  els.sumTotal.textContent = fmt(grandTotal()) + ' с.';
  els.sheet.classList.add('open');
}

els.btnAdd.addEventListener('click', () => openModal());
els.btnTotal.addEventListener('click', openSheet);
els.btnClear.addEventListener('click', () => { if (items.length) els.confirm.classList.add('open'); });
els.btnSave.addEventListener('click', saveItem);
els.btnCancel.addEventListener('click', closeModal);
els.confirmYes.addEventListener('click', clearAll);
els.confirmNo.addEventListener('click', () => els.confirm.classList.remove('open'));
els.sheetClose.addEventListener('click', () => els.sheet.classList.remove('open'));
els.minus.addEventListener('click', () => { const q = parseQty(els.qty.value); els.qty.value = Math.max(0, (Number.isFinite(q) ? q : 0) - 1); updatePreview(); });
els.plus.addEventListener('click', () => { const q = parseQty(els.qty.value); els.qty.value = (Number.isFinite(q) ? q : 0) + 1; updatePreview(); });
els.price.addEventListener('input', updatePreview);
els.qty.addEventListener('input', updatePreview);

els.tbody.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  if (action === 'add') openModal();
  else if (action === 'edit') openModal(btn.dataset.id);
  else if (action === 'delete') deleteItem(btn.dataset.id);
});

[els.modal, els.confirm, els.sheet].forEach(ov => {
  ov.addEventListener('click', (e) => { if (e.target === ov) ov.classList.remove('open'); });
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { [els.modal, els.confirm, els.sheet].forEach(ov => ov.classList.remove('open')); }
  if (e.key === 'Enter' && els.modal.classList.contains('open') && e.target.tagName === 'INPUT') { e.preventDefault(); saveItem(); }
});

load();