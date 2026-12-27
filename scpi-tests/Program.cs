using System.Globalization;
using Dm40.Web;

CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("de-DE");
int checks = 0;
void Check(bool ok)
{
    if (!ok) throw new Exception($"Check {checks + 1} failed");
    checks++;
}

void Reject<T>(Action action) where T : Exception
{
    try { action(); }
    catch (T) { checks++; return; }
    throw new Exception($"Expected {typeof(T).Name}");
}

const string id = "Alientek,DM40C,0123456789ABCDEF01234567,opendm40 0.2.0";
foreach (string bad in new[] { "", id.Replace("DM40C", "DM40X"), id.Replace("opendm40", "notopendm40"),
                               "HEWLETT-PACKARD,34401A,0,opendm40 0.2.0", id + ",extra", id.Replace("0123", "ZZ") })
    Reject<InvalidDataException>(() => new OpenInstrument(new Fake(bad)));
foreach (char model in "ABC")
{
    var device = new Fake(id.Replace("DM40C", $"DM40{model}"));
    Check(new OpenInstrument(device).Identity == device.Values["*IDN?"] && device.Trace.SequenceEqual(["*IDN?"]));
}

var link = new Fake(id);
var instrument = new OpenInstrument(link);
Check(instrument.ReadMeter() == "直流电压  1.25 V");
link.Values["CONF?"] = "TEMP";
link.Values["UNIT:TEMP?"] = "F";
Reject<InvalidOperationException>(() => instrument.ReadMeter());
link.Values["FUNC?"] = "TEMP";
Check(instrument.ReadMeter() == "温度  1.25 °F");
link.Values["FETC?"] = "+9.91E37";
Check(instrument.ReadMeter().Contains("无有效读数"));
link.Values["FETC?"] = "+9.9E37";
Check(instrument.ReadMeter().EndsWith("OL"));
Reject<InvalidOperationException>(() => instrument.ReadPower());
Check(!link.Trace.Contains("FETC:POW:ALL?"));
link.Values["FUNC?"] = "\"POW\"";
Check(instrument.ReadPower().Contains("P(W)=12  S(VA)=13  Q(var)=无有效读数"));
link.Values["FETC:POW:ALL?"] = "1,2";
Reject<InvalidDataException>(() => instrument.ReadPower());

link.Trace.Clear();
link.Payload[0] = 128;
link.Payload[1] = 130;
var wave = instrument.ReadWave();
Check(wave.Volts.Length == 400 && wave.Step == 0.001 && wave.Origin == -0.1);
Check(wave.Volts[0] == -1 && wave.Volts[1] == 0);
Check(link.Trace.SequenceEqual(["WAV:POIN SCR", "WAV:PRE?", "WAV:DATA?"]));
link.Values["WAV:PRE?"] = "1,0,400,1,1E-6,0,0,0.25,1,512";
link.Payload = new byte[800];
link.Payload[0] = 2;
link.Payload[1] = 2;
Check(instrument.ReadWave().Volts[0] == 1.5);
link.Payload = new byte[799];
Reject<InvalidDataException>(() => instrument.ReadWave());
foreach (string bad in new[] { "", "0,2,400,1,1,0,0,1,0,0", "0,0,400,1,NaN,0,0,1,0,0", "0,0,399,1,1,0,0,1,0,0" })
{
    link.Values["WAV:PRE?"] = bad;
    Reject<InvalidDataException>(() => instrument.ReadWave());
}

Check(instrument.Query(":sour:freq?") == "1E3");
link.Trace.Clear();
foreach (string bad in new[] { "OUTP ON", "*IDN?;OUTP ON", "READ?\r\n", "MEAS:VOLT?", "WAV:DATA?", "SYST:ERR?", "DBG:BOOT?", "OUTP?\0" })
    Reject<ArgumentException>(() => instrument.Query(bad));

var s = new GeneratorSettings("SIN", 1000, 1.5, 1.25, 50);
var inconsistent = new Fake(id);
foreach (string offset in new[] { "0.74", "2.26" })
{
    inconsistent.Values["SOUR:VOLT:OFFS?"] = offset;
    Reject<InvalidDataException>(() => new OpenInstrument(inconsistent).ReadGenerator());
}
inconsistent.Values["SOUR:VOLT?"] = "2.222223";
inconsistent.Values["SOUR:VOLT:OFFS?"] = "1.111111";
Check(new OpenInstrument(inconsistent).ReadGenerator().Amplitude == 2.222223);
foreach (var bad in new[] { s with { Shape = "SIN;OUTP ON" }, s with { Frequency = 0 }, s with { Frequency = 1.1 },
    s with { Frequency = 50001 }, s with { Shape = "SQU", Frequency = 10000001 }, s with { Frequency = double.NaN },
    s with { Amplitude = -1 }, s with { Amplitude = 3.01 }, s with { Offset = 0.74 }, s with { Offset = 2.26 },
    s with { Offset = double.PositiveInfinity }, s with { Duty = -1 }, s with { Duty = 101 },
    s with { Shape = "SQU", Frequency = 1000000 } })
    Reject<ArgumentException>(() => instrument.Configure(bad));
Check(link.Trace.Count == 0);

link.Values["OUTP?"] = "1";
Reject<InvalidOperationException>(() => instrument.Configure(s));
link.Values["OUTP?"] = "?";
Reject<InvalidDataException>(() => instrument.Configure(s));
Check(link.Trace.SequenceEqual(["OUTP?", "OUTP?"]));
link.Values["OUTP?"] = "0";
link.Trace.Clear();
instrument.Configure(s);
Check(link.Trace.SequenceEqual(["OUTP?", "SOUR:FUNC SIN;SOUR:FREQ 1000;SOUR:VOLT:OFFS AUTO;SOUR:VOLT 1.5;SOUR:VOLT:OFFS 1.25;SOUR:FUNC:SQU:DCYC 50",
    "SOUR:FUNC?", "SOUR:FREQ?", "SOUR:VOLT?", "SOUR:VOLT:OFFS?", "SOUR:FUNC:SQU:DCYC?", "OUTP?"]));
