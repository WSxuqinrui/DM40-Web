#nullable enable
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.Win32;
using Microsoft.Win32.SafeHandles;

namespace Dm40.Web;

internal static class OpenTransport
{
    private const int TimeoutMs = 5000;
    private const int MaxBlock = 16 * 1024 * 1024;
    private const RegexOptions Options = RegexOptions.IgnoreCase | RegexOptions.CultureInvariant;
    private static readonly Regex Usb = new(
        @"\AUSB[0-9]{0,5}::(?:0x1209|4617)::(?:0xD040|53312)::[A-Z0-9_-]{1,128}(?:::[0-9]{1,3})?::INSTR\z", Options);
    private static readonly Regex Com = new(@"\ACOM[1-9][0-9]{0,4}\z", Options);

    public static string[] List()
    {
        var names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        try { names.UnionWith(Serial.Ports()); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or System.Security.SecurityException) { }
        try { names.UnionWith(Visa.Resources()); }
        catch (Exception e) when (e is IOException or TimeoutException or DllNotFoundException
            or BadImageFormatException or EntryPointNotFoundException) { }
        return names.Order(StringComparer.OrdinalIgnoreCase).ToArray();
    }

    public static IScpiLink Open(string resource)
    {
        if (string.IsNullOrEmpty(resource) || resource.Length > 255 ||
            !(Com.IsMatch(resource) || Usb.IsMatch(resource)))
            throw new ArgumentException("只允许本机蓝牙 COM 口或 OpenDM40 USBTMC 资源。");
        try
        {
            bool serial = Com.IsMatch(resource);
            var found = (serial ? Serial.Ports() : Visa.Resources())
                .FirstOrDefault(r => string.Equals(r, resource, StringComparison.OrdinalIgnoreCase));
            if (found == null) throw new IOException("未枚举到指定资源，请检查蓝牙配对或 USB 驱动后刷新。");
            return serial ? new Serial(found) : new Visa(found);
        }
        catch (Exception e) when (e is DllNotFoundException or BadImageFormatException or EntryPointNotFoundException)
        {
            throw new IOException("系统缺少可用的 64 位 VISA，请安装 NI-VISA 或 Keysight IO Libraries Suite。", e);
        }
        catch (Exception e) when (e is UnauthorizedAccessException or System.Security.SecurityException)
        {
            throw new IOException("无权访问设备，请检查系统权限。", e);
        }
    }

    private abstract class Link : IScpiLink
    {
        private readonly object gate = new();
        private readonly byte[] buffer = new byte[8192];
        private int pos, count;
        private bool closed;
        private long deadline;

        protected abstract void Send(byte[] command);
        protected abstract int Receive(byte[] data, int timeout);
        protected abstract void Close();

        protected int Remaining()
        {
            long ms = deadline - Environment.TickCount64;
            return ms > 0 ? (int)ms : throw new TimeoutException("SCPI 通信超时，请重新连接。");
        }

        private T Exchange<T>(string line, Func<T> reply)
        {
            if (string.IsNullOrWhiteSpace(line) || line.Length > 256 ||
                line.Any(c => c < ' ' || c > '~') || line.Split(';').Any(c => c.Trim().Length > 64))
                throw new ArgumentException("SCPI 需要单行可打印 ASCII，每条最多 64 字符，整行最多 256 字符。");
            lock (gate)
            {
                if (closed) throw new IOException("连接已关闭，请重新连接。");
                try
                {
                    deadline = Environment.TickCount64 + TimeoutMs;
                    Send(Encoding.ASCII.GetBytes(line + "\n"));
                    deadline = Environment.TickCount64 + TimeoutMs;
                    return reply();
                }
                catch
                {
                    // A late or partial reply cannot safely be matched to the next query.
                    Dispose();
                    throw;
                }
            }
        }

        private void Fill()
        {
            if (pos < count) return;
            count = Receive(buffer, Remaining());
            pos = 0;
            if (count <= 0 || count > buffer.Length) throw new IOException("设备返回的数据不完整。");
        }

        private byte Next()
        {
            Fill();
            return buffer[pos++];
        }

