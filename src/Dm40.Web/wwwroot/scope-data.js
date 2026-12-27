(function () {
    "use strict";

    const maxSamples = 500000;
    const timeScale = { s: 1, ms: 1e-3, us: 1e-6, ns: 1e-9 };
    const voltScale = { V: 1, mV: 1e-3, uV: 1e-6 };
    const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
    const needInterval = "未找到明确的时间列，请指定时间列或填写正数采样间隔（微秒）。";

    function separatorOf(line) {
        let quoted = false;
        for (const c of line) {
            if (c === '"') quoted = !quoted;
            else if (!quoted && (c === "," || c === ";" || c === "\t")) return c;
        }
        return ",";
    }

    function fields(line, separator, row) {
        if (!line.includes('"')) return line.split(separator).map(s => s.trim());
        const result = [];
        let value = "", quoted = false, closed = false;
        for (let i = 0; i < line.length; i++) {
            const c = line[i];
            if (c === '"') {
                if (closed || (!quoted && value.trim())) throw Error("CSV 第 " + row + " 行引号位置错误。");
                if (quoted && line[i + 1] === '"') {
                    value += '"';
                    i++;
                } else {
                    closed = quoted;
                    quoted = !quoted;
                }
            } else if (!quoted && c === separator) {
                result.push(value.trim());
                value = "";
                closed = false;
            } else {
                if (closed && c.trim()) throw Error("CSV 第 " + row + " 行引号后有多余字符。");
                value += c;
            }
        }
        if (quoted) throw Error("CSV 第 " + row + " 行引号未闭合。");
        result.push(value.trim());
        return result;
    }

    function label(value) {
        const key = value.toLowerCase().replace(/[µμ]/g, "u").replace(/[\s()[\]（）:/_#.-]/g, "")
            .replace(/毫秒|(?:milli|m)sec(?:ond)?s?$/, "ms").replace(/微秒|(?:micro|u)sec(?:ond)?s?$/, "us")
            .replace(/纳秒|(?:nano|n)sec(?:ond)?s?$/, "ns").replace(/秒|sec(?:ond)?s?$/, "s")
            .replace(/毫伏特?|millivolts?$/, "mv").replace(/微伏特?|microvolts?$/, "uv").replace(/伏特?|volts?$/, "v");
        const time = key.match(/^(?:time|timestamp|t|x|时间戳?|采样时间|时刻|相对时间)?(ms|us|ns|s)?$/);
        const voltageKey = key.replace(/^((?:ch(?:annel)?|通道)\d+)(?:voltage|电压值?)/, "$1");
        const volt = voltageKey.match(/^(?:ch(?:annel)?\d*|通道\d*|电压值?\d*|voltage|y|幅值|幅度)?(mv|uv|v)?$/);
        return {
            time: !!key && !!time,
            timeUnit: time?.[1],
            volt: !!key && !!volt,
            voltUnit: volt?.[1]?.replace("v", "V"),
            unitOnly: !key || /^(?:[mun]?s|[mu]?v)$/.test(key),
            first: /^(?:ch(?:annel)?|通道)0?1(?:[mu]?v)?$/.test(voltageKey),
            index: /^(?:index|idx|no|n|point|sample(?:index|number|no)?|序号|编号|索引|采样点|点号|(?:采样|样本)序号)$/.test(key)
        };
    }

    function mapping(header, width, options) {
        const { timeColumn, voltageColumn, timeUnit = "auto", voltageUnit = "auto", intervalUs } = options;
        const namedTime = header.findIndex(h => h.time);
        const index = header.findIndex(h => h.index);
        let t = timeColumn ?? namedTime;
        let v = voltageColumn ?? header.findIndex((h, i) => h.first && t !== i);
        if (v < 0) v = header.findIndex((h, i) => h.volt && i !== t);
        if (timeColumn === undefined && namedTime < 0 && index < 0 && width > 1) {
            const candidate = v === 0 ? 1 : 0;
            if (!header[candidate]?.volt) t = candidate;
        }
        if (v < 0) {
            v = 0;
            if (t < 0 && !header.length && width > 1) v = 1;
            while (v < width && (v === t || header[v]?.index || header[v]?.time)) v++;
        }
        if (t === v || t >= width || v >= width) throw Error("时间列与电压列必须存在且不能相同。");
        const step = Number.isFinite(intervalUs) ? intervalUs * 1e-6 : NaN;
        if (t < 0 && !(Number.isFinite(step) && step > 0)) throw Error(needInterval);
        const tu = timeUnit === "auto" ? header[t]?.timeUnit ?? "s" : timeUnit;
        const vu = voltageUnit === "auto" ? header[v]?.voltUnit ?? "V" : voltageUnit;
        return { t, v, step, ts: timeScale[tu], vs: voltScale[vu],
            ambiguous: t >= 0 && timeColumn === undefined && namedTime < 0 && timeUnit === "auto" };
    }

    function parse(csvText, options = {}) {
        if (typeof csvText !== "string" || !options || typeof options !== "object") throw Error("CSV 文本或解析参数无效。");
        const { timeColumn, voltageColumn, timeUnit = "auto", voltageUnit = "auto" } = options;
        if ((timeColumn !== undefined && (!Number.isInteger(timeColumn) || timeColumn < -1)) ||
            (voltageColumn !== undefined && (!Number.isInteger(voltageColumn) || voltageColumn < 0))) {
            throw Error("列号应为从 0 开始的整数，时间列可设为 -1。");
        }
        if (timeUnit !== "auto" && !Object.hasOwn(timeScale, timeUnit)) throw Error("时间单位无效。");
        if (voltageUnit !== "auto" && !Object.hasOwn(voltScale, voltageUnit)) throw Error("电压单位无效。");

        const time = [], volts = [];
        // Avoid materializing up to half a million lines alongside both sample arrays.
        const newline = /\r\n?|\n/g;
        let header = [], columns, separator, row = 0, start = 0;
        while (start < csvText.length) {
            const end = newline.exec(csvText);
            let line = csvText.slice(start, end?.index);
            start = end ? newline.lastIndex : csvText.length;
            row++;
            if (!line.trim() || /^\s*\/\//.test(line)) continue;
            const comment = /^\s*#/.test(line);
            if (comment) {
                if (columns || !/[,;\t]/.test(line)) continue;
                line = line.replace(/^\s*#\s*/, "");
            }
            const sep = separator ?? separatorOf(line);
            const cells = fields(line, sep, row);
            if (!columns) {
                // Instrument settings can themselves contain channel labels and unit symbols.
                if (!header.length && /^(?:source|record length|sample (?:interval|rate)|(?:vertical|horizontal) (?:units?|scale|offset)|信号源|来源|采样率|采样间隔|记录长度)$/i.test(cells[0])) continue;
                const numeric = cells.filter(s => decimal.test(s)).length;
                if (!numeric) {
                    const labels = cells.map(label);
                    const hasTime = labels.some(h => h.time || h.index);
                    const hasVoltage = labels.some(h => h.volt);
                    if (hasTime || hasVoltage) {
                        if (header.length && labels.every(h => h.unitOnly)) {
                            header.forEach((h, i) => {
                                h.timeUnit = labels[i]?.timeUnit ?? h.timeUnit;
                                h.voltUnit = labels[i]?.voltUnit ?? h.voltUnit;
                            });
                        } else {
                            header = labels;
                        }
                        continue;
                    }
                    if (!header.length) continue;
                }
                if (comment) continue;
                // Key/value preambles may contain a numeric record length or sample rate.
                if (!header.length && numeric === 1 && cells.length > 1 && !decimal.test(cells[0]) &&
                    !/^(?:[+-]?infinity|nan|)$/i.test(cells[0]) && !(timeColumn === -1 && voltageColumn > 0)) continue;
                columns = mapping(header, cells.length, options);
                separator = sep;
            }
            if (time.length >= maxSamples) throw Error("采样点数不能超过 500000。");
            const { t, v, step, ts, vs } = columns;
            const seconds = t < 0 ? time.length * step : decimal.test(cells[t]) ? Number(cells[t]) * ts : NaN;
            const voltage = decimal.test(cells[v]) ? Number(cells[v]) * vs : NaN;
            if (!Number.isFinite(seconds) || !Number.isFinite(voltage)) {
                throw Error("CSV 第 " + row + " 行时间或电压不是有效数字，请检查列号。");
            }
            if (time.length && seconds <= time[time.length - 1]) throw Error("CSV 第 " + row + " 行时间必须严格递增。");
            time.push(seconds);
            volts.push(voltage);
        }

        // Without a time label, consecutive integers can be sample indices.
        if (columns?.ambiguous && time.every((s, i) => Number.isInteger(s) && s === time[0] + i)) {
            if (!(Number.isFinite(columns.step) && columns.step > 0)) throw Error(needInterval);
            for (let i = 0; i < time.length; i++) time[i] = i * columns.step;
        }
        const { dt, uniform } = inspect({ time, volts });
        return { time, volts, dt, uniform };
    }

    function inspect(data) {
        const { time, volts } = data ?? {};
        const count = time?.length;
        if (!Number.isInteger(count) || count < 2 || count > maxSamples || count !== volts?.length) {
            throw Error("时间和电压点数必须一致，且为 2 至 500000 点。");
        }
        const dt = (time[count - 1] - time[0]) / (count - 1);
        if (!Number.isFinite(dt) || dt <= 0) throw Error("采样间隔无效。");
        let uniform = true, min = Infinity, max = -Infinity;
        for (let i = 0; i < count; i++) {
            if (!Number.isFinite(time[i]) || !Number.isFinite(volts[i])) throw Error("时间或电压包含非有限数值。");
            min = Math.min(min, volts[i]);
            max = Math.max(max, volts[i]);
            if (!i) continue;
            const delta = time[i] - time[i - 1];
            if (delta <= 0) throw Error("时间必须严格递增。");
            if (Math.abs(delta - dt) > dt * 1e-6) uniform = false;
        }
        return { dt, uniform, min, max };
    }

    // Re-arm below the mean to avoid counting small ripples near a crossing.
    function estimateFrequency(time, volts, mean, min, vpp) {
        // A narrow pulse can put the mean less than 2% of Vpp above the minimum.
        const rearm = mean - Math.min(vpp * 0.02, (mean - min) / 2);
        let armed = false, first, last, crossings = 0;
        for (let i = 1; i < volts.length; i++) {
            const a = volts[i - 1], b = volts[i];
            if (a < rearm) armed = true;
            if (!armed || a > mean || b <= mean) continue;
            const t = time[i - 1] + (time[i] - time[i - 1]) * ((mean - a) / (b - a));
            first ??= t;
            last = t;
            crossings++;
            armed = false;
        }
        if (crossings < 2 || last <= first) return null;
        const hz = (crossings - 1) / (last - first);
        return Number.isFinite(hz) ? hz : null;
    }

    function analyze(data) {
        const { min, max } = inspect(data);
        const { time, volts } = data;
        const vpp = max - min;
        if (!Number.isFinite(vpp)) throw Error("峰峰值超出数值范围。");
        const scale = Math.max(Math.abs(min), Math.abs(max)) || 1;
        let sum = 0, squares = 0;
        for (const value of volts) {
            const x = value / scale;
            sum += x;
            squares += x * x;
        }
        const mean = (sum / volts.length) * scale;
        const rms = Math.sqrt(squares / volts.length) * scale;
        const frequency = vpp ? estimateFrequency(time, volts, mean, min, vpp) : null;
        return { min, max, vpp, rms, mean, frequency };
    }

    // In-place radix-2 transform of the windowed real samples.
    function fft(re, im) {
        const n = re.length;
        for (let i = 1, j = 0; i < n; i++) {
            let bit = n >> 1;
            while (j & bit) {
                j ^= bit;
                bit >>= 1;
            }
            j ^= bit;
            if (i < j) [re[i], re[j]] = [re[j], re[i]];
        }
        for (let size = 2; size <= n; size *= 2) {
            const half = size / 2;
            for (let k = 0; k < half; k++) {
                const phase = -2 * Math.PI * k / size;
                const c = Math.cos(phase), s = Math.sin(phase);
                for (let a = k; a < n; a += size) {
                    const b = a + half;
                    const x = c * re[b] - s * im[b];
                    const y = s * re[b] + c * im[b];
                    re[b] = re[a] - x;
                    im[b] = im[a] - y;
                    re[a] += x;
                    im[a] += y;
                }
            }
        }
    }

    function spectrum(data) {
        const { dt, uniform } = inspect(data);
        if (!uniform || !data.uniform || !Number.isFinite(data.dt) || data.dt <= 0 ||
            Math.abs(data.dt - dt) > dt * 1e-6) {
            throw Error("FFT 需要均匀采样且采样间隔有效。");
        }
        const { volts } = data;
        if (volts.length < 4) throw Error("FFT 至少需要 4 个采样点。");
        const n = 2 ** Math.floor(Math.log2(Math.min(volts.length, 65536)));
        const re = new Float64Array(n), im = new Float64Array(n);
        let mean = 0;
        for (let i = 0; i < n; i++) mean += (volts[i] - mean) / (i + 1);
        for (let i = 0; i < n; i++) {
            re[i] = (volts[i] - mean) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n));
        }
        fft(re, im);

        // Periodic Hann gain = 1/2. Only interior bins have a negative-frequency mirror.
        const bins = [[0, 0]];
        const spacing = 1 / dt / n;
        for (let k = 1; k <= n / 2; k++) {
            const peak = Math.hypot(re[k], im[k]) * (k === n / 2 ? 2 : 4) / n;
            const hz = k * spacing;
            if (!Number.isFinite(peak) || !Number.isFinite(hz)) throw Error("频谱超出数值范围。");
            bins.push([hz, peak]);
        }
        return bins;
    }

    globalThis.DM40Scope = { parse, analyze, spectrum };
})();
