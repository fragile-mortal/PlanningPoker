using Microsoft.AspNetCore.SignalR;
using Planning_Poker.Services;

namespace Planning_Poker.Hubs;

public sealed class PokerHub(PokerRoomStore rooms) : Hub
{
    public async Task<RoomState> CreateRoom(string teamName, string displayName, int avatarIndex, string deckId)
    {
        var cleanTeamName = ValidateText(teamName, "Team name", 48);
        var cleanDisplayName = ValidateText(displayName, "Your name", 24);
        var cleanAvatarIndex = ValidateAvatarIndex(avatarIndex);
        var room = rooms.CreateRoom(cleanTeamName, Context.ConnectionId, cleanDisplayName, cleanAvatarIndex, deckId);
        await JoinGroup(room.RoomId);
        await Clients.Group(room.RoomId).SendAsync("RoomUpdated", room);
        return room;
    }

    public async Task<RoomState> JoinRoom(string roomId, string displayName, int avatarIndex)
    {
        var cleanRoomId = ValidateRoomId(roomId);
        var cleanDisplayName = ValidateText(displayName, "Your name", 24);
        var cleanAvatarIndex = ValidateAvatarIndex(avatarIndex);
        var room = rooms.JoinRoom(cleanRoomId, Context.ConnectionId, cleanDisplayName, cleanAvatarIndex);
        await JoinGroup(cleanRoomId);
        await Clients.Group(cleanRoomId).SendAsync("RoomUpdated", room);
        return room;
    }

    public async Task UpdateProfile(string displayName, int avatarIndex)
    {
        var roomId = CurrentRoomId();
        var cleanDisplayName = ValidateText(displayName, "Your name", 24);
        var cleanAvatarIndex = ValidateAvatarIndex(avatarIndex);
        var room = rooms.UpdateProfile(roomId, Context.ConnectionId, cleanDisplayName, cleanAvatarIndex);
        await Clients.Group(roomId).SendAsync("RoomUpdated", room);
    }

    public async Task CastVote(string vote)
    {
        var roomId = CurrentRoomId();
        var room = rooms.CastVote(roomId, Context.ConnectionId, vote);
        await Clients.Group(roomId).SendAsync("RoomUpdated", room);
    }


    public async Task SetObserver(bool isObserver)
    {
        var roomId = CurrentRoomId();
        var room = rooms.SetObserver(roomId, Context.ConnectionId, isObserver);
        await Clients.Group(roomId).SendAsync("RoomUpdated", room);
    }

    public async Task RevealVotes()
    {
        var roomId = CurrentRoomId();
        var room = rooms.Reveal(roomId);
        await Clients.Group(roomId).SendAsync("RoomUpdated", room);
    }

    public async Task ResetRound()
    {
        var roomId = CurrentRoomId();
        var room = rooms.Reset(roomId);
        await Clients.Group(roomId).SendAsync("RoomUpdated", room);
    }

    public async Task LeaveRoom()
    {
        var roomId = CurrentRoomId();
        Context.Items.Remove("roomId");
        var room = rooms.LeaveRoom(roomId, Context.ConnectionId);
        await Groups.RemoveFromGroupAsync(Context.ConnectionId, roomId);
        if (room is not null)
        {
            await Clients.Group(roomId).SendAsync("RoomUpdated", room);
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        if (Context.Items.TryGetValue("roomId", out var value) && value is string roomId)
        {
            var room = rooms.LeaveRoom(roomId, Context.ConnectionId);
            if (room is not null)
            {
                await Clients.Group(roomId).SendAsync("RoomUpdated", room);
            }
        }

        await base.OnDisconnectedAsync(exception);
    }

    private async Task JoinGroup(string roomId)
    {
        if (Context.Items.TryGetValue("roomId", out var value) && value is string previousRoomId && previousRoomId != roomId)
        {
            var previousRoom = rooms.LeaveRoom(previousRoomId, Context.ConnectionId);
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, previousRoomId);
            if (previousRoom is not null)
            {
                await Clients.Group(previousRoomId).SendAsync("RoomUpdated", previousRoom);
            }
        }

        Context.Items["roomId"] = roomId;
        await Groups.AddToGroupAsync(Context.ConnectionId, roomId);
    }

    private string CurrentRoomId()
    {
        if (Context.Items.TryGetValue("roomId", out var value) && value is string roomId)
        {
            return roomId;
        }

        throw new HubException("Join a room before using its planning poker cards.");
    }

    private static string ValidateRoomId(string roomId)
    {
        var cleanRoomId = roomId.Trim().ToLowerInvariant();
        if (cleanRoomId.Length != 32 || !cleanRoomId.All(Uri.IsHexDigit))
        {
            throw new HubException("This room link is not valid.");
        }

        return cleanRoomId;
    }

    private static string ValidateText(string value, string field, int maximumLength)
    {
        var cleanValue = value.Trim();
        if (cleanValue.Length is < 1 || cleanValue.Length > maximumLength)
        {
            throw new HubException($"{field} must be between 1 and {maximumLength} characters.");
        }

        return cleanValue;
    }

    private static int ValidateAvatarIndex(int avatarIndex)
    {
        if (avatarIndex < 0 || avatarIndex >= PokerRoomStore.AvatarCount)
        {
            throw new HubException("Choose an avatar from the available list.");
        }

        return avatarIndex;
    }
}