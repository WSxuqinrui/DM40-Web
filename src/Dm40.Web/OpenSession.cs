namespace Dm40.Web;

internal sealed record OpenRequest(string Action, string Session, string Resource = "",
    string Command = "", GeneratorSettings Settings = null, bool Confirm = false);

internal sealed record OpenState
{
    public string Session { get; init; } = Guid.NewGuid().ToString("N");
    public bool Connected { get; init; }
    public string Resource { get; init; } = "";
    public string Identity { get; init; } = "";
    public string Meter { get; init; } = "";
    public string Power { get; init; } = "";
    public WaveData Wave { get; init; }
    public GeneratorSettings Generator { get; init; }
    public bool? Output { get; init; }
    public string Reply { get; init; } = "";
    public DateTimeOffset? MeterAt { get; init; }
    public DateTimeOffset? PowerAt { get; init; }
    public DateTimeOffset? WaveAt { get; init; }
    public DateTimeOffset? GeneratorAt { get; init; }
    public DateTimeOffset? UpdatedAt { get; init; }
}

// One owner for the physical link. Readers only see completed immutable snapshots.
internal sealed class OpenSession(Func<string, IScpiLink> open, Func<bool> bleActive) : IDisposable
{
    readonly object gate = new();
    volatile OpenState state = new();
    IScpiLink link;
    OpenInstrument instrument;
    public OpenState State => state;

    public void ExecuteStock(Action execute)
    {
        lock (gate)
        {
            if (state.Connected) throw new InvalidOperationException("请先在 OpenDM40 页断开连接。");
            execute();
        }
    }

    public OpenState Execute(OpenRequest request)
    {
        // Never queue a stale control command behind a slow read.
        if (!Monitor.TryEnter(gate)) throw new InvalidOperationException("仪表正忙，稍后再试。");
        try
        {
            if (request.Session != state.Session)
                throw new InvalidOperationException("连接已变化，请重新核对仪表。");
            if (request.Action == "disconnect") return Close();
            if (request.Action == "connect")
            {
                if (instrument != null || bleActive())
                    throw new InvalidOperationException("请先停止蓝牙扫描并断开现有仪表。");
                if (string.IsNullOrWhiteSpace(request.Resource))
                    throw new ArgumentException("请选择设备资源。");
                try
                {
                    link = open(request.Resource);
                    instrument = new OpenInstrument(link);
                    return state = new() { Connected = true, Identity = instrument.Identity,
                        Resource = request.Resource, UpdatedAt = DateTimeOffset.UtcNow };
                }
                catch
                {
                    Close();
                    throw;
                }
            }
            if (instrument == null) throw new InvalidOperationException("请先连接并识别 OpenDM40。");
            if (request.Action is "on" or "configure" && (!request.Confirm || request.Settings == null))
                throw new ArgumentException("请先确认完整的信号参数。");
            var next = state;
            switch (request.Action)
            {
                case "meter": next = state with { Meter = instrument.ReadMeter() }; break;
                case "power": next = state with { Power = instrument.ReadPower() }; break;
                case "wave": next = state with { Wave = instrument.ReadWave() }; break;
                case "query":
                    if (string.IsNullOrWhiteSpace(request.Command)) throw new ArgumentException("请输入查询指令。");
                    var (reply, output) = instrument.QueryResult(request.Command);
                    next = state with { Reply = reply, Output = output ?? state.Output };
                    break;
                case "generator":
                    next = ReadGenerator();
                    break;
                case "configure":
                    state = state with { Generator = null, Output = null, GeneratorAt = null };
                    // Configure already verified these settings and OUTP? in one readback.
                    next = state with { Generator = instrument.Configure(request.Settings), Output = false };
                    break;
                case "on":
                    if (state.Output != false || state.Generator != request.Settings ||
                        instrument.ReadGenerator() != request.Settings || instrument.ReadOutput())
                    {
                        state = state with { Generator = null, Output = null, GeneratorAt = null };
                        throw new InvalidOperationException("输出状态或参数已变化，请重新读取后再确认。");
                    }
                    state = state with { Output = null };
                    instrument.SetOutput(true);
                    next = state with { Output = true };
                    break;
                case "off":
                    state = state with { Output = null };
                    instrument.SetOutput(false);
                    next = state with { Output = false };
                    break;
                default: throw new ArgumentException("不支持的操作。");
            }
            var now = DateTimeOffset.UtcNow;
            // An update in one panel must not make a previous capture look fresh.
            return state = next with {
                UpdatedAt = now,
                MeterAt = request.Action == "meter" ? now : next.MeterAt,
                PowerAt = request.Action == "power" ? now : next.PowerAt,
                WaveAt = request.Action == "wave" ? now : next.WaveAt,
                GeneratorAt = request.Action is "generator" or "configure" or "on" ? now : next.GeneratorAt
            };
        }
        catch (Exception ex) when (ex is not (ArgumentException or InvalidOperationException))
        {
            Close();
            throw new InvalidOperationException("通信中断或响应异常，请核实仪表实际输出并重新连接。"+ex.Message, ex);
        }
        finally { Monitor.Exit(gate); }
    }

    OpenState ReadGenerator() => state with { Generator = instrument.ReadGenerator(), Output = instrument.ReadOutput() };

    OpenState Close()
    {
        var old = link;
        instrument = null;
        link = null;
        state = new();
        old?.Dispose();
        return state;
    }

    public void Dispose() { lock (gate) Close(); }
}
