const T = require('../../utils/time');
const { BTN, isBack, isSkip, norm } = require('../../utils/text');
const { kb } = require('../../utils/kb');
const { reply } = require('../common');
const Job = require('../../models/Job');
const R = require('../../services/render');
const J = require('../../services/jobService');
const { STEP, showStep } = require('./flows');
const { toMenu } = require('./menu');

const PENDING_BTN = "📋 Jarayondagi e'lonlar";
const ACTIVE_BTN = "📢 Faol e'lonlarim";
const FINISH = '✅ Tahrirlashni tugatish';
const ST_OPEN = '🟢 Ochiq';
const ST_CLOSED = '🔴 Yopildi';

// [tugma, maydon kaliti, qadamlar]
const FIELDS = [
  ['📅 Qachon', 'date', ['date']],
  ['🫂 Ishchilar soni', 'workers', ['workers']],
  ['💸 Ish haqqi', 'wage', ['wage']],
  ['🍛 Ovqat', 'food', ['food']],
  ['🚌 Avtobuslar', 'buses', ['buses']],
  ['⏰ Vaqt', 'time', ['start', 'end']],
  ['📍 Manzil', 'address', ['address']],
  ['📞 Mijoz telefon', 'phone', ['phone']],
  ['🗺 Lokatsiya', 'location', ['location']],
  ["📝 Qo'shimcha ma'lumot", 'extra', ['extra']],
  ['📊 Status', 'status', null],
  ['🔥 Zudlik', 'urgent', null],
];

const fieldRows = [];
for (let i = 0; i < FIELDS.length; i += 3) fieldRows.push(FIELDS.slice(i, i + 3).map((f) => f[0]));
fieldRows.push([FINISH, BTN.MENU]);
const fieldKb = kb(fieldRows);

const titleOf = (j) => `#${j.number} - ${(j.address || '').slice(0, 20)}, ${j.date}`;

/* ------------------------------------------------------------- tanlash */

async function start(ctx) {
  ctx.session.state = 'edit:pick';
  ctx.session.data = {};
  return reply(ctx, "✏️ E'lon raqamini kiriting yoki jarayondagi e'lonni tanlang:", kb([[PENDING_BTN, ACTIVE_BTN], [BTN.MENU]]));
}

async function showList(ctx, statuses, title, emptyText) {
  const list = await Job.find({ clientTgId: ctx.from.id, status: { $in: statuses } }).sort({ number: -1 }).limit(15);
  if (!list.length) return reply(ctx, emptyText);
  const rows = list.map((j) => [titleOf(j)]);
  rows.push([BTN.BACK, BTN.MENU]);
  ctx.session.state = 'edit:pick';
  return reply(ctx, `${title}\nBittasini tanlang:`, kb(rows));
}

async function showJobEdit(ctx, job, note = '') {
  ctx.session.state = 'edit:menu';
  ctx.session.data = { job: job.number };
  return reply(ctx, `${note ? note + '\n\n' : ''}${R.renderFull(job)}\n\nQaysi maydonni tahrirlamoqchisiz?`, fieldKb);
}

async function openJob(ctx, number) {
  const job = await Job.findOne({ number, clientTgId: ctx.from.id });
  if (!job) return reply(ctx, "❌ Bunday e'lon topilmadi yoki u sizniki emas.");
  if (job.status === 'rejected') return reply(ctx, "⛔️ Bu e'lon admin tomonidan rad etilgan, uni tahrirlab bo'lmaydi.");
  return showJobEdit(ctx, job);
}

