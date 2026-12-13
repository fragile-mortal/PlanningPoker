import { HubConnectionBuilder, LogLevel } from '@microsoft/signalr';
import { useCallback, useEffect, useRef, useState } from 'react';

const PROFILE_KEY = 'sprint-club.profile-name';
const PROFILE_AVATAR_KEY = 'sprint-club.profile-avatar';
const DEFAULT_DECK_ID = 'fibonacci';
const CARD_DECKS = [
  { id: DEFAULT_DECK_ID, name: 'Fibonacci Sequence', cards: ['0', '1', '2', '3', '5', '8', '13', '21', '34', '55', '89', '?', '☕'] },
  { id: 'modified-fibonacci', name: 'Modified Fibonacci', cards: ['0', '0.5', '1', '2', '3', '5', '8', '13', '21', '?', '☕'] },
  { id: 't-shirt', name: 'T-shirt sizes', cards: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '?', '☕'] },
  { id: 'powers-of-two', name: 'Powers of two', cards: ['0', '1', '2', '4', '8', '16', '32', '64', '?', '☕'] },
];
const WAITING_STATUSES = [
  'Thinking it over…',
  'Assessing the situation…',
  'Processing data…',
  'Consulting the crystal ball…',
  'Doing the math…',
  'Letting that story marinate…',
  'Negotiating with the Fibonacci sequence…',
  'Checking with past self…',
  'Counting on fingers…',
  'Considering the plot twists…',
  'Asking the universe for guidance…',
  'Waiting for a tiny planning oracle…',
];
const VIBE_CARDS = [
  { emoji: '🧠', firstLine: 'No cap,', secondLine: 'big brain' },
  { emoji: '🧠', firstLine: 'Big brain', secondLine: 'energy' },
  { emoji: '🔮', firstLine: 'Your crystal ball', secondLine: 'is in the mail' },
  { emoji: '☕', firstLine: 'Coffee first,', secondLine: 'story points later' },
  { emoji: '🤷', firstLine: 'How hard can it be?', secondLine: 'Famous last words.' },
  { emoji: '📏', firstLine: 'Measure twice,', secondLine: 'estimate once' },
  { emoji: '🎱', firstLine: 'Let’s ask the', secondLine: 'magic 8-ball' },
  { emoji: '🐛', firstLine: 'Not a bug,', secondLine: 'an unknown feature' },
  { emoji: '🌦️', firstLine: 'Today’s forecast:', secondLine: 'partly estimated' },
  { emoji: '🧹', firstLine: 'Scope creep', secondLine: 'has entered the room' },
  { emoji: '🙏', firstLine: 'Give it a point', secondLine: 'and hope for the best' },
  { emoji: '📦', firstLine: 'It worked on', secondLine: 'the estimate' },
  { emoji: '🔒', firstLine: 'Low-key', secondLine: 'locked in' },
  { emoji: '✨', firstLine: 'It’s giving', secondLine: 'estimation' },
  { emoji: '🌟', firstLine: 'Main character', secondLine: 'energy' },
  { emoji: '🤔', firstLine: 'Delulu? Maybe', secondLine: 'it’s an 8' },
  { emoji: '📝', firstLine: 'We understood', secondLine: 'the assignment' },
  { emoji: '💅', firstLine: 'Big slay', secondLine: 'energy' },
  { emoji: '✅', firstLine: 'Vibe check:', secondLine: 'immaculate' },
  { emoji: '🍳', firstLine: 'We’re cooking,', secondLine: 'not cooked' },
  { emoji: '🚀', firstLine: 'Bet.', secondLine: 'Let’s ship it' },
  { emoji: '📋', firstLine: 'Backlog', secondLine: 'has rizz' },
  { emoji: '🌱', firstLine: 'Touch grass', secondLine: 'after planning' },
];
const AVATARS = [
  '🦊', '🐸', '🐼', '🦝', '🐙', '🐝', '🦉', '🐢', '🦄', '🐬', '🦋', '🐧',
  '🦖', '🦩', '🐈', '🐕', '🐨', '🦒', '🦓', '🐳', '🦀', '🐞', '🦜', '🦔',
  '🐇', '🦥', '🐆', '🐒', '🦚', '🐍', '🐑', '🐄', '🐉', '👻', '🤖', '👽',
  '🤠', '🥸', '🤓', '😎', '🥳', '🤡', '🐵', '🦈', '🐊', '🦛', '🦘', '🦦',
];
const COMMON_AVATAR_COUNT = 12;

