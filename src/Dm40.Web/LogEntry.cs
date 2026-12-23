using System.Globalization;

namespace Dm40.Web;

// The export stores SI values, independent of the selected display prefix.
internal sealed record LogEntry(DateTime Timestamp, double Value, string Unit, string Mode, string Range)
{
    internal const string Header = "Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm";

    internal string Encode() => FormattableString.Invariant(
        $"{Timestamp:yyyy-MM-dd HH:mm:ss.fff},{Value:G10},{Unit},{Mode},{Range},,,");

    internal static bool TryParse(string line, out LogEntry result)
    {
        result = null;
        var cells = line.Split(',', 9);
        if (cells.Length != 8 || cells[0].Length != 23) return false;
        var culture = CultureInfo.InvariantCulture;
        if (!DateTime.TryParseExact(cells[0], "yyyy-MM-dd HH:mm:ss.fff", culture, DateTimeStyles.None, out var when)
            || !double.TryParse(cells[1], NumberStyles.Float, culture, out var si)
            || !double.IsFinite(si)) return false;
        result = new(when, si, cells[2], cells[3], cells[4]);
        return true;
    }
}
