const cfg = require('./config');
const { connectDb, mongoose } = require('./db');
const { tg } = require('./services/tgapi');
const scheduler = require('./services/scheduler');
const { createClientBot } = require('./bots/client');
const { createWorkerBot } = require('./bots/worker');

async function main() {
  const which = (process.argv[2] || 'all').toLowerCase(); // all | client | worker
  cfg.assert();
  await connectDb();

  // Bot username'lari (kanal tugmasi va taklif havolasi uchun)
  for (const role of ['client', 'worker']) {
    const me = await tg(role).getMe();
    cfg.usernames[role] = me.username;
    console.log(`🤖 ${role} bot: @${me.username}`);
  }

  const bots = [];
  if (which === 'all' || which === 'client') bots.push(['client', createClientBot()]);
  if (which === 'all' || which === 'worker') bots.push(['worker', createWorkerBot()]);

  for (const [name, bot] of bots) {
    bot.launch().catch((e) => {
      console.error(`❌ ${name} bot ishga tushmadi:`, e.message);
      process.exit(1);
    });
    console.log(`🚀 ${name} bot ishga tushdi`);
  }
  if (which === 'all' || which === 'worker') scheduler.start();

  const stop = async (sig) => {
    console.log(`\n${sig} — to'xtatilmoqda...`);
    for (const [, bot] of bots) {
      try {
        bot.stop(sig);
      } catch (_) {}
    }
    await mongoose.disconnect();
    process.exit(0);
  };
  process.once('SIGINT', () => stop('SIGINT'));
  process.once('SIGTERM', () => stop('SIGTERM'));
}

process.on('unhandledRejection', (e) => console.error('unhandledRejection:', e));
main().catch((e) => {
  console.error('❌ Xatolik:', e.message);
  process.exit(1);
});
