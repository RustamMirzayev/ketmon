const { Schema, model } = require('mongoose');

const schema = new Schema(
  {
    jobId: { type: Schema.Types.ObjectId, ref: 'Job', index: true },
    jobNumber: { type: Number, index: true },
    workerTgId: { type: Number, index: true },
    status: { type: String, enum: ['confirmed', 'cancelled'], default: 'confirmed' },
    paidBy: { type: String, enum: ['balance', 'check', 'free'], default: 'balance' },
    fee: { type: Number, default: 0 },
    refunded: { type: Boolean, default: false },
    reminded: { type: Boolean, default: false },
    lateNotifiedAt: Date,
    cancelledAt: Date,
  },
  { timestamps: true }
);
// bitta ishchi bitta ishga faqat bir marta (faol) yozilishi mumkin
schema.index(
  { jobNumber: 1, workerTgId: 1 },
  { unique: true, partialFilterExpression: { status: 'confirmed' } }
);

module.exports = model('Application', schema);
