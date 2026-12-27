#nullable enable
using System;
using System.Buffers.Binary;
using System.Globalization;

namespace Dm40.Protocol;

public sealed class Measurement
{
    public bool CrcOk { get; set; }
    public bool IsValid { get; set; }
    public bool Hold { get; set; }
    public bool Locked { get; set; }
    public bool Charging { get; set; }
    public int BatteryLevel { get; set; }
    public string Raw { get; set; } = "";
    public string Kind { get; set; } = "";
    public string Range { get; set; } = "";
    public string ValueText { get; set; } = "";
    public string DisplayUnit { get; set; } = "";
    public double? DisplayValue { get; set; }
    public double? NormValue { get; set; }
    public string SecondaryText { get; set; } = "";
    public string SecondaryUnit { get; set; } = "";
    public string ThirdText { get; set; } = "";
    public string ThirdUnit { get; set; } = "";
}

public static class MeterWire
{
    // The transport appends the checksum to this six-byte command.
    public static byte[] Command(string name)
    {
        var key = name;
        if (ModeSelector(key) is byte selector)
            return [0xAF, 0x05, 0x03, 0x06, 0x01, selector];

        return key switch
        {
            "hold-on"  => [0xAF, 0x05, 0x03, 0x04, 0x01, 1],
            "hold-off" => [0xAF, 0x05, 0x03, 0x04, 0x01, 0],
            "auto-on"  => [0xAF, 0x05, 0x03, 0x03, 0x01, 1],
            "auto-off" => [0xAF, 0x05, 0x03, 0x03, 0x01, 0],
            "rel"      => [0xAF, 0x05, 0x03, 0x05, 0x01, 1],
            _ => throw new InvalidOperationException($"Unknown DM40 command: {name}")
        };
    }

    private static byte? ModeSelector(string? key) => key switch
    {
        "vdc" => 0x28, "vac" => 0x68, "adc" => 0x31, "aac" => 0x71,
        "res" => 0x32, "cap" => 0x03, "diode" => 0x04, "cont" => 0x44,
        "hz" => 0x05, "temp" => 0x45,
        _ => null
    };

    public static bool IsMode(string kind) => SupportsAuto(kind) || kind is "CAP" or "DIODE" or "CONT" or "FREQ" or "TEMP";

    public static bool SupportsAuto(string kind) => kind?.ToUpperInvariant() is
        "VDC" or "VAC" or "VDC+AC" or "ADC" or "AAC" or "ADC+AC" or "RES" or "RES_ONLINE";

    public static double Factor(string unit) => unit switch
    {
        "uA" or "µA" or "μA" or "uF" or "µF" or "μF" => 1e6,
        "%" => 100,
        "mV" or "mA" or "mF" => 1e3,
        "nF" => 1e9,
        "kΩ" or "kHz" => 1e-3,
        "MΩ" => 1e-6,
        _ => 1
    };

    public static string TargetKind(byte selector) => DecodeMode(selector).Kind;

    internal static (string Kind, int AutoIndex) DecodeMode(byte selector)
    {
        int index = (selector >> 3) & 7;
        return (selector & 0xC7) switch
        {
            0x00 when index <= 6 => ("VDC", 5),
            0x40 when index <= 6 => ("VAC", 5),
            0x80 when index <= 6 => ("VDC+AC", 5),
            0x01 => ("ADC", 6),
            0x41 => ("AAC", 6),
            0x81 => ("ADC+AC", 6),
            0x02 when index <= 6 => ("RES", 6),
            0x42 when index <= 6 => ("RES_ONLINE", 6),
            0x03 when index == 0 => ("CAP", 0),
            0x04 when index == 0 => ("DIODE", 0),
            0x44 when index == 0 => ("CONT", 0),
            0x05 when index == 0 => ("FREQ", 0),
            0x45 when index == 0 => ("TEMP", 0),
            _ => ("", 0)
        };
    }
}

public static class MeasurementParser
{
    private readonly record struct Scale(string Unit, int Decimals)
    {
        public decimal Step => Decimals switch
        {
            1 => 0.1m, 2 => 0.01m, 3 => 0.001m, 4 => 0.0001m,
            _ => throw new InvalidOperationException("Invalid DM40 precision")
        };
    }

