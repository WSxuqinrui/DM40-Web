"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");

const context = {};
vm.runInNewContext(readFileSync(join(__dirname, "../src/Dm40.Web/wwwroot/scope-data.js"), "utf8"), context);
const { parse, analyze, spectrum } = context.DM40Scope;

function close(actual, expected, tolerance = 1e-10) {
    assert.ok(Math.abs(actual - expected) <= tolerance, actual + " != " + expected);
}

function tone(count, bin, offset = 2, peak = 3) {
    const rows = ["Time (us),CH1 (V)"];
    for (let i = 0; i < count; i++) {
        rows.push(i * 125 + "," + (offset + peak * Math.sin(2 * Math.PI * bin * i / count)));
    }
    return parse(rows.join("\n"));
}

test("metadata, quoted fields, scientific notation and reordered channels", () => {
    const data = parse('\uFEFFModel,"Scope, 1"\r\nRecord Length,3\r\nSample Interval,1e-6\r\n' +
        '"Index","CH2 (V)","Time [µs]","CH1 (mV)"\r\n0,5,-1,-1.25E+3\r\n1,6,0,+.25e3\r\n2,7,1,0');
    assert.deepEqual([...data.time], [-1e-6, 0, 1e-6]);
    assert.deepEqual([...data.volts], [-1.25, 0.25, 0]);
    assert.equal(data.uniform, true);
    close(data.dt, 1e-6);
});

test("metadata is not a channel header; commented headers retain units", () => {
    const csv = "Source,CH1\nRecord Length,2\nSample Rate,1000\n# Time(ms),CH1 Voltage(mV)\n0,100\n1,200";
    const data = parse(csv, { intervalUs: 10 });
    close(data.dt, 0.001);
    close(data.volts[1], 0.2);
    const manual = parse("Horizontal Units,s\nVertical Units,V\n" + csv, { timeColumn: 0, voltageColumn: 1 });
    assert.deepEqual(manual, data);
    assert.throws(() => parse("Index\n0\n1", { intervalUs: 10 }), /电压/);
    assert.throws(() => parse("Time,CH1\n0,1\n1,2\n2,1\"2\""), /引号/);
    assert.throws(() => parse("Time,CH1\n0,1\n1,2\n2,3", { timeColumn: -1, intervalUs: true }), /采样间隔/);
});

test("Chinese units, separate unit row, bare units and decimal seconds", () => {
    const a = parse("序号;时间（毫秒）;通道1（微伏）\n1;0;500000\n2;2;0");
    close(a.dt, 0.002);
    close(a.volts[0], 0.5);
    const b = parse("Time\tCH1\n(ns)\t(μV)\n0\t100\n10\t-100");
    close(b.dt, 1e-8, 1e-18);
    close(b.volts[1], -0.0001);
    close(parse("ms,mV\n0,0\n1,5").dt, 0.001);
    close(parse("0,0\n.001,1").dt, 0.001);
});

test("delimiters within quoted headings do not override the CSV separator", () => {
    const csv = '"Note; ""a,b""\t","Time(ms)",CH1(mV)\r"foo;bar",0,500\r\n"foo\tbar",1,-500';
    const data = parse(csv);
    close(data.dt, 0.001);
    assert.deepEqual([...data.volts], [0.5, -0.5]);
    assert.throws(() => parse(csv + "\n\n// comment\nbad,2,NaN"), /第 6 行/);
});

test("unit rows retain the channel order and scale full unit names", () => {
    const csv = "Index,Time,CH2,CH1\n-,ms,mV,mV\n0,5,123,999\n1,6,125,1000";
    const data = parse(csv);
    close(data.dt, 0.001);
    close(data.volts[0], 0.999);
    close(parse(csv, { voltageColumn: 2 }).volts[0], 0.123);
    for (const header of ["Time (milliseconds),CH1 (millivolts)", "Time,Channel 1\n(milliseconds),(millivolts)"]) {
        const sample = parse(header + "\n0,500\n2,-500");
        close(sample.dt, 0.002);
        assert.deepEqual([...sample.volts], [0.5, -0.5]);
    }
});

