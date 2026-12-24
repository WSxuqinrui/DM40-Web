namespace Dm40.Web;

internal interface IScpiLink : IDisposable
{
    void Write(string line);
    string Query(string line);
    byte[] QueryBlock(string line);
}

internal sealed record GeneratorSettings(string Shape, double Frequency, double Amplitude, double Offset, double Duty);
internal sealed record WaveData(double[] Volts, double Step, double Origin);
