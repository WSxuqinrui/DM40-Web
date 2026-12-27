'use strict';

DM40I18n.add({
  '服务离线':['Service offline','Сервер недоступен','サービスはオフラインです','Dienst offline'],
  '等待仪表连接':['Waiting for meter','Ожидание подключения прибора','計器の接続待ち','Warte auf Messgerät'],
  '正在提交…':['Sending…','Отправка…','送信中…','Senden…'],
  '等待仪表回读…':['Waiting for meter response…','Ожидание ответа прибора…','計器の応答待ち…','Warte auf Rückmeldung…'],
  '已连接 · {0}':['Connected · {0}','Подключено · {0}','接続済み · {0}','Verbunden · {0}'],
  '仪表：{0}':['Meter: {0}','Прибор: {0}','計器：{0}','Messgerät: {0}'],
  '切换到{0}？':['Switch to {0}?','Переключить на «{0}»?','{0}に切り替えますか？','Auf „{0}“ umschalten?'],
  '请先将表笔与被测回路断开，确认表笔插孔和目标档位匹配。':[
    'First disconnect the probes from the circuit. Make sure the test leads are plugged into the correct jacks for the selected mode.',
    'Сначала отсоедините щупы от измеряемой цепи. Убедитесь, что провода подключены к гнёздам, соответствующим выбранному режиму.',
    '先にテスト棒を測定対象の回路から離してください。テストリードが選択した測定モードに適した端子に接続されていることを確認してください。',
    'Trennen Sie zuerst die Messspitzen vom Stromkreis. Prüfen Sie, ob die Messleitungen in den richtigen Buchsen für die gewählte Messart stecken.'
  ],
  '解除读数保持？':['Release the held reading?','Отключить фиксацию показания?','測定値のホールドを解除しますか？','Messwerthaltung aufheben?'],
  '保持读数？':['Hold the reading?','Зафиксировать показание?','測定値をホールドしますか？','Messwert halten?'],
  '关闭自动量程？':['Disable autoranging?','Отключить автовыбор диапазона?','オートレンジを解除しますか？','Automatische Bereichswahl ausschalten?'],
  '开启自动量程？':['Enable autoranging?','Включить автовыбор диапазона?','オートレンジを有効にしますか？','Automatische Bereichswahl einschalten?'],
  '切换 REL 相对测量？请在仪表上确认结果。':[
    'Toggle relative measurement (REL)? Check the result on the meter.',
    'Переключить режим относительных измерений (REL)? Проверьте результат на приборе.',
    '相対測定（REL）を切り替えますか？計器の表示で結果を確認してください。',
    'Relativmessung (REL) umschalten? Prüfen Sie das Ergebnis am Messgerät.'
  ],

  '示例':['Example','Пример','サンプル','Beispiel'],
  '离线示例':['Offline demo','Демосигнал','オフラインデモ','Offline-Demo'],
  '1 kHz · 合成信号':['1 kHz · Synthetic signal','1 kHz · Синтетический сигнал','1 kHz · 合成信号','1 kHz · Synthetisches Signal'],
  '本地 CSV':['Local CSV','Локальный CSV','ローカル CSV','Lokale CSV'],
  '第 {0} 列':['Column {0}','Столбец {0}','{0} 列目','Spalte {0}'],
  '{0} 点':['{0} samples','{0} отсч.','{0} 点','{0} Messpunkte'],
  '{0} 采样':['Sample rate {0}','Частота дискретизации {0}','サンプリング周波数 {0}','Abtastrate {0}'],
  '非等间隔':['Uneven sampling','Неравномерная выборка','不等間隔サンプリング','Ungleichmäßige Abtastung'],
  'FFT 前 {0} 点 · Δf {1} · Hann 窗 · 峰值谱':[
    'FFT of first {0} samples · Δf {1} · Hann window · Peak amplitude spectrum',
    'БПФ по первым {0} отсчётам · Δf {1} · Окно Ханна · Спектр пиковых амплитуд',
    '先頭 {0} 点の FFT · Δf {1} · ハン窓 · ピーク振幅スペクトル',
    'FFT der ersten {0} Messpunkte · Δf {1} · Hann-Fenster · Spitzenwertspektrum'
  ],
  '峰峰值':['Peak-to-peak','Размах','ピーク間電圧','Spitze-Spitze'],
  '有效值':['RMS','СКЗ','実効値','Effektivwert'],
  '平均值':['Mean','Среднее','平均値','Mittelwert'],
  '最小值':['Minimum','Минимум','最小値','Minimum'],
  '最大值':['Maximum','Максимум','最大値','Maximum'],
  '频率估计':['Est. frequency','Оценка частоты','推定周波数','Geschätzte Frequenz'],
  '周期估计':['Est. period','Оценка периода','推定周期','Geschätzte Periode'],

  '请先选择示波器 CSV 文件。':[
    'Select an oscilloscope CSV file first.','Сначала выберите CSV-файл осциллографа.',
    '先にオシロスコープの CSV ファイルを選択してください。','Wählen Sie zuerst eine CSV-Datei des Oszilloskops aus.'
  ],
  '示波 CSV 文件不能超过 32 MiB。':[
    'The oscilloscope CSV file cannot exceed 32 MiB.','Размер CSV-файла осциллографа не должен превышать 32 МиБ.',
    'オシロスコープの CSV ファイルは 32 MiB 以下にしてください。','Die Oszilloskop-CSV darf höchstens 32 MiB groß sein.'
  ],
  '无法打开文件：{0}':['Could not open the file. {0}','Не удалось открыть файл. {0}','ファイルを開けませんでした。{0}','Die Datei konnte nicht geöffnet werden. {0}'],
  '{0}：{1} 当前仍显示{2}。':[
    '{0} — {1} Still showing {2}.','{0} — {1} На экране по-прежнему отображается «{2}».',
    '{0}：{1} 引き続き「{2}」を表示しています。','{0} — {1} Weiterhin angezeigt wird „{2}“.'
  ],
  'CSV 第 {0} 行引号位置错误。':[
    'Misplaced quotation mark on CSV line {0}.','Кавычка в неверной позиции в строке {0} CSV.',
    'CSV の {0} 行目で引用符の位置が正しくありません。','Anführungszeichen an falscher Stelle in CSV-Zeile {0}.'
  ],
  'CSV 第 {0} 行引号后有多余字符。':[
    'Unexpected characters after a closing quote on CSV line {0}.','Лишние символы после закрывающей кавычки в строке {0} CSV.',
    'CSV の {0} 行目で閉じ引用符の後に余分な文字があります。','Unerwartete Zeichen nach dem schließenden Anführungszeichen in CSV-Zeile {0}.'
  ],
  'CSV 第 {0} 行引号未闭合。':[
    'Missing closing quote on CSV line {0}.','Нет закрывающей кавычки в строке {0} CSV.',
    'CSV の {0} 行目に閉じ引用符がありません。','Schließendes Anführungszeichen fehlt in CSV-Zeile {0}.'
  ],
  '时间列与电压列必须存在且不能相同。':[
    'Select two different columns for time and voltage.','Выберите два разных столбца для времени и напряжения.',
    '時刻と電圧には別々の列を指定してください。','Wählen Sie für Zeit und Spannung zwei verschiedene Spalten aus.'
  ],
  '未找到明确的时间列，请指定时间列或填写正数采样间隔（微秒）。':[
    'Could not identify the time column. Select it or enter a positive sample interval in microseconds.',
    'Не удалось определить столбец времени. Укажите его или введите положительный интервал дискретизации в микросекундах.',
    '時刻列を特定できません。時刻列を指定するか、正のサンプリング間隔をマイクロ秒単位で入力してください。',
    'Die Zeitspalte wurde nicht erkannt. Wählen Sie die Spalte aus oder geben Sie ein positives Abtastintervall in Mikrosekunden ein.'
  ],
  'CSV 文本或解析参数无效。':[
    'Invalid CSV text or import settings.','Неверный текст CSV или параметры импорта.',
    'CSV の内容または読み込み設定が無効です。','CSV-Text oder Importeinstellungen sind ungültig.'
  ],
  '列号应为从 0 开始的整数，时间列可设为 -1。':[
    'Column indices must be integers starting at 0. The time column can also be -1.',
    'Индексы столбцов должны быть целыми числами начиная с 0. Для столбца времени допустимо также значение -1.',
    '列番号には 0 から始まる整数を指定してください。時刻列には -1 も指定できます。',
    'Spaltenindizes müssen ganze Zahlen ab 0 sein. Für die Zeitspalte ist auch -1 zulässig.'
  ],
  '时间单位无效。':['Invalid time unit.','Недопустимая единица времени.','時間の単位が無効です。','Ungültige Zeiteinheit.'],
  '电压单位无效。':['Invalid voltage unit.','Недопустимая единица напряжения.','電圧の単位が無効です。','Ungültige Spannungseinheit.'],
  '采样点数不能超过 500000。':[
    'No more than 500,000 samples are allowed.','Допускается не более 500 000 отсчётов.',
    'サンプル数の上限は 500,000 点です。','Höchstens 500.000 Messpunkte sind zulässig.'
  ],
  'CSV 第 {0} 行时间或电压不是有效数字，请检查列号。':[
    'Invalid time or voltage on CSV line {0}. Check the selected columns.',
    'Неверное значение времени или напряжения в строке {0} CSV. Проверьте выбранные столбцы.',
    'CSV の {0} 行目の時刻または電圧が数値ではありません。選択した列を確認してください。',
    'Ungültiger Zeit- oder Spannungswert in CSV-Zeile {0}. Prüfen Sie die ausgewählten Spalten.'
  ],
  'CSV 第 {0} 行时间必须严格递增。':[
    'The time on CSV line {0} must be greater than the previous time.',
    'Время в строке {0} CSV должно быть больше предыдущего значения.',
    'CSV の {0} 行目の時刻は直前の時刻より後にしてください。',
    'Der Zeitwert in CSV-Zeile {0} muss größer sein als der vorherige.'
  ],
  '时间和电压点数必须一致，且为 2 至 500000 点。':[
    'Time and voltage must each have the same number of samples, from 2 to 500,000.',
    'Число отсчётов времени и напряжения должно совпадать и составлять от 2 до 500 000.',
    '時刻と電圧のサンプル数を揃え、それぞれ 2～500,000 点にしてください。',
    'Zeit und Spannung müssen gleich viele Messpunkte haben, jeweils zwischen 2 und 500.000.'
  ],
  '采样间隔无效。':['Invalid sample interval.','Недопустимый интервал дискретизации.','サンプリング間隔が無効です。','Ungültiges Abtastintervall.'],
  '时间或电压包含非有限数值。':[
    'Time or voltage contains a non-finite value.','Среди значений времени или напряжения есть неконечное число.',
    '時刻または電圧に有限でない値が含まれています。','Zeit oder Spannung enthält einen nicht endlichen Wert.'
  ],
  '时间必须严格递增。':[
    'Time values must be strictly increasing.','Значения времени должны строго возрастать.',
    '時刻は単調増加とし、同じ時刻を繰り返さないでください。','Die Zeitwerte müssen streng monoton steigen.'
  ],
  '峰峰值超出数值范围。':[
    'Peak-to-peak voltage is outside the numeric range.','Размах напряжения выходит за пределы числового диапазона.',
    'ピーク間電圧が数値の範囲を超えています。','Die Spitze-Spitze-Spannung überschreitet den Zahlenbereich.'
  ],
  'FFT 需要均匀采样且采样间隔有效。':[
    'FFT requires evenly spaced samples with a valid sample interval.',
    'Для БПФ нужны равномерные отсчёты с допустимым интервалом дискретизации.',
    'FFT には有効な一定の間隔でサンプリングされたデータが必要です。',
    'Die FFT erfordert gleichmäßig abgetastete Werte mit einem gültigen Abtastintervall.'
  ],
  'FFT 至少需要 4 个采样点。':['FFT requires at least 4 samples.','Для БПФ нужно не менее 4 отсчётов.','FFT には 4 点以上のサンプルが必要です。','Die FFT benötigt mindestens 4 Messpunkte.'],
  '频谱超出数值范围。':[
    'The spectrum exceeds the numeric range.','Спектр выходит за пределы числового диапазона.',
    'スペクトルが数値の範囲を超えています。','Das Spektrum überschreitet den Zahlenbereich.'
  ]
});
