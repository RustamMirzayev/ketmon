const Job = require('../models/Job');
const Application = require('../models/Application');
const R = require('./render');
const J = require('./jobService');
const { send } = require('./tgapi');

let busy = false;

async function tick() {
  if (busy) return;
  busy = true;
  try {
    const now = new Date();

    // 1) Ishdan 1 soat oldin eslatma
    const soon = new Date(now.getTime() + 60 * 60000);
    const jobs = await Job.find({ status: { $in: ['open', 'closed'] }, type: 'normal', startAt: { $gt: now, $lte: soon } });
    for (const j of jobs) {
      const apps = await Application.find({ jobId: j._id, status: 'confirmed', reminded: { $ne: true } });
      for (const a of apps) {
        await send('worker', a.workerTgId, `⏰ <b>Eslatma:</b> #${j.number} ish 1 soat ichida boshlanadi!\n\n⏰ Vaqt: ${R.timeLabel(j)}\n📍 Manzil: ${j.address || '-'}\n📞 Mijoz: ${j.phone || '-'}`);
        await Application.updateOne({ _id: a._id }, { reminded: true });
      }
    }

    // 2) Muddati o'tgan e'lonlarni yopish (boshlanganiga 12 soat)
    const limit = new Date(now.getTime() - 12 * 3600000);
    const old = await Job.find({ status: 'open', finished: { $ne: true }, startAt: { $lt: limit } });
    for (const j of old) {
      j.finished = true;
      await j.save();
      await J.syncJob(j._id);
    }
  } catch (e) {
    console.error('[scheduler]', e.message);
  } finally {
    busy = false;
  }
}

function start() {
  setInterval(tick, 60 * 1000);
  setTimeout(tick, 5000);
  console.log('⏱  Scheduler ishga tushdi');
}

module.exports = { start };
