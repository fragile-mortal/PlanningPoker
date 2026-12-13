# Sprint Club Planning Poker

A React planning-poker app hosted by ASP.NET Core. Create a team room, share its private link, and estimate together with live participant and vote status.

## Run locally

Requirements: .NET 10 SDK, Node.js, and npm.

```sh
dotnet run --project "Planning Poker/Planning Poker.csproj"
```

The .NET build runs the Vite production build automatically. Open the local URL printed by `dotnet run` and create a room. To publish, run:

```sh
dotnet publish "Planning Poker/Planning Poker.csproj" -c Release -o publish
```

Host the published ASP.NET Core app on a publicly reachable HTTPS endpoint to let teammates connect from other networks. SignalR uses the same origin as the site, so the web server or reverse proxy must allow WebSocket upgrades (SignalR can fall back to other transports when available).

## Verify room behavior

With the app running locally, run this from the repository root in another terminal:

```sh
npm --prefix frontend run test:integration
```

The integration test connects multiple clients and checks hidden votes, profile updates, reveal/reset, validation, room switching, and leave notifications.

## Rooms and profiles

- Room links are unlisted and act as bearer invites: anyone who has a link can join without an account.
- Display names are stored in the user's browser and can be changed from the profile menu.
- Vote values remain server-side until someone confirms reveal. Reset clears every vote after confirmation.
- Room state is held in the app process memory. Rooms and votes are lost when the server restarts, and a multi-instance deployment needs shared SignalR backplane and room storage to synchronize instances.
- This is suitable for lightweight team estimation, not sensitive or access-controlled planning data.