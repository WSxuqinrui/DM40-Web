using Dm40.Protocol;
using Dm40.Web;
using System.Text.Json;
using System.Text;

var options = new JsonSerializerOptions(JsonSerializerDefaults.Web);
int total = 0;
var valid = new HashSet<int>();
for (int i = 0; i < 65536; ++i)
{
    var tag = (byte)(i >> 8);
    var scale = (byte)i;
    byte[] frame = [0xdf,5,3,9,11,tag,0xcd,6,4,scale,8,0,80,2,71,51,0];
    frame[^1] = (byte)-frame.Sum(b => (int)b);
    var m = MeasurementParser.Parse(frame);
    if (!m.IsValid) continue;
    valid.Add(tag);
    ++total;
    if (!m.CrcOk || !m.Hold || !m.Locked || !m.Charging || !MeterWire.IsMode(m.Kind))
        throw new Exception($"Incorrect flags: {i}");
    var row = new LogEntry(new DateTime(2026,1,1), m.NormValue.Value, m.DisplayUnit, m.Kind, m.Range);
    if (!LogEntry.TryParse(row.Encode(), out var parsed) || Math.Abs(parsed.Value-row.Value)>1e-10*Math.Abs(row.Value))
        throw new Exception("CSV round trip failed");
    if (args.Contains("--json")) Console.WriteLine(JsonSerializer.Serialize(m,options));
}
if(valid.Count!=64)throw new Exception("Missing mode");
foreach(var c in "vdc vac adc aac res diode cap cont hz temp hold-on hold-off auto-on auto-off rel".Split(' '))
{
    var cmd=MeterWire.Command(c);
    if(cmd.Length!=6 || cmd[0]!=0xaf || (cmd[3]==6 && !MeterWire.IsMode(MeterWire.TargetKind(cmd[5]))))throw new Exception(c);
}
Console.Error.WriteLine($"{total} measurement frames, {valid.Count} mode flags and 15 commands passed.");

var bridge = new MeterBridge();
var temp = Path.Combine(Path.GetTempPath(), "DM40-MeterCheck-" + Guid.NewGuid().ToString("N"));
using var session = new MonitorSession(bridge, temp);
JsonElement State() => JsonSerializer.SerializeToElement(session.Read(new Cursor()), options);
string Export() => Encoding.UTF8.GetString(session.Export()).TrimStart('\uFEFF').TrimEnd();
var failures = new List<string>();
void Check(bool ok, string explanation) { if (!ok) failures.Add(explanation); }

var csv = LogEntry.Header + "\r\n" +
    "2026-01-01 12:00:00.000,1.23456789012345,µA,ADC,AUTO,30.1,-2,high\r\n" +
    "2026-01-01 12:00:01.000,1200,kΩ,RES,AUTO,,,\r\n" +
    "2026-01-01 12:00:01.000,1400,kΩ,RES,AUTO,,,";
session.Load(csv, false);
var snapshot = State();
Check(Export() == csv, "CSV export lost precision or auxiliary fields");
Check(snapshot.GetProperty("samples")[0].GetProperty("value").GetDouble() == 1.23456789012345e6,
    "Microampere prefix not applied");
session.Execute(new("seek", Value: 0));
Check(State().GetProperty("position").GetInt32() == 1 && Export() == csv, "Seek truncated replay export");
session.Execute(new("seek", Value: 1000));
var stats = State().GetProperty("stats");
Check(stats.GetProperty("count").GetInt32() == 2 && Math.Abs(stats.GetProperty("mean").GetDouble() - 1.3) < 1e-10,
    "Seek did not include equal timestamps or reset mode statistics");
foreach (var bad in new[] { "NaN,-2,high", "30.1,Inf,high", "30.1,-2,=1" })
{
    try { session.Load(csv.Replace("30.1,-2,high", bad), false); failures.Add("Invalid auxiliary data accepted"); }
    catch (FormatException) { }
}
session.Load(csv, false);
session.Execute(new("connect", "fixture"));
session.Execute(new("disconnect"));
Check(State().GetProperty("total").GetInt32() == 3, "Failed BLE connection deleted previous replay");
session.Load(LogEntry.Header + "\n2026-01-01 12:00:00.000,3.2e-12,F,CAP,AUTO,,,", false);
Check(State().GetProperty("samples")[0].GetProperty("text").GetString() == "3.2E-12",
    "Very small readings displayed as zero");

var big = new StringBuilder(LogEntry.Header + "\n");
for (int i = 0; i < 100000; ++i)
    big.Append($"2026-01-01 12:00:00.000,{i},V,VDC,AUTO,,,\n");
