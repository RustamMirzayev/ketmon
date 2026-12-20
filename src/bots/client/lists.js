const cfg = require('../../config');
const T = require('../../utils/time');
const { esc, BTN } = require('../../utils/text');
const { kb, inline, cbtn } = require('../../utils/kb');
const { reply, safeEdit } = require('../common');
const Job = require('../../models/Job');
const Application = require('../../models/Application');
const User = require('../../models/User');
const R = require('../../services/render');
const J = require('../../services/jobService');
const { toMenu } = require('./menu');

const PER_PAGE = 5;
const ICON = { pending: '🟡', open: '🟢', closed: '🔴' };
const MENU_ROW = [cbtn('🏠 Asosiy menyu', 'menu')];

async function applicantsText(j) {
  const apps = await Application.find({ jobId: j._id, status: 'confirmed' }).sort({ createdAt: 1 });
  const users = await User.find({ tgId: { $in: apps.map((a) => a.workerTgId) } });
  const map = new Map(users.map((u) => [u.tgId, u]));
  let body;
  if (!apps.length) body = '❌ Bu ishga hali hech kim yozilmagan.';
  else
    body = apps
      .map((a, i) => {
        const u = map.get(a.workerTgId);
        return `${i + 1}. <b>${esc(u?.name)}</b>\n    📞 ${esc(u?.phone)}${u?.age ? ` • 🎂 ${u.age}` : ''}`;
      })
      .join('\n');
  return `📋 Ish #${j.number}\n🫂 ${j.filled} / ${j.workers} • Qolgan: ${R.remaining(j)}\n\n${body}`;
}

/* ------------------------------------------------- Ishga yozilganlar */

async function showMy(ctx, page = 0, edit = false) {
  const filter = { clientTgId: ctx.from.id, status: { $in: ['pending', 'open', 'closed'] } };
  const total = await Job.countDocuments(filter);
  if (!total) return reply(ctx, "📭 Sizda hali e'lonlar yo'q.\n\n«➕ Ish qo'shish» orqali birinchi e'loningizni joylang.");
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  page = Math.min(Math.max(0, page), pages - 1);
  const list = await Job.find(filter).sort({ number: -1 }).skip(page * PER_PAGE).limit(PER_PAGE);

  const rows = list.map((j) => [cbtn(`${ICON[j.status]} #${j.number} • ${j.filled}/${j.workers} • ${T.dateLabel(j.date)}`, `my:v:${j.number}:${page}`)]);
  const nav = [];
  if (page > 0) nav.push(cbtn('◀️', `my:p:${page - 1}`));
  if (page < pages - 1) nav.push(cbtn('▶️', `my:p:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push(MENU_ROW);

  const text = `👥 <b>Sizning e'lonlaringiz</b>\n\nSahifa ${page + 1}/${pages}:`;
  if (edit) return safeEdit(ctx, text, inline(rows));
  await reply(ctx, '👥 Ishga yozilganlar', kb([[BTN.MENU]]));
  return reply(ctx, text, inline(rows));
}

async function viewMy(ctx, number, page) {
  const j = await Job.findOne({ number, clientTgId: ctx.from.id });
  if (!j) return ctx.answerCbQuery("E'lon topilmadi");
  const text = `👥 <b>Ishga yozilganlar ro'yxati</b>\n\n${await applicantsText(j)}`;
  return safeEdit(ctx, text, inline([[cbtn('⬅️ Orqaga', `my:p:${page}`)], MENU_ROW]));
}

/* --------------------------------------------------------- Qayta e'lon */

async function showRepost(ctx, edit = false) {
  const list = await Job.find({ clientTgId: ctx.from.id, status: 'open' }).sort({ number: -1 }).limit(10);
  if (!list.length) return reply(ctx, "📭 Qayta e'lon qilinadigan ochiq ish yo'q.\n\nFaqat admin tasdiqlagan va hali to'lmagan e'lonlarni qayta chiqarish mumkin.");
  const rows = list.map((j) => [cbtn(`#${j.number} • ${j.filled}/${j.workers} • ${T.dateLabel(j.date)}`, `re:v:${j.number}`)]);
  rows.push(MENU_ROW);
  const text = "🔄 <b>Qayta e'lon</b>\n\nQaysi e'lonni qayta chiqaramiz?";
  if (edit) return safeEdit(ctx, text, inline(rows));
  await reply(ctx, "🔄 Qayta e'lon", kb([[BTN.MENU]]));
  return reply(ctx, text, inline(rows));
}

async function viewRepost(ctx, number) {
  const j = await Job.findOne({ number, clientTgId: ctx.from.id });
  if (!j) return ctx.answerCbQuery("E'lon topilmadi");
  const text = `👥 <b>Ishga yozilganlar ro'yxati</b>\n\n${await applicantsText(j)}`;
  const rows = [];
  if (j.status === 'open') rows.push([cbtn("📢 Kanalga qayta chiqarish", `re:d:${j.number}`)]);
  rows.push([cbtn('⬅️ Orqaga', 're:l')], MENU_ROW);
  return safeEdit(ctx, text, inline(rows));
}

async function doRepost(ctx, number) {
  const j = await Job.findOne({ number, clientTgId: ctx.from.id });
  if (!j) return ctx.answerCbQuery("E'lon topilmadi");
  if (j.status !== 'open' || j.filled >= j.workers) return ctx.answerCbQuery("Bu e'lon endi ochiq emas", { show_alert: true });
  if (j.startAt && j.startAt.getTime() < Date.now() - 6 * 3600000) return ctx.answerCbQuery("Ish vaqti o'tib ketgan", { show_alert: true });
  if (j.lastPostedAt) {
    const mins = (Date.now() - j.lastPostedAt.getTime()) / 60000;
    if (mins < cfg.repostCooldownMin) {
      return ctx.answerCbQuery(`Yaqinda chiqarilgan. ${Math.ceil(cfg.repostCooldownMin - mins)} daqiqadan keyin urinib ko'ring.`, { show_alert: true });
    }
  }
  try {
    await J.repost(j);
  } catch (e) {
    console.error(e);
    return ctx.answerCbQuery("Kanalga chiqarib bo'lmadi. Admin bilan bog'laning.", { show_alert: true });
  }
  await ctx.answerCbQuery("✅ Qayta e'lon qilindi!", { show_alert: true });
}

/* ------------------------------------------------------------ callback */

async function onCallback(ctx, parts) {
  const [, act, a, b] = parts;
  await ctx.answerCbQuery().catch(() => {});
  if (parts[0] === 'my') {
    if (act === 'p') return showMy(ctx, Number(a), true);
    if (act === 'v') return viewMy(ctx, Number(a), Number(b) || 0);
  } else if (parts[0] === 're') {
    if (act === 'l') return showRepost(ctx, true);
    if (act === 'v') return viewRepost(ctx, Number(a));
    if (act === 'd') return doRepost(ctx, Number(a));
  }
}

module.exports = { showMy, showRepost, onCallback };