        private void End(byte value)
        {
            if (value == '\r') value = Next();
            if (value != '\n' || pos != count) throw new IOException("SCPI 响应结束符错误或有多余数据。");
        }

        public void Write(string line) => Exchange(line, static () => true);

        public string Query(string line) => Exchange(line, () =>
        {
            var text = new StringBuilder();
            byte b;
            while ((b = Next()) != '\n' && b != '\r')
            {
                if (text.Length >= 512 || b > 127 || b == 0)
                    throw new IOException("SCPI 文本响应过长或含非文本数据。");
                text.Append((char)b);
            }
            End(b);
            return text.ToString();
        });

        public byte[] QueryBlock(string line) => Exchange(line, () =>
        {
            if (Next() != '#') throw new IOException("仪表未返回 SCPI 二进制块。");
            int digits = Next() - '0';
            if (digits is < 1 or > 9) throw new IOException("只支持定长 SCPI 二进制块。");
            int length = 0;
            for (int i = 0; i < digits; i++)
            {
                int digit = Next() - '0';
                if (digit is < 0 or > 9) throw new IOException("二进制块长度格式错误。");
                length = length * 10 + digit;
            }
            if (length > MaxBlock) throw new IOException("二进制块超过 16 MiB 限制。");
            var data = new byte[length];
            for (int offset = 0; offset < length;)
            {
                Fill();
                int n = Math.Min(count - pos, length - offset);
                Buffer.BlockCopy(buffer, pos, data, offset, n);
                pos += n;
                offset += n;
            }
            End(Next());
            return data;
        });

        public void Dispose()
        {
            lock (gate)
            {
                if (closed) return;
                closed = true;
                Close();
            }
        }
    }

    private sealed class Serial : Link
    {
        private readonly SafeFileHandle handle;

        public static IEnumerable<string> Ports()
        {
            using var map = Registry.LocalMachine.OpenSubKey(@"HARDWARE\DEVICEMAP\SERIALCOMM");
            if (map == null) yield break;
            foreach (var key in map.GetValueNames())
            {
                if (key.StartsWith(@"\Device\BthModem", StringComparison.OrdinalIgnoreCase)
                    && map.GetValue(key) is string port && Com.IsMatch(port))
                    yield return port.ToUpperInvariant();
            }
        }

