using System.Globalization;
using System.Text;
using System.Text.Json.Serialization;
using Dm40.Protocol;

namespace Dm40.Web;

record Command(string Action, string Mac = "", double Value = 0,
    [property: JsonPropertyName("command")] string ControlName = "");
class Cursor { public long Id, Revision=-1, LastSend, Packet; public int Epoch=-1; }
record Sample(long Id, long Time, double? Value, string Text, string Mode, string Unit, string Range, double? Si);
record Frame(long Id,long Time,string Hex,bool Ok);

sealed class MonitorSession : IDisposable
{
    readonly MeterBridge bridge;
    readonly object gate = new();
    readonly Queue<Sample> history = new();
    readonly Queue<Sample> recent = new();
    readonly Queue<Frame> packets = new();
    readonly Timer timer;
    readonly string demo = File.ReadAllText(Path.Combine(AppContext.BaseDirectory,"sample.csv"));
    List<LogEntry> rows = new();
    string source, message="";
    int epoch, position, segmentCount, failures;
    long sequence, revision, packetId, anchor;
    double speed=1, playhead, min, max, mean;
    bool playing;
    Measurement live;
    StreamWriter writer;
    string lastFile;


    public MonitorSession(MeterBridge b) {
        bridge=b;
        Load(demo,true);
        bridge.Reading+=Reading;
        bridge.Packet+=OnPacket;
        bridge.Changed+=Changed;
        timer=new Timer(_=>Tick(),null,60,60);
    }
    void Changed(){
        lock(gate){
            if(bridge.Snapshot.State=="disconnected" && source=="live"){
                live=null;
                StopRecording();
            }
            revision++;
        }
    }
    void OnPacket(string hex,bool ok){
        lock(gate){
            if(source!="live")return;
            packets.Enqueue(new(++packetId,DateTimeOffset.Now.ToUnixTimeMilliseconds(),hex,ok));
            if(packets.Count>250)packets.Dequeue();
            if(!ok)failures++;
            revision++;
        }
    }
    void Reading(Measurement m){
        lock(gate){
            if(source!="live" || bridge.Snapshot.State!="connected")return;
            live=m;
            Add(new(++sequence,DateTimeOffset.Now.ToUnixTimeMilliseconds(),m.DisplayValue,m.ValueText,m.Kind,m.DisplayUnit,m.Range,m.NormValue));
        }
    }
    Sample last;
    void Add(Sample point){
        if(last==null || last.Mode!=point.Mode || last.Unit!=point.Unit){
            segmentCount=0;
            epoch++;
        }
        last=point;
        history.Enqueue(point);
        recent.Enqueue(point);
        if(recent.Count>6000)recent.Dequeue();
        if(history.Count>100000) history.Dequeue();
        if(point.Value is double v){
            if(++segmentCount==1)min=max=mean=v;
            else{min=Math.Min(v,min);max=Math.Max(v,max);mean+=(v-mean)/segmentCount;}
            if(writer!=null){
                try{writer.WriteLine(Line(point));}
                catch(IOException){message="录制写入失败，请检查磁盘。";StopRecording();}
            }
        }
        revision++;
    }
    void Reset(){
        history.Clear();recent.Clear();last=null;live=null;packets.Clear();failures=0;
        epoch++;segmentCount=position=0;playhead=0;playing=false;message="";revision++;
    }
    static string Line(Sample s) => new LogEntry(DateTimeOffset.FromUnixTimeMilliseconds(s.Time).LocalDateTime,
        s.Si.Value, s.Unit, s.Mode, s.Range).Encode();
    void AppendReplay(){
        var row=rows[position++];
        var display=row.Value*MeterWire.Factor(row.Unit);
        Add(new(++sequence,new DateTimeOffset(row.Timestamp).ToUnixTimeMilliseconds(),display,
            display.ToString("0.0000####",CultureInfo.InvariantCulture),row.Mode,row.Unit,row.Range,row.Value));
    }
    public void Load(string csv,bool sample){
        using var reader=new StringReader(csv);
        if(reader.ReadLine()?.TrimStart('\uFEFF')!=LogEntry.Header)throw new FormatException("表头不匹配，请选择 DM40 导出的 CSV。");
        var list=new List<LogEntry>();
        while(reader.ReadLine() is string line){
            if(string.IsNullOrWhiteSpace(line))continue;
            if(!LogEntry.TryParse(line,out var r) || !double.IsFinite(r.Value) || Math.Abs(r.Value)>1e18
               || !MeterWire.IsMode(r.Mode) || r.Timestamp.Year<1970
               || !SafeField(r.Unit) || !SafeField(r.Range) || (list.Count>0 && r.Timestamp<list[^1].Timestamp))
                throw new FormatException($"第 {list.Count+2} 行无效，或时间未按升序排列。");
            list.Add(r);
            if(list.Count>100000)throw new FormatException("回放最多支持 100000 个样本。");
        }
        if(list.Count==0)throw new FormatException("没有可回放的样本。");
        lock(gate){
            if(bridge.Snapshot.State!="disconnected")throw new InvalidOperationException("请先停止扫描或断开仪表。");
            Reset();rows=list;source=sample?"demo":"csv";speed=1;
            while(position<rows.Count) AppendReplay();
            playhead=Duration;
        }
    }
    static bool SafeField(string s)=>s.Length<=32 && (s.Length==0 || char.IsLetterOrDigit(s[0]) || "°Ωµμ%".Contains(s[0])) && !s.Any(char.IsControl);
    double Duration=>rows.Count==0?0:(rows[^1].Timestamp-rows[0].Timestamp).TotalMilliseconds;
    void Tick(){
        lock(gate){
            if(!playing)return;
            var now=Environment.TickCount64;
            playhead=Math.Min(Duration,playhead+(now-anchor)*speed);anchor=now;
            while(position<rows.Count && (rows[position].Timestamp-rows[0].Timestamp).TotalMilliseconds<=playhead)AppendReplay();
            if(position==rows.Count){playing=false;revision++;}
        }
    }
    void StopRecording(){
        try{writer?.Dispose();}catch(IOException){message="录制文件未完整写入。";}
        writer=null;
    }
    public void Execute(Command c){
        if(c.Action=="demo"){Load(demo,true);return;}
        lock(gate){
            var snap=bridge.Snapshot;
            switch(c.Action){
                case "scan":
                    if(snap.State!="disconnected")throw new InvalidOperationException("当前无法扫描。");
                    bridge.StartScan();break;
                case "stopScan":bridge.StopScan();break;
                case "connect":
                    if(snap.State is "connected" or "connecting" || !snap.Devices.Any(d=>d.Mac==c.Mac))
                        throw new InvalidOperationException("请选择扫描到的仪表。");
                    Reset();source="live";rows.Clear();bridge.Connect(c.Mac);break;
                case "disconnect":bridge.Disconnect();StopRecording();break;
                case "control":
                    if(source!="live")throw new InvalidOperationException("回放时不能控制仪表。");
                    bridge.Control(c.ControlName);
                    break;
                case "clear":
                    if(source!="live")throw new InvalidOperationException("回放时不能清除样本。");
                    Reset();break;
                case "record":
                    if(snap.State!="connected" || writer!=null)throw new InvalidOperationException("需要连接仪表且未在录制。");
                    var dir=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"DM40Web","Recordings");
                    Directory.CreateDirectory(dir);
                    var path=Path.Combine(dir,$"DM40-{DateTime.Now:yyyyMMdd-HHmmss-fff}.csv");
                    try{
                        writer=new StreamWriter(new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.Read),new UTF8Encoding(true)){AutoFlush=true};
                        writer.WriteLine(LogEntry.Header);lastFile=path;
                    }catch(Exception ex) when(ex is IOException or UnauthorizedAccessException){
                        StopRecording();throw new InvalidOperationException("不能创建录制文件。");
                    }
                    break;
                case "finish":StopRecording();break;
                case "play" when rows.Count>0:
                    if(position==rows.Count)Reset();
                    playing=true;anchor=Environment.TickCount64;Tick();break;
                case "pause":playing=false;break;
                case "speed" when c.Value is 0.5 or 1 or 2 or 4 or 10:
                    Tick();speed=c.Value;break;
                case "seek" when rows.Count>0:
                    var resume=playing;
                    Reset();playhead=Math.Clamp(c.Value,0,Duration);
                    while(position<rows.Count && (rows[position].Timestamp-rows[0].Timestamp).TotalMilliseconds<=playhead)AppendReplay();
                    anchor=Environment.TickCount64;playing=resume && position<rows.Count;break;
                default:throw new InvalidOperationException("此操作不适用于当前状态。");
            }
            revision++;
        }
    }
    public object Read(Cursor cursor){
        lock(gate){
            var now=Environment.TickCount64;
            if(cursor.Revision==revision && now-cursor.LastSend<(playing?300:2500))return null;
            bool reset=cursor.Epoch!=epoch || sequence-cursor.Id>recent.Count;
            var samples=reset?recent.ToArray():recent.Where(s=>s.Id>cursor.Id).ToArray();
            var frames=packets.Where(p=>reset || p.Id>cursor.Packet).ToArray();
            cursor.Revision=revision;cursor.LastSend=now;cursor.Epoch=epoch;cursor.Id=sequence;cursor.Packet=packetId;
            var snapshot=bridge.Snapshot;
            return new {reset,samples,frames,source,playing,speed,position,total=rows.Count,playhead,duration=Duration,
                bridge=snapshot,control=source=="live"?snapshot.Control:new MeterBridge.ControlStatus(false,""),
                failures,recording=writer!=null,recorded=lastFile!=null && writer==null,
                stats=new {min,max,mean,count=segmentCount},message,
                deviceInfo=live==null?null:new {live.BatteryLevel,live.Charging,live.Hold,live.Locked,live.SecondaryText,live.SecondaryUnit,live.ThirdText,live.ThirdUnit}};
        }
    }
    public byte[] Export(){
        Sample[] data;
        lock(gate)data=history.Where(s=>s.Si.HasValue).ToArray();
        if(data.Length==0)throw new InvalidOperationException("没有有效读数。");
        var csv=new StringBuilder("\uFEFF"+LogEntry.Header+"\r\n");
        foreach(var point in data)csv.Append(Line(point)).Append("\r\n");
        return Encoding.UTF8.GetBytes(csv.ToString());
    }
    public string LastRecording(){
        lock(gate)return writer==null && lastFile!=null?lastFile:throw new InvalidOperationException("暂无已完成的录制。");
    }
    public void Dispose(){
        timer.Dispose();
        bridge.Reading-=Reading;bridge.Packet-=OnPacket;bridge.Changed-=Changed;
        lock(gate)StopRecording();
    }
}
