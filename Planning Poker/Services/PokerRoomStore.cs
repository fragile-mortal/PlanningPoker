using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;

namespace Planning_Poker.Services;

public sealed class PokerRoomStore
{
    public const int AvatarCount = 48;
    private const string DefaultDeckId = "fibonacci";
    private static readonly IReadOnlyList<CardDeck> Decks =
    [
        new CardDeck(DefaultDeckId, ["0", "1", "2", "3", "5", "8", "13", "21", "34", "55", "89", "?", "☕"]),
        new CardDeck("modified-fibonacci", ["0", "0.5", "1", "2", "3", "5", "8", "13", "21", "?", "☕"]),
        new CardDeck("t-shirt", ["XS", "S", "M", "L", "XL", "XXL", "?", "☕"]),
        new CardDeck("powers-of-two", ["0", "1", "2", "4", "8", "16", "32", "64", "?", "☕"]),
    ];
    private readonly ConcurrentDictionary<string, PokerRoom> _rooms = new();

    public RoomState CreateRoom(string teamName, string participantId, string participantName, int avatarIndex, string deckId)
    {
        var roomId = Guid.NewGuid().ToString("N");
        var room = new PokerRoom(roomId, teamName, GetDeck(deckId));
        _rooms.TryAdd(roomId, room);
        return JoinRoom(room, participantId, participantName, avatarIndex);
    }

    public RoomState JoinRoom(string roomId, string participantId, string participantName, int avatarIndex)
    {
        if (!_rooms.TryGetValue(roomId, out var room))
        {
            throw new HubException("This room could not be found. It may have expired after a server restart.");
        }

        return JoinRoom(room, participantId, participantName, avatarIndex);
    }

    public RoomState UpdateProfile(string roomId, string participantId, string name, int avatarIndex)
    {
        var room = GetRoom(roomId);
        lock (room.SyncRoot)
        {
            var participant = GetParticipant(room, participantId);
            participant.Name = name;
            participant.AvatarIndex = avatarIndex;
            return Snapshot(room);
        }
    }

    public RoomState CastVote(string roomId, string participantId, string vote)
    {
        var room = GetRoom(roomId);
        lock (room.SyncRoot)
        {
            var participant = GetParticipant(room, participantId);
            if (participant.IsObserver)
            {
                throw new HubException("Observers cannot vote. Switch back to a voting member to choose a card.");
            }

            if (!room.Deck.Cards.Contains(vote, StringComparer.Ordinal))
            {
                throw new HubException("That card is not in this deck.");
            }

            participant.Vote = vote;
            return Snapshot(room);
        }
    }

    public RoomState SetObserver(string roomId, string participantId, bool isObserver)
    {
        var room = GetRoom(roomId);
        lock (room.SyncRoot)
        {
            var participant = GetParticipant(room, participantId);
            participant.IsObserver = isObserver;
            if (isObserver)
            {
                participant.Vote = null;
            }

            return Snapshot(room);
        }
    }

    public RoomState Reveal(string roomId)
    {
        var room = GetRoom(roomId);
        lock (room.SyncRoot)
        {
            room.IsRevealed = true;
            return Snapshot(room);
        }
    }

    public RoomState Reset(string roomId)
    {
        var room = GetRoom(roomId);
        lock (room.SyncRoot)
        {
            room.IsRevealed = false;
            room.RoundId = Guid.NewGuid().ToString("N");
            foreach (var participant in room.Participants.Values)
            {
                participant.Vote = null;
            }

            return Snapshot(room);
        }
    }

    public RoomState? LeaveRoom(string roomId, string participantId)
    {
        if (!_rooms.TryGetValue(roomId, out var room))
        {
            return null;
        }

        lock (room.SyncRoot)
        {
            room.Participants.Remove(participantId);
            return Snapshot(room);
        }
    }

    private RoomState JoinRoom(PokerRoom room, string participantId, string participantName, int avatarIndex)
    {
        lock (room.SyncRoot)
        {
            room.Participants[participantId] = new PokerParticipant(participantId, participantName, avatarIndex);
            return Snapshot(room);
        }
    }

    private PokerRoom GetRoom(string roomId)
    {
        if (!_rooms.TryGetValue(roomId, out var room))
        {
            throw new HubException("This room is no longer available.");
        }

        return room;
    }

    private static CardDeck GetDeck(string deckId)
    {
        return Decks.FirstOrDefault(deck => deck.Id == deckId)
            ?? throw new HubException("Choose a card set from the available list.");
    }

    private static PokerParticipant GetParticipant(PokerRoom room, string participantId)
    {
        if (!room.Participants.TryGetValue(participantId, out var participant))
        {
            throw new HubException("Join the room before taking part in the vote.");
        }

        return participant;
    }

    private static RoomState Snapshot(PokerRoom room)
    {
        var participants = room.Participants.Values
            .OrderBy(participant => participant.Name, StringComparer.OrdinalIgnoreCase)
            .Select(participant => new ParticipantState(
                participant.Id,
                participant.Name,
                participant.AvatarIndex,
                participant.IsObserver,
                participant.Vote is not null,
                room.IsRevealed ? participant.Vote : null))
            .ToArray();

        return new RoomState(room.Id, room.TeamName, room.IsRevealed, room.RoundId, room.Deck.Id, room.Deck.Cards, participants);
    }

    private sealed class PokerRoom(string id, string teamName, CardDeck deck)
    {
        public string Id { get; } = id;
        public string TeamName { get; } = teamName;
        public CardDeck Deck { get; } = deck;
        public object SyncRoot { get; } = new();
        public Dictionary<string, PokerParticipant> Participants { get; } = new();
        public string RoundId { get; set; } = Guid.NewGuid().ToString("N");
        public bool IsRevealed { get; set; }
    }

    private sealed record CardDeck(string Id, IReadOnlyList<string> Cards);

    private sealed class PokerParticipant(string id, string name, int avatarIndex)
    {
        public string Id { get; } = id;
        public string Name { get; set; } = name;
        public int AvatarIndex { get; set; } = avatarIndex;
        public bool IsObserver { get; set; }
        public string? Vote { get; set; }
    }
}

public sealed record ParticipantState(string Id, string Name, int AvatarIndex, bool IsObserver, bool HasVoted, string? Vote);

public sealed record RoomState(string RoomId, string TeamName, bool IsRevealed, string RoundId, string DeckId, IReadOnlyList<string> Cards, IReadOnlyList<ParticipantState> Participants);