test("manual zero-based mapping and units override labels", () => {
    const data = parse("CH1,Time(s),CH2(V)\n3,0,1000\n4,1000,-1000", {
        timeColumn: 1, voltageColumn: 2, timeUnit: "us", voltageUnit: "mV"
    });
    close(data.dt, 0.001);
    assert.deepEqual([...data.volts], [1, -1]);
    close(parse("A,B,C\n50,0,1\n20,1,3", { timeColumn: 2, voltageColumn: 0 }).dt, 2);
});

test("never infer seconds from sample indices; synthetic times use the supplied interval", () => {
    for (const csv of ["Index,CH1\n0,3\n1,4", "序号,电压\n1,3\n2,4", "0,3\n1,4", "CH1\n3\n4"]) {
        assert.throws(() => parse(csv), /采样间隔/);
    }
    const data = parse("n,CH1 [mV]\n7,500\n8,250", { timeColumn: -1, intervalUs: 2.5 });
    close(data.dt, 2.5e-6);
    assert.deepEqual([...data.volts], [0.5, 0.25]);
    close(parse("1\n2\n3", { timeColumn: -1, intervalUs: 8 }).time[2], 16e-6);
    close(parse("0,3\n1,4", { timeColumn: 0 }).dt, 1);
});

test("invalid mappings, units, missing or malformed samples and timestamps fail in Chinese", () => {
    const csv = "Time,CH1\n0,1\n1,2";
    for (const options of [{ timeColumn: -2 }, { timeColumn: -1 }, { timeColumn: -1, intervalUs: 0 },
        { timeColumn: 1, voltageColumn: 1 }, { voltageColumn: -1 }, { voltageColumn: 3 },
        { timeColumn: 0.5 }, { timeUnit: "min" }, { voltageUnit: "kV" }]) {
        assert.throws(() => parse(csv, options), /[\u4e00-\u9fff]/);
    }
    for (const bad of ["", "Time,CH1\n0,1", csv + "\n1,3", csv + "\n-1,3", "Time,CH1\n0,bad\n1,1\n2,3",
        ...["2,", "2", "2,1V", "2,0xff", "2,NaN", "2,1e500", "Infinity,1", '2,"3'].map(row => csv + "\n" + row)]) {
        assert.throws(() => parse(bad), /[\u4e00-\u9fff]/);
    }
});

test("stats use all samples, including DC, and interpolate rising edges", () => {
    const stats = analyze(tone(1024, 32));
    close(stats.mean, 2);
    close(stats.min, -1);
    close(stats.max, 5);
    close(stats.vpp, 6);
    close(stats.rms, Math.sqrt(8.5));
    close(stats.frequency, 250);
    assert.equal(analyze(parse("Time,V\n0,1\n1,2")).frequency, null);
    assert.equal(analyze(tone(64, 0)).frequency, null);
});

test("low duty cycle pulse trains still re-arm the frequency estimate", () => {
    const time = Array.from({ length: 500 }, (_, i) => i / 1000);
    const volts = time.map((_, i) => i % 100 === 50 ? 3 : 0);
    close(analyze({ time, volts }).frequency, 10);
    close(analyze({ time, volts: volts.map(v => v - 2) }).frequency, 10);
});

test("FFT removes DC, returns single-sided Hann amplitudes and leaves the source intact", () => {
    const data = tone(1024, 32);
    const before = data.volts.slice();
    const bins = spectrum(data);
    assert.equal(bins.length, 513);
    close(bins[0][1], 0);
    close(bins[32][0], 250);
    close(bins[32][1], 3);
    close(bins[31][1], 1.5);
    close(bins[34][1], 0);
    close(bins.at(-1)[0], 4000);
    assert.deepEqual(data.volts, before);
    assert.ok(spectrum(tone(32, 0)).every(([, v]) => v === 0));
    close(spectrum(parse("Time,V\n0,4\n1,0\n2,4\n3,0"))[2][1], 2);
});

