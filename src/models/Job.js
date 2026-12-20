const { Schema, model } = require('mongoose');

const schema = new Schema(
  {
    number: { type: Number, required: true, unique: true },
    clientTgId: { type: Number, required: true, index: true },
    type: { type: String, enum: ['normal', 'express'], default: 'normal' },

    date: String, // YYYY-MM-DD
    workers: { type: Number, required: true },
    filled: { type: Number, default: 0 },
    wage: Number,
    food: String,
    startTime: String,
    endTime: String,
    startsNow: { type: Boolean, default: false },
    startAt: Date,
    address: String,
    lat: Number,
    lng: Number,
    extra: String,
    phone: String,
    buses: String,
    urgent: { type: Boolean, default: false },

    status: { type: String, enum: ['pending', 'open', 'closed', 'rejected'], default: 'pending', index: true },
    manualClosed: { type: Boolean, default: false },
    finished: { type: Boolean, default: false },

    channelMessageId: Number,
    lastPostedAt: Date,
    lastAdminPing: Date,
    reviewedBy: Number,
    adminMessages: [{ chatId: Number, messageId: Number, _id: false }],
  },
  { timestamps: true }
);

module.exports = model('Job', schema);
