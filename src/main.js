import { Preferences } from '@capacitor/preferences';

const STORAGE_KEY = 'docsign_inventory_items';
let items = [];
let editingId = null;

const els = {
    tbody: document.getElementById('table-body'),
    total: document.getElementById('grand-total'),
    modal: document.getElementById('modal'),
    title: document.getElementById('modal-title'),
    name: document.getElementById('input-name'),
    price: document.getElementById('input-price'),
    qty: document.getElementById('input-qty'),
    btnSave: document.getElementById('btn-save'),
    btnCancel: document.getElementById('btn-cancel'),
    btnAdd: document.getElementById('btn-add'),
    btnClear: document.getElementById('btn-clear')
};

async function loadData() {
    try {
        const { value } = await Preferences.get({ key: STORAGE_KEY });
        if (value) items = JSON.parse(value);
    } catch (e) { console.error('Load error', e); }
    render();
}

async function saveData() {
    try {
        await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(items) });
    } catch (e) { console.error('Save error', e); }
}

function formatNum(n) {
    return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}

function render() {
    els.tbody.innerHTML = '';
    let grandTotal = 0;

    items.forEach((item, idx) => {
        const sum = item.price * item.qty;
        grandTotal += sum;

        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td>${idx + 1}</td>
            <td>${item.name}</td>
            <td>${formatNum(item.price)}</td>
            <td>${item.qty}</td>
            <td>${formatNum(sum)}</td>
            <td>
                <button class="btn-icon edit" data-id="${item.id}">✎</button>
                <button class="btn-icon del" data-id="${item.id}">✕</button>
            </td>
        `;
        els.tbody.appendChild(tr);
    });

    els.total.textContent = formatNum(grandTotal);
}

function openModal(id = null) {
    editingId = id;
    if (id) {
        const item = items.find(i => i.id === id);
        els.title.textContent = 'Редактировать';
        els.name.value = item.name;
        els.price.value = item.price;
        els.qty.value = item.qty;
    } else {
        els.title.textContent = 'Новый товар';
        els.name.value = '';
        els.price.value = '';
        els.qty.value = '1';
    }
    els.modal.classList.remove('hidden');
    els.name.focus();
}

function closeModal() {
    els.modal.classList.add('hidden');
    editingId = null;
}

async function handleSave() {
    const name = els.name.value.trim();
    const price = parseFloat(els.price.value);
    const qty = parseInt(els.qty.value, 10);

    if (!name || isNaN(price) || isNaN(qty) || price < 0 || qty < 0) {
        alert('Заполните все поля корректно');
        return;
    }

    if (editingId) {
        const item = items.find(i => i.id === editingId);
        item.name = name;
        item.price = price;
        item.qty = qty;
    } else {
        items.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, price, qty });
    }

    await saveData();
    render();
    closeModal();
}

async function handleDelete(id) {
    if (!confirm('Удалить товар?')) return;
    items = items.filter(i => i.id !== id);
    await saveData();
    render();
}

async function handleClear() {
    if (items.length === 0) return;
    if (!confirm('Очистить ВСЮ таблицу? Данные будут удалены.')) return;
    items = [];
    await saveData();
    render();
}

els.btnAdd.addEventListener('click', () => openModal());
els.btnCancel.addEventListener('click', closeModal);
els.btnSave.addEventListener('click', handleSave);
els.btnClear.addEventListener('click', handleClear);

els.tbody.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn) return;
    const id = btn.dataset.id;
    if (btn.classList.contains('edit')) openModal(id);
    if (btn.classList.contains('del')) handleDelete(id);
});

els.modal.addEventListener('click', (e) => {
    if (e.target === els.modal) closeModal();
});

loadData();