session.Load(big.ToString(), false);
var timer = System.Diagnostics.Stopwatch.StartNew();
var before = GC.GetAllocatedBytesForCurrentThread();
for (int i = 0; i < 10; ++i) session.Execute(new("seek", Value: 0));
Console.Error.WriteLine($"10 large seeks: {timer.ElapsedMilliseconds} ms, {GC.GetAllocatedBytesForCurrentThread() - before} B allocated");
snapshot = State();
Check(snapshot.GetProperty("samples").GetArrayLength() == 6000 &&
    snapshot.GetProperty("samples")[0].GetProperty("value").GetDouble() == 94000 &&
    snapshot.GetProperty("stats").GetProperty("mean").GetDouble() == 49999.5,
    "Large replay lost samples or statistics");

var reading = new Measurement { Raw = "01", CrcOk = true, IsValid = true, Kind = "RES", Range = "AUTO",
    DisplayUnit = "kΩ", DisplayValue = 1.2, ValueText = "1.200", NormValue = 1200 };
session.Execute(new("connect", "fixture"));
bridge.BadPacket();
bridge.Emit(reading);
snapshot = State();
Check(snapshot.GetProperty("source").GetString() == "live" &&
    snapshot.GetProperty("frames").GetArrayLength() == 2 && snapshot.GetProperty("failures").GetInt32() == 1 &&
    snapshot.GetProperty("total").GetInt32() == 1,
    "Successful connection lost initial packets or retained previous samples");
var client = new Cursor();
session.Read(client);
bridge.Emit(new Measurement { Raw = "03", CrcOk = true, IsValid = true, Kind = "VDC", Range = "AUTO",
    DisplayUnit = "V", DisplayValue = 2, ValueText = "2.0000", NormValue = 2 });
bridge.Emit(reading);
var delta = JsonSerializer.SerializeToElement(session.Read(client), options);
Check(!delta.GetProperty("reset").GetBoolean() && delta.GetProperty("samples").GetArrayLength() == 2 &&
    delta.GetProperty("stats").GetProperty("count").GetInt32()==1, "Mode changes should only send new samples");
session.Execute(new("clear"));
bridge.Emit(reading);
for (int i = 0; i < 100000; ++i) bridge.Emit(reading);
Check(State().GetProperty("total").GetInt32() == 100001 &&
    Export().Count(c => c == '\n') == 100000, "Live counter incorrectly limited by chart or export buffer");
try
{
    session.Execute(new("record"));
    bridge.Emit(reading);
    bridge.Emit(new Measurement { Raw = "02", CrcOk = true, IsValid = true, Kind = "RES", Range = "AUTO",
        DisplayUnit = "kΩ", ValueText = "OL" });
    snapshot = State();
    Check(snapshot.GetProperty("recordedCount").GetInt32() == 1 && snapshot.GetProperty("total").GetInt32() == 100003,
        "Overload must be counted as a sample but omitted from recordings");
    session.Execute(new("clear"));
    bridge.Emit(reading);
    bridge.Disconnect();
    snapshot = State();
    Check(!snapshot.GetProperty("recording").GetBoolean() && snapshot.GetProperty("recordedCount").GetInt32() == 2 &&
        snapshot.GetProperty("total").GetInt32() == 1 && File.ReadAllLines(session.LastRecording()).Length == 3,
        "Clearing live history interrupted the recording or disconnect did not close it");
    var liveExport = Export();
    session.Execute(new("connect", "fixture"));
    bridge.Disconnect();
    Check(Export() == liveExport, "Failed reconnection deleted previous live data");
}
finally
{
    session.Execute(new("finish"));
    if (Directory.Exists(temp))
    {
        foreach (var path in Directory.GetFiles(temp,"DM40-*.csv")) File.Delete(path);
        Directory.Delete(temp);
    }
}
if (failures.Count != 0) throw new Exception(string.Join("\n", failures));
Console.Error.WriteLine("Replay, CSV, connection and recording checks passed.");

// Simulate notifications and failed connection attempts without Windows BLE hardware.
namespace Dm40.Web
{
    sealed class MeterBridge
    {
        internal record ControlStatus(bool Pending, string Message);
        internal record Device(string Mac);
        internal record MeterSnapshot(string State, Device[] Devices, ControlStatus Control);
        public MeterSnapshot Snapshot { get; private set; } = new("disconnected", [new("fixture")], new(false, ""));
        public event Action<Measurement> Reading;
        public event Action<string, bool> Packet;
        public event Action Changed;
        void Change(string state) { Snapshot = Snapshot with { State = state }; Changed?.Invoke(); }
        public void StartScan() => Change("scanning");
        public void StopScan() => Change("disconnected");
        public void Connect(string mac) => Change("connecting");
        public void Disconnect() => Change("disconnected");
        public void BadPacket() => Packet?.Invoke("00", false);
        public void Control(string name) => throw new NotSupportedException();
        public void Emit(Measurement reading)
        {
            if (Snapshot.State == "connecting") Change("connected");
            Packet?.Invoke(reading.Raw, reading.CrcOk);
            Reading?.Invoke(reading);
        }
    }
}
