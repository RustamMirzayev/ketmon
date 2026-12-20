require('dotenv').config();

const num = (v, d) => {
  if (v === undefined || v === '') return d;
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
};
const ids = (v) =>
  String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
    .filter(Number.isFinite);

const adminIds = ids(process.env.ADMIN_IDS);

const config = {
  clientToken: process.env.CLIENT_BOT_TOKEN || '',
  workerToken: process.env.WORKER_BOT_TOKEN || '',
  mongoUri: process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/ketmon',
  channelId: process.env.CHANNEL_ID || '',
  adminIds,
  mainAdminId: num(process.env.MAIN_ADMIN_ID, adminIds[0]),
  adminName: process.env.ADMIN_NAME || 'Admin',
  cardNumber: process.env.CARD_NUMBER || '0000 0000 0000 0000',
  cardHolder: process.env.CARD_HOLDER || '',
  tzOffset: num(process.env.TZ_OFFSET, 5),
  signupFee: num(process.env.SIGNUP_FEE, 20000),
  incentiveAmount: num(process.env.INCENTIVE_AMOUNT, 20000),
  minTopup: num(process.env.MIN_TOPUP, 20000),
  referralReward: num(process.env.REFERRAL_REWARD, 10000),
  referralStep: Math.max(1, num(process.env.REFERRAL_STEP, 2)),
  cancelRefundHours: num(process.env.CANCEL_REFUND_HOURS, 2),
  repostCooldownMin: num(process.env.REPOST_COOLDOWN_MIN, 30),
  jobStartSeq: num(process.env.JOB_START_SEQ, 10300),
  // ishga tushganda getMe() orqali to'ldiriladi
  usernames: { client: '', worker: '' },
};

config.isAdmin = (id) => config.adminIds.includes(Number(id));

config.assert = () => {
  const miss = [];
  if (!config.clientToken) miss.push('CLIENT_BOT_TOKEN');
  if (!config.workerToken) miss.push('WORKER_BOT_TOKEN');
  if (!config.channelId) miss.push('CHANNEL_ID');
  if (!config.adminIds.length) miss.push('ADMIN_IDS');
  if (miss.length) {
    console.error('❌ .env faylida quyidagilar to\'ldirilmagan: ' + miss.join(', '));
    process.exit(1);
  }
};

module.exports = config;
