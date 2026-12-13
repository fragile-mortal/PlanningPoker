using System.Threading.RateLimiting;
using Microsoft.AspNetCore.SignalR;

namespace Planning_Poker.Hubs;

public sealed class PokerHubRateLimitFilter : IHubFilter
{
    private static readonly object LimitersKey = new();
    private const string RateLimitMessage = "You're doing that a bit quickly. Wait a moment and try again.";
    private const string RoomEntryRateLimitMessage = "Too many room attempts. Wait a moment before creating or joining another room.";

    public async Task OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        context.Context.Items[LimitersKey] = new ConnectionLimiters();
        await next(context);
    }

    public async Task OnDisconnectedAsync(
        HubLifetimeContext context,
        Exception? exception,
        Func<HubLifetimeContext, Exception?, Task> next)
    {
        if (context.Context.Items.TryGetValue(LimitersKey, out var value) && value is ConnectionLimiters limiters)
        {
            context.Context.Items.Remove(LimitersKey);
            limiters.Dispose();
        }

        await next(context, exception);
    }

    public async ValueTask<object?> InvokeMethodAsync(
        HubInvocationContext invocationContext,
        Func<HubInvocationContext, ValueTask<object?>> next)
    {
        if (!invocationContext.Context.Items.TryGetValue(LimitersKey, out var value) || value is not ConnectionLimiters limiters)
        {
            throw new HubException(RateLimitMessage);
        }

        if (invocationContext.HubMethodName is nameof(PokerHub.CreateRoom) or nameof(PokerHub.JoinRoom))
        {
            using var roomEntryLease = limiters.RoomEntries.AttemptAcquire();
            if (!roomEntryLease.IsAcquired)
            {
                throw new HubException(RoomEntryRateLimitMessage);
            }
        }

        using var invocationLease = limiters.Invocations.AttemptAcquire();
        if (!invocationLease.IsAcquired)
        {
            throw new HubException(RateLimitMessage);
        }

        return await next(invocationContext);
    }

    private sealed class ConnectionLimiters : IDisposable
    {
        public TokenBucketRateLimiter Invocations { get; } = CreateLimiter(30, 2, TimeSpan.FromSeconds(1));
        public TokenBucketRateLimiter RoomEntries { get; } = CreateLimiter(10, 1, TimeSpan.FromSeconds(6));

        public void Dispose()
        {
            Invocations.Dispose();
            RoomEntries.Dispose();
        }

        private static TokenBucketRateLimiter CreateLimiter(int tokenLimit, int tokensPerPeriod, TimeSpan replenishmentPeriod)
        {
            return new TokenBucketRateLimiter(new TokenBucketRateLimiterOptions
            {
                TokenLimit = tokenLimit,
                TokensPerPeriod = tokensPerPeriod,
                ReplenishmentPeriod = replenishmentPeriod,
                AutoReplenishment = true,
                QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
                QueueLimit = 0,
            });
        }
    }
}