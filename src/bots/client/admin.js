const cfg = require('../../config');
const { esc, money, escRegex, isMenu } = require('../../utils/text');
const { inline, cbtn } = require('../../utils/kb');
const { reply, safeEdit } = require('../common');
const User = require('../../models/User');
const Job = require('../../models/Job');
const Application = require('../../models/Application');
const { send } = require('../../services/tgapi');
const { toMenu } = require('./menu');

const PER = 8;
const cut = (s, n = 55) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
const panelKb = inline([
  [cbtn('👷 Ishchilar', 'ad:l:w:0'), cbtn('👤 Mijozlar', 'ad:l:c:0')],
  [cbtn('🔍 Qidirish', 'ad:s')],
]);

async function panel(ctx, edit = false) {
  ctx.session.state = '';
  ctx.session.data = {};
  const [w, c, b] = await Promise.all([
    User.countDocuments({ workerReg: true }),
    User.countDocuments({ clientReg: true }),
    User.countDocuments({ blocked: true }),
  ]);
  const text = `👑 <b>Admin panel</b>\n\n👷 Ishchilar: ${w}\n👤 Mijozlar: ${c}\n🚫 Bloklangan: ${b}`;
  return edit ? safeEdit(ctx, text, panelKb) : reply(ctx, text, panelKb);
}

async function list(ctx, role, page) {
  const filter = role === 'w' ? { workerReg: true } : { clientReg: true };
  const total = await User.countDocuments(filter);
  const pages = Math.max(1, Math.ceil(total / PER));
  page = Math.min(Math.max(0, page), pages - 1);
  const users = await User.find(filter).sort({ createdAt: -1 }).skip(page * PER).limit(PER);
  const rows = users.map((u) => [
    cbtn(cut(`${u.blocked ? '🚫 ' : ''}${u.name || u.tgName} • ${u.phone || '-'}`), `ad:u:${u.tgId}:${role}:${page}`),
  ]);
  const nav = [];
  if (page > 0) nav.push(cbtn('◀️', `ad:l:${role}:${page - 1}`));
  if (page < pages - 1) nav.push(cbtn('▶️', `ad:l:${role}:${page + 1}`));
  if (nav.length) rows.push(nav);
  rows.push([cbtn('🔍 Qidirish', 'ad:s'), cbtn('⬅️ Panel', 'ad:p')]);
  const title = role === 'w' ? '👷 Ishchilar' : '👤 Mijozlar';
  return safeEdit(ctx, `${title} (jami: ${total})\n\nSahifa ${page + 1}/${pages}:`, inline(rows));
}

async function detail(ctx, tgId, role, page) {
  const u = await User.findOne({ tgId });
  if (!u) return ctx.answerCbQuery('Topilmadi');
  const [jobs, openJobs, apps, activeApps] = await Promise.all([
    Job.countDocuments({ clientTgId: tgId }),
    Job.countDocuments({ clientTgId: tgId, status: 'open' }),
    Application.countDocuments({ workerTgId: tgId }),
    Application.countDocuments({ workerTgId: tgId, status: 'confirmed' }),
  ]);
  let text =
    `${u.workerReg ? '👷' : ''}${u.clientReg ? '👤' : ''} <b><a href="tg://user?id=${u.tgId}">${esc(u.name || u.tgName)}</a></b>` +
    (u.blocked ? ' 🚫 <b>BLOKLANGAN</b>' : '') +
    `\n\n📞 ${esc(u.phone)}\n🎂 Yosh: ${u.age || '-'}\n🔗 ${u.username ? '@' + esc(u.username) : '-'}\n🆔 <code>${u.tgId}</code>\n📅 Ro'yxatdan: ${u.createdAt.toISOString().slice(0, 10)}`;
  if (u.clientReg) text += `\n\n<b>Mijoz:</b> e'lonlar: ${jobs} (ochiq: ${openJobs})`;
  if (u.workerReg)
    text += `\n\n<b>Ishchi:</b> yozilgan: ${apps} (faol: ${activeApps})\n💰 Balans: ${money(u.balance)} so'm\n👥 Taklif qilgan: ${u.referralCount} ta`;
  const rows = [];
  const isAdm = cfg.isAdmin(u.tgId);
  if (u.workerReg) rows.push([cbtn("💰 Balansni o'zgartirish", `ad:bal:${tgId}`)]);
  if (!isAdm) rows.push([cbtn(u.blocked ? '✅ Blokdan chiqarish' : '🚫 Bloklash', `ad:b:${tgId}:${role}:${page}`)]);
  rows.push([cbtn('⬅️ Orqaga', role === 's' ? 'ad:p' : `ad:l:${role}:${page}`)]);
  return safeEdit(ctx, text, inline(rows));
}

