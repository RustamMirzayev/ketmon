const mongoose = require('mongoose');
const cfg = require('./config');

async function connectDb() {
  mongoose.set('strictQuery', true);
  await mongoose.connect(cfg.mongoUri, { serverSelectionTimeoutMS: 8000 });
  console.log('✅ MongoDB ulandi:', mongoose.connection.name);
}

module.exports = { connectDb, mongoose };
