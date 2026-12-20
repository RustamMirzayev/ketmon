const { Schema, model } = require('mongoose');

const schema = new Schema(
  {
    type: { type: String, enum: ['topup', 'apply', 'bonus'], required: true },
    botRole: { type: String, enum: ['client', 'worker'], required: true },
    payerTgId: Number,
    amount: Number,
    targetTgId: Number, // bonus oluvchi ishchi
    jobNumber: Number, // apply uchun
    fileId: String,
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', index: true },
    adminMessages: [{ chatId: Number, messageId: Number, _id: false }],
    reviewedBy: Number,
    reviewedAt: Date,
  },
  { timestamps: true }
);

module.exports = model('Payment', schema);
