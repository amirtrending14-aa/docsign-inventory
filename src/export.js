import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import * as XLSX from 'xlsx';
import pdfMake from 'pdfmake/build/pdfmake';
import pdfFonts from 'pdfmake/build/vfs_fonts';

const vfs = (pdfFonts && pdfFonts.pdfMake && pdfFonts.pdfMake.vfs) || (pdfFonts && pdfFonts.vfs) || pdfFonts;
pdfMake.vfs = vfs;

const HUES = ['#2563eb', '#f59e0b', '#16a34a', '#e11d48', '#0ea5e9', '#a855f7', '#14b8a6', '#64748b'];

function fmt(n) {
  return new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function fmtDate(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
}
function stamp() {
  const d = new Date();
  return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear() + ' ' +
    String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
function fileStamp() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
function rows(items) {
  return items.map((i, idx) => ({
    n: idx + 1, name: i.name, price: i.price, qty: i.qty, sum: i.price * i.qty,
    created: fmtDate(i.createdAt), updated: fmtDate(i.updatedAt)
  }));
}
function totals(items) {
  return {
    total: items.reduce((s, i) => s + i.price * i.qty, 0),
    units: items.reduce((s, i) => s + i.qty, 0),
    pos: items.length
  };
}
function b64utf8(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin);
}

async function deliver(filename, mime, base64) {
  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache });
    const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    await Share.share({ title: filename, text: 'Учёт товаров — ' + stamp(), url: uri, dialogTitle: 'Печать или сохранить' });
    return 'shared';
  }
  const bin = atob(base64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const blob = new Blob([arr], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}

export async function exportPdf(items) {
  const r = rows(items), t = totals(items);
  const body = [
    [{ text: '№', style: 'th' }, { text: 'Товар', style: 'th' }, { text: 'Цена', style: 'thR' }, { text: 'Кол.', style: 'thR' }, { text: 'Сумма', style: 'thR' }, { text: 'Добавлен', style: 'th' }]
  ];
  r.forEach(x => body.push([
    { text: String(x.n), style: 'td' }, { text: x.name, style: 'td' },
    { text: fmt(x.price), style: 'tdR' }, { text: String(x.qty), style: 'tdR' },
    { text: fmt(x.sum), style: 'tdRB' }, { text: x.created, style: 'td' }
  ]));
  body.push([{ text: 'ИТОГО', style: 'tdB', colSpan: 4 }, {}, {}, {}, { text: fmt(t.total) + ' с.', style: 'tdRB' }, { text: t.units + ' шт', style: 'td' }]);
  const doc = {
    pageSize: 'A4', pageMargins: [32, 40, 32, 40],
    info: { title: 'Учёт товаров', author: 'DocSign Inventory' },
    content: [
      { text: 'УЧЁТ ТОВАРОВ', style: 'h1' },
      { text: 'Сформировано: ' + stamp() + '   ·   Позиций: ' + t.pos + '   ·   Единиц: ' + t.units, style: 'meta' },
      { text: 'Общая стоимость: ' + fmt(t.total) + ' с.', style: 'grand' },
      { table: { headerRows: 1, widths: [22, '*', 62, 40, 66, 62], body }, layout: { fillColor: (ri) => ri === 0 ? '#16233a' : (ri % 2 === 0 ? '#faf7f0' : null), hLineColor: () => '#d9d2c2', vLineColor: () => '#d9d2c2', hLineWidth: () => 0.6, vLineWidth: () => 0.6 }, margin: [0, 10, 0, 0] },
      { text: 'DocSign Inventory · офлайн-учёт · данные хранятся на устройстве', style: 'foot', margin: [0, 14, 0, 0] }
    ],
    styles: {
      h1: { fontSize: 18, bold: true, color: '#0f1b2d' },
      meta: { fontSize: 9, color: '#6d7688', margin: [0, 4, 0, 0] },
      grand: { fontSize: 13, bold: true, color: '#b45309', margin: [0, 6, 0, 0] },
      th: { fontSize: 9, bold: true, color: '#ffffff' },
      thR: { fontSize: 9, bold: true, color: '#ffffff', alignment: 'right' },
      td: { fontSize: 9, color: '#1c2434' },
      tdR: { fontSize: 9, alignment: 'right', color: '#1c2434' },
      tdRB: { fontSize: 9, alignment: 'right', bold: true, color: '#0f1b2d' },
      tdB: { fontSize: 9, bold: true, color: '#0f1b2d' },
      foot: { fontSize: 8, color: '#6d7688' }
    },
    defaultStyle: { font: 'Roboto' }
  };
  const base64 = await new Promise((res, rej) => {
    try { pdfMake.createPdf(doc).getBase64(b => res(b)); } catch (e) { rej(e); }
  });
  return deliver('Uchet-tovar_' + fileStamp() + '.pdf', 'application/pdf', base64);
}

export async function exportExcel(items) {
  const r = rows(items), t = totals(items);
  const aoa = [
    ['УЧЁТ ТОВАРОВ'],
    ['Сформировано: ' + stamp()],
    ['Позиций: ' + t.pos, 'Единиц: ' + t.units, 'Итого: ' + fmt(t.total) + ' с.'],
    [],
    ['№', 'Товар', 'Цена, с.', 'Количество', 'Сумма, с.', 'Добавлен', 'Изменён'],
    ...r.map(x => [x.n, x.name, x.price, x.qty, x.sum, x.created, x.updated]),
    [],
    ['', 'ИТОГО', '', t.units, t.total, '', '']
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws['!cols'] = [{ wch: 5 }, { wch: 34 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 12 }];
  ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Учёт');
  const base64 = XLSX.write(wb, { bookType: 'xlsx', type: 'base64' });
  return deliver('Uchet-tovar_' + fileStamp() + '.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', base64);
}

export async function exportWord(items) {
  const r = rows(items), t = totals(items);
  const trs = r.map(x =>
    '<tr><td>' + x.n + '</td><td>' + esc(x.name) + '</td><td class="r">' + fmt(x.price) + '</td><td class="r">' + x.qty +
    '</td><td class="r b">' + fmt(x.sum) + '</td><td>' + x.created + '</td></tr>').join('');
  const html = '<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">' +
    '<head><meta charset="utf-8"><title>Учёт товаров</title><!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View></w:WordDocument></xml><![endif]-->' +
    '<style>body{font-family:Calibri,Arial,sans-serif;color:#1c2434}h1{color:#0f1b2d;font-size:20pt}table{border-collapse:collapse;width:100%}' +
    'th{background:#16233a;color:#fff;font-size:9pt;padding:6px;border:1px solid #d9d2c2}td{font-size:9pt;padding:6px;border:1px solid #d9d2c2}' +
    '.r{text-align:right}.b{font-weight:bold}.meta{color:#6d7688;font-size:9pt}.grand{color:#b45309;font-size:13pt;font-weight:bold}</style></head><body>' +
    '<h1>УЧЁТ ТОВАРОВ</h1><p class="meta">Сформировано: ' + stamp() + ' · Позиций: ' + t.pos + ' · Единиц: ' + t.units + '</p>' +
    '<p class="grand">Общая стоимость: ' + fmt(t.total) + ' с.</p>' +
    '<table><tr><th>№</th><th>Товар</th><th>Цена</th><th>Кол.</th><th>Сумма</th><th>Добавлен</th></tr>' + trs +
    '<tr><td colspan="4" class="b">ИТОГО</td><td class="r b">' + fmt(t.total) + ' с.</td><td>' + t.units + ' шт</td></tr></table>' +
    '<p class="meta">DocSign Inventory · офлайн-учёт · данные хранятся на устройстве</p></body></html>';
  return deliver('Uchet-tovar_' + fileStamp() + '.doc', 'application/msword', b64utf8(html));
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export { HUES, fmt, fmtDate };