function savedAvatarIndex() {
  const savedIndex = Number(localStorage.getItem(PROFILE_AVATAR_KEY));
  return Number.isInteger(savedIndex) && savedIndex >= 0 && savedIndex < AVATARS.length ? savedIndex : 0;
}

function roomFromPath() {
  return window.location.pathname.match(/^\/room\/([a-f\d]{32})\/?$/i)?.[1]?.toLowerCase() ?? null;
}

function currentUtcDay() {
  const now = new Date();
  return Math.floor(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) / 86400000);
}

function App() {
  const [name, setName] = useState(() => localStorage.getItem(PROFILE_KEY) ?? '');
  const [profileDraft, setProfileDraft] = useState(() => localStorage.getItem(PROFILE_KEY) ?? '');
  const [avatarIndex, setAvatarIndex] = useState(savedAvatarIndex);
  const [profileAvatarDraft, setProfileAvatarDraft] = useState(savedAvatarIndex);
  const [roomId, setRoomId] = useState(roomFromPath);
  const [room, setRoom] = useState(null);
  const [connectionState, setConnectionState] = useState('connecting');
  const [roomError, setRoomError] = useState('');
  const [dialog, setDialog] = useState(null);
  const [teamDraft, setTeamDraft] = useState('');
  const [deckId, setDeckId] = useState(DEFAULT_DECK_ID);
  const [notice, setNotice] = useState('');
  const [myVote, setMyVote] = useState(null);
  const connectionRef = useRef(null);
  const roomIdRef = useRef(roomId);
  const pendingRoomRef = useRef(null);
  const nameRef = useRef(name);
  const avatarIndexRef = useRef(avatarIndex);
  const closeNotice = useCallback(() => setNotice(''), []);

  useEffect(() => {
    nameRef.current = name;
  }, [name]);

  useEffect(() => {
    avatarIndexRef.current = avatarIndex;
  }, [avatarIndex]);

  useEffect(() => {
    roomIdRef.current = roomId;
  }, [roomId]);

  useEffect(() => {
    if (roomId && !name) {
      setProfileDraft('');
      setDialog('profile');
    } else if (!roomId && !name && !pendingRoomRef.current) {
      setDialog(null);
    }
  }, [roomId, name]);

  useEffect(() => {
    if (!name) {
      setConnectionState('offline');
      return;
    }
    if (connectionRef.current) return;

    setConnectionState('connecting');
    const connection = new HubConnectionBuilder()
      .withUrl('/pokerHub')
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Error)
      .build();

    connectionRef.current = connection;
    connection.on('RoomUpdated', (updatedRoom) => {
      setRoom(updatedRoom);
      setRoomError('');
      const self = updatedRoom.participants.find((participant) => participant.id === connection.connectionId);
      if (self && !self.hasVoted) setMyVote(null);
    });
    connection.onreconnecting(() => setConnectionState('reconnecting'));
    connection.onreconnected(async () => {
      setConnectionState('connected');
      if (roomIdRef.current) {
        await joinExistingRoom(connection, roomIdRef.current, nameRef.current);
      }
    });

    connection.start()
      .then(async () => {
        setConnectionState('connected');
        if (pendingRoomRef.current) {
          const pendingRoom = pendingRoomRef.current;
          pendingRoomRef.current = null;
          await createRoom(connection, pendingRoom.teamName, nameRef.current, pendingRoom.deckId);
        } else if (roomIdRef.current) {
          await joinExistingRoom(connection, roomIdRef.current, nameRef.current);
        }
      })
      .catch(() => {
        setConnectionState('offline');
        setRoomError('Could not connect to the room. Check your connection and try again.');
      });

  }, [name]);

  useEffect(() => () => {
    const connection = connectionRef.current;
    connectionRef.current = null;
    connection?.stop();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const nextRoomId = roomFromPath();
      roomIdRef.current = nextRoomId;
      setRoomId(nextRoomId);
      setRoom(null);
      setRoomError('');
      if (nextRoomId && connectionRef.current?.state === 'Connected') {
        joinExistingRoom(connectionRef.current, nextRoomId, name);
      } else if (connectionRef.current?.state === 'Connected') {
        connectionRef.current.invoke('LeaveRoom').catch(() => {});
      }
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [name]);

  async function joinExistingRoom(connection, id, displayName) {
    try {
      const currentRoom = await connection.invoke('JoinRoom', id, displayName, avatarIndexRef.current);
      setRoom(currentRoom);
      setRoomError('');
    } catch (error) {
      setRoom(null);
      setRoomError(error.message || 'This room could not be opened.');
    }
  }

  async function createRoom(connection, teamName, displayName, selectedDeckId) {
    try {
      const createdRoom = await connection.invoke('CreateRoom', teamName, displayName, avatarIndexRef.current, selectedDeckId);
      roomIdRef.current = createdRoom.roomId;
      window.history.pushState({}, '', `/room/${createdRoom.roomId}`);
      setRoomId(createdRoom.roomId);
      setRoom(createdRoom);
      setRoomError('');
      setDialog(null);
    } catch (error) {
      setNotice(error.message || 'Could not create that room.');
    }
  }

  function handleCreateRoom(event) {
    event.preventDefault();
    const teamName = teamDraft.trim();
    if (!teamName) return;

    if (!name) {
      pendingRoomRef.current = { teamName, deckId };
      setProfileDraft('');
      setDialog('profile');
      return;
    }

    if (connectionRef.current?.state === 'Connected') {
      createRoom(connectionRef.current, teamName, name, deckId);
    } else {
      setNotice('Connecting to your room… try again in a moment.');
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    const nextName = profileDraft.trim();
    if (!nextName || nextName.length > 24) return;

    localStorage.setItem(PROFILE_KEY, nextName);
    localStorage.setItem(PROFILE_AVATAR_KEY, String(profileAvatarDraft));
    setName(nextName);
    setAvatarIndex(profileAvatarDraft);
    setDialog(null);
    if (!pendingRoomRef.current && connectionRef.current?.state === 'Connected' && roomIdRef.current) {
      await connectionRef.current.invoke('UpdateProfile', nextName, profileAvatarDraft).catch(() => {});
    }
  }

  function returnHome() {
    if (connectionRef.current?.state === 'Connected' && roomIdRef.current) {
      connectionRef.current.invoke('LeaveRoom').catch(() => {});
    }
    window.history.pushState({}, '', '/');
    roomIdRef.current = null;
    setRoomId(null);
    setRoom(null);
    setRoomError('');
  }

  function closeLandingDialog() {
    pendingRoomRef.current = null;
    setDialog(null);
  }

  function closeRoomDialog() {
    if (!name) {
      returnHome();
      return;
    }
    setDialog(null);
  }

  async function performRoomAction(method, ...args) {
    if (connectionRef.current?.state !== 'Connected') {
      setNotice('The room is reconnecting. Give it a second and try again.');
      return false;
    }

    try {
      await connectionRef.current.invoke(method, ...args);
      if (method === 'ResetRound' || method === 'SetObserver') setMyVote(null);
      setDialog(null);
      return true;
    } catch (error) {
      setNotice(error.message || 'That action could not be completed.');
      return false;
    }
  }

  async function copyInvite() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}`);
      setNotice('Invite link copied. Go forth and estimate.');
    } catch {
      setNotice('Copying was blocked by your browser. You can copy the link from the address bar.');
    }
  }

  const openProfile = () => {
    setProfileDraft(name);
    setProfileAvatarDraft(avatarIndex);
    setDialog('profile');
  };

  if (!roomId) {
    return (
      <>
        <LandingPage
          name={name}
          avatarIndex={avatarIndex}
          teamDraft={teamDraft}
          setTeamDraft={setTeamDraft}
          deckId={deckId}
          setDeckId={setDeckId}
          onCreate={handleCreateRoom}
          onProfile={openProfile}
          connectionState={connectionState}
        />
        {dialog && <Dialog
          type={dialog}
          name={profileDraft}
          setName={setProfileDraft}
          avatarIndex={profileAvatarDraft}
          setAvatarIndex={setProfileAvatarDraft}
          onSave={saveProfile}
          onClose={closeLandingDialog}
          required={!name}
        />}
        {notice && <Toast message={notice} onClose={closeNotice} />}
      </>
    );
  }

  return (
    <>
      {room ? (
        <RoomPage
          room={room}
          roomId={roomId}
          name={name}
          avatarIndex={avatarIndex}
          participantId={connectionRef.current?.connectionId}
          selectedVote={myVote}
          connectionState={connectionState}
          onHome={returnHome}
          onProfile={openProfile}
          onCopyInvite={copyInvite}
          onVote={async (vote) => {
            if (await performRoomAction('CastVote', vote)) setMyVote(vote);
          }}
          onSetObserver={(isObserver) => performRoomAction('SetObserver', isObserver)}
          onReveal={() => setDialog('reveal')}
          onReset={() => setDialog('reset')}
        />
      ) : (
        <RoomLoading roomError={roomError} connectionState={connectionState} onHome={returnHome} />
      )}
      {dialog && <Dialog
        type={dialog}
        name={profileDraft}
        setName={setProfileDraft}
        avatarIndex={profileAvatarDraft}
        setAvatarIndex={setProfileAvatarDraft}
        onSave={saveProfile}
        onClose={closeRoomDialog}
        required={!name}
        onConfirm={() => performRoomAction(dialog === 'reveal' ? 'RevealVotes' : 'ResetRound')}
      />}
      {notice && <Toast message={notice} onClose={closeNotice} />}
    </>
  );
}

function Brand({ compact = false }) {
  return (
    <a className={`brand ${compact ? 'brand-compact' : ''}`} href="/" aria-label="Sprint Club home">
      <span className="brand-mark" aria-hidden="true"><span /><span /><span /></span>
      <span className="brand-name">sprint<span>club</span></span>
    </a>
  );
}

function LandingPage({ name, avatarIndex, teamDraft, setTeamDraft, deckId, setDeckId, onCreate, onProfile, connectionState }) {
  const selectedDeck = CARD_DECKS.find((deck) => deck.id === deckId) ?? CARD_DECKS[0];

  return (
    <div className="landing-shell">
      <header className="topbar landing-topbar">
        <Brand />
        <div className="topbar-right">
          <span className="topbar-note"><span className="green-dot" /> Free for your whole team</span>
          <button className="profile-chip" onClick={onProfile}>
            <span className="profile-avatar">{AVATARS[avatarIndex]}</span>
            <span>{name || 'Set your name'}</span>
            <span className="chevron">⌄</span>
          </button>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero-copy">
          <div className="eyebrow">THE LITTLE TOOL FOR BIG ESTIMATES</div>
          <h1>Good teams<br />don’t <span className="scribble">guess.</span></h1>
          <p className="hero-subtitle">Make planning feel less like a meeting and more like a team sport. Cards, consensus, and just enough chaos.</p>
          <form className="create-form" onSubmit={onCreate}>
            <label htmlFor="team-name">Give your room a name</label>
            <div className="create-input-row">
              <input
                id="team-name"
                value={teamDraft}
                maxLength={48}
                onChange={(event) => setTeamDraft(event.target.value)}
                placeholder="e.g. The Ship-It Squad"
                required
              />
              <button className="button button-primary" type="submit">Create a room <span>↗</span></button>
            </div>
            <div className="card-set-field">
              <label htmlFor="card-set">Planning card set</label>
              <select id="card-set" value={deckId} onChange={(event) => setDeckId(event.target.value)}>
                {CARD_DECKS.map((deck) => <option key={deck.id} value={deck.id}>{deck.name}</option>)}
              </select>
            </div>
            <div className="card-set-preview" role="group" aria-label={`${selectedDeck.name} card preview`} aria-live="polite">
              <span className="card-set-preview-label">Example cards</span>
              {selectedDeck.cards.map((card) => <span className="card-set-preview-card" key={card}>{card}</span>)}
            </div>
            <div className="form-footnote"><span>↳</span> No account, no fuss. Your room link is your invite.</div>
          </form>
          <div className="landing-trust"><span className="avatar-stack"><i>🦊</i><i>🐸</i><i>🐼</i></span><span>Made for teams who build things together.</span></div>
        </section>

        <section className="hero-art" aria-label="A preview of planning poker cards">
          <div className="art-orbit orbit-one" /><div className="art-orbit orbit-two" />
          <div className="floating-note note-top">zero meetings harmed</div>
          <div className="preview-card card-back"><span className="card-back-label">SPRINT<br />CLUB</span></div>
          <div className="preview-card card-face"><span className="card-corner">5</span><span className="card-value">5</span><span className="card-corner bottom">5</span></div>
          <div className="floating-note note-bottom"><span>☕</span> coffee counts as a vote</div>
          <div className="art-caption"><span className="caption-line" /> A little less “it depends” <span className="caption-line" /></div>
        </section>

        <section className="feature-strip">
          <Feature icon="↗" title="One link, whole team" description="Invite everyone. No account needed." />
          <Feature icon="◉" title="Votes stay secret" description="Until the big reveal, obviously." />
          <Feature icon="☺" title="Made for real humans" description="Even the one who always says 8." />
        </section>
      </main>
      <footer className="landing-footer"><span>SPRINT CLUB © 2026</span><span>Less guessing. More shipping.</span><span className={`connection-label ${connectionState === 'connected' ? 'is-online' : ''}`}><span className="green-dot" /> {connectionState === 'connected' ? 'Rooms are ready' : 'Getting things ready'}</span></footer>
    </div>
  );
}

function Feature({ icon, title, description }) {
  return <article className="feature-item"><span className="feature-icon">{icon}</span><div><h2>{title}</h2><p>{description}</p></div></article>;
}

function RoomPage({ room, roomId, name, avatarIndex, participantId, selectedVote, connectionState, onHome, onProfile, onCopyInvite, onVote, onSetObserver, onReveal, onReset }) {
  const [vibeDay, setVibeDay] = useState(currentUtcDay);
  const ownParticipant = room.participants.find((participant) => participant.id === participantId);
  const votingParticipants = room.participants.filter((participant) => !participant.isObserver);
  const observers = room.participants.filter((participant) => participant.isObserver);
  const ownVote = ownParticipant?.hasVoted ?? false;
  const votedCount = votingParticipants.filter((participant) => participant.hasVoted).length;
  const revealedNumericVotes = room.isRevealed ? numericVotes(votingParticipants) : [];
  const average = room.isRevealed ? averageVote(revealedNumericVotes) : '0';
  const cards = room.cards;
  const vibe = VIBE_CARDS[vibeDay % VIBE_CARDS.length];

  useEffect(() => {
    const now = new Date();
    const nextUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
    const timeout = window.setTimeout(() => setVibeDay(currentUtcDay()), nextUtcDay - now.getTime());
    return () => window.clearTimeout(timeout);
  }, [vibeDay]);

  return (
    <div className="workspace">
      <aside className="sidebar">
        <div className="sidebar-top"><Brand compact /><span className="workspace-switch">⌄</span></div>
        <div className="sidebar-section-label">YOUR WORKSPACE <button aria-label="Create another room" onClick={onHome}>＋</button></div>
        <button className="workspace-room active"><span className="room-name">{room.teamName}</span><span className="room-menu">···</span></button>
        <button className="add-room" onClick={onHome}><span>＋</span> New team room</button>
        <div className="sidebar-separator" />
        <div className="sidebar-section-label">TODAY’S VIBE</div>
        <div className="vibe-card"><span className="vibe-emoji">{vibe.emoji}</span><p>{vibe.firstLine}<br />{vibe.secondLine}</p></div>
      </aside>

      <div className="workspace-main">
        <header className="room-topbar">
          <div className="breadcrumbs"><span>Workspace</span><b>/</b><strong>{room.teamName}</strong></div>
          <div className="room-top-actions">
            <span className={`live-status ${connectionState === 'connected' ? '' : 'is-waiting'}`}><i /> {connectionState === 'connected' ? 'Live room' : 'Reconnecting'}</span>
            <button className="profile-chip room-profile" onClick={onProfile}><span className="profile-avatar">{AVATARS[avatarIndex]}</span><span>{name}</span><span className="chevron">⌄</span></button>
          </div>
        </header>

        <main className="room-content">
          <section className="room-heading">
            <div><div className="eyebrow room-eyebrow"><span className="green-dot" /> PLANNING POKER <span className="heading-dot">·</span> ROOM OPEN</div><h1>{room.teamName}</h1><p>Pick a card. Trust your gut.</p></div>
          </section>

          <section className="invite-banner"><div className="invite-icon">↗</div><div className="invite-copy"><strong>Good things are better with the whole team.</strong><span>Anyone with your link can jump right in.</span></div><button onClick={onCopyInvite}>Copy invite link <span>⧉</span></button></section>

          <div className="room-grid">
            <section className="voting-panel panel">
              <h2>{room.isRevealed ? 'The cards are on the table.' : 'What’s the estimate?'}</h2>
              <div className="card-table">
                {(!ownParticipant?.isObserver || room.isRevealed) && <div className="table-caption">{room.isRevealed ? 'THE GREAT UNVEILING' : 'YOUR GUT FEELING, PLEASE'}</div>}
                {ownParticipant?.isObserver ? <div className="observer-notice"><span>👀</span><strong>You’re observing this round.</strong><small>Your seat is saved in the crew list.</small></div> : <>
                  <div className="vote-deck" aria-label="Choose your estimate">
                    {cards.map((vote) => <button key={vote} className={`vote-card ${(ownParticipant?.vote ?? selectedVote) === vote ? 'selected' : ''} ${vote === '☕' ? 'coffee-card' : ''}`} onClick={() => onVote(vote)} aria-pressed={(ownParticipant?.vote ?? selectedVote) === vote}>
                      <span className="vote-corner">{vote}</span><span className="vote-value">{vote}</span><span className="vote-corner vote-corner-bottom">{vote}</span>
                    </button>)}
                  </div>
                  <div className="deck-hint"><span>↖</span> Pick a card, any card <span>↗</span></div>
                </>}
              </div>
              <div className="voting-footer"><div className="vote-progress"><span className="progress-icon">{ownParticipant?.isObserver ? '👀' : ownVote ? '✓' : '↳'}</span><span>{ownParticipant?.isObserver ? 'You’re here to observe.' : ownVote ? 'You’re locked in.' : 'Your vote is private until reveal.'}</span><span className="progress-spacer" /><strong>{votedCount}/{votingParticipants.length}</strong><span>voted</span></div>
                <div className="round-actions"><button className="button button-outline" onClick={onReset}>↻ Reset round</button><button className="button button-dark" onClick={onReveal} disabled={!votedCount || room.isRevealed}>Reveal cards</button></div>
              </div>
            </section>

            <aside className="people-panel panel">
              <div className="people-heading"><div><span className="section-kicker">THE CREW</span><h2>In the room <span className="people-count">{room.participants.length}</span></h2></div><span className="people-live"><i /> LIVE</span></div>
              {ownParticipant && <div className="observer-toggle"><span>{ownParticipant.isObserver ? 'You’re observing; your presence won’t affect estimates.' : 'Voting with the crew this round.'}</span><button onClick={() => onSetObserver(!ownParticipant.isObserver)}>{ownParticipant.isObserver ? 'Switch to voting' : 'Become an observer'}</button></div>}
              <div className="participant-list">
                {votingParticipants.length > 0 && <div className="participant-group-label">VOTING MEMBERS</div>}
                {votingParticipants.map((participant) => <Participant key={participant.id} participant={participant} isSelf={participant.id === participantId} revealed={room.isRevealed} roundId={room.roundId} />)}
                {observers.length > 0 && <div className="participant-group-label">OBSERVERS</div>}
                {observers.map((participant) => <Participant key={participant.id} participant={participant} isSelf={participant.id === participantId} revealed={room.isRevealed} roundId={room.roundId} />)}
                {!room.participants.length && <div className="empty-people"><span>🍃</span><strong>It’s a little quiet in here.</strong><small>Share the room link and rally the crew.</small></div>}
              </div>
              <div className="people-footer"><span>🔒</span> Votes are secret until reveal</div>
            </aside>
          </div>

          <section className="bottom-note"><span className="note-illustration">☕</span><span><strong>Friendly reminder:</strong> estimates are a conversation starter, not a blood oath.</span></section>
          <section className="result-summary" aria-live="polite">
            <span>ROUND RESULT</span>
            <strong>{!room.isRevealed ? 'Team average: 0 (pending reveal)' : average === null ? 'No numeric cards to average.' : `Team average: ${average}`}</strong>
            <small>{room.isRevealed ? `Based on ${revealedNumericVotes.length} numeric vote${revealedNumericVotes.length === 1 ? '' : 's'}. Agreement is optional.` : 'The average is hidden until the cards are revealed.'}</small>
          </section>
        </main>
        <footer className="room-footer"><span><Brand compact /> <span>Built for humans who ship.</span></span><span>ROOM ID · {roomId.slice(0, 8).toUpperCase()}</span></footer>
      </div>
    </div>
  );
}

function Participant({ participant, isSelf, revealed, roundId }) {
  return (
    <div className={`participant ${isSelf ? 'is-self' : ''}`}>
      <span className="participant-avatar">{AVATARS[participant.avatarIndex] ?? AVATARS[0]}</span>
      <span className="participant-identity"><strong>{participant.name}{isSelf && <small>YOU</small>}</strong><span>{participant.isObserver ? 'Observing this round' : participant.hasVoted ? 'Made a choice' : waitingStatus(participant.id, roundId)}</span></span>
      {participant.isObserver ? <span className="observer-mark" aria-label="Observer">◉</span> : revealed && participant.hasVoted ? <span className="revealed-vote">{participant.vote}</span> : participant.hasVoted ? <span className="hidden-card" aria-label="Vote hidden" /> : <span className="waiting-mark">···</span>}
    </div>
  );
}

function waitingStatus(participantId, roundId) {
  let hash = 2166136261;
  for (const character of `${roundId}:${participantId}`) {
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  }

  return WAITING_STATUSES[(hash >>> 0) % WAITING_STATUSES.length];
}

function numericVotes(participants) {
  return participants
    .map(({ vote }) => vote === null ? Number.NaN : Number(vote))
    .filter(Number.isFinite);
}

function averageVote(votes) {
  if (!votes.length) return null;
  return (votes.reduce((sum, vote) => sum + vote, 0) / votes.length).toFixed(1).replace(/\.0$/, '');
}

function RoomLoading({ roomError, connectionState, onHome }) {
  return <main className="loading-screen"><Brand /><div className="loading-card"><h1>{roomError ? 'This room is out of office.' : 'Finding your room…'}</h1><p>{roomError || (connectionState === 'offline' ? 'Getting the room connection back.' : 'Warming up the cards and gathering the crew.')}</p><button className="button button-primary" onClick={onHome}>Back to Sprint Club <span>↗</span></button></div></main>;
}

function Dialog({ type, name, setName, avatarIndex, setAvatarIndex, onSave, onClose, required, onConfirm }) {
  const [showAllAvatars, setShowAllAvatars] = useState(false);
  const isProfile = type === 'profile';
  const isReveal = type === 'reveal';
  const heading = isProfile ? (name ? 'Make it yours.' : 'First, what should we call you?') : isReveal ? 'Ready for the big reveal?' : 'Fresh round, fresh opinions?';
  const description = isProfile
    ? 'Your name and avatar are saved in this browser, so you can jump back in next time.'
    : isReveal
      ? 'Everyone will see every card. Once the cat is out of the bag, there’s no putting it back.'
      : 'This clears all cards and starts a clean round for everyone in this room.';

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && !required && onClose()}>
      <section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <button
          className="dialog-close"
          type="button"
          onClick={onClose}
          aria-label={required ? 'Cancel and return to the start page' : 'Close dialog'}
        >×</button>
        <div className="dialog-icon">{isProfile ? '🙂' : isReveal ? '👀' : '↻'}</div>
        <h2 id="dialog-title">{heading}</h2><p>{description}</p>
        {isProfile ? <form onSubmit={onSave}>
          <label className="dialog-label" htmlFor="profile-name">YOUR NAME</label>
          <input id="profile-name" autoFocus maxLength={24} value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex" required />
          <small>Up to 24 characters. Keep it friendly.</small>
          <span className="dialog-label avatar-picker-label">CHOOSE YOUR AVATAR</span>
          <div id="avatar-options" className={`avatar-picker ${showAllAvatars ? 'expanded' : ''}`} role="group" aria-label="Choose your avatar">
            {AVATARS.map((avatar, index) => <button
              key={avatar}
              className={`avatar-option ${avatarIndex === index ? 'selected' : ''} ${index >= COMMON_AVATAR_COUNT ? 'additional' : ''}`}
              type="button"
              aria-label={`Select ${avatar} avatar`}
              aria-pressed={avatarIndex === index}
              onClick={() => setAvatarIndex(index)}
            >{avatar}</button>)}
          </div>
          <button className="avatar-picker-toggle" type="button" aria-expanded={showAllAvatars} aria-controls="avatar-options" onClick={() => setShowAllAvatars(!showAllAvatars)}>
            {showAllAvatars ? 'Show fewer avatars' : `Show all ${AVATARS.length} avatars`}
          </button>
          <button className="button button-dark dialog-submit" type="submit">Save my profile <span>↗</span></button>
        </form> : <div className="dialog-actions"><button className="button button-outline" onClick={onClose}>Not yet</button><button className="button button-dark" onClick={onConfirm}>{isReveal ? 'Reveal the cards' : 'Clear the cards'} {!isReveal && <span>↻</span>}</button></div>}
      </section>
    </div>
  );
}

function Toast({ message, onClose }) {
  useEffect(() => {
    const timeout = window.setTimeout(onClose, 3600);
    return () => window.clearTimeout(timeout);
  }, [message, onClose]);

  return <div className="toast" role="status">{message}<button onClick={onClose} aria-label="Dismiss message">×</button></div>;
}

export default App;