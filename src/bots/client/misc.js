const cfg = require('../../config');
const { esc, money, BTN, isBack, escRegex, parsePhone } = require('../../utils/text');
const { kb, inline, cbtn, contactBtn } = require('../../utils/kb');
const { reply } = require('../common');
const { parseName } = require('../common');
const User = require('../../models/User');
const Job = require('../../models/Job');
const Payment = require('../../models/Payment');
const payments = require('../../services/payments');
const { toMenu } = require('./menu');

/* ================================================= Profilni tahrirlash */

const P_NAME = "✏️ Ismni o'zgartirish";
const P_PHONE = "📞 Raqamni o'zgartirish";

const profile = {
  async start(ctx) {
    ctx.session.state = 'prof:view';
    ctx.session.data = {};
    const u = ctx.user;
    return reply(
      ctx,
      `👤 <b>Nimani o'zgartirmoqchisiz?</b>\n\n👤 Ism: ${esc(u.name)}\n📞 Telefon: ${esc(u.phone)}`,
      kb([[P_NAME, P_PHONE], [BTN.MENU]])
    );
  },
  async handle(ctx) {
    const sub = ctx.session.state.split(':')[1];
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (sub === 'view') {
      if (isBack(text)) return toMenu(ctx);
      if (text === P_NAME) {
        ctx.session.state = 'prof:name';
        return reply(ctx, '✍️ Yangi ism familiyangizni kiriting:', kb([[BTN.BACK, BTN.MENU]]));
      }
      if (text === P_PHONE) {
        ctx.session.state = 'prof:phone';
        return reply(ctx, '📞 Yangi telefon raqamingizni kiriting:\n\nMisol: <code>+998901234567</code>', kb([[contactBtn('📱 Raqamimni yuborish')], [BTN.BACK, BTN.MENU]]));
      }
      return reply(ctx, '👇 Iltimos, pastdagi tugmalardan birini tanlang.');
    }
    if (isBack(text)) return profile.start(ctx);
    if (sub === 'name') {
      const n = parseName(text);
      if (!n) return reply(ctx, "❌ Iltimos, ism familiyangizni to'g'ri kiriting.");
      ctx.user.name = n;
    } else if (sub === 'phone') {
      const p = m.contact ? parsePhone(m.contact.phone_number) : parsePhone(text);
      if (!p) return reply(ctx, "❌ Telefon raqamni to'g'ri kiriting.");
      ctx.user.phone = p;
    }
    await ctx.user.save();
    await reply(ctx, "✅ Ma'lumotingiz yangilandi.");
    return profile.start(ctx);
  },
};

/* ============================================ Ishchini rag'batlantirish */

const cardText = (amount, workerName) =>
  `💳 Quyidagi Ketmon UZ jamoasi kartasiga <b>${money(amount)} so'm</b> o'tkazing:\n\n💳 <code>${esc(cfg.cardNumber)}</code>\n${esc(cfg.cardHolder)}\n\n` +
  (workerName ? `🎁 Rag'batlantiriladigan ishchi: <b>${esc(workerName)}</b>\n\n` : '') +
  "✅ To'lovni amalga oshirgach, to'lov checki (screenshot) rasmini yuboring.\n\n⚠️ Faqat rasm yuboring.";

const bonus = {
  async start(ctx) {
    ctx.session.state = 'bonus:search';
    ctx.session.data = {};
    return reply(ctx, "🎁 Rag'batlantirmoqchi bo'lgan ishchining ismini kiriting:", kb([[BTN.MENU]]));
  },
  async handle(ctx) {
    const sub = ctx.session.state.split(':')[1];
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (text && isBack(text)) return bonus.start(ctx);

    if (sub === 'search') {
      if (!text) return reply(ctx, '✍️ Ishchining ismini yozing.');
      const conds = [{ name: new RegExp(escRegex(text), 'i') }];
      const digits = text.replace(/\D/g, '');
      if (digits.length >= 5) conds.push({ phone: new RegExp(escRegex(digits.slice(-9))) });
      const users = await User.find({ workerReg: true, tgId: { $ne: ctx.from.id }, $or: conds }).limit(10);
      if (!users.length) return reply(ctx, `❌ "${esc(text)}" bo'yicha ishchi topilmadi.\n\nBoshqa ism kiriting:`);
      const rows = users.map((u) => [cbtn(`${u.name} • ${u.phone}`, `bonus:p:${u.tgId}`)]);
      return reply(ctx, `🔍 "${esc(text)}" bo'yicha ${users.length} ta ishchi topildi. Birini tanlang:`, inline(rows));
    }

    if (sub === 'check') {
      if (m.photo && m.photo.length) {
        const d = ctx.session.data;
        const fileId = m.photo[m.photo.length - 1].file_id;
        await payments.createPayment({ role: 'client', type: 'bonus', payerTgId: ctx.from.id, amount: d.amount, targetTgId: d.target, fileId });
        await toMenu(ctx, "✅ Chek qabul qilindi!\n\n⏳ Admin tekshirgach, ishchi rag'batlantiriladi va sizga xabar beramiz.");
        return;
      }
      return reply(ctx, '⚠️ Faqat rasm yuboring.');
    }
  },
  async onPick(ctx, tgId) {
    const w = await User.findOne({ tgId, workerReg: true });
    if (!w) return ctx.answerCbQuery('Ishchi topilmadi', { show_alert: true });
    await ctx.answerCbQuery();
    ctx.session.state = 'bonus:check';
    ctx.session.data = { target: w.tgId, amount: cfg.incentiveAmount };
    return reply(ctx, cardText(cfg.incentiveAmount, w.name), kb([[BTN.BACK, BTN.MENU]]));
  },
};

/* ============================================================= Admin */

async function stats(ctx) {
  const [clients, workers, pending, open, closed, pays] = await Promise.all([
    User.countDocuments({ clientReg: true }),
    User.countDocuments({ workerReg: true }),
    Job.countDocuments({ status: 'pending' }),
    Job.countDocuments({ status: 'open' }),
    Job.countDocuments({ status: 'closed' }),
    Payment.countDocuments({ status: 'pending' }),
  ]);
  return reply(
    ctx,
    `📊 <b>Statistika</b>\n\n👤 Mijozlar: ${clients}\n👷 Ishchilar: ${workers}\n\n🟡 Tasdiq kutayotgan e'lonlar: ${pending}\n🟢 Ochiq: ${open}\n🔴 Yopilgan: ${closed}\n💳 Ko'rilmagan to'lovlar: ${pays}`
  );
}

module.exports = { profile, bonus, stats };
