require('dotenv').config();
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');
const { OAuth2Client } = require('google-auth-library');
const Score = require('./models/Score');
const Session = require('./models/Session');

const { MONGODB_URI, GOOGLE_CLIENT_ID, PORT = 3000, TRUST_PROXY = 1 } = process.env;
const SESSION_DAYS = 90;

const google = new OAuth2Client();
const app = express();
// How many proxies the host puts in front of this server; the request limit needs the real caller's address
app.set('trust proxy', Number(TRUST_PROXY));
app.use(cors());
app.use(express.json());

// shortcut: counted in memory, so each server process has its own count; use a shared store when running several
const writeLimit = rateLimit({ windowMs: 60_000, limit: 20, message: { error: 'Too many requests' } });

const hash = token => crypto.createHash('sha256').update(token).digest('hex');

/** The signed-in player of a request, or null for guests and expired sessions. */
async function getPlayer(req) {
  const token = req.get('Authorization')?.replace(/^Bearer /, '');
  if (!token) return null;
  return Session.findOne({ _id: hash(token), expiresAt: { $gt: new Date() } });
}

app.post('/login', writeLimit, async (req, res) => {
  let profile;
  try {
    const ticket = await google.verifyIdToken({ idToken: req.body?.credential, audience: GOOGLE_CLIENT_ID });
    profile = ticket.getPayload();
  } catch (err) {
    console.error('Google login refused:', err.message);
    return res.status(401).json({ error: 'Invalid Google login' });
  }

  const name = (profile.given_name || profile.name || 'Player').trim();
  const token = crypto.randomBytes(32).toString('hex');
  await Session.create({
    _id: hash(token),
    playerId: profile.sub,
    playerName: name.substring(0, 10).trim().toUpperCase(),
    expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000)
  });
  res.json({ token, name });
});

app.get('/scores', async (req, res) => {
  const [player, topScores] = await Promise.all([
    getPlayer(req),
    Score.find().sort({ score: -1, date: 1 }).limit(10).lean()
  ]);
  res.json(topScores.map(({ playerId, ...entry }) => ({
    ...entry,
    isMe: player !== null && (playerId === undefined ? entry.playerName === player.playerName : playerId === player.playerId)
  })));
});

app.post('/scores', writeLimit, async (req, res) => {
  const { playerName, score } = req.body ?? {};
  if (typeof playerName !== 'string' || typeof score !== 'number') {
    return res.status(400).json({ error: 'Invalid data' });
  }

  const player = await getPlayer(req);
  await Score.create({ playerName, score, playerId: player?.playerId });
  res.status(201).json({ playerName, score });
});

app.get('/me/stats', async (req, res) => {
  const player = await getPlayer(req);
  if (!player) return res.status(401).json({ error: 'Not signed in' });

  // Scores saved before accounts were stored have no playerId field; those can only be matched by name
  const own = { $or: [{ playerId: player.playerId }, { playerId: { $exists: false }, playerName: player.playerName }] };
  const [gamesPlayed, best] = await Promise.all([
    Score.countDocuments(own),
    Score.findOne(own).sort({ score: -1 }).lean()
  ]);
  res.json({ gamesPlayed, bestScore: best?.score ?? 0 });
});

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof mongoose.Error.ValidationError) return res.status(400).json({ error: 'Invalid data' });
  if (err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Server error' });
});

if (require.main === module) {
  // Without a client id, Google tokens issued for any other site would be accepted
  if (!MONGODB_URI || !GOOGLE_CLIENT_ID) {
    console.error('Set MONGODB_URI and GOOGLE_CLIENT_ID before starting the server');
    process.exit(1);
  }
  mongoose.connect(MONGODB_URI)
    .then(() => console.log('Connected to MongoDB!'))
    .catch(err => console.error('MongoDB connection error:', err));
  app.listen(PORT, () => console.log(`Server listening on port ${PORT}`));
}

module.exports = { app };