    private static Scale? Lookup(string kind, byte scale)
    {
        if (kind == "TEMP")
            return new Scale("°C", 1);

        int code = scale & 0xFE;
        string? unit = kind switch
        {
            "VDC" or "VAC" or "VDC+AC" or "DIODE" => code switch
            {
                0x04 => "mV",
                0x08 or 0x18 or 0x16 or 0x14 or 0x12 => "V",
                _ => null
            },
            "ADC" or "AAC" or "ADC+AC" => code switch
            {
                0x04 or 0x02 => "uA",
                0x16 or 0x14 => "mA",
                0x28 or 0x26 => "A",
                _ => null
            },
            "RES" or "RES_ONLINE" or "CONT" => code switch
            {
                0x04 or 0x02 => "Ω",
                0x18 or 0x16 or 0x14 => "kΩ",
                0x28 or 0x26 => "MΩ",
                _ => null
            },
            "FREQ" => code switch
            {
                0x06 or 0x04 or 0x02 => "Hz",
                0x18 or 0x16 or 0x14 => "kHz",
                _ => null
            },
            "CAP" => code switch
            {
                0x06 or 0x04 or 0x02 => "nF",
                0x16 or 0x14 or 0x12 => "uF",
                0x26 or 0x24 => "mF",
                _ => null
            },
            _ => null
        };
        // Bits 1..3 encode the number of fractional digits for all table scales.
        return unit == null ? null : new Scale(unit, (code >> 1) & 7);
    }

    private static (string Text, string Unit, double? Value) Read(
        byte[] frame, int channel, Scale? scale, bool signed = true)
    {
        if (scale is not Scale s)
            return ("", "", null);

        int count = BinaryPrimitives.ReadUInt16LittleEndian(frame.AsSpan(frame.Length - 3 - 2 * channel, 2));
        if (count == ushort.MaxValue)
            return ("OL", s.Unit, null);
        if (signed && (frame[^(8 + channel)] & 1) != 0)
            count = -count;

        decimal value = count * s.Step;
        return (value.ToString("F" + s.Decimals, CultureInfo.InvariantCulture), s.Unit, (double)value);
    }

    public static Measurement Parse(byte[] frame, int counts = 60000)
    {
        var result = new Measurement();
        if (frame == null)
            return result;
        result.Raw = BitConverter.ToString(frame).Replace('-', ' ');
        result.CrcOk = frame.Length > 0 && (frame.Sum(b => (int)b) & 255) == 0;
        if (frame.Length < 17 || frame[0] != 0xDF || frame[1] != 0x05 ||
            frame[2] != 0x03 || frame[3] != 0x09)
            return result;

        if (!result.CrcOk) return result;

        var (kind, autoIndex) = MeterWire.DecodeMode(frame[5]);
        if (kind.Length == 0 || Lookup(kind, frame[^8]) is not Scale primary)
            return result;

        int flags = frame[6];
        result.BatteryLevel = flags & 7;
        result.Charging = (flags & 0x08) != 0;
        result.Locked = (flags & 0x40) != 0;
        result.Hold = (flags & 0x80) != 0;
        result.Kind = kind;
        int index = (frame[5] >> 3) & 7;
        result.Range = index == autoIndex ? "AUTO" : index > autoIndex ? "AUTO+" :
            (primary.Step * counts).ToString("0.####", CultureInfo.InvariantCulture) + primary.Unit;
        (result.ValueText, result.DisplayUnit, result.DisplayValue) = Read(frame, 0, primary);
        result.NormValue = result.DisplayValue / MeterWire.Factor(primary.Unit);

        switch (kind)
        {
            case "DIODE":
                (result.SecondaryText, result.SecondaryUnit, _) = Read(frame, 1, new Scale("Ω", 1));
                break;
            case "TEMP":
                (result.SecondaryText, result.SecondaryUnit, _) = Read(frame, 1, new Scale("°F", 1), false);
                (result.ThirdText, result.ThirdUnit, _) = Read(frame, 2, new Scale("°C INT", 1), false);
                break;
            case "VAC":
            case "AAC":
            case "FREQ":
                (result.SecondaryText, result.SecondaryUnit, _) = Read(frame, 1, new Scale("%", 1), false);
                if (kind != "FREQ")
                    (result.ThirdText, result.ThirdUnit, _) = Read(frame, 2, Lookup("FREQ", frame[^10]));
                break;
            case "VDC+AC":
            case "ADC+AC":
                (result.SecondaryText, result.SecondaryUnit, _) = Read(frame, 1, Lookup(kind, frame[^9]));
                (result.ThirdText, result.ThirdUnit, _) = Read(frame, 2, Lookup(kind, frame[^10]));
                break;
        }

        result.IsValid = true;
        return result;
    }
}