Reject<InvalidDataException>(() => instrument.Configure(s with { Offset = 1 }));
link.Values["SOUR:FUNC?"] = "SQU";
link.Values["SOUR:VOLT?"] = "3";
link.Values["SOUR:VOLT:OFFS?"] = "1.5";
link.Values["SOUR:FREQ?"] = "9.523810E6";
link.Values["SOUR:FUNC:SQU:DCYC?"] = "52.38";
instrument.Configure(new("SQU", 9500000, 3, 1.5, 50));
Reject<InvalidDataException>(() => instrument.Configure(new("SQU", 10000000, 3, 1.5, 50)));
link.Trace.Clear();
Reject<InvalidDataException>(() => instrument.SetOutput(true));
link.Values["OUTP?"] = "1";
instrument.SetOutput(true);
link.Values["OUTP?"] = "0";
instrument.SetOutput(false);
Check(link.Trace.SequenceEqual(["OUTP ON", "OUTP?", "OUTP ON", "OUTP?", "OUTP OFF", "OUTP?"]));
var deviceLink = new Fake(id);
deviceLink.Values["OUTP?"] = "0";
bool stockBusy = true;
using (var session = new OpenSession(_ => deviceLink, () => stockBusy))
{
    var start = new OpenRequest("connect", session.State.Session, "fake");
    Reject<InvalidOperationException>(() => session.Execute(start));
    Check(deviceLink.Trace.Count == 0);
    stockBusy = false;
    var token = session.Execute(start).Session;
    Check(deviceLink.Trace.SequenceEqual(["*IDN?"]));
    Reject<InvalidOperationException>(() => session.ExecuteStock(() => throw new Exception("BLE accessed")));
    Reject<InvalidOperationException>(() => session.Execute(start));
    var sample = session.Execute(new("meter", token));
    var read = session.Execute(new("generator", token));
    Check(sample.MeterAt != null && read.MeterAt == sample.MeterAt && read.WaveAt == null);
    Check(read.Generator == s && read.Output == false);
    deviceLink.Trace.Clear();
    deviceLink.Values["OUTP?"] = "1";
    var query = session.Execute(new("query", token, Command: " :outp? "));
    Check(query.Output == true && query.Reply == "1" && query.GeneratorAt == read.GeneratorAt);
    Check(session.Execute(new("query", token, Command: "FETC?")).Output == true);
    deviceLink.Values["OUTP?"] = "0";
    Check(session.Execute(new("query", token, Command: "OUTP?")).Output == false);
    Check(deviceLink.Trace.SequenceEqual(["OUTP?", "FETC?", "OUTP?"]));
    deviceLink.Trace.Clear();
    var configured = session.Execute(new("configure", token, Settings: s, Confirm: true));
    Check(configured.Generator == s && configured.Output == false && deviceLink.Trace.Count == 8);
    var enable = new OpenRequest("on", token, Settings: s);
    Reject<ArgumentException>(() => session.Execute(enable));
    Reject<ArgumentException>(() => session.Execute(enable with { Action = "configure" }));
    deviceLink.Values["SOUR:FREQ?"] = "500";
    Reject<InvalidOperationException>(() => session.Execute(enable with { Confirm = true }));
    Check(!deviceLink.Trace.Contains("OUTP ON") && session.State.Output == null);
    deviceLink.Values["SOUR:FREQ?"] = "1000";
    session.Execute(new("generator", token));
    deviceLink.FollowOutput = true;
    Check(session.Execute(enable with { Confirm = true }).Output == true);
    Check(session.Execute(new("off", token)).Output == false);
    deviceLink.Payload = new byte[2];
    Reject<InvalidOperationException>(() => session.Execute(new("wave", token)));
    Check(!session.State.Connected && session.State.Session != token && deviceLink.Closed);
    Reject<InvalidOperationException>(() => session.Execute(enable with { Confirm = true }));
    session.ExecuteStock(() => stockBusy = true);
    Check(stockBusy);
}
Console.WriteLine($"PASS: {checks} OpenDM40 fake-link checks");

sealed class Fake(string id) : IScpiLink
{
    public readonly List<string> Trace = [];
    public byte[] Payload = new byte[400];
    public readonly Dictionary<string, string> Values = new()
    {
        ["*IDN?"] = id, ["CONF?"] = "\"VOLT 6,0.001\"", ["FETC?"] = "+1.25E+00", ["FUNC?"] = "\"VOLT\"",
        ["FETC:POW:ALL?"] = "12,13,+9.91E37,0.9,12,1,50,1,300,12,1,1,0",
        ["WAV:PRE?"] = "0,0,400,1,0.001,0.1,200,0.5,-1,128",
        ["SOUR:FUNC?"] = "SIN", ["SOUR:FREQ?"] = "1E3", ["SOUR:VOLT?"] = "1.5",
        ["SOUR:VOLT:OFFS?"] = "1.25", ["SOUR:FUNC:SQU:DCYC?"] = "50"
    };
    public string Query(string line) { Trace.Add(line); return Values[line]; }
    public byte[] QueryBlock(string line) { Trace.Add(line); return Payload; }
    public bool FollowOutput, Closed;
    public void Write(string line)
    {
        Trace.Add(line);
        if (FollowOutput && line.StartsWith("OUTP ")) Values["OUTP?"] = line == "OUTP ON" ? "1" : "0";
    }
    public void Dispose() => Closed = true;
}