        public Serial(string port)
        {
            handle = CreateFileW(@"\\.\" + port, 0xC0000000, 0, 0, 3, 0, 0);
            try
            {
                Check(!handle.IsInvalid, "打开蓝牙串口");
                var dcb = new Dcb { Size = (uint)Marshal.SizeOf<Dcb>() };
                Check(GetCommState(handle, ref dcb), "读取串口配置");
                dcb.Baud = 115200;
                dcb.Flags = 1; // fBinary, no flow control
                dcb.Bits = 8;
                dcb.Parity = dcb.Stop = 0;
                Check(SetCommState(handle, ref dcb), "配置串口");
                Check(PurgeComm(handle, 8), "清空串口接收缓存");
            }
            catch { handle.Dispose(); throw; }
        }

        private static void Check(bool ok, string operation)
        {
            if (!ok) throw new IOException($"{operation}失败，Windows 错误 {Marshal.GetLastWin32Error()}。");
        }

        private void SetTimeout(int ms)
        {
            // MAXDWORD/MAXDWORD: wait for the first byte, then return available bytes.
            var t = new Timeouts { Interval = uint.MaxValue, Multiplier = uint.MaxValue,
                Read = (uint)ms, Write = (uint)ms };
            Check(SetCommTimeouts(handle, ref t), "设置串口超时");
        }

        protected override void Send(byte[] command)
        {
            while (true)
            {
                SetTimeout(Remaining());
                Check(WriteFile(handle, command, command.Length, out int n, 0), "串口写入");
                if (n == command.Length) return;
                if (n <= 0 || n > command.Length) throw new TimeoutException("蓝牙串口写入超时。");
                command = command[n..];
            }
        }

        protected override int Receive(byte[] data, int timeout)
        {
            SetTimeout(timeout);
            Check(ReadFile(handle, data, data.Length, out int n, 0), "串口读取");
            return n == 0 ? throw new TimeoutException("蓝牙串口读取超时。") : n;
        }

        protected override void Close() => handle.Dispose();

        [StructLayout(LayoutKind.Sequential)]
        private struct Dcb
        {
            public uint Size, Baud, Flags;
            public ushort Reserved, XonLimit, XoffLimit;
            public byte Bits, Parity, Stop, Xon, Xoff, Error, Eof, Event;
            public ushort Reserved1;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Timeouts { public uint Interval, Multiplier, Read, WriteMultiplier, Write; }

        [DllImport("kernel32.dll", ExactSpelling = true, CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern SafeFileHandle CreateFileW(string path, uint access, uint share, nint sa, uint mode, uint flags, nint template);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool GetCommState(SafeFileHandle h, ref Dcb dcb);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetCommState(SafeFileHandle h, ref Dcb dcb);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool SetCommTimeouts(SafeFileHandle h, ref Timeouts t);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool PurgeComm(SafeFileHandle h, uint flags);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool WriteFile(SafeFileHandle h, byte[] data, int size, out int n, nint overlapped);
        [DllImport("kernel32.dll", SetLastError = true)]
        private static extern bool ReadFile(SafeFileHandle h, [Out] byte[] data, int size, out int n, nint overlapped);
    }

    private sealed class Visa : Link
    {
        private uint manager, session;

        private static void Check(int status)
        {
            if (status == unchecked((int)0xBFFF0015)) throw new TimeoutException("VISA 通信超时。");
            if (status < 0) throw new IOException($"VISA 操作失败，状态码 0x{status:X8}。");
        }

        private static uint Manager()
        {
            if (!Environment.Is64BitProcess) throw new BadImageFormatException();
            Check(viOpenDefaultRM(out uint rm));
            return rm;
        }

        public static IEnumerable<string> Resources()
        {
            uint rm = Manager();
            try
            {
                var name = new StringBuilder(256);
                int status = viFindRsrc(rm, "USB?*::INSTR", out uint list, out uint total, name);
                if (status == unchecked((int)0xBFFF0011)) yield break; // VI_ERROR_RSRC_NFOUND
                Check(status);
                try
                {
                    for (uint i = 0; i < total; i++)
                    {
                        if (i != 0) Check(viFindNext(list, name.Clear()));
                        string resource = name.ToString();
                        if (Usb.IsMatch(resource)) yield return resource;
                    }
                }
                finally { viClose(list); }
            }
            finally { viClose(rm); }
        }

        public Visa(string resource)
        {
            manager = Manager();
            try
            {
                Check(viOpen(manager, resource, 0, TimeoutMs, out uint device));
                session = device;
                Check(viSetAttribute(session, 0x3FFF0016, 1)); // SEND_END_EN
                Check(viSetAttribute(session, 0x3FFF0038, 0)); // TERMCHAR_EN: LF may be payload
            }
            catch { Close(); throw; }
        }

        protected override void Send(byte[] command)
        {
            Check(viSetAttribute(session, 0x3FFF001A, (nuint)Remaining()));
            Check(viWrite(session, command, command.Length, out int n));
            // Retrying would start another USBTMC message.
            if (n != command.Length) throw new IOException("USBTMC 命令未完整写入。");
        }

        protected override int Receive(byte[] data, int timeout)
        {
            Check(viSetAttribute(session, 0x3FFF001A, (nuint)timeout));
            Check(viRead(session, data, data.Length, out int n));
            return n;
        }

        protected override void Close()
        {
            if (session != 0) viClose(session);
            viClose(manager);
        }

        private const string Library = "visa64.dll";
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viOpenDefaultRM(out uint rm);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viFindRsrc(uint rm, string pattern, out uint list, out uint count, [Out] StringBuilder name);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viFindNext(uint list, [Out] StringBuilder name);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viOpen(uint rm, string name, uint mode, uint timeout, out uint session);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viSetAttribute(uint session, uint attribute, nuint value);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viWrite(uint session, byte[] data, int size, out int n);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viRead(uint session, [Out] byte[] data, int size, out int n);
        [DllImport(Library), DefaultDllImportSearchPaths(DllImportSearchPath.System32)]
        private static extern int viClose(uint handle);
    }
}