async function onCallback(ctx, parts) {
  const [, act, a, b, c] = parts;
  await ctx.answerCbQuery().catch(() => {});
  if (act === 'p') return panel(ctx, true);
  if (act === 'l') return list(ctx, a, Number(b));
  if (act === 'u') return detail(ctx, Number(a), b, Number(c) || 0);
  if (act === 's') {
    ctx.session.state = 'admin:search';
    return reply(ctx, "🔍 Ism, telefon, @username yoki Telegram ID yozing:\n\n(Chiqish uchun /admin yoki «🏠 Asosiy menyu»)");
  }
  if (act === 'bal') {
    ctx.session.state = 'admin:bal';
    ctx.session.data = { tgId: Number(a) };
    return reply(ctx, "💰 Qancha qo'shilsin? Minus bilan ayirish mumkin.\n\nMisol: <code>20000</code> yoki <code>-5000</code>");
  }
  if (act === 'b') {
    const tgId = Number(a);
    if (cfg.isAdmin(tgId)) return;
    const u = await User.findOne({ tgId });
    if (!u) return;
    u.blocked = !u.blocked;
    await u.save();
    return detail(ctx, tgId, b, Number(c) || 0);
  }
}

async function handleText(ctx) {
  const text = (ctx.message.text || '').trim();
  if (!text) return;
  if (isMenu(text)) return toMenu(ctx);

  if (ctx.session.state === 'admin:bal') {
    if (!/^-?\d[\d\s]*$/.test(text)) return reply(ctx, '❌ Faqat raqam kiriting. Misol: 20000 yoki -5000');
    const v = Number(text.replace(/\s/g, ''));
    if (!v || Math.abs(v) > 10000000) return reply(ctx, '❌ Summa noto\'g\'ri.');
    const tgId = ctx.session.data.tgId;
    const filter = v < 0 ? { tgId, balance: { $gte: -v } } : { tgId };
    const u = await User.findOneAndUpdate(filter, { $inc: { balance: v } }, { new: true });
    ctx.session.state = '';
    if (!u) return reply(ctx, '❌ Balans yetarli emas yoki foydalanuvchi topilmadi.');
    await send('worker', tgId, `💰 Balansingiz admin tomonidan ${v > 0 ? '+' : ''}${money(v)} so'm o'zgartirildi.\n\nJoriy balans: <b>${money(u.balance)} so'm</b>`);
    return reply(ctx, `✅ ${esc(u.name)} balansi: <b>${money(u.balance)} so'm</b>`);
  }

  // qidirish
  const q = text.replace(/^@/, '');
  const rx = new RegExp(escRegex(q), 'i');
  const conds = [{ name: rx }, { tgName: rx }, { username: rx }];
  const digits = text.replace(/\D/g, '');
  if (digits.length >= 5) conds.push({ phone: new RegExp(escRegex(digits.slice(-9))) });
  if (/^\d{6,}$/.test(text)) conds.push({ tgId: Number(text) });
  const users = await User.find({ $or: conds }).limit(10);
  if (!users.length) return reply(ctx, `❌ "${esc(text)}" bo'yicha hech kim topilmadi. Boshqasini yozing:`);
  const rows = users.map((u) => [
    cbtn(cut(`${u.workerReg ? '👷' : ''}${u.clientReg ? '👤' : ''} ${u.name || u.tgName} • ${u.phone || '-'}`), `ad:u:${u.tgId}:s:0`),
  ]);
  return reply(ctx, `🔍 ${users.length} ta natija:`, inline(rows));
}

module.exports = { panel, onCallback, handleText };