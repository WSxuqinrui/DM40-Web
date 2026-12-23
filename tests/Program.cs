using Dm40.Protocol;
using Dm40.Web;
using System.Text.Json;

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
