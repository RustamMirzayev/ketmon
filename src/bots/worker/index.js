const { Telegraf } = require('telegraf');
const cfg = require('../../config');
const C = require('../common');
const { reply, safeEdit } = C;
const { esc, money, BTN, isBack, isMenu, isCancel, parseMoney, parsePhone } = require('../../utils/text');
const { kb, inline, cbtn, ubtn, contactBtn } = require('../../utils/kb');
const T = require('../../utils/time');
const User = require('../../models/User');
const Job = require('../../models/Job');
const Application = require('../../models/Application');
const R = require('../../services/render');
const J = require('../../services/jobService');
const payments = require('../../services/payments');
const { send } = require('../../services/tgapi');
const { M, menuKb, toMenu } = require('./menu');

const B = {
  BAL_TOPUP: "💳 Balansni to'ldirish",
  BAL_REF: '🔗 Taklif havolasi',
  P_NAME: '👤 Ism familiya',
  P_PHONE: '📞 Telefon raqam',
  P_AGE: '🎂 Yosh',
};

const cardBlock = (amount, intro) =>
  `${intro}\n\n💳 <code>${esc(cfg.cardNumber)}</code>\n${esc(cfg.cardHolder)}\n\n✅ To'lovni amalga oshirgach, to'lov checki (screenshot) rasmini yuboring.\n\n⚠️ Faqat rasm yuboring.`;

const refLink = (id) => `https://t.me/${cfg.usernames.worker}?start=ref_${id}`;

