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
  await assert.rejects(alice.invoke('CreateRoom', 'Invalid Avatar', 'Alice', 48));

  const room = await alice.invoke('CreateRoom', 'Smoke Test Team', 'Alice', 1);
  const firstRoundId = room.roundId;
  assert.ok(firstRoundId);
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

  const secondRoom = await alice.invoke('CreateRoom', 'Another Team', 'Alice Updated', 17);
  assert.notEqual(secondRoom.roomId, room.roomId);
  await waitFor(
    () => bobUpdates.find((state) => state.participants.length === 2 && !state.participants.some((person) => person.id === alice.connectionId)),
    'participant moving to another room',
  );
  await bob.invoke('LeaveRoom');
  await waitFor(
    () => caseyUpdates.find((state) => state.participants.length === 1 && state.participants[0].name === 'Casey'),
    'leave notification',
  );

  const sharedPage = await fetch(`${baseUrl}/room/${secondRoom.roomId}`);
  assert.match(await sharedPage.text(), /assets\/sprint-club\.js/);
});