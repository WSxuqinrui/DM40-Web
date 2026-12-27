#nullable enable
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading;
using System.Threading.Tasks;
using Windows.Devices.Bluetooth;
using Windows.Devices.Bluetooth.Advertisement;
using Windows.Devices.Bluetooth.GenericAttributeProfile;

namespace Dm40.Transport;

public record DiscoveredDevice(string Name, string MacAddress, int Rssi);

public enum ConnectionState { Connected, Measuring, Disconnected }

public sealed class BleMeterSource : IDisposable
{
    private static readonly Guid ServiceId = new("0000fff0-0000-1000-8000-00805f9b34fb");
    private static readonly Guid NotifyId = new("0000fff1-0000-1000-8000-00805f9b34fb");
    private static readonly Guid WriteId = new("0000fff3-0000-1000-8000-00805f9b34fb");
    private static readonly byte[] Initialize = [0xAF, 0x05, 0x03, 0x08, 0x00, 0x41];
    private static readonly byte[] Read = [0xAF, 0x05, 0x03, 0x09, 0x00, 0x40];
    private const int PollTimeoutMs = 500;

    private sealed class Command(byte[] bytes, long deadline)
    {
        public readonly byte[] Bytes = bytes;
        public readonly long Deadline = deadline;
        public bool Submitted;
        public readonly TaskCompletionSource<bool> Result = new(TaskCreationOptions.RunContinuationsAsynchronously);
    }

    private sealed class Link
    {
        public readonly CancellationTokenSource Stop = new();
        public readonly SemaphoreSlim Wake = new(0, 1);
        public bool Ready;
        public bool ReadRequested;
        public Command? Pending;

        // Wake is only a hint. The writer checks both work flags under the lock.
        public void Signal()
        {
            if (Wake.CurrentCount == 0) Wake.Release();
        }
    }

    private readonly object _gate = new();
    private readonly Dictionary<ulong, string> _names = new();
    private BluetoothLEAdvertisementWatcher? _watcher;
    private Link? _current;
    private Task _events = Task.CompletedTask;

    public event Action<DiscoveredDevice>? DeviceFound;
    public event Action<ConnectionState>? StateChanged;
    public event Action<byte[]>? FrameReceived;

