const { Telegraf } = require('telegraf');
const cfg = require('../../config');
const C = require('../common');
const { reply } = C;
const { isMenu, isBack, esc } = require('../../utils/text');
const T = require('../../utils/time');
const Job = require('../../models/Job');
const J = require('../../services/jobService');
const payments = require('../../services/payments');
const { M, menuKb, toMenu } = require('./menu');
const flows = require('./flows');
const edit = require('./edit');
const lists = require('./lists');
const { profile, bonus, stats } = require('./misc');
const admin = require('./admin');

function createClientBot() {
  const bot = new Telegraf(cfg.clientToken, { handlerTimeout: 90000 });
  bot.catch(C.errorHandler('client'));
  bot.use(C.privateOnly, C.sessionMw('client'), C.userMw);

  const reg = C.createRegistration({
    role: 'client',
    flag: 'clientReg',
    needAge: false,
    onDone: async (ctx) => {
      ctx.session.data = {};
      await reply(ctx, "🎉 <b>Ro'yxatdan muvaffaqiyatli o'tdingiz!</b>\n\nEndi e'lon joylashingiz mumkin 👇", menuKb);
    },
  });

  const ACTIONS = {
    [M.ADD]: (ctx) => flows.addFlow.start(ctx),
    [M.EXPRESS]: (ctx) => flows.expFlow.start(ctx),
    [M.EDIT]: edit.start,
    [M.APPLICANTS]: (ctx) => lists.showMy(ctx, 0, false),
    [M.REPOST]: (ctx) => lists.showRepost(ctx, false),
    [M.PROFILE]: profile.start,
    [M.BONUS]: bonus.start,
  };

  /* ------------------------------------------------------------ buyruqlar */
  bot.start(async (ctx) => {
    ctx.session = { state: '', data: {} };
    if (!ctx.user.clientReg) {
      await reply(ctx, '👋 <b>Assalomu alaykum!</b>\n\n<b>Ketmon UZ</b> — ish beruvchilar va ishchilarni bog\'lovchi xizmat.\nIshchi kerak bo\'lsa, bir necha daqiqada e\'lon joylang!\n\nAvval ro\'yxatdan o\'tamiz.');
      return reg.begin(ctx);
    }
    return toMenu(ctx, `👋 Xush kelibsiz, <b>${esc(ctx.user.name)}</b>!`);
  });
  bot.command('menu', (ctx) => (ctx.user.clientReg ? toMenu(ctx) : reg.begin(ctx)));
  bot.command('stats', (ctx) => (cfg.isAdmin(ctx.from.id) ? stats(ctx) : null));
  bot.command('admin', (ctx) => (cfg.isAdmin(ctx.from.id) ? admin.panel(ctx) : null));

  /* ---------------------------------------------------------- xabarlar */
  bot.on('message', async (ctx) => {
    if (cfg.isAdmin(ctx.from.id) && ctx.session.state.startsWith('admin:')) return admin.handleText(ctx);
    if (!ctx.user.clientReg) {
      if (ctx.session.state.startsWith('reg:')) return reg.handle(ctx);
      return reg.begin(ctx);
    }
    const m = ctx.message;
    const text = (m.text || '').trim();

    if (text) {
      if (isMenu(text)) return toMenu(ctx);
      if (ACTIONS[text]) return ACTIONS[text](ctx);
    }

    const ns = ctx.session.state.split(':')[0];
    switch (ns) {
      case 'add':
        return flows.addFlow.handle(ctx);
      case 'exp':
        return flows.expFlow.handle(ctx);
      case 'edit':
        return edit.handle(ctx);
      case 'prof':
        return profile.handle(ctx);
      case 'bonus':
        return bonus.handle(ctx);
      case 'reg':
        return reg.handle(ctx);
    }
    if (text && isBack(text)) return toMenu(ctx);
    return reply(ctx, '👇 Iltimos, menyudan tanlang.', menuKb);
  });

  /* ---------------------------------------------------------- callbacklar */
  bot.on('callback_query', async (ctx) => {
    const data = ctx.callbackQuery.data || '';
    const parts = data.split(':');
    const [a, b, c] = parts;
    if (a === 'ad') {
      if (!cfg.isAdmin(ctx.from.id)) return ctx.answerCbQuery('Bu amal faqat adminlar uchun', { show_alert: true });
      return admin.onCallback(ctx, parts);
    }

    // ---- admin amallari
    if (a === 'adm' || a === 'pay') {
      if (!cfg.isAdmin(ctx.from.id)) return ctx.answerCbQuery("Bu amal faqat adminlar uchun", { show_alert: true });
      const approve = b === 'ok';
      const adminName = ctx.from.first_name || 'Admin';
      await ctx.answerCbQuery('⏳');
      const r = a === 'adm' ? await J.decideJob(Number(c), approve, adminName) : await payments.decide(c, approve, adminName);
      if (!r.ok) return reply(ctx, `⚠️ ${r.msg}`);
      return;
    }

    if (!ctx.user.clientReg) return ctx.answerCbQuery("Avval /start bosib ro'yxatdan o'ting", { show_alert: true });

    switch (a) {
      case 'menu':
        await ctx.answerCbQuery();
        return toMenu(ctx);
      case 'd': {
        if (b !== T.dateStr(0) && b !== T.dateStr(1)) return ctx.answerCbQuery('Sana eskirgan, qaytadan tanlang', { show_alert: true });
        if (ctx.session.state === 'add:date') {
          await ctx.answerCbQuery();
          return flows.onAddDate(ctx, b);
        }
        if (ctx.session.state === 'edit:field') return edit.onDate(ctx, b);
        return ctx.answerCbQuery('Bu tugma eskirgan', { show_alert: true });
      }
      case 'add':
        return flows.onAddCallback(ctx, b);
      case 'late_admin':
        return lateAdmin(ctx, Number(b));
      case 'my':
      case 're':
        return lists.onCallback(ctx, parts);
      case 'bonus':
        return bonus.onPick(ctx, Number(c));
      default:
        return ctx.answerCbQuery();
    }
  });

  async function lateAdmin(ctx, number) {
    const job = await Job.findOne({ number, clientTgId: ctx.from.id });
    if (!job) return ctx.answerCbQuery("E'lon topilmadi", { show_alert: true });
    if (job.status !== 'pending') return ctx.answerCbQuery("Bu e'lon allaqachon ko'rib chiqilgan ✅", { show_alert: true });
    if (job.lastAdminPing && Date.now() - job.lastAdminPing.getTime() < 10 * 60000) {
      return ctx.answerCbQuery("Bosh adminga allaqachon xabar yuborilgan. Iltimos, biroz kuting.", { show_alert: true });
    }
    job.lastAdminPing = new Date();
    await job.save();
    await ctx.answerCbQuery();
    await J.notifyAdmins(job, { ids: [cfg.mainAdminId], prefix: "⏰ <b>Mijoz e'lonni tezroq ko'rib chiqishingizni so'rayapti!</b>\n\n" });
    return reply(ctx, 'Bosh adminga xabar yuborildi.');
  }

  return bot;
}

module.exports = { createClientBot };
