const { Schema, model } = require('mongoose');

const schema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    state: { type: String, default: '' },
    data: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: true, minimize: false }
);

module.exports = model('Session', schema);
