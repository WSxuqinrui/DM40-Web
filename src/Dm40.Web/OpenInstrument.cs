using System.Buffers.Binary;
using System.Globalization;
using System.Text.RegularExpressions;

namespace Dm40.Web;

internal sealed class OpenInstrument
{
    private readonly IScpiLink link;
    public string Identity { get; }

    public OpenInstrument(IScpiLink link)
    {
        this.link = link;
        Identity = link.Query("*IDN?").Trim();
        if (!Regex.IsMatch(Identity, @"\AAlientek,DM40[ABC],[0-9A-F]{24},opendm40 [!-~]+\z",
                RegexOptions.IgnoreCase | RegexOptions.CultureInvariant) || Identity.Count(c => c == ',') != 3)
            throw new InvalidDataException("未识别到 OpenDM40 A/B/C，请检查设备及 IDN 仿真设置。");
    }

    private static double Number(string text)
    {
        if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out double n) || !double.IsFinite(n))
            throw new InvalidDataException("SCPI 数值无效。");
        return n;
    }

    private static string Display(string text) => Number(text) switch
    {
        9.9e37 => "OL",
        9.91e37 => "无有效读数",
        var n => n.ToString("G7", CultureInfo.InvariantCulture)
    };

    public string ReadMeter()
    {
        string config = link.Query("CONF?").Trim().Trim('"');
        if (string.IsNullOrWhiteSpace(config)) throw new InvalidDataException("未返回测量档位。");
        var mode = config.Split(' ')[0];
        var temperature = mode == "TEMP" ? link.Query("UNIT:TEMP?").Trim() : "";
        var value = Display(link.Query("FETC?"));
        if (link.Query("FUNC?").Trim().Trim('"') != mode)
            throw new InvalidOperationException("读取时仪表已切档，请重新读表。");
        (string label, string unit) = mode switch {
            "VOLT" or "VOLT:DC" => ("直流电压", "V"),
            "VOLT:AC" => ("交流电压", "V"),
            "VOLT:ACDC" => ("交直流电压", "V"),
            "VOLT:AUTO" => ("自动电压", "V"),
            "CURR" or "CURR:DC" => ("直流电流", "A"),
            "CURR:AC" => ("交流电流", "A"),
            "CURR:ACDC" => ("交直流电流", "A"),
            "CURR:AUTO" => ("自动电流", "A"),
            "RES" => ("电阻", "Ω"), "CONT" => ("通断", "Ω"),
            "DIOD" => ("二极管", "V"), "CAP" => ("电容", "F"),
            "FREQ" => ("频率", "Hz"), "POW" => ("有功功率", "W"),
            "TEMP" when temperature is "C" or "F" => ("温度", "°" + temperature),
            _ => (config, "")
        };
        return value is "OL" or "无有效读数" ? $"{label}  {value}" : $"{label}  {value} {unit}".TrimEnd();
    }

    public string ReadPower()
    {
        if (link.Query("FUNC?").Trim().Trim('"') != "POW")
            throw new InvalidOperationException("请先在仪表上选择功率档。");
        string[] fields = link.Query("FETC:POW:ALL?").Split(',');
        string[] labels = ["P(W)", "S(VA)", "Q(var)", "PF", "Vrms(V)", "Irms(A)", "F(Hz)",
                           "E(Wh)", "t(s)", "Vdc(V)", "Idc(A)", "VAh", "Burden(V)"];
        if (fields.Length != labels.Length) throw new InvalidDataException("功率数据字段数不符。");
        return string.Join("  ", fields.Select((value, i) => $"{labels[i]}={Display(value)}"));
    }

    public WaveData ReadWave()
    {
        // Screen columns work during acquisition, unlike a full record.
        link.Write("WAV:POIN SCR");
        var p = link.Query("WAV:PRE?").Split(',').Select(Number).ToArray();
        if (p.Length != 10 || p[0] is not (0 or 1) || p[1] != 0 || p[2] != 400 || p[3] != 1 ||
            p[4] <= 0 || p[7] == 0)
            throw new InvalidDataException("屏幕波形前导信息无效。");

        var data = link.QueryBlock("WAV:DATA?");
        int stride = p[0] == 0 ? 1 : 2;
        var volts = new double[400];
        if (data.Length != volts.Length * stride) throw new InvalidDataException("波形数据长度不符。");
        for (int i = 0; i < volts.Length; i++)
        {
            int code = stride == 1 ? data[i] : BinaryPrimitives.ReadUInt16LittleEndian(data.AsSpan(i * 2));
            volts[i] = (code - p[9]) * p[7] + p[8];
            if (code > 1023 || !double.IsFinite(volts[i])) throw new InvalidDataException("波形数据无效。");
        }
        double origin = p[5] - p[6] * p[4];
        if (!double.IsFinite(origin)) throw new InvalidDataException("波形时间无效。");
        return new WaveData(volts, p[4], origin);
    }

    public GeneratorSettings ReadGenerator()
    {
        var s = new GeneratorSettings(link.Query("SOUR:FUNC?").Trim(), Number(link.Query("SOUR:FREQ?")),
            Number(link.Query("SOUR:VOLT?")), Number(link.Query("SOUR:VOLT:OFFS?")),
            Number(link.Query("SOUR:FUNC:SQU:DCYC?")));
        // The two independent NR3 replies can round in opposite directions.
        if (!InRange(s) || s.Offset < s.Amplitude / 2 - 1e-6 || s.Offset > 3 - s.Amplitude / 2 + 1e-6)
            throw new InvalidDataException("发生器回读超出范围。");
        return s;
    }

    public bool ReadOutput() => ParseOutput(link.Query("OUTP?"));

    private static bool ParseOutput(string reply) => reply.Trim() switch
    {
        "1" => true,
        "0" => false,
        _ => throw new InvalidDataException("无法确认输出状态。")
    };

    private static bool InRange(GeneratorSettings s) =>
        s.Shape is "SIN" or "TRI" or "RAMP" or "SQU" &&
        s.Frequency >= 1 && s.Frequency <= (s.Shape == "SQU" ? 10_000_000 : 50_000) &&
        s.Amplitude is >= 0 and <= 3 && s.Offset is >= 0 and <= 3 && s.Duty is >= 0 and <= 100;

    public GeneratorSettings Configure(GeneratorSettings settings)
    {
        ArgumentNullException.ThrowIfNull(settings);
        var s = settings with { Shape = settings.Shape?.ToUpperInvariant() };
        if (!InRange(s) || s.Frequency != Math.Truncate(s.Frequency) ||
            s.Offset < s.Amplitude / 2 || s.Offset > 3 - s.Amplitude / 2)
            throw new ArgumentOutOfRangeException(nameof(settings), "波形、频率、幅度、偏置或占空比不合法。");
        if (s.Frequency > 50_000 && (s.Amplitude != 3 || s.Offset != 1.5))
            throw new ArgumentException("50 kHz 以上方波为固定逻辑电平，请使用 3 Vpp、偏置 1.5 V。");
        if (ReadOutput()) throw new InvalidOperationException("请先关闭发生器输出。");

        // Clear the old offset constraint before setting Vpp. One SCPI message narrows the race with other hosts.
        link.Write(FormattableString.Invariant($"SOUR:FUNC {s.Shape};SOUR:FREQ {s.Frequency};SOUR:VOLT:OFFS AUTO;SOUR:VOLT {s.Amplitude:G9};SOUR:VOLT:OFFS {s.Offset:G9};SOUR:FUNC:SQU:DCYC {s.Duty:G9}"));
        var actual = ReadGenerator();
        if (ReadOutput() || actual.Shape != s.Shape || Math.Abs(actual.Amplitude - s.Amplitude) > 1e-6 ||
            Math.Abs(actual.Offset - s.Offset) > 1e-6 || !TimingMatches(s, actual))
            throw new InvalidDataException("发生器配置回读不符，请重新读取参数和输出状态。");
        return actual;
    }

    private static bool TimingMatches(GeneratorSettings s, GeneratorSettings actual)
    {
        // genplan.rs: DAC square tables have at least 40 samples; PWM uses a 200 MHz timer.
        double hz = s.Frequency, duty = s.Duty;
        double hzTolerance = hz * 0.001, dutyTolerance = s.Shape == "SQU" ? 1.26 : 0.011;
        if (hz > 50_000)
        {
            const double clock = 200_000_000;
            double div = Math.Floor(clock / hz);
            if (clock / div - hz > hz - clock / (div + 1)) div++;
            hz = clock / div;
            duty = Math.Floor(div * Math.Round(duty * 100, MidpointRounding.AwayFromZero) / 10000 + 0.5) * 100 / div;
            hzTolerance = hz * 1e-6;
            dutyTolerance = 0.011;
        }
        return Math.Abs(hz - actual.Frequency) <= hzTolerance && Math.Abs(duty - actual.Duty) <= dutyTolerance;
    }

    public void SetOutput(bool enabled)
    {
        link.Write(enabled ? "OUTP ON" : "OUTP OFF");
        if (ReadOutput() != enabled) throw new InvalidDataException("发生器输出状态回读不符。");
    }

    public string Query(string command) => QueryResult(command).Reply;

    public (string Reply, bool? Output) QueryResult(string command)
    {
        ArgumentNullException.ThrowIfNull(command);
        string key = command.Trim(' ').ToUpperInvariant();
        if (key.StartsWith(':')) key = key[1..];
        // MEAS? can change function; SYST:ERR? consumes the error queue. Never pass arbitrary headers through.
        string reply = key switch
        {
            "*IDN?" or "SYST:MOD?" or "SYST:TEMP?" or "SYST:ERR:COUN?" or "SYST:RAIL:STAT?" or
            "UNIT:TEMP?" or "CONF?" or "FUNC?" or "FETC?" or "READ?" or "FETC:POW:ALL?" or "POW:COUP?" or
            "SOUR:FUNC?" or "SOUR:FREQ?" or "SOUR:VOLT?" or "SOUR:VOLT:OFFS?" or
            "SOUR:FUNC:SQU:DCYC?" or "OUTP?" or "TRIG:STAT?" or "TIM:SCAL?" or
            "CHAN1:SCAL?" or "ACQ:SRAT?" or "WAV:PRE?" or "WAV:FORM?" or "WAV:POIN?" or
            "SCOP:MEAS:VPP?" or "SCOP:MEAS:VRMS?" or "SCOP:MEAS:FREQ?" => link.Query(key),
            _ => throw new ArgumentException("仅允许白名单内的单条只读 SCPI 查询。", nameof(command))
        };
        return (reply, key == "OUTP?" ? ParseOutput(reply) : null);
    }
}