test("off-bin spectrum agrees with a direct DFT including Nyquist", () => {
    const data = tone(64, 4.65);
    const bins = spectrum(data);
    const n = data.volts.length;
    const mean = data.volts.reduce((a, b) => a + b, 0) / n;
    for (let k = 1; k <= n / 2; k++) {
        let re = 0, im = 0;
        for (let i = 0; i < n; i++) {
            const sample = (data.volts[i] - mean) * Math.sin(Math.PI * i / n) ** 2;
            re += sample * Math.cos(2 * Math.PI * k * i / n);
            im -= sample * Math.sin(2 * Math.PI * k * i / n);
        }
        close(bins[k][1], Math.hypot(re, im) * (k === n / 2 ? 2 : 4) / n);
    }
});

test("uneven timing allows stats only; invalid numeric inputs cannot bypass FFT checks", () => {
    const data = parse("Time(ns),CH1\n0,0\n1,1\n2,2\n4,3");
    assert.equal(data.uniform, false);
    close(analyze(data).mean, 1.5);
    assert.throws(() => spectrum(data), /均匀|等间隔/);
    assert.throws(() => spectrum({ ...data, uniform: true }), /均匀|等间隔/);
    const valid = tone(16, 2);
    for (const bad of [{ dt: NaN }, { dt: 0 }, { uniform: false }, { dt: valid.dt * 2 }]) {
        assert.throws(() => spectrum({ ...valid, ...bad }), /[\u4e00-\u9fff]/);
    }
    for (const field of ["time", "volts"]) {
        const corrupt = tone(16, 2);
        corrupt[field][15] = Infinity;
        assert.throws(() => spectrum(corrupt), /[\u4e00-\u9fff]/);
        assert.throws(() => analyze(corrupt), /[\u4e00-\u9fff]/);
    }
});

test("FFT takes the leading power of two, at most 65536 samples", () => {
    assert.equal(spectrum(tone(1000, 10)).length, 257);
    const data = tone(65537, 100);
    assert.equal(spectrum(data).length, 32769);
    data.volts[65536] = NaN;
    assert.throws(() => spectrum(data), /[\u4e00-\u9fff]/);
});

test("500000 samples accepted, next sample rejected rather than truncated", () => {
    const csv = "CH1\n" + "1\n".repeat(500000);
    const options = { timeColumn: -1, intervalUs: 1 };
    assert.equal(parse(csv, options).volts.length, 500000);
    assert.throws(() => parse(csv + "2", options), /500000/);
});

test("zoom draws the original samples in the visible range; FFT reports its actual window", async () => {
    const echarts = require("../src/Dm40.Web/wwwroot/echarts.min.js");
    const graph = echarts.init(null, null, { renderer: "svg", ssr: true, width: 480, height: 300 });
    const elements = {};
    const $ = id => elements[id] ??= {
        value: "", classList: { toggle() {} }, add() {}, replaceChildren() {}, reset() {}
    };
    const ui = {
        DM40Scope: context.DM40Scope, echarts: { init: () => graph },
        document: { addEventListener() {} }, Option: class {}, ResizeObserver: class { observe() {} },
        $, row: () => ({ append() {} }), visible() {}, text: (id, value) => $(id).textContent = value,
        colors: {}, TextDecoder, Float64Array
    };
    try {
        vm.runInNewContext(readFileSync(join(__dirname, "../src/Dm40.Web/wwwroot/instruments.js"), "utf8") + "\nopenScope();", ui);
        $("timeScale").value = $("voltScale").value = "auto";
        const csv = "Time(ms),CH1(V)\n" + Array.from({ length: 10001 }, (_, i) => i + "," + (i % 100)).join("\n");
        await $("oscFile").onchange({ target: { files: [{ name: "zoom.csv", arrayBuffer: () => Buffer.from(csv) }] } });
        assert.equal($("scopeName").textContent, "zoom.csv");
        graph.dispatchAction({ type: "dataZoom", start: 20, end: 21 });
        const series = graph.getModel().getSeries()[0];
        assert.equal(series.getData().count(), 101);
        close(series.getDataParams(1).value[0], 2.001);
        close(series.getDataParams(1).value[1], 1);
        $("fftView").onclick();
        assert.match($("scopeMeta").textContent, /8192 点/);
    } finally {
        graph.dispose();
    }
});
