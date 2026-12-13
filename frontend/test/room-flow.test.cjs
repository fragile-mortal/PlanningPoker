const assert = require('node:assert/strict');
const test = require('node:test');
const { HubConnectionBuilder, LogLevel } = require('@microsoft/signalr');

const baseUrl = process.env.POKER_URL ?? 'http://127.0.0.1:5225';

function createConnection() {
  return new HubConnectionBuilder()
    .withUrl(`${baseUrl}/pokerHub`)
    .configureLogging(LogLevel.Error)
    .build();
}

async function waitFor(read, description) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const result = read();
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }

  throw new Error(`Timed out waiting for ${description}`);
}

test('shared room voting stays private until reveal and synchronizes round changes', async (context) => {
  const clients = [createConnection(), createConnection(), createConnection()];
  const [alice, bob, casey] = clients;
  const histories = clients.map(() => []);
  clients.forEach((client, index) => client.on('RoomUpdated', (room) => {
    histories[index].push(room);
  }));
  const [aliceUpdates, bobUpdates, caseyUpdates] = histories;

  context.after(async () => Promise.all(clients.map((client) => client.stop())));
  await Promise.all(clients.map((client) => client.start()));

  const homePage = await fetch(baseUrl);
  assert.equal(homePage.ok, true);
  assert.match(await homePage.text(), /Sprint Club/);
  await assert.rejects(bob.invoke('JoinRoom', 'invalid-room', 'Bob', 1));
  await assert.rejects(alice.invoke('CreateRoom', 'Invalid Avatar', 'Alice', 48, 'modified-fibonacci'));
  await assert.rejects(alice.invoke('CreateRoom', 'Invalid Deck', 'Alice', 1, 'unknown-deck'));

  const room = await alice.invoke('CreateRoom', 'Smoke Test Team', 'Alice', 1, 'modified-fibonacci');
  const firstRoundId = room.roundId;
  assert.ok(firstRoundId);
  assert.equal(room.deckId, 'modified-fibonacci');
  assert.deepEqual(room.cards, ['0', '0.5', '1', '2', '3', '5', '8', '13', '21', '?', '☕']);
  await bob.invoke('JoinRoom', room.roomId, 'Bob', 5);
  await casey.invoke('JoinRoom', room.roomId, 'Casey', 47);
  await waitFor(() => aliceUpdates.find((state) => state.participants.length === 3), 'all three participants');
  assert.equal(room.participants.find((person) => person.name === 'Alice').avatarIndex, 1);
  assert.equal(aliceUpdates.at(-1).participants.find((person) => person.name === 'Bob').avatarIndex, 5);
  assert.equal(aliceUpdates.at(-1).participants.find((person) => person.name === 'Casey').avatarIndex, 47);

  const updatesBeforeCaseyObserver = aliceUpdates.length;
  await casey.invoke('SetObserver', true);
  let roomState = await waitFor(
    () => aliceUpdates.slice(updatesBeforeCaseyObserver).find((state) => state.participants.find((person) => person.id === casey.connectionId)?.isObserver),
    'Casey becoming an observer',
  );
  assert.equal(roomState.participants.length, 3);
  await assert.rejects(casey.invoke('CastVote', '3'));

  await alice.invoke('CastVote', '5');
  roomState = await waitFor(
    () => bobUpdates.find((state) => state.participants.some((person) => person.id === alice.connectionId && person.hasVoted)),
    'hidden vote status',
  );
  assert.equal(roomState.participants.find((person) => person.id === alice.connectionId).vote, null);

  const updatesBeforeAliceObserver = bobUpdates.length;
  await alice.invoke('SetObserver', true);
  roomState = await waitFor(
    () => bobUpdates.slice(updatesBeforeAliceObserver).find((state) => {
      const aliceState = state.participants.find((person) => person.id === alice.connectionId);
      return aliceState?.isObserver && !aliceState.hasVoted;
    }),
    'Alice becoming an observer and clearing her vote',
  );
  assert.equal(roomState.participants.find((person) => person.id === alice.connectionId).vote, null);
  await assert.rejects(alice.invoke('CastVote', '8'));
  const updatesBeforeAliceVoting = bobUpdates.length;
  await alice.invoke('SetObserver', false);
  await waitFor(
    () => bobUpdates.slice(updatesBeforeAliceVoting).find((state) => state.participants.find((person) => person.id === alice.connectionId && !person.isObserver)),
    'Alice returning to voting',
  );
  await alice.invoke('CastVote', '5');

  await alice.invoke('UpdateProfile', 'Alice Updated', 17);
  roomState = await waitFor(
    () => bobUpdates.find((state) => state.participants.some((person) => person.name === 'Alice Updated' && person.hasVoted)),
    'profile name update',
  );
  assert.equal(roomState.participants.find((person) => person.name === 'Alice Updated').vote, null);
  assert.equal(roomState.participants.find((person) => person.name === 'Alice Updated').avatarIndex, 17);

  await bob.invoke('CastVote', '8');
  await waitFor(
    () => aliceUpdates.find((state) => state.participants.filter((person) => person.hasVoted).length === 2),
    'both votes',
  );
  await alice.invoke('RevealVotes');
  roomState = await waitFor(() => bobUpdates.find((state) => state.isRevealed), 'revealed cards');
  assert.equal(roomState.participants.find((person) => person.name === 'Alice Updated').vote, '5');
  assert.equal(roomState.participants.find((person) => person.name === 'Bob').vote, '8');
  assert.equal(roomState.participants.find((person) => person.id === casey.connectionId).isObserver, true);
  assert.equal(roomState.participants.filter((person) => !person.isObserver).length, 2);
  assert.equal(roomState.participants.find((person) => person.id === casey.connectionId).vote, null);

  const updatesBeforeReset = bobUpdates.length;
  await alice.invoke('ResetRound');
  roomState = await waitFor(
    () => bobUpdates.slice(updatesBeforeReset).find((state) => !state.isRevealed && state.participants.every((person) => !person.hasVoted)),
    'round reset',
  );
  assert.equal(roomState.participants.length, 3);
  assert.notEqual(roomState.roundId, firstRoundId);
  await assert.rejects(alice.invoke('CastVote', '999'));

  const secondRoom = await alice.invoke('CreateRoom', 'Another Team', 'Alice Updated', 17, 't-shirt');
  assert.notEqual(secondRoom.roomId, room.roomId);
  assert.equal(secondRoom.deckId, 't-shirt');
  assert.deepEqual(secondRoom.cards, ['XS', 'S', 'M', 'L', 'XL', 'XXL', '?', '☕']);
  await assert.rejects(alice.invoke('CastVote', '5'));
  await alice.invoke('CastVote', 'L');
  await waitFor(
    () => bobUpdates.find((state) => state.participants.length === 2 && !state.participants.some((person) => person.id === alice.connectionId)),
    'participant moving to another room',
  );
  await bob.invoke('LeaveRoom');
  await waitFor(
    () => caseyUpdates.find((state) => state.participants.length === 1 && state.participants[0].name === 'Casey'),
    'leave notification',
  );

  const thirdRoom = await alice.invoke('CreateRoom', 'Powers Team', 'Alice Updated', 17, 'powers-of-two');
  assert.equal(thirdRoom.deckId, 'powers-of-two');
  assert.deepEqual(thirdRoom.cards, ['0', '1', '2', '4', '8', '16', '32', '64', '?', '☕']);
  await assert.rejects(alice.invoke('CastVote', 'M'));
  await alice.invoke('CastVote', '16');

  const fourthRoom = await alice.invoke('CreateRoom', 'Fibonacci Team', 'Alice Updated', 17, 'fibonacci');
  assert.equal(fourthRoom.deckId, 'fibonacci');
  assert.deepEqual(fourthRoom.cards, ['0', '1', '2', '3', '5', '8', '13', '21', '34', '55', '89', '?', '☕']);
  await assert.rejects(alice.invoke('CastVote', '0.5'));

  const sharedPage = await fetch(`${baseUrl}/room/${secondRoom.roomId}`);
  assert.match(await sharedPage.text(), /assets\/sprint-club\.js/);
});

