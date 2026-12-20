const { kb } = require('../../utils/kb');
const { reply } = require('../common');

const M = {
  INFO: "👤 Mening ma'lumotlarim",
  BALANCE: '💰 Balans',
  CANCEL: '🔁 Ishni bekor qilish',
  LATE: '⏰ Ishga kech qoldim',
};

const menuKb = kb([[M.INFO, M.BALANCE], [M.CANCEL, M.LATE]]);

async function toMenu(ctx, text = '🏠 Asosiy menyu') {
  ctx.session.state = '';
  ctx.session.data = {};
  return reply(ctx, text, menuKb);
}

module.exports = { M, menuKb, toMenu };
