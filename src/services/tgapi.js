const { Telegram } = require('telegraf');
const cfg = require('../config');

const cache = {};

/** role: 'client' | 'worker' — har ikki botga ham bir-birining jarayonidan xabar yuborish mumkin */
function tg(role) {
  if (!cache[role]) {
    const token = role === 'client' ? cfg.clientToken : cfg.workerToken;
    if (!token) return null;
    cache[role] = new Telegram(token);
  }
  return cache[role];
}

async function safe(fn, label = '') {
  try {
    return await fn();
  } catch (e) {
    const msg = e.description || e.message;
    if (!/not modified|message to edit not found|message can't be edited/i.test(msg)) {
      console.error(`[tg] ${label}: ${msg}`);
    }
    return null;
  }
}

const HTML = { parse_mode: 'HTML', disable_web_page_preview: true };

async function send(role, chatId, text, extra = {}) {
  const t = tg(role);
  if (!t || !chatId) return null;
  return safe(() => t.sendMessage(chatId, text, { ...HTML, ...extra }), `send ${role}->${chatId}`);
}

module.exports = { tg, safe, send, HTML };
