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
    max: 10000,
    validate: Number.isInteger
  },
  playerId: {
    type: String,
    default: null
  },
  date: {
    type: Date,
    default: Date.now
  }
});

scoreSchema.index({ score: -1, date: 1 });
scoreSchema.index({ playerId: 1, score: -1 });
scoreSchema.index({ playerName: 1 });

module.exports = mongoose.model('Score', scoreSchema);
