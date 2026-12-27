# DM40 Web v1.2.2 · 原厂 BLE 与 OpenDM40 SCPI

Windows 本地服务 + 浏览器界面。默认使用原厂低功耗蓝牙协议，也可在独立的 **OpenDM40** 页通过 USBTMC/VISA 或经典蓝牙 SPP 使用 SCPI。两种连接互斥，手机无需支持 Web Bluetooth。

| 入口 | 数据与操作 |
| --- | --- |
| 原厂 BLE（默认） | 万用表监控、切档、CSV 录制与回放、阈值、报文；示波 CSV 离线分析 |
| [OpenDM40](https://github.com/opendm40/opendm40) | 读表、功率、示波屏幕波形、发生器控制和只读 SCPI 查询；手机仅查看 |

[下载 Windows x64 便携包](https://github.com/WSxuqinrui/DM40-Web/releases/latest/download/DM40-LAN-win-x64.zip) · [查看版本](https://github.com/WSxuqinrui/DM40-Web/releases) · [手机界面](docs/mobile.png) · [无需服务的纯网页版](https://github.com/WSxuqinrui/DM40-Standalone)

![DM40 LAN 示例回放](docs/desktop.png)

也可下载[精简包](https://github.com/WSxuqinrui/DM40-Web/releases/latest/download/DM40-LAN-framework-x64.zip)，需预装 Windows x64 版 ASP.NET Core Runtime 10。首次使用建议选上方自包含便携包。

## 运行与连接

若旧版还在运行，可双击 `Preview-Local.cmd`，本机访问 [http://127.0.0.1:18441/](http://127.0.0.1:18441/)。预览入口不监听局域网。不要让两个实例同时连接同一台仪表。

1. 在 Windows 10 2004 或更新版本、Windows 11 x64 电脑上完整解压便携包。双击 `Start-DM40.cmd`，保持控制台开启。便携包自带 .NET 运行时。GitHub 的 Source code ZIP 是源码，不是运行包。
2. 电脑浏览器打开 [http://127.0.0.1:18440/](http://127.0.0.1:18440/)。初始读数来自示例回放，可先点击播放或打开 CSV 验证界面。
3. 打开仪表蓝牙，退出其他占用仪表的应用，点击“连接设备 → 扫描设备”，选择 DM40。在电脑端完成连接后检查状态和仪表实际读数。
4. 手机接入同一可信局域网，在电脑网页点击“手机访问”，扫码或按提示输入 8 位配对码。服务重启后需要重新配对。
5. 点击“录制”后，文件写入电脑的 `%LOCALAPPDATA%\DM40Web\Recordings`。停止后可下载最近一次录制。断开仪表会停止录制。停止服务请在对应控制台按 Ctrl+C。

**网络边界：** 启动脚本会尝试选择有网关的专用物理网卡。直接运行 `DM40Web.exe` 默认只监听本机。局域网使用明文 HTTP 和 WebSocket，不要转发到公网或分享配对二维码。原厂 BLE 模式下，已配对的客户端可向真机发送控制指令，请勿分享配对码。各客户端共享设备连接、录制、打开文件和回放控制，阈值与波形视图各自独立。

## 常见问题

- **手机打不开：** 检查是否为同一可信网络、是否启用访客隔离，核对专用网络防火墙是否允许此程序。多网卡可在发布目录运行 `DM40Web.exe --lan 192.168.1.100 --port 18440`，IP 换成电脑实际的私网 IPv4。
- **端口被占用：** 检查是否已启动另一实例。需要单独测试时可运行 `DM40Web.exe --port 18441`，在本机打开对应端口。
- **找不到仪表：** 检查 Windows 蓝牙适配器和仪表蓝牙，并断开其他客户端。手机访问只连接电脑，不需要直接与仪表配对。
- **回放和导出**　导入文件最大 8 MiB、10 万行。回放时导出整个文件，保留辅助数值和报警字段，拖动进度不会截断导出。实时采集导出最近 10 万点缓存中的有效数值，长时间采集建议提前开始录制。

## 语言与主题

点击右上角的语言与调色板图标，在设置面板中切换界面语言和主题。默认使用简体中文和深色。设置立即生效，无需刷新或断开仪表。

- **语言**　简体中文、English、Русский、日本語、Deutsch。
- **主题**　深色、浅色、深海蓝、高对比度。选择“跟随系统”后，页面根据系统外观自动切换深浅色。
- **本地偏好**　设置保存在当前浏览器中。禁用本地存储时，选择仅在当前页面有效。电脑与手机可以使用不同的设置，手机在配对前也能选择语言。
- **数据格式**　切换语言保留原始报文、SCPI 命令与应答，以及 CSV 表头、数值和单位格式。设备、浏览器或操作系统返回的原始错误可能保留原语言。

![语言与主题设置](docs/appearance.png)

## 原厂协议与示波分析

1. **仪表控制**：连接并收到有效测量帧后，可选择直流/交流电压、直流/交流电流、电阻、电容、二极管、通断、频率、温度共十档。选中后点击“切档”，确认设备与目标档位再发送。回放状态不可操作。
2. **切档前安全检查**：必须先将表笔与被测回路断开，确认接线、插孔与目标档位匹配，尤其是电流档。不要在无人值守、带电或不确定现场接线时远程切档。控制结果以仪表屏幕为准。
3. **HOLD、AUTO、REL**：前两项显示仪表报告的状态。没有手动量程的档位不能切换 AUTO。REL 是单次切换命令，当前协议未识别出可靠的 REL 状态位，写入成功不等于已确认开启。遇到超时先查看表屏，不要反复点击。
4. **示波分析**：在仪表上停止采样，保存示波 CSV 并传到运行浏览器的设备。进入“示波分析 → 示波 CSV”。这是离线分析，文件仅在当前浏览器处理，不会覆盖万用表记录。图中初始信号为合成波形。
5. **格式与单位**：单文件最大 32 MiB，最多 50 万点。支持常见的时间与电压两列，如 `Time(us),CH1(mV)`。识别错误时在“列与单位”指定列号、时间和电压单位。如果只有点序号，时间列选“按间隔”，填写实际采样间隔（μs）。时间必须严格递增。不同固件的表头格式仍需实机样本核对。
6. **测量和频谱**：移动 A/B 游标查看时间差、电压差及时间差倒数。频率用上升过均值点估计；有效值包含直流。FFT 要求等间隔，取开头不超过 65536 的最大 2 的整数次幂点数，去直流并加 Hann 窗，显示单边峰值谱。频谱用于辅助分析，不是校准结果。

![示波 CSV 分析，图中为合成信号](docs/scope.png)

> 原厂 BLE 不提供本版的示波屏幕回传和信号发生器设置。仅升级网页不会改变仪表固件的能力。

## OpenDM40 扩展协议

**项目与声明：** [OpenDM40](https://github.com/opendm40/opendm40) 是独立的第三方替代固件。DM40 Web 是社区开发的上位机，不属于正点原子或 OpenDM40，不代表双方，也未获其官方认证或背书。本版依据 [v0.4.1 SCPI 参考](https://github.com/opendm40/opendm40/blob/v0.4.1/docs/manual/scpi-reference.md) 独立实现部分指令，不捆绑、下载或刷写固件，不修改校准数据。相关名称和标识归各自权利人所有。固件功能、安装与限制以[上游手册](https://github.com/opendm40/opendm40/blob/main/docs/manual/README.md)为准。仅使用原厂 BLE 无需安装 VISA 或更换固件。

### 连接

1. 适用于**已经运行 OpenDM40** 的 DM40A/B/C。先结束原厂 BLE 扫描或连接，退出占用连接的其他软件。切换页签不会切换固件或自动断开仪表。
2. **USB（优先）**：使用数据线，需 Windows x64 VISA 能在系统目录提供 `visa64.dll`，且识别 USBTMC 仪器接口（VID:PID `1209:D040`）。只看到 U 盘、只有 WinUSB 或 PyVISA-py 并不表示本软件可以枚举设备。软件不会更改驱动。
3. **经典蓝牙 SPP**：在 Windows 中配对仪表，选择对应的出站虚拟串口。当前仅枚举系统 BthModem 端口，其他蓝牙设备也可能出现在列表中，务必核对。SPP 与原厂 BLE 并非同一种连接。
4. 在电脑本机网页选择 **OpenDM40 → 刷新资源 → 选择设备 → 连接**。不自动探测或批量发送指令。连接只发 `*IDN?`，要求 Alientek、DM40A/B/C、24 位十六进制序列号和 opendm40 版本。若仪表启用了 34401A 身份仿真，先在设备端恢复正常标识。
5. 手机按原流程配对后打开 OpenDM40 页，约每 2 秒同步电脑端最近一次结果。只有本机能建立连接、发起读取和控制；手机刷新不是向仪表重新采样。

### 采集和输出

- **万用表**：读表显示档位、当前值和单位，支持约 1 秒间隔轮询。功率需先在仪表上选择功率档，再点“读取功率”；不会主动切档。
- **示波**：在仪表上进入示波器，点击“读取波形”或开启约 2 秒间隔的自动刷新。读取 CH1 的 400 个屏幕点，支持 BYTE/WORD、前导参数换算及 CSV 导出。此操作设置 `WAV:POIN SCR`，不是全存储深度或连续流。点间隔不是 ADC 原始采样周期。导出的 CSV 可在“示波分析”打开。
- 自动读表和自动取波形二选一。请求串行执行，切换页签、隐藏页面或出错后停止轮询。面板时间为服务接收时间，非仪表采样时刻。仪表本机操作或其他主机可能使回读状态过时。
- **信号发生器**：先“读取参数”，关闭输出后才能写入。正弦、三角、斜坡最高 50 kHz；方波最高 10 MHz，超过 50 kHz 按固定逻辑电平处理。软件限制幅度 0 至 3 Vpp，偏置须使上下限都在 0 至 3 V 内。实际频率和占空比可能量化，以回读及实测为准。
- “应用参数”不会开启输出。“开启输出”会读取仪表现有参数，**不是尚未应用的表单值**。确认负载、接线、幅度和偏置后再操作。通信故障时核对仪表本身。**切走页面、断开、退出服务均不保证输出关闭**，请先关闭并在仪表上确认。
- **SCPI 查询**：仅支持白名单中的单条查询，例如 `*IDN?`、`CONF?`、`FETC?`、`OUTP?`、`WAV:PRE?`。不透传任意脚本、调试、校准或固件操作。
- **验证范围**：协议及会话使用合成响应测试。未用真实 DM40 核验 USB、SPP、输出电平、测量精度和波形时序，不作为计量或安全保证。

![OpenDM40 桌面界面，模拟仪表响应](docs/opendm.png)
[手机只读视图（模拟数据）](docs/opendm-mobile.png)


## 测量与数据

- 根据仪表上报的协议帧识别直流/交流电压、电流、电阻、在线电阻、电容、通断、二极管、频率和温度。当前档位以仪表实际回读为准。
- 波形和最大值、最小值、平均值、峰峰值按当前档位和单位统计。换档或换单位后重新统计，并清空旧阈值。过载显示 `OL`，不计入有效数值。
- 在“阈值报警”填写上限或下限后开启开关，可选声音提醒。后台标签页、休眠和断线可能影响报警，不能代替硬件保护。
- “原始报文”可查看和搜索最近 250 帧 HEX 数据。波形最多保留 6000 点，表格显示最近 100 条。
- CSV 为 UTF-8，按时间升序。表头为 `Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm`。时间格式 `yyyy-MM-dd HH:mm:ss.fff`。Value 为归一化数值，例如 1.2 kΩ 存为 `1200,kΩ`，回放时显示 1.2 kΩ。微安、微法的前缀支持 `u`、`µ` 和 `μ`。见[示例文件](replay-test.csv)。
- 连接新仪表后，收到首个有效读数才会清空上次数据。录制计数统计已写入的有效数值，清零波形和统计不会中断录制。

## 从源码构建

安装 Windows x64 版 .NET 10 SDK，在仓库根目录运行 PowerShell。首次构建需要还原 NuGet 依赖。

```powershell
dotnet run --project tests/MeterCheck.csproj -c Release
dotnet run --project scpi-tests/ScpiCheck.csproj -c Release
dotnet publish src/Dm40.Web -c Release -r win-x64 --self-contained true -p:DebugType=None -p:DebugSymbols=false -o ./publish
.\publish\Start-DM40.cmd
```

仅本机测试时执行 `.\publish\DM40Web.exe --port 18441`。打开本机页面，确认服务在线、示例有 64 个样本，播放后暂停并导出 CSV。

可选的示波和浏览器回归测试使用 Node.js 20+。浏览器测试会启动刚构建的 `publish/DM40Web.exe`，使用临时本机端口，模拟蓝牙界面状态，完成后关闭测试进程。

```powershell
node --test tests/dm40-scope.test.cjs tests/i18n.test.cjs
npm install --no-save --package-lock=false playwright
npx playwright install chromium
node tests/web-browser.cjs
```

| 目录 | 职责 |
| --- | --- |
| [src/Dm40.Web](src/Dm40.Web) | ASP.NET Core、配对、接口、WebSocket、会话管理与启动脚本 |
| [wwwroot](src/Dm40.Web/wwwroot) | 响应式网页、报警和波形显示 |
| [WindowsBle.cs](src/Dm40.Web/WindowsBle.cs) | Windows BLE 设备发现、连接和收发 |
| [MeterWire.cs](src/Dm40.Web/MeterWire.cs) | 协议解析与档位识别 |
| [OpenTransport.cs](src/Dm40.Web/OpenTransport.cs) | 系统 VISA、蓝牙虚拟串口和分段响应读取 |
| [OpenInstrument.cs](src/Dm40.Web/OpenInstrument.cs) | 身份核验、测量、波形与发生器指令 |
| [OpenSession.cs](src/Dm40.Web/OpenSession.cs) | 连接互斥、快照、输出确认与回读 |
| [LogEntry.cs](src/Dm40.Web/LogEntry.cs) | CSV 读写 |


已验证 Windows x64 发布、回环地址下的页面加载、示例回放与 CSV 下载。真实仪表、实体手机跨设备访问和现场网络环境仍需实测。

## 实现与组件

本仓库独立构建，不需要下载其他 DM40 工程。开发兼容性工作时曾参考 [DM40Meter-Studio](https://github.com/cqrg/DM40Meter-Studio) 所展示的设备交互和协议行为。本公开版按帧字段及控制码另写解析器，使用合成样例，不包含该项目的桌面程序、协议源码或原始测量记录。

图表使用 [ECharts 5.6.0](https://github.com/apache/echarts)，图标使用 [Lucide 0.468.0](https://github.com/lucide-icons/lucide)，二维码使用 [QRCoder 1.6.0](https://github.com/codebude/QRCoder)。见 [第三方许可与声明](third-party/)。
