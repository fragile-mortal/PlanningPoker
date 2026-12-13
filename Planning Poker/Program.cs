using Planning_Poker.Hubs;
using Planning_Poker.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddSignalR();
builder.Services.AddSingleton<PokerRoomStore>();

var app = builder.Build();

app.UseDefaultFiles();
app.UseStaticFiles();
app.MapHub<PokerHub>("/pokerHub");
app.MapFallbackToFile("index.html");

app.Run();