const { Schema, model } = require('mongoose');

const schema = new Schema(
  {
    tgId: { type: Number, required: true, unique: true },
    username: String,
    tgName: String,
    name: String,
    phone: String,
    age: Number,
    clientReg: { type: Boolean, default: false },
    workerReg: { type: Boolean, default: false },
    balance: { type: Number, default: 0 },
    referredBy: Number,
    referralCount: { type: Number, default: 0 },
    referralEarned: { type: Number, default: 0 },
    blocked: { type: Boolean, default: false },
  },
  { timestamps: true }
);
schema.index({ name: 1 });
schema.index({ phone: 1 });

module.exports = model('User', schema);
