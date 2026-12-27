'use strict';
DM40I18n.add({
  // Server and native BLE connection
  '所选局域网地址不可用，请重新启动服务。': [
    'The selected LAN address is unavailable. Restart the service.',
    'Выбранный адрес локальной сети недоступен. Перезапустите службу.',
    '選択した LAN アドレスは使用できません。サービスを再起動してください。',
    'Die ausgewählte LAN-Adresse ist nicht verfügbar. Starten Sie den Dienst neu.'
  ],
  '文件读写失败，请检查磁盘及权限': [
    'Could not read or write the file. Check the disk and access permissions.',
    'Не удалось прочитать или записать файл. Проверьте диск и права доступа.',
    'ファイルの読み書きに失敗しました。ディスクとアクセス権を確認してください。',
    'Die Datei konnte nicht gelesen oder geschrieben werden. Prüfen Sie das Laufwerk und die Zugriffsrechte.'
  ],
  'Unknown DM40 command: {0}': [
    'Unknown DM40 command: {0}',
    'Неизвестная команда DM40: {0}',
    '不明な DM40 コマンドです（{0}）。',
    'Unbekannter DM40-Befehl: {0}'
  ],
  'Invalid DM40 precision': [
    'Invalid number of decimal places for a DM40 reading.',
    'Недопустимое число знаков после запятой в показании DM40.',
    'DM40 の測定値の小数点以下の桁数が無効です。',
    'Ungültige Anzahl von Nachkommastellen für den DM40-Messwert.'
  ],
  '未找到支持 BLE 扫描的蓝牙适配器。': [
    'No Bluetooth adapter with BLE scanning support was found.',
    'Не найден адаптер Bluetooth с поддержкой сканирования BLE.',
    'BLE スキャンに対応する Bluetooth アダプターが見つかりません。',
    'Kein Bluetooth-Adapter mit Unterstützung für BLE-Scans gefunden.'
  ],
  '蓝牙未开启或已被禁用。': [
    'Bluetooth is off or disabled.',
    'Bluetooth выключен или отключён в системе.',
    'Bluetooth がオフになっているか、無効になっています。',
    'Bluetooth ist ausgeschaltet oder deaktiviert.'
  ],
  '请选择本轮扫描发现的 DM40。': [
    'Select a DM40 found during the current scan.',
    'Выберите DM40, обнаруженный при текущем сканировании.',
    '今回のスキャンで検出された DM40 を選択してください。',
    'Wählen Sie ein beim aktuellen Scan gefundenes DM40 aus.'
  ],
  '连接失败，请检查仪表及蓝牙状态。': [
    'Connection failed. Check the meter and Bluetooth status.',
    'Не удалось подключиться. Проверьте состояние прибора и Bluetooth.',
    '接続に失敗しました。メーターと Bluetooth の状態を確認してください。',
    'Verbindung fehlgeschlagen. Prüfen Sie das Messgerät und den Bluetooth-Status.'
  ],
  '蓝牙连接已断开。': ['Bluetooth disconnected.', 'Соединение Bluetooth разорвано.', 'Bluetooth 接続が切れました。', 'Bluetooth-Verbindung getrennt.'],
  '请连接仪表并等待有效测量数据。': [
    'Connect the meter and wait for a valid reading.',
    'Подключите прибор и дождитесь корректных показаний.',
    'メーターを接続し、有効な測定値が得られるまでお待ちください。',
    'Verbinden Sie das Messgerät und warten Sie auf einen gültigen Messwert.'
  ],
  '当前档位不支持手动量程。': [
    'Manual ranging is unavailable in this mode.',
    'В этом режиме нельзя выбрать диапазон вручную.',
    '現在の測定モードでは手動でレンジを設定できません。',
    'In diesem Modus ist keine manuelle Messbereichswahl möglich.'
  ],
  '操作过快或上一条命令尚未完成。': [
    'Commands are too frequent or the previous command is still pending.',
    'Команды отправляются слишком часто или предыдущая команда ещё не выполнена.',
    '操作の間隔が短すぎるか、前のコマンドがまだ処理中です。',
    'Die Befehle folgen zu schnell aufeinander oder der vorherige Befehl ist noch nicht abgeschlossen.'
  ],
  '档位已变化，控制命令未发送。': [
    'The measurement mode changed. Control command not sent.',
    'Режим измерения изменился. Команда управления не отправлена.',
    '測定モードが変わったため、制御コマンドを送信しませんでした。',
    'Messmodus geändert. Steuerbefehl nicht gesendet.'
  ],
  '蓝牙连接超时。': [
    'Bluetooth connection timed out.',
    'Время подключения по Bluetooth истекло.',
    'Bluetooth 接続がタイムアウトしました。',
    'Zeitüberschreitung beim Bluetooth-Verbindungsaufbau.'
  ],
  '连续 10 秒未收到有效测量数据，已断开。': [
    'Disconnected after 10 seconds without a valid reading.',
    'Соединение разорвано. За 10 секунд не получено ни одного корректного показания.',
    '有効な測定値を 10 秒間受信できなかったため、接続を切断しました。',
    'Verbindung getrennt, da 10 Sekunden lang kein gültiger Messwert einging.'
  ],

  // The command name, measurement mode and range come from MeterBridge.
  '{0}：正在发送。': ['{0} · Sending…', '{0} · Отправка…', '{0} · 送信中…', '{0} · Wird gesendet…'],
  '{0}：已写入，等待测量帧确认。': [
    '{0} · Written. Waiting for confirmation in a measurement frame.',
    '{0} · Команда записана. Ожидание подтверждения в кадре измерений.',
    '{0} · 書き込みました。測定フレームでの確認を待っています。',
    '{0} · Geschrieben. Warten auf Bestätigung im Messdatenrahmen.'
  ],
  '{0}：等待超时，未确认执行结果。': [
    '{0} · Timed out. Command execution could not be confirmed.',
    '{0} · Время ожидания истекло. Выполнение команды не подтверждено.',
    '{0} · タイムアウトしました。実行結果を確認できませんでした。',
    '{0} · Zeitüberschreitung. Ausführung nicht bestätigt.'
  ],
  '{0}：蓝牙写入失败，请检查连接。': [
    '{0} · Bluetooth write failed. Check the connection.',
    '{0} · Ошибка записи по Bluetooth. Проверьте соединение.',
    '{0} · Bluetooth 経由の書き込みに失敗しました。接続を確認してください。',
    '{0} · Schreiben über Bluetooth fehlgeschlagen. Prüfen Sie die Verbindung.'
  ],
  '{0}：已提交蓝牙写入，仪表无 REL 状态回读。': [
    '{0} · Bluetooth write submitted. The meter does not report REL status.',
    '{0} · Запрос на запись по Bluetooth отправлен. Прибор не сообщает состояние REL.',
    '{0} · Bluetooth の書き込みを要求しました。メーターは REL の状態を返しません。',
    '{0} · Bluetooth-Schreibvorgang angefordert. Das Messgerät meldet den REL-Status nicht zurück.'
  ],
  '{0}：已提交蓝牙写入，当前档位无法确认自动量程状态。': [
    '{0} · Bluetooth write submitted. Autorange status cannot be confirmed in this mode.',
    '{0} · Запрос на запись по Bluetooth отправлен. В этом режиме нельзя проверить состояние автовыбора диапазона.',
    '{0} · Bluetooth の書き込みを要求しました。この測定モードではオートレンジの状態を確認できません。',
    '{0} · Bluetooth-Schreibvorgang angefordert. Der Status der automatischen Messbereichswahl lässt sich in diesem Modus nicht prüfen.'
  ],
  '{0}：测量帧已确认：{1} {2}，HOLD 开。': [
    '{0} · Measurement confirmed {1} {2}, HOLD on.',
    '{0} · Кадр измерений подтверждает {1} {2}, HOLD включён.',
    '{0} · 測定フレームで {1} {2}、HOLD オンを確認しました。',
    '{0} · Messdatenrahmen bestätigt {1} {2}, HOLD ein.'
  ],
  '{0}：测量帧已确认：{1} {2}，HOLD 关。': [
    '{0} · Measurement confirmed {1} {2}, HOLD off.',
    '{0} · Кадр измерений подтверждает {1} {2}, HOLD выключен.',
    '{0} · 測定フレームで {1} {2}、HOLD オフを確認しました。',
    '{0} · Messdatenrahmen bestätigt {1} {2}, HOLD aus.'
  ],
  '{0}：连接断开，执行结果未确认。': [
    '{0} · Disconnected before command execution could be confirmed.',
    '{0} · Соединение разорвано до подтверждения выполнения команды.',
    '{0} · 実行結果を確認する前に接続が切れました。',
    '{0} · Verbindung vor der Bestätigung der Ausführung getrennt.'
  ],

  // CSV playback, capture and recording
  '录制写入失败，请检查磁盘。': [
    'Could not write to the recording file. Check the disk.',
    'Не удалось записать данные в файл измерений. Проверьте диск.',
    '記録ファイルへの書き込みに失敗しました。ディスクを確認してください。',
    'Schreiben der Aufzeichnung fehlgeschlagen. Prüfen Sie das Laufwerk.'
  ],
  '表头不匹配，请选择 DM40 导出的 CSV。': [
    'The CSV header does not match. Select a CSV file exported by DM40.',
    'Заголовок CSV не соответствует формату. Выберите CSV-файл, экспортированный из DM40.',
    'ヘッダーが一致しません。DM40 からエクスポートした CSV を選択してください。',
    'Die CSV-Kopfzeile stimmt nicht überein. Wählen Sie eine aus DM40 exportierte CSV-Datei.'
  ],
  '第 {0} 行无效，或时间未按升序排列。': [
    'Line {0} is invalid or the timestamps are out of order.',
    'Строка {0} неверна или нарушен хронологический порядок.',
    '{0} 行目が無効か、時刻が昇順に並んでいません。',
    'Zeile {0} ist ungültig oder die Zeitstempel sind nicht aufsteigend sortiert.'
  ],
  '回放最多支持 100000 个样本。': [
    'Playback supports up to 100,000 samples.',
    'Для воспроизведения доступно не более 100 000 отсчётов.',
    '再生できるサンプル数は最大 100,000 件です。',
    'Die Wiedergabe unterstützt bis zu 100.000 Messwerte.'
  ],
  '没有可回放的样本。': [
    'No samples available for playback.',
    'Нет отсчётов для воспроизведения.',
    '再生できるサンプルがありません。',
    'Keine Messwerte zur Wiedergabe vorhanden.'
  ],
  '请先停止扫描或断开仪表。': [
    'Stop scanning or disconnect the meter first.',
    'Сначала остановите сканирование или отключите прибор.',
    '先にスキャンを停止するか、メーターの接続を切断してください。',
    'Beenden Sie zuerst den Scan oder trennen Sie die Verbindung zum Messgerät.'
  ],
  '录制文件未完整写入。': [
    'The recording file was only partially written.',
    'Файл записи сохранён не полностью.',
    '記録ファイルの書き込みが完了しませんでした。',
    'Die Aufzeichnung wurde nicht vollständig geschrieben.'
  ],
  '当前无法扫描。': [
    'Scanning is currently unavailable.',
    'Сканирование сейчас недоступно.',
    '現在はスキャンできません。',
    'Ein Scan ist derzeit nicht möglich.'
  ],
  '请选择扫描到的仪表。': [
    'Select a meter found during the scan.',
    'Выберите прибор из результатов сканирования.',
    'スキャンで検出されたメーターを選択してください。',
    'Wählen Sie ein beim Scan gefundenes Messgerät aus.'
  ],
  '回放时不能控制仪表。': [
    'Meter controls are unavailable during playback.',
    'Во время воспроизведения управление прибором недоступно.',
    '再生中はメーターを操作できません。',
    'Während der Wiedergabe kann das Messgerät nicht gesteuert werden.'
  ],
  '回放时不能清除样本。': [
    'Samples cannot be cleared during playback.',
    'Во время воспроизведения нельзя удалить отсчёты.',
    '再生中はサンプルを消去できません。',
    'Während der Wiedergabe können keine Messwerte gelöscht werden.'
  ],
  '需要连接仪表且未在录制。': [
    'Connect the meter and make sure no recording is in progress.',
    'Подключите прибор и убедитесь, что запись ещё не ведётся.',
    'メーターが接続されており、記録中でないことを確認してください。',
    'Verbinden Sie das Messgerät und stellen Sie sicher, dass keine Aufzeichnung läuft.'
  ],
  '不能创建录制文件。': [
    'Could not create the recording file.',
    'Не удалось создать файл записи.',
    '記録ファイルを作成できませんでした。',
    'Die Aufzeichnungsdatei konnte nicht erstellt werden.'
  ],
  '此操作不适用于当前状态。': [
    'This action is unavailable in the current state.',
    'Это действие недоступно в текущем состоянии.',
    '現在の状態ではこの操作を実行できません。',
    'Diese Aktion ist im aktuellen Zustand nicht verfügbar.'
  ],
  '没有有效读数。': ['No valid readings.', 'Нет действительных показаний.', '有効な測定値がありません。', 'Keine gültigen Messwerte vorhanden.'],
  '暂无已完成的录制。': [
    'No completed recording is available.',
    'Завершённых записей пока нет.',
    '完了した記録はまだありません。',
    'Es liegt noch keine abgeschlossene Aufzeichnung vor.'
  ]
});
