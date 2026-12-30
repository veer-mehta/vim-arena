const mongoose = require('mongoose');

const sessionSchema = new mongoose.Schema({
  _id: String, // SHA-256 of the token, so a leaked database does not leak logins
  playerId: { type: String, required: true },
  playerName: { type: String, required: true },
  expiresAt: { type: Date, required: true, index: { expires: 0 } } // MongoDB deletes it at this time
});

module.exports = mongoose.model('Session', sessionSchema);
