const cfg = require('../config');
const T = require('../utils/time');
const { esc, money } = require('../utils/text');
const Job = require('../models/Job');
const Counter = require('../models/Counter');
const Application = require('../models/Application');
const User = require('../models/User');
const R = require('./render');
const { tg, send, safe, HTML } = require('./tgapi');

const NOTIFY_KEYS = ['date', 'start', 'end', 'address', 'wage', 'food', 'location', 'phone', 'extra', 'buses'];

/* ---------------------------------------------------------- yaratish */

async function nextNumber() {
  const c = await Counter.findOneAndUpdate({ _id: 'job' }, { $inc: { seq: 1 } }, { new: true, upsert: true });
  return cfg.jobStartSeq + c.seq;
}

function computeStartAt(j) {
  if (j.startsNow && !j.startTime) return j.createdAt || new Date();
  return T.toDate(j.date, j.startTime || '00:00');
}

async function createJob(fields) {
  const number = await nextNumber();
  const job = new Job({ number, ...fields });
  job.startAt = computeStartAt(job);
  await job.save();
  return job;
}

/* ------------------------------------------------------------ kanal */

function channelMarkup(j) {
  const open = j.status === 'open' && j.filled < j.workers && !j.finished && cfg.usernames.worker;
  if (open) {
    return {
      reply_markup: {
        inline_keyboard: [[{ text: '✅ Ishga yozilish', url: `https://t.me/${cfg.usernames.worker}?start=job_${j.number}` }]],
      },
    };
  }
  return { reply_markup: { inline_keyboard: [] } };
}

async function publish(j) {
  if (!cfg.channelId) throw new Error('CHANNEL_ID sozlanmagan');
  const m = await tg('client').sendMessage(cfg.channelId, R.renderChannel(j), { ...HTML, ...channelMarkup(j) });
  j.channelMessageId = m.message_id;
  j.lastPostedAt = new Date();
  await j.save();
  return m;
}

async function refreshChannel(j) {
  if (!j.channelMessageId || j.status === 'pending' || j.status === 'rejected') return;
  await safe(
    () => tg('client').editMessageText(cfg.channelId, j.channelMessageId, undefined, R.renderChannel(j), { ...HTML, ...channelMarkup(j) }),
    'refreshChannel'
  );
}

async function repost(j) {
  if (j.channelMessageId) {
    await safe(() => tg('client').deleteMessage(cfg.channelId, j.channelMessageId), 'deleteOld');
  }
  return publish(j);
}

/** Holatni qayta hisoblaydi (to'lgan / qo'lda yopilgan / muddati o'tgan) va kanal postini yangilaydi */
async function syncJob(jobId) {
  const j = await Job.findById(jobId);
  if (!j) return null;
  if (j.status === 'pending' || j.status === 'rejected') return j;
  const want = j.manualClosed || j.finished || j.filled >= j.workers ? 'closed' : 'open';
  if (want !== j.status) {
    j.status = want;
    await j.save();
  }
  await refreshChannel(j);
  return j;
}

/* ------------------------------------------------------------ admin */

async function adminCardText(j) {
  const u = await User.findOne({ tgId: j.clientTgId });
  const who = u
    ? `👤 Mijoz: <a href="tg://user?id=${u.tgId}">${esc(u.name || u.tgName)}</a>\n📞 ${esc(u.phone)}${u.username ? `\n🔗 @${esc(u.username)}` : ''}`
    : `👤 Mijoz ID: ${j.clientTgId}`;
  const title = j.type === 'express' ? '⚡️ Yangi tezkor buyurtma' : "🆕 Yangi e'lon";
  return `<b>${title}</b> #${j.number}\n\n${who}\n\n${R.renderFull(j)}`;
}

const adminButtons = (j) => ({
  reply_markup: {
    inline_keyboard: [
      [
        { text: '✅ Tasdiqlash', callback_data: `adm:ok:${j.number}` },
        { text: '❌ Rad etish', callback_data: `adm:no:${j.number}` },
      ],
    ],
  },
});

async function notifyAdmins(j, { ids = cfg.adminIds, prefix = '' } = {}) {
  const text = prefix + (await adminCardText(j));
  for (const id of ids) {
    const m = await send('client', id, text, adminButtons(j));
    if (m) j.adminMessages.push({ chatId: id, messageId: m.message_id });
  }
  await j.save();
}

async function updateAdminCards(j, suffix = '', { buttons = false } = {}) {
  const text = (await adminCardText(j)) + suffix;
  const extra = buttons ? adminButtons(j) : { reply_markup: { inline_keyboard: [] } };
  for (const a of j.adminMessages) {
    await safe(() => tg('client').editMessageText(a.chatId, a.messageId, undefined, text, { ...HTML, ...extra }), 'updateAdminCard');
  }
}

/** Admin tasdiqlash / rad etish */
async function decideJob(number, approve, adminName) {
  const j = await Job.findOneAndUpdate(
    { number, status: 'pending' },
    { status: approve ? 'open' : 'rejected' },
    { new: true }
  );
  if (!j) return { ok: false, msg: "Bu e'lon allaqachon ko'rib chiqilgan." };

  if (approve) {
    try {
      await publish(j);
    } catch (e) {
      await Job.updateOne({ _id: j._id }, { status: 'pending' });
      return { ok: false, msg: `Kanalga chiqarib bo'lmadi: ${e.description || e.message}\n(Mijoz botini kanalga admin qiling va CHANNEL_ID ni tekshiring)` };
    }
    await send('client', j.clientTgId, `✅ <b>#${j.number}</b> e'loningiz tasdiqlandi va kanalga chiqarildi!`);
  } else {
    await send('client', j.clientTgId, `❌ <b>#${j.number}</b> e'loningiz rad etildi.\n\nSavollar bo'lsa admin bilan bog'laning.`);
  }
  await updateAdminCards(j, `\n\n${approve ? '✅ Tasdiqlandi' : '❌ Rad etildi'} — ${esc(adminName)}`);
  return { ok: true, job: j };
}

