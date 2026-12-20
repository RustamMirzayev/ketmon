const cfg = require('../config');
const { esc, money } = require('../utils/text');
const Payment = require('../models/Payment');
const User = require('../models/User');
const Job = require('../models/Job');
const { tg, send, safe, HTML } = require('./tgapi');
const J = require('./jobService');

const TYPE_LABEL = { topup: "Balansni to'ldirish", apply: 'Ishga yozilish xizmat haqi', bonus: "Ishchini rag'batlantirish" };

async function caption(p) {
  const payer = await User.findOne({ tgId: p.payerTgId });
  let text = `💳 <b>Yangi to'lov</b>\n\n📌 Turi: ${TYPE_LABEL[p.type]}\n💰 Summa: <b>${money(p.amount)} so'm</b>`;
  if (p.type === 'apply') text += `\n📋 Ish: #${p.jobNumber}`;
  text += `\n\n👤 To'lovchi: <a href="tg://user?id=${p.payerTgId}">${esc(payer?.name || p.payerTgId)}</a>\n📞 ${esc(payer?.phone)}`;
  if (p.type === 'bonus') {
    const t = await User.findOne({ tgId: p.targetTgId });
    text += `\n\n🎁 Rag'bat oluvchi ishchi: <b>${esc(t?.name)}</b>\n📞 ${esc(t?.phone)}`;
  }
  return text;
}

async function createPayment({ role, type, payerTgId, amount, targetTgId, jobNumber, fileId }) {
  const p = await Payment.create({ botRole: role, type, payerTgId, amount, targetTgId, jobNumber, fileId });
  const cap = await caption(p);
  const markup = {
    reply_markup: {
      inline_keyboard: [
        [
          { text: '✅ Tasdiqlash', callback_data: `pay:ok:${p._id}` },
          { text: '❌ Rad etish', callback_data: `pay:no:${p._id}` },
        ],
      ],
    },
  };
  for (const id of cfg.adminIds) {
    const m = await safe(() => tg(role).sendPhoto(id, fileId, { caption: cap, ...HTML, ...markup }), 'sendPhoto admin');
    if (m) p.adminMessages.push({ chatId: id, messageId: m.message_id });
  }
  await p.save();
  return p;
}

async function decide(paymentId, approve, adminName) {
  const p = await Payment.findOneAndUpdate(
    { _id: paymentId, status: 'pending' },
    { status: approve ? 'approved' : 'rejected', reviewedAt: new Date() },
    { new: true }
  );
  if (!p) return { ok: false, msg: "Bu to'lov allaqachon ko'rib chiqilgan." };

  const payerRole = p.botRole;
  if (!approve) {
    await send(payerRole, p.payerTgId, "❌ To'lovingiz tasdiqlanmadi.\n\nAgar xatolik bo'lsa, admin bilan bog'laning.");
  } else if (p.type === 'topup') {
    const u = await User.findOneAndUpdate({ tgId: p.payerTgId }, { $inc: { balance: p.amount } }, { new: true });
    await send('worker', p.payerTgId, `✅ Balansingiz <b>${money(p.amount)} so'm</b> ga to'ldirildi.\n\n💰 Joriy balans: <b>${money(u.balance)} so'm</b>`);
  } else if (p.type === 'bonus') {
    const t = await User.findOneAndUpdate({ tgId: p.targetTgId }, { $inc: { balance: p.amount } }, { new: true });
    const payer = await User.findOne({ tgId: p.payerTgId });
    await send('worker', p.targetTgId, `🎁 <b>Sizni mijoz rag'batlantirdi!</b>\n\n👤 ${esc(payer?.name)}\n💰 +${money(p.amount)} so'm balansingizga qo'shildi.\n\nJoriy balans: ${money(t.balance)} so'm`);
    await send('client', p.payerTgId, `✅ To'lovingiz tasdiqlandi. <b>${esc(t.name)}</b> rag'batlantirildi. Rahmat! 🙏`);
  } else if (p.type === 'apply') {
    const job = await Job.findOne({ number: p.jobNumber });
    const user = await User.findOne({ tgId: p.payerTgId });
    const r = job ? await J.enroll(job, user, { paidBy: 'check', fee: p.amount }) : { ok: false, reason: 'full' };
    if (!r.ok) {
      const u = await User.findOneAndUpdate({ tgId: p.payerTgId }, { $inc: { balance: p.amount } }, { new: true });
      const why = r.reason === 'dup' ? 'Siz bu ishga allaqachon yozilgansiz' : "Afsuski, bu ish to'lib qolgan yoki yopilgan";
      await send('worker', p.payerTgId, `ℹ️ ${why}.\n\n💰 To'lov balansingizga qo'shildi: <b>${money(p.amount)} so'm</b> (balans: ${money(u.balance)} so'm).`);
    }
  }

  const suffix = `\n\n${approve ? '✅ Tasdiqlandi' : '❌ Rad etildi'} — ${esc(adminName)}`;
  const cap = (await caption(p)) + suffix;
  for (const a of p.adminMessages) {
    await safe(
      () => tg(payerRole).editMessageCaption(a.chatId, a.messageId, undefined, cap, { ...HTML, reply_markup: { inline_keyboard: [] } }),
      'editAdminCaption'
    );
  }
  return { ok: true, payment: p };
}

module.exports = { createPayment, decide };
