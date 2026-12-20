const esc = (s) =>
  String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const money = (n) =>
  n === null || n === undefined || n === ''
    ? 'Kiritilmagan'
    : String(Math.round(Number(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const norm = (t) =>
  String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const BTN = {
  BACK: '⬅️ Orqaga',
  MENU: '🏠 Asosiy menyu',
  SKIP: "⏭ O'tkazib yuborish",
  CANCEL: '❌ Bekor qilish',
};

const isBack = (t) => norm(t) === 'orqaga';
const isMenu = (t) => norm(t) === 'asosiy menyu';
const isSkip = (t) => norm(t) === norm(BTN.SKIP);
const isCancel = (t) => norm(t) === 'bekor qilish';

function parsePhone(s) {
  const d = String(s || '').replace(/\D/g, '');
  if (d.length === 9) return '+998' + d;
  if (d.length === 12 && d.startsWith('998')) return '+' + d;
  if (d.length >= 10 && d.length <= 15) return '+' + d;
  return null;
}

function parseMoney(s) {
  const d = String(s || '').replace(/[^\d]/g, '');
  if (!d) return null;
  const n = Number(d);
  if (n < 1000 || n > 100000000) return null;
  return n;
}

const escRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const v = (x) => (x === null || x === undefined || x === '' ? 'Kiritilmagan' : esc(x));

module.exports = { esc, money, norm, BTN, isBack, isMenu, isSkip, isCancel, parsePhone, parseMoney, escRegex, v };
