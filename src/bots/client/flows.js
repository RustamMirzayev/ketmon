const cfg = require('../../config');
const T = require('../../utils/time');
const { esc, parsePhone, parseMoney, BTN, isBack, isSkip } = require('../../utils/text');
const { kb, inline, cbtn, locBtn, contactBtn } = require('../../utils/kb');
const { reply, safeEdit } = require('../common');
const R = require('../../services/render');
const J = require('../../services/jobService');
const { menuKb, toMenu } = require('./menu');

const NAV = [BTN.BACK, BTN.MENU];
const txt = (m) => (m.text || '').trim();
const bad = (error) => ({ error });
const LOC_ERR = "❌ Iltimos, lokatsiyani to'g'ri formatda yuboring.";

function textParse(max, min = 1) {
  return (m) => {
    const t = txt(m);
    if (!t || t.length < min) return bad('❌ Iltimos, matn yozing.');
    if (t.length > max) return bad(`❌ Matn juda uzun (${max} belgigacha).`);
    return { value: t };
  };
}

const timeParse = (m) => {
  const t = T.parseTime(txt(m));
  return t ? { value: t } : bad("❌ Vaqtni to'g'ri kiriting.\n\nMisol: 08:00");
};

function countParse(max) {
  return (m) => {
    const n = Number(txt(m).replace(/\s/g, ''));
    return Number.isInteger(n) && n >= 1 && n <= max ? { value: n } : bad("❌ Iltimos, to'g'ri son kiriting.\n\nMisol: 6");
  };
}

