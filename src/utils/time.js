const cfg = require('../config');

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const pad = (n) => String(n).padStart(2, '0');
const OFF = cfg.tzOffset * 3600000;
const offsetStr = () => `${cfg.tzOffset < 0 ? '-' : '+'}${pad(Math.abs(cfg.tzOffset))}:00`;

/** Mahalliy vaqt bo'yicha YYYY-MM-DD (addDays: 0 = bugun, 1 = ertaga) */
function dateStr(addDays = 0) {
  return new Date(Date.now() + OFF + addDays * 86400000).toISOString().slice(0, 10);
}

/** "2026-12-19" -> "19-dekabr" */
function dateLabel(s) {
  const [, m, d] = String(s).split('-').map(Number);
  return `${d}-${MONTHS[m - 1]}`;
}

function dateLabelRel(s) {
  if (s === dateStr(0)) return `Bugun, ${dateLabel(s)}`;
  if (s === dateStr(1)) return `Ertaga, ${dateLabel(s)}`;
  return dateLabel(s);
}

/** "8:00", "08.30", "9" -> "HH:MM" yoki null */
function parseTime(s) {
  const t = String(s || '').trim();
  let h, mi;
  let m = t.match(/^(\d{1,2})\s*[:.\-]\s*(\d{2})$/);
  if (m) {
    h = +m[1];
    mi = +m[2];
  } else {
    m = t.match(/^(\d{1,2})$/);
    if (!m) return null;
    h = +m[1];
    mi = 0;
  }
  if (h > 23 || mi > 59) return null;
  return `${pad(h)}:${pad(mi)}`;
}

/** Sana + vaqt (mahalliy) -> Date */
function toDate(date, time) {
  return new Date(`${date}T${time || '00:00'}:00${offsetStr()}`);
}

module.exports = { dateStr, dateLabel, dateLabelRel, parseTime, toDate, MONTHS };
