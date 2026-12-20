const { Markup } = require('telegraf');

const H = { parse_mode: 'HTML', disable_web_page_preview: true };
const kb = (rows) => Markup.keyboard(rows).resize();
const inline = (rows) => Markup.inlineKeyboard(rows);
const cbtn = (t, d) => Markup.button.callback(t, d);
const ubtn = (t, u) => Markup.button.url(t, u);
const locBtn = (t) => Markup.button.locationRequest(t);
const contactBtn = (t) => Markup.button.contactRequest(t);
const removeKb = () => Markup.removeKeyboard();

module.exports = { H, kb, inline, cbtn, ubtn, locBtn, contactBtn, removeKb };
