const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  _id: String,
  playerId: { type: String, required: true },
  playerName: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } }
});

module.exports = mongoose.model('Session', sessionSchema);