/* --------------------------------------------------------- tahrirlash */

async function notifyWorkersChanged(j) {
  const apps = await Application.find({ jobId: j._id, status: 'confirmed' });
  for (const a of apps) {
    await send('worker', a.workerTgId, `⚠️ <b>#${j.number} ish ma'lumotlari o'zgartirildi:</b>\n\n${R.renderWorker(j, { withContact: true })}`);
  }
}

async function afterEdit(j, keys = []) {
  if (j.status === 'pending') {
    await updateAdminCards(j, "\n\n✏️ <i>Mijoz e'lonni tahrirladi</i>", { buttons: true });
    return j;
  }
  const fresh = await syncJob(j._id);
  if (keys.some((k) => NOTIFY_KEYS.includes(k))) await notifyWorkersChanged(fresh);
  return fresh;
}

/* -------------------------------------------------- ishga yozilish */

async function sendEnrollConfirm(job, user, { paidBy, fee }) {
  const u = await User.findOne({ tgId: user.tgId });
  let pay = '';
  if (fee > 0) {
    pay =
      paidBy === 'balance'
        ? `\n\n💰 Balansdan ${money(fee)} so'm yechildi. Qolgan balans: ${money(u.balance)} so'm`
        : `\n\n✅ To'lov tasdiqlandi (${money(fee)} so'm)`;
  }
  await send(
    'worker',
    user.tgId,
    `✅ <b>Siz #${job.number} ishga yozildingiz!</b>\n\n${R.renderWorker(job, { withContact: true })}${pay}\n\n⏰ Ishga o'z vaqtida keling. Kechiksangiz — «Ishga kech qoldim» tugmasidan foydalaning.`
  );
  if (R.hasLoc(job)) await safe(() => tg('worker').sendLocation(user.tgId, job.lat, job.lng), 'sendLocation');
}

/**
 * Ishchini ishga yozadi (atomik: ortiqcha yozilib ketmaydi).
 * paidBy: 'balance' | 'check' | 'free'
 */
async function enroll(j, user, { paidBy, fee }) {
  const claimed = await Job.findOneAndUpdate(
    { _id: j._id, status: 'open', finished: { $ne: true }, $expr: { $lt: ['$filled', '$workers'] } },
    { $inc: { filled: 1 } },
    { new: true }
  );
  if (!claimed) return { ok: false, reason: 'full' };

  if (paidBy === 'balance' && fee > 0) {
    const u = await User.findOneAndUpdate({ tgId: user.tgId, balance: { $gte: fee } }, { $inc: { balance: -fee } }, { new: true });
    if (!u) {
      await Job.updateOne({ _id: j._id }, { $inc: { filled: -1 } });
      return { ok: false, reason: 'balance' };
    }
  }

  try {
    await Application.create({ jobId: j._id, jobNumber: j.number, workerTgId: user.tgId, paidBy, fee });
  } catch (e) {
    await Job.updateOne({ _id: j._id }, { $inc: { filled: -1 } });
    if (paidBy === 'balance' && fee > 0) await User.updateOne({ tgId: user.tgId }, { $inc: { balance: fee } });
    return { ok: false, reason: e.code === 11000 ? 'dup' : 'error' };
  }

  const fresh = await syncJob(j._id);
  await sendEnrollConfirm(fresh, user, { paidBy, fee });
  await send(
    'client',
    fresh.clientTgId,
    `👤 <b>Yangi ishchi yozildi!</b> (#${fresh.number})\n\n👷 ${esc(user.name)}\n📞 ${esc(user.phone)}\n🎂 Yosh: ${user.age || '-'}\n\n🫂 ${fresh.filled} / ${fresh.workers}` +
      (fresh.filled >= fresh.workers ? "\n\n✅ Barcha o'rinlar to'ldi — e'lon yopildi." : '')
  );
  return { ok: true, job: fresh };
}

async function cancelApplication(app) {
  const a = await Application.findOneAndUpdate(
    { _id: app._id, status: 'confirmed' },
    { status: 'cancelled', cancelledAt: new Date() },
    { new: true }
  );
  if (!a) return { ok: false };
  const j0 = await Job.findById(a.jobId);
  await Job.updateOne({ _id: a.jobId }, { $inc: { filled: -1 } });

  let refunded = false;
  const hoursLeft = (j0.startAt - Date.now()) / 3600000;
  if (a.fee > 0 && hoursLeft >= cfg.cancelRefundHours) {
    await User.updateOne({ tgId: a.workerTgId }, { $inc: { balance: a.fee } });
    await Application.updateOne({ _id: a._id }, { refunded: true });
    refunded = true;
  }
  const j = await syncJob(a.jobId);
  const w = await User.findOne({ tgId: a.workerTgId });
  await send(
    'client',
    j.clientTgId,
    `⚠️ <b>Ishchi bekor qildi</b> (#${j.number})\n\n👷 ${esc(w?.name)}\n📞 ${esc(w?.phone)}\n\n🫂 ${j.filled} / ${j.workers} • Qolgan: ${R.remaining(j)}\n\n${j.status === 'open' ? "E'lon yana ochiq — yangi ishchilar yozilishi mumkin." : ''}`
  );
  return { ok: true, refunded, job: j, fee: a.fee };
}

module.exports = {
  createJob,
  computeStartAt,
  publish,
  refreshChannel,
  repost,
  syncJob,
  notifyAdmins,
  updateAdminCards,
  decideJob,
  afterEdit,
  enroll,
  cancelApplication,
  channelMarkup,
};
