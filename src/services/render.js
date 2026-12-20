const { esc, money, v } = require('../utils/text');
const T = require('../utils/time');

const STATUS = {
  pending: '🟡 Admin tekshiruvida',
  open: '🟢 Ochiq',
  closed: '🔴 Yopildi',
  rejected: '⛔️ Rad etilgan',
};

function timeLabel(j) {
  if (j.startsNow && !j.startTime) return 'Hozirdan boshlab';
  if (!j.startTime) return 'Kiritilmagan';
  return j.endTime ? `${j.startTime} – ${j.endTime}` : j.startTime;
}

const hasLoc = (j) => j.lat !== null && j.lat !== undefined && j.lng !== null && j.lng !== undefined;
const mapUrl = (j) => (hasLoc(j) ? `https://maps.google.com/?q=${j.lat},${j.lng}` : null);
const remaining = (j) => Math.max(0, (j.workers || 0) - (j.filled || 0));

/** Mijoz uchun: tahrirlash oynasi va admin kartasi */
function renderFull(j) {
  const L = [
    `📅 Qachon: ${esc(j.date)}`,
    '',
    `🔢 Tartib raqami: ${j.number}`,
    '',
    `🫂 Ishchilar soni: ${j.workers}`,
    `💸 Ish haqqi: ${money(j.wage)}`,
    `🍛 Ovqat: ${v(j.food)}`,
    `⏰ Vaqt: ${timeLabel(j)}`,
    `📍 Manzil: ${v(j.address)}`,
  ];
  if (j.buses) L.push(`🚌 Avtobuslar: ${esc(j.buses)}`);
  L.push(
    `📞 Mijoz telefon: ${v(j.phone)}`,
    `🗺 Lokatsiya: ${hasLoc(j) ? 'Yuborildi' : 'Kiritilmagan'}`,
    `📊 Status: ${STATUS[j.status] || j.status}`
  );
  if (j.urgent) L.push('🔥 Zudlik: Ha');
  L.push(`📝 Qo'shimcha: ${v(j.extra)}`);
  return L.join('\n');
}

/** Tasdiqlashdan oldingi xulosa (sessiya ma'lumotlaridan) */
function renderSummary(d) {
  const time = d.start ? (d.end ? `${d.start} – ${d.end}` : d.start) : 'Kiritilmagan';
  return [
    `📅 Qachon: ${esc(d.date)}`,
    `🫂 Ishchilar: ${d.workers}`,
    `💸 Ish haqqi: ${money(d.wage)}`,
    `🍛 Ovqat: ${v(d.food)}`,
    `⏰ Vaqt: ${time}`,
    `📍 Manzil: ${v(d.address)}`,
    `📍 Lokatsiya: ${d.location ? 'Yuborildi' : 'Kiritilmagan'}`,
    `📝 Qo'shimcha: ${v(d.extra)}`,
    `📞 Telefon: ${d.phone ? esc(d.phone) : 'Profildan olinadi'}`,
  ].join('\n');
}

function baseLines(j) {
  const L = [
    `📅 Qachon: ${T.dateLabelRel(j.date)}`,
    `🫂 Ishchilar: ${j.workers} ta (qolgan: ${remaining(j)})`,
    `💸 Ish haqqi: ${j.wage ? money(j.wage) + " so'm" : 'Kiritilmagan'}`,
    `🍛 Ovqat: ${v(j.food)}`,
    `⏰ Vaqt: ${timeLabel(j)}`,
    `📍 Manzil: ${v(j.address)}`,
  ];
  if (hasLoc(j)) L.push(`🗺 <a href="${mapUrl(j)}">Xaritada ko'rish</a>`);
  if (j.buses) L.push(`🚌 Avtobuslar: ${esc(j.buses)}`);
  L.push(`📝 Qo'shimcha: ${v(j.extra)}`);
  return L;
}

/** Kanal posti */
function renderChannel(j) {
  const head = j.urgent ? `🔥 <b>TEZKOR ISH</b> #${j.number}` : `🆕 <b>YANGI ISH</b> #${j.number}`;
  return [head, '', ...baseLines(j), '', `📊 Status: ${STATUS[j.status] || j.status}`].join('\n');
}

/** Ishchi uchun (withContact = yozilgandan keyin mijoz raqami ko'rinadi) */
function renderWorker(j, { withContact = false } = {}) {
  const L = [`📋 <b>Ish #${j.number}</b>`, '', ...baseLines(j)];
  if (withContact) L.push(`📞 Mijoz: ${v(j.phone)}`);
  L.push('', `📊 Status: ${STATUS[j.status] || j.status}`);
  return L.join('\n');
}

module.exports = { STATUS, timeLabel, hasLoc, mapUrl, remaining, renderFull, renderSummary, renderChannel, renderWorker };
