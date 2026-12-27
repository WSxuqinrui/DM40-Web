using System.Globalization;

namespace Dm40.Web;

// The export stores SI values, independent of the selected display prefix.
internal sealed record LogEntry(DateTime Timestamp, double Value, string Unit, string Mode, string Range,
    double? Aux1 = null, double? Aux2 = null, string Alarm = "")
{
    internal const string Header = "Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm";

    internal string Encode(bool replay = false)
    {
        var number = Value.ToString(replay ? "R" : "G10", CultureInfo.InvariantCulture);
        return FormattableString.Invariant(
            $"{Timestamp:yyyy-MM-dd HH:mm:ss.fff},{number},{Unit},{Mode},{Range},{Aux1:R},{Aux2:R},{Alarm}");
    }

    static bool TryAux(string text, out double? result)
    {
        result = null;
        if (text.Length == 0) return true;
        if (!double.TryParse(text, NumberStyles.Float, CultureInfo.InvariantCulture, out var value)
            || !double.IsFinite(value) || Math.Abs(value) > 1e18) return false;
        result = value;
        return true;
    }

    internal static bool TryParse(string line, out LogEntry result)
    {
        result = null;
        var cells = line.Split(',', 9);
        if (cells.Length != 8 || cells[0].Length != 23) return false;
        var culture = CultureInfo.InvariantCulture;
        if (!DateTime.TryParseExact(cells[0], "yyyy-MM-dd HH:mm:ss.fff", culture, DateTimeStyles.None, out var when)
            || !double.TryParse(cells[1], NumberStyles.Float, culture, out var si)
            || !double.IsFinite(si) || !TryAux(cells[5], out var aux1) || !TryAux(cells[6], out var aux2)) return false;
        result = new(when, si, cells[2], cells[3], cells[4], aux1, aux2, cells[7]);
        return true;
    }
}
