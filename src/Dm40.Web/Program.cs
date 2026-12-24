using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Security.Cryptography;
using System.Text.Json;
using Dm40.Web;
using QRCoder;

var builder = WebApplication.CreateBuilder(new WebApplicationOptions {
    Args = args, ContentRootPath = AppContext.BaseDirectory, WebRootPath = "wwwroot"
});
builder.Logging.SetMinimumLevel(LogLevel.Warning);
int port = builder.Configuration.GetValue("port", 18440);
var local = IPAddress.Loopback;
var addresses = NetworkInterface.GetAllNetworkInterfaces()
    .Where(i => i.OperationalStatus == OperationalStatus.Up &&
        i.NetworkInterfaceType is NetworkInterfaceType.Ethernet or NetworkInterfaceType.Wireless80211)
    .SelectMany(i => i.GetIPProperties().UnicastAddresses)
    .Where(a => a.Address.AddressFamily == AddressFamily.InterNetwork && Private(a.Address));
var lan = addresses.FirstOrDefault(i => i.Address.ToString() == builder.Configuration["lan"]);
if (builder.Configuration["lan"] != null && lan == null)
    throw new InvalidOperationException("所选局域网地址不可用，请重新启动服务。");
builder.WebHost.ConfigureKestrel(k => {
    k.AddServerHeader = false;
    k.Limits.MaxRequestBodySize = 8 * 1024 * 1024;
    k.Listen(local, port);
    if (lan != null) k.Listen(lan.Address, port);
});
var app = builder.Build();
using var bridge = new MeterBridge();
using var meter = new MonitorSession(bridge);
using var open = new OpenSession(OpenTransport.Open, () => bridge.Snapshot.State != "disconnected");
string secret = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
string pin = RandomNumberGenerator.GetInt32(10000000,100000000).ToString();
string phone = lan == null ? null : $"http://{lan.Address}:{port}/";
const string key = "dm40_access";
var attempts = new System.Collections.Concurrent.ConcurrentDictionary<string,Queue<DateTime>>();
var json = new JsonSerializerOptions(JsonSerializerDefaults.Web);
app.Use(async (ctx,next) => {
    var remote = ctx.Connection.RemoteIpAddress;
    var host = ctx.Request.Host;
    bool here = IPAddress.IsLoopback(remote);
    bool atLan = lan != null && host.Host == lan.Address.ToString();
    if (host.Port != port || !(atLan || (here && host.Host is "localhost" or "127.0.0.1")) ||
        (!here && (!atLan || !Private(remote) || !SameNetwork(lan,remote)))) {
        ctx.Response.StatusCode=403;return;
    }
    string origin=ctx.Request.Headers.Origin;
    if ((origin != null && origin != $"http://{host}") ||
        ctx.Request.Headers["Sec-Fetch-Site"] == "cross-site" && ctx.Request.Path.StartsWithSegments("/api")) {
        ctx.Response.StatusCode=403;return;
    }
    ctx.Response.Headers["X-Content-Type-Options"]="nosniff";
    ctx.Response.Headers["Referrer-Policy"]="no-referrer";
    ctx.Response.Headers["Content-Security-Policy"]="default-src 'self'; connect-src 'self' ws://"+host+"; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'";
    ctx.Response.Headers.CacheControl="no-store";
    if(ctx.Request.Path.StartsWithSegments("/api")){
        if(ctx.Request.Method=="POST" && ctx.Request.Headers["X-DM40"]!="1"){ctx.Response.StatusCode=403;return;}
        if(!here && ctx.Request.Path!="/api/pair" && ctx.Request.Cookies[key]!=secret){ctx.Response.StatusCode=401;return;}
        if (!here && ctx.Request.Path.StartsWithSegments("/api/local")){ctx.Response.StatusCode=403;return;}
    }
    try { await next(); }
    catch (Exception ex) when (!ctx.Response.HasStarted && (ex is ArgumentException or InvalidOperationException or FormatException or JsonException or IOException or BadHttpRequestException)) {
        ctx.Response.StatusCode=400;
        await ctx.Response.WriteAsJsonAsync(new {error=ex is IOException ? "文件读写失败，请检查磁盘及权限" : ex.Message});
    }
});
app.UseWebSockets();
app.UseDefaultFiles();
app.UseStaticFiles();
app.MapPost("/api/pair",(HttpContext ctx, PairRequest body)=>{
    var queue=attempts.GetOrAdd(ctx.Connection.RemoteIpAddress.ToString(),_=>new());
    lock(queue){
        while(queue.TryPeek(out var t) && DateTime.UtcNow-t>TimeSpan.FromMinutes(1))queue.Dequeue();
        if(queue.Count>=8)return Results.StatusCode(429);
        if(body.Pin!=pin){queue.Enqueue(DateTime.UtcNow);return Results.Unauthorized();}
        queue.Clear();
    }
    ctx.Response.Cookies.Append(key,secret,new CookieOptions { HttpOnly=true, SameSite=SameSiteMode.Strict, Path="/api" });
    return Results.Ok();
});
app.MapGet("/api/info",(HttpContext ctx)=>new {local=IPAddress.IsLoopback(ctx.Connection.RemoteIpAddress)});
app.MapGet("/api/local/link",()=>{
    if(phone==null)return Results.Json(new {url="",pin="",qr=""});
    using var code = QRCodeGenerator.GenerateQrCode(phone+"#"+pin,QRCodeGenerator.ECCLevel.M);
    using var png = new PngByteQRCode(code);
    return Results.Json(new {url=phone,pin,qr="data:image/png;base64,"+Convert.ToBase64String(png.GetGraphic(8))});
});
app.MapGet("/api/opendm/state", () => open.State);
app.MapGet("/api/local/opendm/resources", () => new { resources = OpenTransport.List() });
app.MapPost("/api/local/opendm", (OpenRequest cmd) => open.Execute(cmd));
app.MapPost("/api/action", (Command cmd) => {
    if (cmd.Action is "scan" or "connect" or "control") open.ExecuteStock(() => meter.Execute(cmd));
    else meter.Execute(cmd);
    return Results.Ok();
});
app.MapPost("/api/upload",async (HttpRequest req)=>{
    using var reader=new StreamReader(req.Body);
    meter.Load(await reader.ReadToEndAsync(req.HttpContext.RequestAborted),false);
    return Results.Ok();
});
app.MapGet("/api/export",()=>Results.File(meter.Export(),"text/csv; charset=utf-8",$"DM40-{DateTime.Now:yyyyMMdd-HHmmss}.csv"));
app.MapGet("/api/recording",()=>Results.File(meter.LastRecording(),"text/csv; charset=utf-8","DM40-recording.csv"));
app.MapGet("/api/feed",async (HttpContext ctx)=>{
    if(!ctx.WebSockets.IsWebSocketRequest){ctx.Response.StatusCode=400;return;}
    using var ws=await ctx.WebSockets.AcceptWebSocketAsync();
    using var cancel=CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted, app.Lifetime.ApplicationStopping);
    var cursor = new Cursor();
    var close=ws.ReceiveAsync(new ArraySegment<byte>(new byte[64]),cancel.Token);
    try {
        while(!close.IsCompleted && ws.State==WebSocketState.Open && !cancel.IsCancellationRequested) {
            var state=meter.Read(cursor);
            if(state!=null) await ws.SendAsync(JsonSerializer.SerializeToUtf8Bytes(state,json),WebSocketMessageType.Text,true,cancel.Token);
            await Task.Delay(120,cancel.Token);
        }
        if (ws.State==WebSocketState.CloseReceived) await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure,"",cancel.Token);
    } catch(Exception ex) when(ex is OperationCanceledException or WebSocketException or IOException){}
    finally{cancel.Cancel();try{await close;}catch(Exception ex) when(ex is OperationCanceledException or WebSocketException or IOException){}}
});
Console.WriteLine($"DM40 Meter Studio   http://127.0.0.1:{port}/");
if(phone!=null) Console.WriteLine($"LAN: {phone}    PIN: {pin}");
Console.WriteLine("Ctrl+C to stop");
app.Run();

static bool Private(IPAddress ip){
    var b=ip.GetAddressBytes();
    return b.Length==4 && (b[0]==10 || (b[0]==192 && b[1]==168) || (b[0]==172 && b[1]>=16 && b[1]<=31));
}
static bool SameNetwork(UnicastIPAddressInformation nic,IPAddress remote){
    var host=nic.Address.GetAddressBytes();
    var guest=remote.GetAddressBytes();
    var mask=nic.IPv4Mask.GetAddressBytes();
    return Enumerable.Range(0,4).All(i=>(host[i]&mask[i])==(guest[i]&mask[i]));
}
record PairRequest(string Pin);

