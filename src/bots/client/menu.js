const { kb } = require('../../utils/kb');
const { reply } = require('../common');

const M = {
  ADD: "➕ Ish qo'shish",
  EXPRESS: '⚡️ Tezkor buyurtma',
  EDIT: '✏️ Tahrirlash',
  APPLICANTS: '👥 Ishga yozilganlar',
  REPOST: "🔄 Qayta e'lon",
  PROFILE: '👤 Profilni tahrirlash',
  BONUS: "🎁 Ishchini rag'batlantirish",
};

const menuKb = kb([[M.ADD, M.EXPRESS], [M.EDIT, M.APPLICANTS], [M.REPOST, M.PROFILE], [M.BONUS]]);

async function toMenu(ctx, text = '🏠 Asosiy menyu') {
  ctx.session.state = '';
  ctx.session.data = {};
  return reply(ctx, text, menuKb);
}

module.exports = { M, menuKb, toMenu };