async function pick(ctx) {
  const text = (ctx.message.text || '').trim();
  if (isBack(text)) return start(ctx);
  if (text === PENDING_BTN)
    return showList(ctx, ['pending'], "📋 <b>Jarayondagi e'lonlar</b> (admin tasdiqlamagan):", "Hozircha admin tasdiqlamagan e'lon yo'q.");
  if (text === ACTIVE_BTN) return showList(ctx, ['open', 'closed'], "📢 <b>Faol e'lonlaringiz:</b>", "Hozircha faol e'lon yo'q.");
  const m = text.match(/^#?(\d{4,8})/);
  if (m) return openJob(ctx, Number(m[1]));
  return reply(ctx, "❗️ E'lon raqamini kiriting (masalan: <code>10301</code>) yoki ro'yxatdan tanlang.");
}

/* ------------------------------------------------------------ maydonlar */

async function menuInput(ctx) {
  const text = (ctx.message.text || '').trim();
  if (isBack(text)) return start(ctx);
  if (text === FINISH) return toMenu(ctx, '✅ Tahrirlash tugatildi.');
  const f = FIELDS.find((x) => x[0] === text);
  if (!f) return reply(ctx, "👇 Iltimos, pastdagi tugmalardan birini tanlang.");

  const job = await Job.findOne({ number: ctx.session.data.job, clientTgId: ctx.from.id });
  if (!job) return start(ctx);
  const [, key, steps] = f;

  if (key === 'urgent') {
    job.urgent = !job.urgent;
    await job.save();
    const fresh = await J.afterEdit(job, ['urgent']);
    return showJobEdit(ctx, fresh, job.urgent ? '🔥 Zudlik yoqildi' : "✅ Zudlik o'chirildi");
  }
  if (key === 'status') {
    if (job.status === 'pending') return reply(ctx, "⏳ Bu e'lonni admin hali tasdiqlamagan, statusni o'zgartirib bo'lmaydi.");
    ctx.session.state = 'edit:status';
    return reply(ctx, `📊 Hozirgi status: ${R.STATUS[job.status]}\n\nYangi statusni tanlang:`, kb([[ST_OPEN, ST_CLOSED], [BTN.BACK, BTN.MENU]]));
  }
  ctx.session.state = 'edit:field';
  ctx.session.data = { job: job.number, queue: [...steps], vals: {} };
  return showStep(ctx, STEP[steps[0]]);
}

async function statusInput(ctx) {
  const text = (ctx.message.text || '').trim();
  const job = await Job.findOne({ number: ctx.session.data.job, clientTgId: ctx.from.id });
  if (!job) return start(ctx);
  if (isBack(text)) return showJobEdit(ctx, job);
  if (text !== ST_OPEN && text !== ST_CLOSED) return reply(ctx, '👇 Iltimos, tugmalardan birini tanlang.');
  job.manualClosed = text === ST_CLOSED;
  await job.save();
  const fresh = await J.afterEdit(job, ['status']);
  const note =
    text === ST_OPEN && fresh.status === 'closed' ? "⚠️ Barcha o'rinlar to'lgan yoki muddat o'tgan — e'lon yopiq qoldi." : '✅ Status yangilandi';
  return showJobEdit(ctx, fresh, note);
}

async function fieldInput(ctx) {
  const d = ctx.session.data;
  const key = d.queue[0];
  const step = STEP[key];
  const m = ctx.message;
  const text = (m.text || '').trim();
  const job = await Job.findOne({ number: d.job, clientTgId: ctx.from.id });
  if (!job) return start(ctx);
  if (text && isBack(text)) return showJobEdit(ctx, job);

  if (text && step.skippable && isSkip(text)) {
    d.vals[key] = null;
  } else {
    const r = step.parse(m, d, ctx);
    if (r.error) return reply(ctx, r.error);
    if (key === 'workers' && r.value < job.filled) {
      return reply(ctx, `❌ Ishga allaqachon ${job.filled} kishi yozilgan. Kamida ${job.filled} kiriting.`);
    }
    d.vals[key] = r.value;
  }
  d.queue.shift();
  if (d.queue.length) return showStep(ctx, STEP[d.queue[0]]);
  return commit(ctx, job);
}

async function commit(ctx, job) {
  const { vals } = ctx.session.data;
  const keys = Object.keys(vals);
  if ('date' in vals) job.date = vals.date;
  if ('workers' in vals) job.workers = vals.workers;
  if ('wage' in vals) job.wage = vals.wage;
  if ('food' in vals) job.food = vals.food;
  if ('buses' in vals) job.buses = vals.buses;
  if ('start' in vals) {
    job.startTime = vals.start;
    job.startsNow = false;
  }
  if ('end' in vals) job.endTime = vals.end;
  if ('address' in vals) job.address = vals.address;
  if ('phone' in vals) job.phone = vals.phone || ctx.user.phone;
  if ('location' in vals) {
    job.lat = vals.location ? vals.location.lat : null;
    job.lng = vals.location ? vals.location.lng : null;
  }
  if ('extra' in vals) job.extra = vals.extra;
  job.startAt = J.computeStartAt(job);
  await job.save();
  const fresh = await J.afterEdit(job, keys);
  return showJobEdit(ctx, fresh, '✅ Saqlandi');
}

/** Sana inline tugmasi bosilganda */
async function onDate(ctx, date) {
  const d = ctx.session.data;
  if (ctx.session.state !== 'edit:field' || !d.queue || d.queue[0] !== 'date') {
    return ctx.answerCbQuery('Bu tugma eskirgan', { show_alert: true });
  }
  await ctx.answerCbQuery();
  const job = await Job.findOne({ number: d.job, clientTgId: ctx.from.id });
  if (!job) return start(ctx);
  d.vals.date = date;
  d.queue.shift();
  try {
    await ctx.editMessageText(`📅 Qachon: ${T.dateLabelRel(date)}`);
  } catch (_) {}
  return commit(ctx, job);
}

async function handle(ctx) {
  const sub = ctx.session.state.split(':')[1];
  if (sub === 'pick') return pick(ctx);
  if (sub === 'menu') return menuInput(ctx);
  if (sub === 'field') return fieldInput(ctx);
  if (sub === 'status') return statusInput(ctx);
  return start(ctx);
}

module.exports = { start, handle, onDate };