    // Enqueue under _gate to preserve ordering without calling host code under it.
    private void Post(Action action)
    {
        _events = _events.ContinueWith(_ =>
        {
            try { action(); }
            catch (Exception ex) { Trace.TraceError("DM40 event: {0}", ex); }
        }, CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
    }

    public void StartScan()
    {
        lock (_gate)
        {
            if (_watcher != null) return;
            try
            {
                _watcher = new() { ScanningMode = BluetoothLEScanningMode.Active };
                _watcher.Received += OnAdvertisement;
                _watcher.Stopped += OnStopped;
                _watcher.Start();
            }
            catch (Exception ex)
            {
                Trace.TraceError("DM40 scan: {0}", ex);
                StopScan();
            }
        }
    }

    private void OnAdvertisement(BluetoothLEAdvertisementWatcher sender, BluetoothLEAdvertisementReceivedEventArgs args)
    {
        lock (_gate)
        {
            if (sender != _watcher) return;
            ulong address = args.BluetoothAddress;
            string advertised = args.Advertisement.LocalName;
            if (!string.IsNullOrWhiteSpace(advertised))
            {
                if (!advertised.StartsWith("DM40", StringComparison.OrdinalIgnoreCase))
                {
                    _names.Remove(address);
                    return;
                }
                _names[address] = advertised;
            }
            if (!_names.TryGetValue(address, out var name)) return;

            string hex = address.ToString("X12", CultureInfo.InvariantCulture);
            string mac = $"{hex[..2]}:{hex[2..4]}:{hex[4..6]}:{hex[6..8]}:{hex[8..10]}:{hex[10..]}";
            var found = new DiscoveredDevice(name, mac, args.RawSignalStrengthInDBm);
            Post(() =>
            {
                if (Volatile.Read(ref _watcher) == sender) DeviceFound?.Invoke(found);
            });
        }
    }

    private void OnStopped(BluetoothLEAdvertisementWatcher sender, BluetoothLEAdvertisementWatcherStoppedEventArgs args)
    {
        lock (_gate)
        {
            if (sender == _watcher) StopScan();
        }
    }

    public void StopScan()
    {
        lock (_gate)
        {
            var watcher = _watcher;
            _watcher = null;
            _names.Clear();
            if (watcher == null) return;
            watcher.Received -= OnAdvertisement;
            watcher.Stopped -= OnStopped;
            try { watcher.Stop(); }
            catch (Exception ex) { Trace.TraceWarning("DM40 stop scan: {0}", ex); }
        }
    }

    public void Connect(string mac)
    {
        string? hex = mac?.Replace(":", "").Replace("-", "").Trim();
        lock (_gate)
        {
            StopScan();
            Disconnect();
            if (hex?.Length != 12 || !ulong.TryParse(hex, NumberStyles.HexNumber, CultureInfo.InvariantCulture, out var address))
            {
                Post(() => StateChanged?.Invoke(ConnectionState.Disconnected));
                return;
            }
            var link = _current = new Link();
            _ = Task.Run(() => RunAsync(link, address));
        }
    }

    public void Disconnect()
    {
        lock (_gate)
        {
            if (_current is { } link) Close(link);
        }
    }

    private void Close(Link link)
    {
        lock (_gate)
        {
            if (_current != link) return;
            _current = null;
            Finish(link, link.Pending, false);
            link.Stop.Cancel();
            Post(() => StateChanged?.Invoke(ConnectionState.Disconnected));
        }
    }

    public void Dispose()
    {
        StopScan();
        Disconnect();
    }

    private async Task RunAsync(Link link, ulong address)
    {
        var token = link.Stop.Token;
        void OnStatus(BluetoothLEDevice device, object args)
        {
            if (device.ConnectionStatus == BluetoothConnectionStatus.Disconnected) Close(link);
        }
        void OnValue(GattCharacteristic sender, GattValueChangedEventArgs args)
        {
            byte[] frame = args.CharacteristicValue.ToArray();
            lock (_gate)
            {
                if (_current != link || !link.Ready) return;
                Post(() =>
                {
                    if (Volatile.Read(ref _current) == link) FrameReceived?.Invoke(frame);
                });
                link.ReadRequested = true;
                link.Signal();
            }
        }

        try
        {
            token.ThrowIfCancellationRequested();
            using var device = await BluetoothLEDevice.FromBluetoothAddressAsync(address).AsTask(token);
            if (device == null) return;
            token.ThrowIfCancellationRequested();
            var services = await device.GetGattServicesForUuidAsync(ServiceId, BluetoothCacheMode.Uncached).AsTask(token);
            try
            {
                if (services.Status != GattCommunicationStatus.Success || services.Services.Count == 0) return;
                token.ThrowIfCancellationRequested();
                device.ConnectionStatusChanged += OnStatus;
                var result = await services.Services[0].GetCharacteristicsAsync(BluetoothCacheMode.Uncached).AsTask(token);
                if (result.Status != GattCommunicationStatus.Success) return;
                GattCharacteristic? input = null, output = null;
                foreach (var characteristic in result.Characteristics)
                {
                    if (characteristic.Uuid == NotifyId) input = characteristic;
                    if (characteristic.Uuid == WriteId) output = characteristic;
                }
                if (input == null || output == null) return;
                token.ThrowIfCancellationRequested();
                input.ValueChanged += OnValue;
                try
                {
                    var status = await input.WriteClientCharacteristicConfigurationDescriptorAsync(
                        GattClientCharacteristicConfigurationDescriptorValue.Notify).AsTask(token);
                    if (status != GattCommunicationStatus.Success ||
                        device.ConnectionStatus != BluetoothConnectionStatus.Connected) return;
                    lock (_gate)
                    {
                        if (_current != link) return;
                        link.Ready = true;
                        Post(() =>
                        {
                            if (Volatile.Read(ref _current) == link) StateChanged?.Invoke(ConnectionState.Connected);
                        });
                    }
                    await WriteLoopAsync(link, output, token);
                }
                finally
                {
                    Close(link);
                    input.ValueChanged -= OnValue;
                }
            }
            finally
            {
                device.ConnectionStatusChanged -= OnStatus;
                foreach (var service in services.Services) service.Dispose();
            }
        }
        catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        catch (Exception ex) { Trace.TraceError("DM40 connection: {0}", ex); }
        finally
        {
            Close(link);
            link.Wake.Dispose();
            link.Stop.Dispose();
        }
    }

    private async Task WriteLoopAsync(Link link, GattCharacteristic output, CancellationToken token)
    {
        Task<GattCommunicationStatus> Write(byte[] bytes) =>
            output.WriteValueAsync(bytes.AsBuffer(), GattWriteOption.WriteWithoutResponse).AsTask(token);

        Task<GattCommunicationStatus> initialization;
        lock (_gate)
        {
            if (_current != link) return;
            initialization = Write(Initialize);
        }
        if (await initialization != GattCommunicationStatus.Success) return;

        // The first read must precede any command queued by a Connected handler.
        long nextRead;
        Task<GattCommunicationStatus> firstRead;
        lock (_gate)
        {
            if (_current != link) return;
            link.ReadRequested = false;
            nextRead = Environment.TickCount64 + PollTimeoutMs;
            firstRead = Write(Read);
        }
        if (await firstRead != GattCommunicationStatus.Success) return;

        while (true)
        {
            Task<GattCommunicationStatus>? write = null;
            Command? command = null;
            int wait = 0;
            lock (_gate)
            {
                if (_current != link) return;
                long now = Environment.TickCount64;
                if (link.Pending is { } pending)
                {
                    if (now >= pending.Deadline)
                    {
                        Finish(link, pending, false);
                        continue;
                    }
                    command = pending;
                    command.Submitted = true;
                    write = Write(command.Bytes);
                }
                else if (link.ReadRequested || now >= nextRead)
                {
                    link.ReadRequested = false;
                    nextRead = now + PollTimeoutMs;
                    write = Write(Read);
                }
                else wait = (int)(nextRead - now);
            }

            if (write == null)
            {
                await link.Wake.WaitAsync(wait, token);
                continue;
            }
            bool success = await write == GattCommunicationStatus.Success;
            lock (_gate) Finish(link, command, success);
            if (!success) return;
        }
    }

    public async Task<bool> SendCommand(byte[] payload, long deadline)
    {
        if (payload is not { Length: 6 } || deadline <= Environment.TickCount64) return false;
        var bytes = new byte[7];
        payload.CopyTo(bytes, 0);
        for (int i = 0; i < 6; i++) bytes[6] = unchecked((byte)(bytes[6] - bytes[i]));
        var command = new Command(bytes, deadline);
        Link link;
        lock (_gate)
        {
            if (_current is not { Ready: true, Pending: null } active || deadline <= Environment.TickCount64)
                return false;
            link = active;
            link.Pending = command;
            link.Signal();
        }

        while (!command.Result.Task.IsCompleted)
        {
            long remaining = deadline - Environment.TickCount64;
            if (remaining <= 0)
            {
                lock (_gate) Finish(link, command, false);
                break;
            }
            try
            {
                return await command.Result.Task.WaitAsync(TimeSpan.FromMilliseconds(Math.Min(remaining, int.MaxValue)))
                    .ConfigureAwait(false);
            }
            catch (TimeoutException) { }
        }
        return await command.Result.Task.ConfigureAwait(false);
    }

    // Only an unsubmitted command can be reported to the UI as "not sent".
    internal bool TryCancelQueuedCommand()
    {
        lock (_gate)
        {
            if (_current is not { Pending: { Submitted: false } queued } link) return false;
            Finish(link, queued, false);
            return true;
        }
    }

    public void CancelCommand()
    {
        lock (_gate)
        {
            if (_current is { } link) Finish(link, link.Pending, false);
        }
    }

    // An already submitted write can finish after cancellation and a new enqueue.
    private static void Finish(Link link, Command? command, bool success)
    {
        if (command == null || link.Pending != command) return;
        link.Pending = null;
        command.Result.TrySetResult(success && Environment.TickCount64 < command.Deadline);
    }
}
