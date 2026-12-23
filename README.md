# DM40 Web · Windows 蓝牙采集与局域网监控

由一台 Windows 电脑通过低功耗蓝牙连接 DM40，电脑、手机和平板用浏览器查看同一组读数和波形。手机无需支持 Web Bluetooth。服务和界面源码均在本仓库内。

[下载 Windows x64 便携包](https://github.com/WSxuqinrui/DM40-Web/releases/latest/download/DM40-LAN-win-x64.zip) · [查看版本](https://github.com/WSxuqinrui/DM40-Web/releases) · [手机界面](docs/mobile.png) · [无需服务的纯网页版](https://github.com/WSxuqinrui/DM40-Standalone)

![DM40 LAN 示例回放](docs/desktop.png)

也可下载[精简包](https://github.com/WSxuqinrui/DM40-Web/releases/latest/download/DM40-LAN-framework-x64.zip)，需预装 Windows x64 版 ASP.NET Core Runtime 10。首次使用建议选上方自包含便携包。

## 运行与连接

1. 在 Windows 10 2004 或更新版本、Windows 11 x64 电脑上完整解压便携包。双击 `Start-DM40.cmd`，保持控制台开启。便携包自带 .NET 运行时。GitHub 的 Source code ZIP 是源码，不是运行包。
2. 电脑浏览器打开 [http://127.0.0.1:18440/](http://127.0.0.1:18440/)。初始读数来自示例回放，可先点击播放或打开 CSV 验证界面。
3. 打开仪表蓝牙，退出其他占用仪表的应用，点击“连接设备 → 扫描设备”，选择 DM40。在电脑端完成连接后检查状态和仪表实际读数。
4. 手机接入同一可信局域网，在电脑网页点击“手机访问”，扫码或按提示输入 8 位配对码。服务重启后需要重新配对。
5. 点击“录制”后，文件写入电脑的 `%LOCALAPPDATA%\DM40Web\Recordings`。停止后可下载最近一次录制。断开仪表会停止录制。停止服务请在对应控制台按 Ctrl+C。

**网络边界：** 启动脚本会尝试选择有网关的专用物理网卡。直接运行 `DM40Web.exe` 默认只监听本机。局域网使用明文 HTTP 和 WebSocket，不要转发到公网或分享配对二维码。已配对的客户端可向真机发送控制指令，请勿分享配对码。各客户端共享设备连接、录制、打开文件和回放控制，阈值与波形视图各自独立。

## 常见问题

- **手机打不开：** 检查是否为同一可信网络、是否启用访客隔离，核对专用网络防火墙是否允许此程序。多网卡可在发布目录运行 `DM40Web.exe --lan 192.168.1.100 --port 18440`，IP 换成电脑实际的私网 IPv4。
- **端口被占用：** 检查是否已启动另一实例。需要单独测试时可运行 `DM40Web.exe --port 18441`，在本机打开对应端口。
- **找不到仪表：** 检查 Windows 蓝牙适配器和仪表蓝牙，并断开其他客户端。手机访问只连接电脑，不需要直接与仪表配对。
- **回放限制：** 导入文件最大 8 MiB、10 万行。导出使用最近 10 万点缓存中的有效数值，长时间采集建议提前开始录制。

## 原厂协议与示波分析

1. **仪表控制**：连接并收到有效测量帧后，可选择直流/交流电压、直流/交流电流、电阻、电容、二极管、通断、频率、温度共十档。选中后点击“切档”，确认设备与目标档位再发送。回放状态不可操作。
2. **切档前安全检查**：必须先将表笔与被测回路断开，确认接线、插孔与目标档位匹配，尤其是电流档。不要在无人值守、带电或不确定现场接线时远程切档。控制结果以仪表屏幕为准。
3. **HOLD、AUTO、REL**：前两项显示仪表报告的状态。没有手动量程的档位不能切换 AUTO。REL 是单次切换命令，当前协议未识别出可靠的 REL 状态位，写入成功不等于已确认开启。遇到超时先查看表屏，不要反复点击。
4. **示波分析**：在仪表上停止采样，保存示波 CSV 并传到运行浏览器的设备。进入“示波分析 → 示波 CSV”。这是离线分析，文件仅在当前浏览器处理，不会覆盖万用表记录。图中初始信号为合成波形。
5. **格式与单位**：单文件最大 32 MiB，最多 50 万点。支持常见的时间与电压两列，如 `Time(us),CH1(mV)`。识别错误时在“列与单位”指定列号、时间和电压单位。如果只有点序号，时间列选“按间隔”，填写实际采样间隔（μs）。时间必须严格递增。不同固件的表头格式仍需实机样本核对。
6. **测量和频谱**：移动 A/B 游标查看时间差、电压差及时间差倒数。频率用上升过均值点估计；有效值包含直流。FFT 要求等间隔，取开头不超过 65536 的最大 2 的整数次幂点数，去直流并加 Hann 窗，显示单边峰值谱。频谱用于辅助分析，不是校准结果。

![示波 CSV 分析，图中为合成信号](docs/scope.png)

> 适配原厂固件的社区项目，非正点原子官方软件。未实现示波器实时波形回传或信号发生器远程设置，无需刷第三方固件。

## 测量与数据

- 根据仪表上报的协议帧识别直流/交流电压、电流、电阻、在线电阻、电容、通断、二极管、频率和温度。当前档位以仪表实际回读为准。
- 波形和最大值、最小值、平均值、峰峰值按当前档位和单位统计。换档或换单位后重新统计，并清空旧阈值。过载显示 `OL`，不计入有效数值。
- 在“阈值报警”填写上限或下限后开启开关，可选声音提醒。后台标签页、休眠和断线可能影响报警，不能代替硬件保护。
- “原始报文”可查看和搜索最近 250 帧 HEX 数据。波形最多保留 6000 点，表格显示最近 100 条。
- CSV 为 UTF-8，按时间升序。表头为 `Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm`。时间格式 `yyyy-MM-dd HH:mm:ss.fff`。Value 为归一化数值，例如 1.2 kΩ 存为 `1200,kΩ`，不要再将数值除以 1000。见[示例文件](replay-test.csv)。

## 从源码构建

安装 Windows x64 版 .NET 10 SDK，在仓库根目录运行 PowerShell。首次构建需要还原 NuGet 依赖。

```powershell
dotnet run --project tests/MeterCheck.csproj -c Release
dotnet publish src/Dm40.Web -c Release -r win-x64 --self-contained true -p:DebugType=None -p:DebugSymbols=false -o ./publish
.\publish\Start-DM40.cmd
```

仅本机测试时执行 `.\publish\DM40Web.exe --port 18441`。打开本机页面，确认服务在线、示例有 64 个样本，播放后暂停并导出 CSV。

| 目录 | 职责 |
| --- | --- |
| [src/Dm40.Web](src/Dm40.Web) | ASP.NET Core、配对、接口、WebSocket、会话管理与启动脚本 |
| [wwwroot](src/Dm40.Web/wwwroot) | 响应式网页、报警和波形显示 |
| [WindowsBle.cs](src/Dm40.Web/WindowsBle.cs) | Windows BLE 设备发现、连接和收发 |
| [MeterWire.cs](src/Dm40.Web/MeterWire.cs) | 协议解析与档位识别 |
| [LogEntry.cs](src/Dm40.Web/LogEntry.cs) | CSV 读写 |


已验证 Windows x64 发布、回环地址下的页面加载、示例回放与 CSV 下载。真实仪表、实体手机跨设备访问和现场网络环境仍需实测。

## 实现与组件

本仓库独立构建，不需要下载其他 DM40 工程。开发兼容性工作时曾参考 [DM40Meter-Studio](https://github.com/cqrg/DM40Meter-Studio) 所展示的设备交互和协议行为。本公开版按帧字段及控制码另写解析器，使用合成样例，不包含该项目的桌面程序、协议源码或原始测量记录。

图表使用 [ECharts 5.6.0](https://github.com/apache/echarts)，图标使用 [Lucide 0.468.0](https://github.com/lucide-icons/lucide)，二维码使用 [QRCoder 1.6.0](https://github.com/codebude/QRCoder)。见 [第三方许可与声明](third-party/)。