function parseLocation(m) {
  if (m.location) return { value: { lat: m.location.latitude, lng: m.location.longitude } };
  const t = txt(m);
  if (!t) return bad(LOC_ERR);
  const r =
    t.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ||
    t.match(/[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/) ||
    t.match(/^(-?\d{1,3}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!r) return bad(LOC_ERR);
  const lat = Number(r[1]);
  const lng = Number(r[2]);
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return bad(LOC_ERR);
  return { value: { lat, lng } };
}

const dateInline = () =>
  inline([
    [
      cbtn(`Bugun, ${T.dateLabel(T.dateStr(0))}`, `d:${T.dateStr(0)}`),
      cbtn(`Ertaga, ${T.dateLabel(T.dateStr(1))}`, `d:${T.dateStr(1)}`),
    ],
  ]);

/* ------------------------------------------------------------ qadamlar */

const STEP = {
  date: {
    async show(ctx) {
      await reply(ctx, '📅 <b>Sanani tanlang</b>', kb([NAV]));
      await reply(ctx, '📅 Qachon boshlanadi?\n\nPastdan sanani tanlang:', dateInline());
    },
    parse: () => bad('📅 Iltimos, pastdagi tugmalardan sanani tanlang.'),
  },
  workers: {
    text: '🫂 Nechta ishchi kerak?\n\nMisol: 6',
    kb: [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['10', '20', '30'], ['100'], NAV],
    parse: countParse(1000),
  },
  wage: {
    text: '💸 Ish haqqini kiriting (har bir kishi uchun):\n\nMisol: 200 000',
    kb: [['160 000', '170 000', '180 000'], ['190 000', '200 000', '220 000'], [BTN.SKIP], NAV],
    skippable: true,
    parse: (m) => {
      const v = parseMoney(txt(m));
      return v ? { value: v } : bad("❌ Iltimos, summani raqamda kiriting.\n\nMisol: 200 000");
    },
  },
  food: {
    text: "🍛 Ovqat haqida ma'lumot yozing:",
    kb: [['1 mahal', '2 mahal'], [BTN.SKIP], NAV],
    skippable: true,
    parse: textParse(200),
  },
  start: {
    text: '⏰ Ish boshlanish vaqtini kiriting:\n\nMisol: 08:00',
    kb: [['8:00', '9:00', '10:00'], ['8:30', '9:30', '10:30'], NAV],
    parse: timeParse,
  },
  end: {
    text: "⏰ Ish tugash vaqtini kiriting yoki o'tkazib yuboring:",
    kb: [['17:00', '18:00', '19:00'], ['17:30', '18:30', '19:30'], [BTN.SKIP], NAV],
    skippable: true,
    parse: timeParse,
  },
  address: {
    text: "📍 Manzilni kiriting:\n\nMisol: Olot shahri, Hokimiyat yonida",
    kb: [NAV],
    parse: textParse(200, 3),
  },
  location: {
    text: '📍 Lokatsiyani yuboring:\n(Lokatsiyani forward qiling yoki koordinatalarni kiriting)\n\nMisol: <code>39.4247, 64.4219</code>',
    kb: [[locBtn('📍 Hozirgi lokatsiyamni yuborish')], [BTN.SKIP], NAV],
    skippable: true,
    parse: parseLocation,
  },
  extra: {
    text: "📝 Qo'shimcha ma'lumotlar:",
    kb: [
      ['Ustga yordamchi', 'Qurilish ishlari'],
      ['Burchatka sexi', 'Bonuslar beriladi'],
      ['Turli xil ishlar', 'Ish yengil'],
      [BTN.SKIP],
      NAV,
    ],
    skippable: true,
    parse: textParse(300),
  },
  phone: {
    text: '📞 Ish uchun telefon raqamini kiriting:\n\nMisol: <code>+998901234567</code>',
    kb: [[contactBtn("📱 O'zimni raqamimni kiritish")], [BTN.SKIP], NAV],
    skippable: true,
    parse: (m) => {
      const p = m.contact ? parsePhone(m.contact.phone_number) : parsePhone(txt(m));
      return p ? { value: p } : bad("❌ Telefon raqamni to'g'ri kiriting.\n\nMisol: <code>+998901234567</code>");
    },
  },
  buses: {
    text: "🚌 Avtobus / transport haqida yozing:\n\nMisol: <i>Soat 7:00 da shahardan avtobus chiqadi</i>\n\nTozalash uchun «O'tkazib yuborish» ni bosing.",
    kb: [[BTN.SKIP], NAV],
    skippable: true,
    parse: textParse(200),
  },
  confirm: {
    async show(ctx) {
      await reply(ctx, "📋 <b>E'loningizni tekshiring:</b>", kb([NAV]));
      await reply(
        ctx,
        R.renderSummary(ctx.session.data),
        inline([[cbtn('✅ Tasdiqlash', 'add:ok'), cbtn('🔄 Qayta kiritish', 'add:redo')]])
      );
    },
    parse: () => bad('👇 Iltimos, pastdagi tugmalardan birini tanlang.'),
  },
};

/** Qadamni foydalanuvchiga ko'rsatadi (qo'shish va tahrirlash uchun umumiy) */
async function showStep(ctx, step) {
  if (step.show) return step.show(ctx);
  return reply(ctx, step.text, kb(step.kb));
}

/* ---------------------------------------------------------- flow dvigateli */

function makeFlow({ name, order, steps, finish }) {
  const idx = (k) => order.indexOf(k);

  async function show(ctx, key) {
    ctx.session.state = `${name}:${key}`;
    return showStep(ctx, steps[key]);
  }
  async function start(ctx, data = {}) {
    ctx.session.data = data;
    return show(ctx, order[0]);
  }
  async function next(ctx, key) {
    const i = idx(key);
    if (i + 1 >= order.length) return finish(ctx);
    return show(ctx, order[i + 1]);
  }
  async function back(ctx, key) {
    const i = idx(key);
    if (i <= 0) return toMenu(ctx);
    return show(ctx, order[i - 1]);
  }
  async function handle(ctx) {
    const key = ctx.session.state.split(':')[1];
    const step = steps[key];
    if (!step) return toMenu(ctx);
    const m = ctx.message;
    const text = txt(m);
    if (text && isBack(text)) return back(ctx, key);
    if (text && step.skippable && isSkip(text)) {
      ctx.session.data[key] = null;
      return next(ctx, key);
    }
    const r = step.parse(m, ctx.session.data, ctx);
    if (r.error) return reply(ctx, r.error);
    ctx.session.data[key] = r.value;
    return next(ctx, key);
  }
  return { start, show, next, back, handle };
}

/* ------------------------------------------------------- ish qo'shish */

async function afterSubmit(ctx, job) {
  await reply(
    ctx,
    `✅ <b>E'loningiz qabul qilindi!</b>\n\n👤 ${esc(cfg.adminName)} ko'rib chiqmoqda\n\n⏳ Admin tekshiruvidan o'tgach kanalga chiqariladi.`,
    menuKb
  );
  await reply(ctx, "Agar admin javob berishga kechikayotgan bo'lsa:", inline([[cbtn('⏰ Admin kechikmoqda', `late_admin:${job.number}`)]]));
}

async function submitAdd(ctx) {
  const d = ctx.session.data;
  const u = ctx.user;
  ctx.session.state = '';
  ctx.session.data = {};
  const job = await J.createJob({
    clientTgId: u.tgId,
    type: 'normal',
    date: d.date,
    workers: d.workers,
    wage: d.wage ?? null,
    food: d.food ?? null,
    startTime: d.start,
    endTime: d.end ?? null,
    address: d.address,
    lat: d.location ? d.location.lat : null,
    lng: d.location ? d.location.lng : null,
    extra: d.extra ?? null,
    phone: d.phone || u.phone,
  });
  await J.notifyAdmins(job);
  await afterSubmit(ctx, job);
}

const addFlow = makeFlow({
  name: 'add',
  order: ['date', 'workers', 'wage', 'food', 'start', 'end', 'address', 'location', 'extra', 'phone', 'confirm'],
  steps: STEP,
  finish: submitAdd,
});

/* ------------------------------------------------------ tezkor buyurtma */

async function submitExpress(ctx) {
  const d = ctx.session.data;
  const u = ctx.user;
  ctx.session.state = '';
  ctx.session.data = {};
  const job = await J.createJob({
    clientTgId: u.tgId,
    type: 'express',
    date: T.dateStr(0),
    workers: d.count,
    startsNow: true,
    address: 'Lokatsiya orqali yuborilgan',
    lat: d.location.lat,
    lng: d.location.lng,
    extra: d.desc,
    phone: u.phone,
    urgent: true,
  });
  await J.notifyAdmins(job);
  await reply(ctx, "✅ <b>Tezkor buyurtmangiz qabul qilindi!</b>\n\n⏳ Admin tekshiruvidan o'tgach kanalga chiqariladi.", menuKb);
  await reply(ctx, "Agar admin javob berishga kechikayotgan bo'lsa:", inline([[cbtn('⏰ Admin kechikmoqda', `late_admin:${job.number}`)]]));
}

const EXP_STEPS = {
  desc: {
    text: "📝 <b>Ishingiz haqida batafsil yozing:</b>\n\n- Ish vaqti, ish turi, ovqati bor-yo'qligi va ish haqini\n(qo'shimcha talablar bo'lsa uni ham)\n\nyozing, bo'ldi 🤝",
    kb: [NAV],
    parse: textParse(500, 5),
  },
  location: {
    text: '📍 Lokatsiyani yuboring:\n(Lokatsiyani forward qiling yoki GPS koordinatalarini yuboring)',
    kb: [[locBtn('📍 Hozirgi lokatsiyamni yuborish')], NAV],
    parse: parseLocation,
  },
  count: {
    text: '🫂 Nechta ishchi kerak?\n\nMisol: 6',
    kb: [['1', '2', '3', '4', '5'], NAV],
    parse: countParse(1000),
  },
};

const expFlow = makeFlow({ name: 'exp', order: ['desc', 'location', 'count'], steps: EXP_STEPS, finish: submitExpress });

/* ----------------------------------------------------------- callbacklar */

async function onAddCallback(ctx, action) {
  if (ctx.session.state !== 'add:confirm') {
    return ctx.answerCbQuery("Bu tugma eskirgan. Qaytadan boshlang.", { show_alert: true });
  }
  await ctx.answerCbQuery();
  if (action === 'redo') {
    await safeEdit(ctx, "🔄 E'lon qayta kiritilmoqda...");
    return addFlow.start(ctx);
  }
  await safeEdit(ctx, `${R.renderSummary(ctx.session.data)}\n\n⏳ Yuborilmoqda...`);
  return submitAdd(ctx);
}

/** Sana tanlanganda (qo'shish rejimi) */
async function onAddDate(ctx, date) {
  ctx.session.data.date = date;
  await safeEdit(ctx, `📅 Qachon: <b>${T.dateLabelRel(date)}</b>`);
  return addFlow.next(ctx, 'date');
}

module.exports = { STEP, showStep, parseLocation, addFlow, expFlow, onAddCallback, onAddDate, NAV };
