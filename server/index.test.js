process.env.GOOGLE_CLIENT_ID = 'test-client';
process.env.MONGODB_URI = 'test-database';
const { test, before, after, beforeEach, mock } = require('node:test');
const assert = require('node:assert/strict');
const mongoose = require('mongoose');
const { OAuth2Client } = require('google-auth-library');
const Score = require('./models/Score');
const Session = require('./models/Session');

const connections = [];
let isDatabaseDown = false;
mongoose.connect = async uri => {
  connections.push(uri);
  if (isDatabaseDown) throw new Error('down');
};
const app = require('./index');

let server, url, saved, sessions;

before(() => new Promise(done => { server = app.listen(0, () => { url = `http://127.0.0.1:${server.address().port}`; done(); }); }));
after(() => server.close());
beforeEach(() => {
  mock.restoreAll();
  saved = [];
  sessions = [];
  mock.method(console, 'error', () => {});
  mock.method(Score.collection, 'insertOne', async doc => { saved.push(doc); return { insertedId: doc._id, acknowledged: true }; });
  mock.method(Session.collection, 'insertOne', async doc => { sessions.push(doc); return { insertedId: doc._id, acknowledged: true }; });
  mock.method(Session, 'findOne', async filter =>
    sessions.find(s => s._id === filter._id && s.expiresAt > filter.expiresAt.$gt) ?? null);
});

let ip = 0;
const call = (path, { method = 'GET', body, token, from = `10.0.0.${++ip}` } = {}) => fetch(url + path, {
  method,
  headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': from, ...(token && { Authorization: `Bearer ${token}` }) },
  body: body && JSON.stringify(body),
});
const post = (body, options) => call('/scores', { method: 'POST', body, ...options });

async function login(sub = 'google-1', given_name = 'Alexandrina') {
  mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => ({ getPayload: () => ({ sub, given_name }) }));
  const res = await call('/login', { method: 'POST', body: { credential: 'x' } });
  assert.equal(res.status, 200);
  return res.json();
}

test('a failed database connection is tried again on the next request, a working one is kept', async () => {
  mock.method(Score, 'find', () => ({ sort: () => ({ limit: () => ({ lean: async () => [] }) }) }));
  assert.equal(typeof app, 'function');
  assert.deepEqual(connections, []);

  isDatabaseDown = true;
  assert.equal((await call('/scores')).status, 500);
  isDatabaseDown = false;
  assert.equal((await call('/scores')).status, 200);
  assert.equal((await call('/scores')).status, 200);
  assert.deepEqual(connections, ['test-database', 'test-database']);
});

test('a guest score is stored without an owner', async () => {
  assert.equal((await post({ playerName: 'BOB', score: 7 })).status, 201);
  assert.deepEqual([saved[0].playerName, saved[0].score, saved[0].playerId], ['BOB', 7, null]);
});

for (const body of [
  { playerName: 'BOB', score: 10001 }, { playerName: 'BOB', score: -1 }, { playerName: 'BOB', score: 1.5 },
  { playerName: 'BOB', score: '7' }, { playerName: '   ', score: 7 }, { playerName: 'ELEVENCHARS', score: 7 },
  { playerName: { $ne: 1 }, score: 7 }, {},
]) {
  test(`rejects ${JSON.stringify(body)}`, async () => {
    assert.equal((await post(body)).status, 400);
    assert.equal(saved.length, 0);
  });
}

test('malformed JSON is a client error', async () => {
  const res = await fetch(`${url}/scores`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{' });
  assert.equal(res.status, 400);
});

test('too many posts from one address are refused, others still work', async () => {
  const statuses = [];
  for (let i = 0; i < 21; i++) statuses.push((await post({ playerName: 'BOB', score: 1 }, { from: '9.9.9.9' })).status);
  assert.deepEqual([statuses[19], statuses[20]], [201, 429]);
  assert.equal((await post({ playerName: 'BOB', score: 1 })).status, 201);
});

test('login checks the token against our client id', async () => {
  await login();
  assert.deepEqual(OAuth2Client.prototype.verifyIdToken.mock.calls[0].arguments, [{ idToken: 'x', audience: 'test-client' }]);
});

test('a bad Google token cannot log in', async () => {
  mock.method(OAuth2Client.prototype, 'verifyIdToken', async () => { throw new Error('bad token'); });
  assert.equal((await call('/login', { method: 'POST', body: { credential: 'x' } })).status, 401);
  assert.equal(sessions.length, 0);
});

test('the session token itself is not stored', async () => {
  const { token } = await login();
  assert.equal(JSON.stringify(sessions).includes(token), false);
});

test('a signed-in score belongs to the Google account, not the name', async () => {
  const { token } = await login();
  await post({ playerName: 'ALEXANDRIN', score: 7 }, { token });
  assert.equal(saved[0].playerId, 'google-1');
});

test('playerId cannot be chosen by the client', async () => {
  await post({ playerName: 'BOB', score: 7, playerId: 'google-1' });
  assert.equal(saved[0].playerId, null);
});

test('stats need a valid session', async () => {
  assert.equal((await call('/me/stats')).status, 401);
  assert.equal((await call('/me/stats', { token: 'made-up' })).status, 401);
  const { token } = await login();
  sessions[0].expiresAt = new Date(0);
  assert.equal((await call('/me/stats', { token })).status, 401);
});

test('stats count the scores of this account, plus old ownerless ones under its name', async () => {
  const { token } = await login();
  const filters = [];
  mock.method(Score, 'countDocuments', async filter => { filters.push(filter); return 250; });
  mock.method(Score, 'findOne', filter => { filters.push(filter); return { sort: () => ({ lean: async () => ({ score: 42 }) }) }; });
  assert.deepEqual(await (await call('/me/stats', { token })).json(), { gamesPlayed: 250, bestScore: 42 });
  const own = { $or: [{ playerId: 'google-1' }, { playerId: { $exists: false }, playerName: 'ALEXANDRIN' }] };
  assert.deepEqual(filters, [own, own]);
});

test('the leaderboard marks own rows and never reveals account ids', async () => {
  const { token } = await login('google-1', 'Alex');
  const rows = [
    { _id: 1, playerName: 'ALEX', score: 9, date: 'd', playerId: 'google-1' },
    { _id: 2, playerName: 'ALEX', score: 8, date: 'd', playerId: 'google-2' },
    { _id: 3, playerName: 'ALEX', score: 7, date: 'd', playerId: null },
    { _id: 4, playerName: 'ALEX', score: 6, date: 'd' },
  ];
  mock.method(Score, 'find', () => ({ sort: () => ({ limit: () => ({ lean: async () => rows }) }) }));
  const text = await (await call('/scores', { token })).text();
  assert.deepEqual(JSON.parse(text).map(r => r.isMe), [true, false, false, true]);
  assert.equal(text.includes('google-'), false);
  assert.deepEqual((await (await call('/scores')).json()).map(r => r.isMe), [false, false, false, false]);
});

test('a database failure is reported as a server error', async () => {
  mock.method(Score, 'find', () => { throw new Error('down'); });
  assert.equal((await call('/scores')).status, 500);
});
