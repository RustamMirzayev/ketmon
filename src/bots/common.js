const User = require('../models/User');
const Session = require('../models/Session');
const { H, kb, removeKb, contactBtn } = require('../utils/kb');
const { parsePhone } = require('../utils/text');

const reply = (ctx, text, extra = {}) => ctx.reply(text, { ...H, ...extra });

async function safeEdit(ctx, text, extra = {}) {
  try {
    return await ctx.editMessageText(text, { ...H, ...extra });
  } catch (e) {
    if (!/not modified/i.test(e.description || e.message)) console.error('[edit]', e.description || e.message);
  }
}

const privateOnly = (ctx, next) => {
  if (ctx.chat && ctx.chat.type !== 'private') return;
  return next();
};

/** Holatni MongoDB da saqlaydi (bot qayta ishga tushsa ham yo'qolmaydi) */
function sessionMw(botName) {
  return async (ctx, next) => {
    const id = ctx.from && ctx.from.id;
    if (!id) return next();
    const key = `${botName}:${id}`;
    const doc = await Session.findOne({ key }).lean();
    ctx.session = { state: (doc && doc.state) || '', data: (doc && doc.data) || {} };
    const before = JSON.stringify(ctx.session);
    try {
      await next();
    } finally {
      if (JSON.stringify(ctx.session) !== before) {
        await Session.updateOne({ key }, { $set: { state: ctx.session.state, data: ctx.session.data } }, { upsert: true });
      }
    }
  };
}

async function userMw(ctx, next) {
  if (!ctx.from) return next();
  const u = await User.findOneAndUpdate(
    { tgId: ctx.from.id },
    { $set: { username: ctx.from.username || null, tgName: [ctx.from.first_name, ctx.from.last_name].filter(Boolean).join(' ') } },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (u.blocked) return;
  ctx.user = u;
  return next();
}

function parseName(text) {
  const t = String(text || '').trim();
  if (t.length < 3 || t.length > 60 || !/\p{L}{2}/u.test(t)) return null;
  return t;
}

/** Ro'yxatdan o'tish (ism -> telefon -> [yosh]) */
function createRegistration({ role, flag, needAge, onDone }) {
  const missing = (u) => (!u.name ? 'name' : !u.phone ? 'phone' : needAge && !u.age ? 'age' : null);

  async function ask(ctx, step) {
    ctx.session.state = `reg:${step}`;
    if (step === 'name') return reply(ctx, '✍️ Ism familiyangizni kiriting:\n\nMisol: <i>Rahim Bekmurodov</i>', removeKb());
    if (step === 'phone')
      return reply(
        ctx,
        '📞 Telefon raqamingizni yuboring yoki yozing:\n\nMisol: <code>+998901234567</code>',
        kb([[contactBtn('📱 Raqamimni yuborish')]])
      );
    if (step === 'age') return reply(ctx, '🎂 Yoshingizni kiriting:\n\nMisol: 25', removeKb());
  }

  async function finish(ctx) {
    ctx.user[flag] = true;
    await ctx.user.save();
    ctx.session.state = '';
    return onDone(ctx);
  }

  async function begin(ctx) {
    const s = missing(ctx.user);
    if (!s) return finish(ctx);
    return ask(ctx, s);
  }

  async function handle(ctx) {
    const step = ctx.session.state.split(':')[1];
    const m = ctx.message;
    const text = (m.text || '').trim();
    if (step === 'name') {
      const n = parseName(text);
      if (!n) return reply(ctx, "❌ Iltimos, ism familiyangizni to'g'ri kiriting.");
      ctx.user.name = n;
    } else if (step === 'phone') {
      let phone = null;
      if (m.contact) {
        if (m.contact.user_id && m.contact.user_id !== ctx.from.id) return reply(ctx, "❌ Iltimos, o'zingizning raqamingizni yuboring.");
        phone = parsePhone(m.contact.phone_number);
      } else if (text) phone = parsePhone(text);
      if (!phone) return reply(ctx, "❌ Telefon raqamni to'g'ri kiriting.\n\nMisol: <code>+998901234567</code>");
      ctx.user.phone = phone;
    } else if (step === 'age') {
      const n = Number(text);
      if (!Number.isInteger(n) || n < 14 || n > 70) return reply(ctx, '❌ Yoshni raqamda kiriting (14 dan 70 gacha).');
      ctx.user.age = n;
    }
    await ctx.user.save();
    return begin(ctx);
  }

  return { begin, handle };
}

const errorHandler = (botName) => async (err, ctx) => {
  console.error(`[${botName}] xatolik:`, err);
  try {
    await ctx.reply('⚠️ Kutilmagan xatolik yuz berdi. Iltimos, qayta urinib ko\'ring yoki /start bosing.');
  } catch (_) {}
};

module.exports = { reply, safeEdit, privateOnly, sessionMw, userMw, parseName, createRegistration, errorHandler };
