const mongoose = require('mongoose');

const scoreSchema = new mongoose.Schema({
  playerName: {
    type: String,
    required: true,
    trim: true,
    maxLength: 10
  },
  score: {
    type: Number,
    required: true,
    min: 0,
    max: 10000, // more than hours of play; stops made-up scores from burying real ones
    validate: Number.isInteger
  },
  // Google account id; null for guests, missing on scores saved before accounts were stored
  playerId: {
    type: String,
    default: null
  },
  date: {
    type: Date,
    default: Date.now
  }
});

scoreSchema.index({ score: -1, date: 1 }); // leaderboard
scoreSchema.index({ playerId: 1, score: -1 }); // a player's own stats
scoreSchema.index({ playerName: 1 }); // stats from old scores without a playerId

module.exports = mongoose.model('Score', scoreSchema);