test('SignalR limits room-entry attempts and hub invocations', async (context) => {
  const connection = createConnection();
  context.after(() => connection.stop());
  await connection.start();

  const room = await connection.invoke('CreateRoom', 'Rate Limit Team', 'Rate Test', 1, 'fibonacci');
  for (let attempt = 0; attempt < 9; attempt++) {
    await connection.invoke('JoinRoom', room.roomId, 'Rate Test', 1);
  }

  await assert.rejects(
    connection.invoke('JoinRoom', room.roomId, 'Rate Test', 1),
    /Too many room attempts/i,
  );

  for (let update = 0; update < 20; update++) {
    await connection.invoke('UpdateProfile', `Rate Test ${update}`, 1);
  }

  await assert.rejects(
    connection.invoke('UpdateProfile', 'Rate Test Over Limit', 1),
    /doing that a bit quickly/i,
  );
});

test('SignalR negotiate requests are rate limited by client IP', async () => {
  let wasRateLimited = false;
  for (let request = 0; request < 130; request++) {
    const response = await fetch(`${baseUrl}/pokerHub/negotiate?negotiateVersion=1`, { method: 'POST' });
    if (response.status === 429) {
      wasRateLimited = true;
      break;
    }
  }

  assert.equal(wasRateLimited, true, 'expected the hub endpoint to return HTTP 429 after repeated requests');
});