function createWorkerBot() {
  const bot = new Telegraf(cfg.workerToken, { handlerTimeout: 90000 });
  bot.catch(C.errorHandler('worker'));
  bot.use(C.privateOnly, C.sessionMw('worker'), C.userMw);

  /* ------------------------------------------------------- ro'yxatdan o'tish */
  const reg = C.createRegistration({
    role: 'worker',
    flag: 'workerReg',
    needAge: true,
    onDone: async (ctx) => {
      const { ref, pendingJob } = ctx.session.data || {};
      ctx.session.data = {};
      await reply(ctx, "🎉 <b>Ro'yxatdan muvaffaqiyatli o'tdingiz!</b>", menuKb);
      await processReferral(ctx, ref);
      if (pendingJob) await showJob(ctx, pendingJob);
    },
  });

  async function processReferral(ctx, refId) {
    if (!refId || refId === ctx.from.id || ctx.user.referredBy) return;
    const referrer = await User.findOne({ tgId: refId, workerReg: true });
    if (!referrer) return;
    ctx.user.referredBy = refId;
    await ctx.user.save();
    const upd = await User.findOneAndUpdate({ tgId: refId }, { $inc: { referralCount: 1 } }, { new: true });
    if (upd.referralCount % cfg.referralStep === 0) {
      await User.updateOne({ tgId: refId }, { $inc: { balance: cfg.referralReward, referralEarned: cfg.referralReward } });
      await send('worker', refId, `🎉 <b>Tabriklaymiz!</b>\n\nTaklifingiz orqali ${cfg.referralStep} ta yangi foydalanuvchi ro'yxatdan o'tdi.\n💰 Balansingizga <b>${money(cfg.referralReward)} so'm</b> qo'shildi!`);
    } else {
      await send('worker', refId, `👥 Taklifingiz orqali yangi foydalanuvchi ro'yxatdan o'tdi: <b>${esc(ctx.user.name)}</b>\n⏳ Keyingi mukofotgacha: ${upd.referralCount % cfg.referralStep}/${cfg.referralStep}`);
    }
  }

  /* ----------------------------------------------------------- ish ko'rsatish */
  async function showJob(ctx, number) {
    const job = await Job.findOne({ number });
    if (!job || job.status === 'pending' || job.status === 'rejected') return reply(ctx, '❌ Bunday ish topilmadi.');
    const already = await Application.exists({ jobNumber: number, workerTgId: ctx.from.id, status: 'confirmed' });
    let text = R.renderWorker(job, { withContact: !!already });
    let rows = [];
    if (already) text += '\n\n✅ <b>Siz bu ishga yozilgansiz.</b>';
    else if (job.status === 'open' && job.filled < job.workers && !job.finished) {
      if (cfg.signupFee > 0) text += `\n\n💳 Ishga yozilish xizmat haqi: <b>${money(cfg.signupFee)} so'm</b>`;
      rows = [[cbtn('✅ Ishga yozilish', `apply:${number}`)]];
    } else text += "\n\n🔴 Afsuski, bu ish yopilgan.";
    return reply(ctx, text, rows.length ? inline(rows) : {});
  }

  /* ------------------------------------------------------------ buyruqlar */
  bot.start(async (ctx) => {
    const p = ctx.startPayload || '';
    const pendingJob = p.startsWith('job_') ? Number(p.slice(4)) || null : null;
    const ref = p.startsWith('ref_') ? Number(p.slice(4)) || null : null;
    ctx.session = { state: '', data: {} };
    if (!ctx.user.workerReg) {
      ctx.session.data = { pendingJob, ref };
      await reply(ctx, '👋 <b>Assalomu alaykum!</b>\n\n<b>Ketmon UZ</b> — ish topish boti. Kanaldagi e\'lonlarga shu yerda yoziling.\n\nAvval ro\'yxatdan o\'tamiz.');
      return reg.begin(ctx);
    }
    if (pendingJob) {
      await reply(ctx, '🏠 Asosiy menyu', menuKb);
      return showJob(ctx, pendingJob);
    }
    return toMenu(ctx, `👋 Xush kelibsiz, <b>${esc(ctx.user.name)}</b>!`);
  });
  bot.command('menu', (ctx) => (ctx.user.workerReg ? toMenu(ctx) : reg.begin(ctx)));

  /* ---------------------------------------------------------------- menyu */
  async function showInfo(ctx) {
    ctx.session.state = 'prof:view';
    ctx.session.data = {};
    const u = ctx.user;
    return reply(
      ctx,
      `👤 <b>Mening ma'lumotlarim:</b>\n\n👤 Ism familiya: ${esc(u.name)}\n📞 Telefon: ${esc(u.phone)}\n🎂 Yosh: ${u.age || '-'}\n\nO'zgartirmoqchi bo'lgan ma'lumotingizni pastdagi tugmalardan tanlang:`,
      kb([[B.P_NAME, B.P_PHONE], [B.P_AGE], [BTN.BACK, BTN.MENU]])
    );
  }

  async function profileInput(ctx) {
    const sub = ctx.session.state.split(':')[1];
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (sub === 'view') {
      if (isBack(text)) return toMenu(ctx);
      const nav = kb([[BTN.BACK, BTN.MENU]]);
      if (text === B.P_NAME) {
        ctx.session.state = 'prof:name';
        return reply(ctx, '✍️ Yangi ism familiyangizni kiriting:', nav);
      }
      if (text === B.P_PHONE) {
        ctx.session.state = 'prof:phone';
        return reply(ctx, '📞 Yangi telefon raqamingizni kiriting:\n\nMisol: <code>+998901234567</code>', kb([[contactBtn('📱 Raqamimni yuborish')], [BTN.BACK, BTN.MENU]]));
      }
      if (text === B.P_AGE) {
        ctx.session.state = 'prof:age';
        return reply(ctx, '🎂 Yoshingizni kiriting:', nav);
      }
      return reply(ctx, '👇 Iltimos, pastdagi tugmalardan birini tanlang.');
    }
    if (isBack(text)) return showInfo(ctx);
    if (sub === 'name') {
      const n = C.parseName(text);
      if (!n) return reply(ctx, "❌ Iltimos, ism familiyangizni to'g'ri kiriting.");
      ctx.user.name = n;
    } else if (sub === 'phone') {
      const p = m.contact ? parsePhone(m.contact.phone_number) : parsePhone(text);
      if (!p) return reply(ctx, "❌ Telefon raqamni to'g'ri kiriting.");
      ctx.user.phone = p;
    } else if (sub === 'age') {
      const n = Number(text);
      if (!Number.isInteger(n) || n < 14 || n > 70) return reply(ctx, '❌ Yoshni raqamda kiriting (14 dan 70 gacha).');
      ctx.user.age = n;
    }
    await ctx.user.save();
    await reply(ctx, "✅ Ma'lumotingiz yangilandi.");
    return showInfo(ctx);
  }

  async function showBalance(ctx) {
    ctx.session.state = 'bal:view';
    ctx.session.data = {};
    await reply(
      ctx,
      `💰 <b>Sizning balansingiz: ${money(ctx.user.balance)} so'm</b>\n\nBalansingizni to'ldirib qo'ysangiz, ishga yozilganda check yuborish va tasdiq kutish shart emas — pul darhol balansdan yechiladi.`,
      kb([[B.BAL_TOPUP, B.BAL_REF], [BTN.MENU]])
    );
    return reply(ctx, "🔗 Do'stlaringizni taklif qilib, balansingizga bonus oling:", inline([[cbtn('🔗 Taklif havolasi', 'ref:show')]]));
  }

  async function showRef(ctx) {
    const u = await User.findOne({ tgId: ctx.from.id });
    const link = refLink(u.tgId);
    const step = cfg.referralStep;
    const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent("Ketmon UZ — ish topish boti. Ro'yxatdan o'ting va ishga yoziling!")}`;
    return reply(
      ctx,
      `🔗 <b>Sizning taklif havolangiz:</b>\n${link}\n\nHavolani tanishlaringizga yuboring. Shu havola orqali ro'yxatdan o'tgan har ${step} ta yangi foydalanuvchi uchun balansingizga ${money(cfg.referralReward)} so'm qo'shiladi.\n\n👥 Jami taklif qilganlaringiz: ${u.referralCount} ta\n⏳ Keyingi mukofotgacha: ${u.referralCount % step}/${step}\n💰 Jami topilgan: ${money(u.referralEarned)} so'm`,
      inline([[ubtn("📤 Do'stlarga yuborish", share)]])
    );
  }

  async function balanceInput(ctx) {
    const text = (ctx.message.text || '').trim();
    if (isBack(text)) return toMenu(ctx);
    if (text === B.BAL_TOPUP) {
      ctx.session.state = 'topup:amount';
      return reply(ctx, `💰 <b>Qancha miqdorda balans to'ldirmoqchisiz?</b>\n\nSummani so'mda yozing (masalan: 100 000).\nEng kami: ${money(cfg.minTopup)} so'm`, kb([[BTN.CANCEL]]));
    }
    if (text === B.BAL_REF) return showRef(ctx);
    return reply(ctx, '👇 Iltimos, pastdagi tugmalardan birini tanlang.');
  }

  async function topupInput(ctx) {
    const sub = ctx.session.state.split(':')[1];
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (text && isCancel(text)) return toMenu(ctx, '❌ Bekor qilindi.');
    if (sub === 'amount') {
      const v = parseMoney(text);
      if (!v || v < cfg.minTopup) return reply(ctx, `❌ Summa noto'g'ri. Eng kami: ${money(cfg.minTopup)} so'm.\n\nMisol: 100 000`);
      ctx.session.state = 'topup:check';
      ctx.session.data = { amount: v };
      return reply(ctx, cardBlock(v, `💳 Quyidagi kartaga <b>${money(v)} so'm</b> o'tkazing:`), kb([[BTN.CANCEL]]));
    }
    if (m.photo && m.photo.length) {
      await payments.createPayment({ role: 'worker', type: 'topup', payerTgId: ctx.from.id, amount: ctx.session.data.amount, fileId: m.photo[m.photo.length - 1].file_id });
      return toMenu(ctx, "✅ Chek qabul qilindi!\n\n⏳ Admin tekshirgach, balansingiz to'ldiriladi va sizga xabar beramiz.");
    }
    return reply(ctx, '⚠️ Faqat rasm yuboring.');
  }

  async function payInput(ctx) {
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (text && isCancel(text)) return toMenu(ctx, '❌ Bekor qilindi.');
    if (m.photo && m.photo.length) {
      const d = ctx.session.data;
      await payments.createPayment({ role: 'worker', type: 'apply', payerTgId: ctx.from.id, amount: d.amount, jobNumber: d.jobNumber, fileId: m.photo[m.photo.length - 1].file_id });
      return toMenu(ctx, `✅ Chek qabul qilindi!\n\n⏳ Admin tasdiqlagach, <b>#${d.jobNumber}</b> ishga avtomatik yozilasiz va sizga xabar beramiz.`);
    }
    return reply(ctx, '⚠️ Faqat rasm yuboring.');
  }

  /* --------------------------------------------------- ishni bekor qilish */
  async function activeApps(tgId) {
    const apps = await Application.find({ workerTgId: tgId, status: 'confirmed' });
    const jobs = await Job.find({ _id: { $in: apps.map((a) => a.jobId) }, startAt: { $gt: new Date(Date.now() - 12 * 3600000) } }).sort({ startAt: 1 });
    return jobs;
  }

  async function startCancel(ctx) {
    ctx.session.state = 'cancel:num';
    ctx.session.data = {};
    const jobs = await activeApps(ctx.from.id);
    const list = jobs.length ? `\n\n📋 Sizning ishlaringiz:\n${jobs.map((j) => `• <b>#${j.number}</b> — ${T.dateLabel(j.date)}, ${R.timeLabel(j)}`).join('\n')}` : '';
    return reply(ctx, `🔁 Ishni bekor qilish uchun ish raqamini kiriting:${list}`, kb([[BTN.CANCEL]]));
  }

  async function cancelInput(ctx) {
    const text = (ctx.message.text || '').trim();
    if (isCancel(text)) return toMenu(ctx, '❌ Bekor qilindi.');
    const mm = text.match(/^#?(\d{4,8})$/);
    if (!mm) return reply(ctx, '❗️ Ish raqamini kiriting. Misol: <code>10301</code>');
    const number = Number(mm[1]);
    const app = await Application.findOne({ jobNumber: number, workerTgId: ctx.from.id, status: 'confirmed' });
    if (!app) return reply(ctx, '❌ Siz bu ishga yozilmagansiz yoki raqam noto\'g\'ri. Qayta kiriting:');
    const job = await Job.findById(app.jobId);
    const hoursLeft = (job.startAt - Date.now()) / 3600000;
    const refundNote =
      app.fee > 0
        ? hoursLeft >= cfg.cancelRefundHours
          ? `\n\n💰 Xizmat haqi (${money(app.fee)} so'm) balansingizga qaytariladi.`
          : `\n\n⚠️ Ish boshlanishiga ${cfg.cancelRefundHours} soatdan kam qolgani uchun xizmat haqi qaytarilmaydi.`
        : '';
    ctx.session.state = '';
    ctx.session.data = {};
    await reply(ctx, '🔁 Bekor qilish', menuKb);
    return reply(
      ctx,
      `❓ <b>#${number}</b> ishni bekor qilmoqchimisiz?\n\n📅 ${T.dateLabelRel(job.date)} • ⏰ ${R.timeLabel(job)}\n📍 ${esc(job.address)}${refundNote}`,
      inline([[cbtn('✅ Ha, bekor qilaman', `cx:y:${number}`), cbtn("↩️ Yo'q", 'cx:n')]])
    );
  }

  /* ------------------------------------------------------------ kech qoldim */
  const MINS = [10, 15, 20, 30, 45, 60];
  const minRows = (n) => {
    const r = [];
    for (let i = 0; i < MINS.length; i += 3) r.push(MINS.slice(i, i + 3).map((m) => cbtn(`${m} daqiqa`, `late:${n}:${m}`)));
    return r;
  };

  async function startLate(ctx) {
    const now = Date.now();
    const apps = await Application.find({ workerTgId: ctx.from.id, status: 'confirmed' });
    const jobs = await Job.find({
      _id: { $in: apps.map((a) => a.jobId) },
      startAt: { $gte: new Date(now - 3600000), $lte: new Date(now + 3 * 3600000) },
    }).sort({ startAt: 1 });
    if (!jobs.length) return reply(ctx, "❗️ Sizda hozircha faol ish yo'q (yoki ishingiz boshlanganiga 1 soatdan ko'p vaqt o'tgan).");
    await reply(ctx, '⏰ Ishga kech qoldim', menuKb);
    if (jobs.length === 1) {
      return reply(ctx, `⏰ <b>#${jobs[0].number}</b> ishga necha daqiqaga kechikasiz?`, inline(minRows(jobs[0].number)));
    }
    return reply(ctx, '⏰ Qaysi ishga kechikasiz?', inline(jobs.map((j) => [cbtn(`#${j.number} • ${R.timeLabel(j)}`, `late:p:${j.number}`)])));
  }

  async function lateCallback(ctx, b, c) {
    if (b === 'p') {
      await ctx.answerCbQuery();
      return safeEdit(ctx, `⏰ <b>#${c}</b> ishga necha daqiqaga kechikasiz?`, inline(minRows(Number(c))));
    }
    const number = Number(b);
    const mins = Number(c);
    const app = await Application.findOne({ jobNumber: number, workerTgId: ctx.from.id, status: 'confirmed' });
    if (!app) return ctx.answerCbQuery('Ish topilmadi', { show_alert: true });
    if (app.lateNotifiedAt && Date.now() - app.lateNotifiedAt.getTime() < 10 * 60000) {
      return ctx.answerCbQuery('Mijozga allaqachon xabar yuborilgan', { show_alert: true });
    }
    const job = await Job.findById(app.jobId);
    await Application.updateOne({ _id: app._id }, { lateNotifiedAt: new Date() });
    await ctx.answerCbQuery();
    await send('client', job.clientTgId, `⏰ <b>Ishchi kechikmoqda</b> (#${number})\n\n👷 ${esc(ctx.user.name)}\n📞 ${esc(ctx.user.phone)}\n\n🕒 Taxminan <b>${mins} daqiqaga</b> kechikadi.`);
    return safeEdit(ctx, `✅ Mijozga xabar yuborildi: taxminan ${mins} daqiqaga kechikasiz.`);
  }

  /* ---------------------------------------------------------- ishga yozilish */
  async function onApply(ctx, number) {
    const user = ctx.user;
    if (!user.workerReg) return ctx.answerCbQuery("Avval /start bosib ro'yxatdan o'ting", { show_alert: true });
    const job = await Job.findOne({ number });
    if (!job || job.status !== 'open' || job.filled >= job.workers || job.finished) {
      return ctx.answerCbQuery('🔴 Bu ish yopilgan yoki joylar to\'lgan', { show_alert: true });
    }
    if (job.clientTgId === user.tgId) return ctx.answerCbQuery("O'z e'loningizga yozila olmaysiz", { show_alert: true });
    if (await Application.exists({ jobNumber: number, workerTgId: user.tgId, status: 'confirmed' })) {
      return ctx.answerCbQuery('Siz bu ishga allaqachon yozilgansiz ✅', { show_alert: true });
    }
    const fee = cfg.signupFee;
    if (fee <= 0 || user.balance >= fee) {
      await ctx.answerCbQuery('⏳');
      const r = await J.enroll(job, user, { paidBy: fee > 0 ? 'balance' : 'free', fee: Math.max(0, fee) });
      if (!r.ok) {
        const msg = { full: "🔴 Afsuski, joylar to'lib qoldi.", dup: 'Siz allaqachon yozilgansiz ✅', balance: 'Balans yetarli emas' }[r.reason] || 'Xatolik, qayta urinib ko\'ring';
        return reply(ctx, msg);
      }
      try {
        await ctx.editMessageReplyMarkup({ inline_keyboard: [] });
      } catch (_) {}
      return;
    }
    await ctx.answerCbQuery();
    ctx.session.state = 'pay:check';
    ctx.session.data = { jobNumber: number, amount: fee };
    return reply(
      ctx,
      cardBlock(fee, `💳 Ishga yozilish xizmat haqi: <b>${money(fee)} so'm</b>\nQuyidagi kartaga o'tkazing:`) +
        `\n\n💡 Balansingizni to'ldirsangiz (hozirgi balans: ${money(user.balance)} so'm), keyingi safar chek yuborish shart bo'lmaydi.`,
      kb([[BTN.CANCEL]])
    );
  }

  async function onCancelConfirm(ctx, yes, number) {
    if (yes !== 'y') {
      await ctx.answerCbQuery();
      return safeEdit(ctx, "↩️ Bekor qilish to'xtatildi.");
    }
    const app = await Application.findOne({ jobNumber: Number(number), workerTgId: ctx.from.id, status: 'confirmed' });
    if (!app) return ctx.answerCbQuery('Ish topilmadi yoki allaqachon bekor qilingan', { show_alert: true });
    await ctx.answerCbQuery('⏳');
    const r = await J.cancelApplication(app);
    if (!r.ok) return;
    const u = await User.findOne({ tgId: ctx.from.id });
    return safeEdit(ctx, `✅ <b>#${number}</b> ish bekor qilindi.${r.refunded ? `\n\n💰 ${money(r.fee)} so'm balansingizga qaytarildi. Balans: ${money(u.balance)} so'm` : ''}`);
  }

  /* ------------------------------------------------------------- xabarlar */
  const ACTIONS = {
    [M.INFO]: showInfo,
    [M.BALANCE]: showBalance,
    [M.CANCEL]: startCancel,
    [M.LATE]: startLate,
  };

  bot.on('message', async (ctx) => {
    if (!ctx.user.workerReg) {
      if (ctx.session.state.startsWith('reg:')) return reg.handle(ctx);
      return reg.begin(ctx);
    }
    const text = (ctx.message.text || '').trim();
    if (text) {
      if (isMenu(text)) return toMenu(ctx);
      if (ACTIONS[text]) return ACTIONS[text](ctx);
    }
    const ns = ctx.session.state.split(':')[0];
    switch (ns) {
      case 'prof':
        return profileInput(ctx);
      case 'bal':
        return balanceInput(ctx);
      case 'topup':
        return topupInput(ctx);
      case 'pay':
        return payInput(ctx);
      case 'cancel':
        return cancelInput(ctx);
      case 'reg':
        return reg.handle(ctx);
    }
    if (text && (isBack(text) || isCancel(text))) return toMenu(ctx);
    return reply(ctx, '👇 Iltimos, menyudan tanlang.', menuKb);
  });

  /* ------------------------------------------------------------ callbacklar */
  bot.on('callback_query', async (ctx) => {
    const [a, b, c] = (ctx.callbackQuery.data || '').split(':');

    if (a === 'pay') {
      if (!cfg.isAdmin(ctx.from.id)) return ctx.answerCbQuery('Bu amal faqat adminlar uchun', { show_alert: true });
      await ctx.answerCbQuery('⏳');
      const r = await payments.decide(c, b === 'ok', ctx.from.first_name || 'Admin');
      if (!r.ok) return reply(ctx, `⚠️ ${r.msg}`);
      return;
    }
    if (!ctx.user.workerReg) return ctx.answerCbQuery("Avval /start bosib ro'yxatdan o'ting", { show_alert: true });

    switch (a) {
      case 'apply':
        return onApply(ctx, Number(b));
      case 'cx':
        return onCancelConfirm(ctx, b, c);
      case 'late':
        return lateCallback(ctx, b, c);
      case 'ref':
        await ctx.answerCbQuery();
        return showRef(ctx);
      default:
        return ctx.answerCbQuery();
    }
  });

  return bot;
}

module.exports = { createWorkerBot };
