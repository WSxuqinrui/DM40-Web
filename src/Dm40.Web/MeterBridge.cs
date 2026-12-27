using System.Collections.Immutable;
using System.Text.Json.Serialization;
using Dm40.Protocol;
using Dm40.Transport;
using Windows.Devices.Bluetooth;
using Windows.Devices.Radios;

namespace Dm40.Web;

public sealed class MeterBridge : IDisposable
{
    public sealed record DeviceInfo(
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("mac")] string Mac,
        [property: JsonPropertyName("rssi")] int Rssi);

    public sealed record MeterSnapshot(
        [property: JsonPropertyName("state")] string State,
        [property: JsonPropertyName("devices")] ImmutableArray<DeviceInfo> Devices,
        [property: JsonPropertyName("device")] string Device,
        [property: JsonPropertyName("error")] string Error)
    {
        [JsonIgnore] internal ControlStatus Control { get; init; } = new(false, "");
    }

    internal sealed record ControlStatus(bool Pending, string Message);
    private sealed record PendingControl(string Name, byte[] Payload, string Kind, Task<bool> Write, long Deadline);

    public event Action<Measurement> Reading;
    public event Action<string, bool> Packet;
    public event Action Changed;

    private readonly object _gate = new();
    private readonly Queue<Action> _effects = new();
    private readonly Dictionary<string, DeviceInfo> _devices = new(StringComparer.OrdinalIgnoreCase);
    private MeterSnapshot _snapshot = new("disconnected", [], "", "");
    private BleMeterSource _source;
    private Timer _timer;
    private long _lastReading;
    private string _lastKind;
    private volatile PendingControl _pending;
    private long _nextControl, _nextRel;
    private bool _draining;
    private bool _disposed;

    public MeterSnapshot Snapshot
    {
        get { lock (_gate) return _snapshot; }
    }

    // Serialize side effects, including synchronous BLE callbacks, without calling
    // WinRT or subscribers under the state lock. Reentrant calls never wait on a drain.
    private void Update(Action change)
    {
        lock (_gate)
        {
            change();
            if (_draining || _effects.Count == 0) return;
            _draining = true;
        }

        while (true)
        {
            Action effect;
            lock (_gate)
            {
                if (!_effects.TryDequeue(out effect))
                {
                    _draining = false;
                    return;
                }
            }
            try { effect(); }
            catch (Exception ex) { System.Diagnostics.Trace.TraceError(ex.ToString()); }
        }
    }

    private void Publish(MeterSnapshot next)
    {
        if (next == _snapshot) return;
        _snapshot = next;
        _effects.Enqueue(() => Changed?.Invoke());
    }

    public void StartScan() => Update(() =>
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_snapshot.State != "disconnected") return;

        _devices.Clear();
        var source = _source = new BleMeterSource();
        source.DeviceFound += found => OnFound(source, found);
        Publish(new("scanning", [], "", ""));
        _timer = new Timer(_ => Update(() =>
        {
            if (_source == source) StopScanning();
        }), null, 10_000, Timeout.Infinite);
        _effects.Enqueue(() => _ = BeginScanAsync(source));
    });

    private async Task BeginScanAsync(BleMeterSource source)
    {
        try
        {
            var adapter = await BluetoothAdapter.GetDefaultAsync();
            if (adapter == null || !adapter.IsLowEnergySupported || !adapter.IsCentralRoleSupported)
                throw new InvalidOperationException("未找到支持 BLE 扫描的蓝牙适配器。");
            var radio = await adapter.GetRadioAsync();
            if (radio?.State is RadioState.Off or RadioState.Disabled)
                throw new InvalidOperationException("蓝牙未开启或已被禁用。");

            Update(() =>
            {
                if (_source == source && _snapshot.State == "scanning")
                    _effects.Enqueue(() => RunTransport(source, source.StartScan, "scanning"));
            });
        }
        catch (Exception ex)
        {
            Update(() =>
            {
                if (_source == source && _snapshot.State == "scanning")
                    Close(ex.Message);
            });
        }
    }

    private void OnFound(BleMeterSource source, DiscoveredDevice found) => Update(() =>
    {
        if (_source != source || _snapshot.State != "scanning" ||
            !found.Name.StartsWith("DM40", StringComparison.OrdinalIgnoreCase)) return;

        var device = new DeviceInfo(found.Name, found.MacAddress, found.Rssi);
        if (_devices.TryGetValue(device.Mac, out var old) && old == device) return;
        _devices[device.Mac] = device;
        Publish(_snapshot with { Devices = [.. _devices.Values], Error = "" });
    });

    public void StopScan() => Update(StopScanning);

    private void StopScanning()
    {
        if (_snapshot.State != "scanning") return;
        CancelTimer();
        var source = _source;
        // Cleanup must run even if another scan has already replaced _source.
        _effects.Enqueue(() => RunTransport(source, source.StopScan));
        // Keep this watcher's address type cache for the user's selection.
        Publish(_snapshot with { State = "disconnected" });
    }

    public void Connect(string mac) => Update(() =>
    {
        ObjectDisposedException.ThrowIf(_disposed, this);
        if (_snapshot.State is "connecting" or "connected") return;
        if (mac == null || !_devices.TryGetValue(mac.Trim(), out var device))
        {
            Publish(_snapshot with { Error = "请选择本轮扫描发现的 DM40。" });
            return;
        }

        StopScanning();
        var source = _source ??= new BleMeterSource();
        const int counts = 60000;
        Publish(_snapshot with { State = "connecting", Device = device.Name, Error = "", Control = new(false, "") });
        _timer = new Timer(_ => CheckStream(source), null, 1000, 1000);
        _lastReading = Environment.TickCount64;
        _effects.Enqueue(() => RunTransport(source, () =>
        {
            // StopScan itself emits Disconnected; subscribe only after it returns.
            source.StateChanged += state => OnState(source, state);
            source.FrameReceived += frame => OnFrame(source, frame, counts);
            source.Connect(device.Mac);
        }, "connecting"));
    });

    private void RunTransport(BleMeterSource source, Action operation, string requiredState = null)
    {
        lock (_gate)
            if (requiredState != null && (_source != source || _snapshot.State != requiredState)) return;
        try { operation(); }
        catch (Exception ex)
        {
            Update(() =>
            {
                if (_source == source) Close(ex.Message);
            });
        }
    }

    private void OnState(BleMeterSource source, ConnectionState state) => Update(() =>
    {
        if (_source != source)
        {
            // Connect is async void and can acquire handles or start its watchdog
            // after Disconnect. Release those too, never touching the new session.
            if (state is ConnectionState.Connected or ConnectionState.Measuring)
                _effects.Enqueue(source.Disconnect);
            return;
        }

        if (state == ConnectionState.Disconnected)
            Close(_snapshot.State == "connecting" ? "连接失败，请检查仪表及蓝牙状态。" : "蓝牙连接已断开。");
        else if (state == ConnectionState.Measuring && _snapshot.State == "connecting")
        {
            _lastReading = Environment.TickCount64;
            Publish(_snapshot with { State = "connected" });
        }
    });

    internal void Control(string name) => Update(() =>
    {
        var payload = MeterWire.Command(name);
        long now = Environment.TickCount64;
        if (_disposed || _snapshot.State != "connected" || _source == null ||
            _lastKind == null || now - _lastReading >= 3000)
            throw new InvalidOperationException("请连接仪表并等待有效测量数据。");
        if ((name is "auto-on" or "auto-off") && !HasManualRange(_lastKind))
            throw new InvalidOperationException("当前档位不支持手动量程。");
        if (_pending != null || now < _nextControl || (name == "rel" && now < _nextRel))
            throw new InvalidOperationException("操作过快或上一条命令尚未完成。");

        long deadline = now + 3000;
        var write = _source.SendCommand(payload, deadline);
        _pending = new(name, payload, _lastKind, write, deadline);
        Publish(_snapshot with { Control = new(true, $"{name}：正在发送。") });
    });

    private void CheckControl(Measurement reading = null)
    {
        var command = _pending;
        if (command == null) return;
        string result;
        if (Environment.TickCount64 >= command.Deadline)
        {
            _source.CancelCommand();
            result = "等待超时，未确认执行结果。";
        }
        else if (!command.Write.IsCompleted) return;
        else if (!command.Write.IsCompletedSuccessfully || !command.Write.Result)
            result = "蓝牙写入失败，请检查连接。";
        else if (command.Name == "rel")
            result = "已提交蓝牙写入，仪表无 REL 状态回读。";
        else if (command.Name is "auto-on" or "auto-off" && !HasManualRange(command.Kind))
            result = "已提交蓝牙写入，当前档位无法确认自动量程状态。";
        else if (Matches(command, reading))
            result = $"测量帧已确认：{reading.Kind} {reading.Range}，HOLD {(reading.Hold ? "开" : "关")}。";
        else
        {
            Publish(_snapshot with { Control = new(true, $"{command.Name}：已写入，等待测量帧确认。") });
            return;
        }
        _pending = null;
        long now = Environment.TickCount64;
        _nextControl = now + 600;
        if (command.Name == "rel") _nextRel = now + 3000;
        Publish(_snapshot with { Control = new(false, $"{command.Name}：{result}") });
    }

    // Fixed-function modes also display AUTO but have no manual range.
    private static bool HasManualRange(string kind) => MeterWire.SupportsAuto(kind);

    private static bool Matches(PendingControl command, Measurement reading)
    {
        if (reading == null) return false;
        switch (command.Name)
        {
            case "hold-on": case "hold-off":
                return reading.Hold == (command.Name == "hold-on");
            case "auto-on": case "auto-off":
                return reading.Kind == command.Kind &&
                    reading.Range.StartsWith("AUTO", StringComparison.Ordinal) == (command.Name == "auto-on");
            default:
                return reading.Kind == MeterWire.TargetKind(command.Payload[5]) &&
                    reading.Range.StartsWith("AUTO", StringComparison.Ordinal);
        }
    }

    private void OnFrame(BleMeterSource source, byte[] frame, int counts)
    {
        if (frame == null || frame.Length == 0) return;
        // A frame already being parsed when a write starts cannot confirm it.
        var pending = _pending;
        bool afterWrite = pending?.Write.IsCompletedSuccessfully == true;
        var measurement = MeasurementParser.Parse(frame, counts);
        Update(() =>
        {
            if (_source != source) return;
            if (measurement.CrcOk && measurement.IsValid)
            {
                _lastReading = Environment.TickCount64;
                _lastKind = measurement.Kind;
                // A physical mode change while waiting behind a read invalidates the confirmation.
                if (_pending is { } queued && queued.Kind != _lastKind && source.TryCancelQueuedCommand())
                {
                    _pending = null;
                    Publish(_snapshot with { Control = new(false, "档位已变化，控制命令未发送。") });
                }
                if (afterWrite && pending == _pending) CheckControl(measurement);
                if (_snapshot.State == "connecting")
                    Publish(_snapshot with { State = "connected" });
            }
            _effects.Enqueue(() => RunIfCurrent(source, () => Packet?.Invoke(measurement.Raw, measurement.CrcOk)));
            if (measurement.CrcOk && measurement.IsValid)
                _effects.Enqueue(() => RunIfCurrent(source, () => Reading?.Invoke(measurement)));
        });
    }

    private void RunIfCurrent(BleMeterSource source, Action notify)
    {
        lock (_gate)
            if (_source != source) return;
        notify();
    }

    private void CheckStream(BleMeterSource source) => Update(() =>
    {
        if (_source != source) return;
        long elapsed = Environment.TickCount64 - _lastReading;
        CheckControl();
        if (_snapshot.State == "connecting" && elapsed >= 45_000)
            Close("蓝牙连接超时。");
        else if (_snapshot.State == "connected" && elapsed >= 10_000)
            Close("连续 10 秒未收到有效测量数据，已断开。");
    });

    public void Disconnect() => Update(() => Close(""));

    private void CancelTimer()
    {
        _timer?.Dispose();
        _timer = null;
    }

    private void Close(string error)
    {
        CancelTimer();
        var source = _source;
        source?.CancelCommand();
        var control = new ControlStatus(false, _pending == null ? "" : $"{_pending.Name}：连接断开，执行结果未确认。");
        _pending = null;
        _lastKind = null;
        _nextControl = _nextRel = 0;
        _source = null;
        if (source != null)
        {
            _effects.Enqueue(source.StopScan);
            _effects.Enqueue(source.Disconnect);
        }
        Publish(_snapshot with { State = "disconnected", Device = "", Error = error, Control = control });
    }

    public void Dispose() => Update(() =>
    {
        if (_disposed) return;
        _disposed = true;
        Close("");
        _effects.Enqueue(() =>
        {
            Reading = null;
            Packet = null;
            Changed = null;
        });
    });
}
