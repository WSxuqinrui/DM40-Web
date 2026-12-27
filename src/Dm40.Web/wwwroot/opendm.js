(() => {
  'use strict';
  const root = document.getElementById('openTab');
  const el = id => root.querySelector('#od-' + id);
  const icon = name => '<i data-lucide="' + name + '"></i>';
  const button = (action, symbol, title, cls = '') =>
    `<button type="button" data-action="${action}" class="${cls}">${icon(symbol)}${title}</button>`;
  const shapes = { SIN:'正弦波', SQU:'方波', TRI:'三角波', RAMP:'斜坡波' };
  const fields = [
    ['frequency', '频率 · Hz', 1, 10000000, 1],
    ['amplitude', '幅度 · Vpp', 0, 3, 'any'],
    ['offset', '偏置 · V', 0, 3, 'any'],
    ['duty', '占空比 · %', 0, 100, 'any']
  ];
  const automatic = (name, label) =>
    `<label class="row od-local"><input type="checkbox" role="switch" data-auto="${name}">${label}</label>`;

  function mount() {
    root.innerHTML = `
      <div class="bar">
        <div class="row"><h2>OpenDM40</h2><span id="od-status" class="badge"></span>
          <small class="od-view">只读</small><small id="od-time"></small></div>
        <div class="row od-links">
          <select class="od-local" id="od-resource" aria-label="仪表资源"></select>
          ${button('resources','refresh-cw','刷新资源','od-local')}
          ${button('connect','plug','连接','od-local accent')}
          ${button('disconnect','unplug','断开','od-local')}
          <button type="button" data-action="state" title="同步状态" aria-label="同步状态">${icon('rotate-cw')}</button>
        </div>
      </div>
      <div id="od-device" class="muted"></div>
      <div id="od-error" class="warn" role="alert"></div>
      <div class="od-grid">
        <article class="od-meter">
          <div class="title"><h2>${icon('gauge')}万用表</h2><small id="od-meterAt"></small>${button('meter','refresh-cw','读表','od-local')}</div>
          <div id="od-meter"></div>
          <div class="title"><h2>${icon('zap')}功率</h2><small id="od-powerAt"></small>${button('power','refresh-cw','读取功率','od-local')}</div>
          <div id="od-power"></div>
          ${automatic('meter','定时读表 · 1 秒')}
        </article>
        <article class="od-scope">
          <div class="title"><h2>${icon('activity')}示波波形</h2>
            <div class="row">${button('wave','refresh-cw','读取波形','od-local')}${button('csv','download','CSV','od-local')}</div>
          </div>
          <div id="od-plot" role="img" aria-label="电压随时间变化的波形"></div>
          <div class="title"><small id="od-meta"></small>${automatic('wave','自动刷新 · 2 秒')}</div>
        </article>
        <article class="od-generator">
          <div class="title"><h2>${icon('audio-waveform')}信号发生器</h2><span id="od-output" class="badge"></span></div>
          <div id="od-actual" class="muted"></div>
          <form id="od-form" class="od-local">
            <div class="od-fields">
              <label>波形<select id="od-shape" required>
                ${Object.entries(shapes).map(([k,v]) => `<option value="${k}">${v} · ${k}</option>`).join('')}
              </select></label>
              ${fields.map(([key,title,min,max,step]) => `<label>${title}<input id="od-${key}" type="number" min="${min}" max="${max}" step="${step}" required></label>`).join('')}
            </div>
            <small id="od-limit"></small>
            <div class="row">
              ${button('generator','refresh-cw','读取参数')}
              <button data-action="configure" type="submit">${icon('sliders-horizontal')}应用参数</button>
              ${button('on','power','开启输出','od-on')}${button('off','power-off','关闭输出','od-off')}
            </div>
          </form>
        </article>
        <article class="od-scpi">
          <div class="title"><h2>${icon('square-terminal')}SCPI 查询</h2><small>只读</small></div>
          <form id="od-query" class="row od-local">
            <input id="od-command" aria-label="只读 SCPI 命令" value="*IDN?" maxlength="64" required autocomplete="off" spellcheck="false">
            <button type="submit" data-action="query">${icon('send')}查询</button>
          </form>
          <div id="od-reply"></div>
        </article>
      </div>`;
    lucide.createIcons();
    root.querySelectorAll('button[type=button]').forEach(b => b.onclick = () => run(b.dataset.action));
    for (const [form, action] of [['form','configure'], ['query','query']]) {
      el(form).onsubmit = event => { event.preventDefault(); run(action); };
    }
    root.querySelectorAll('[data-auto]').forEach(toggle => toggle.onchange = () => {
      const checked = toggle.checked;
      stopAuto();
      if (checked) {
        auto = toggle.dataset.auto;
        run(auto);
      }
      controls();
    });
    el('shape').onchange = controls;
    el('frequency').oninput = controls;
    el('resource').onchange = controls;
    DM40I18n.bind(root);
    new ResizeObserver(() => { if (active && chart) chart.resize(); }).observe(el('plot'));
  }

  let active = false, local = false, busy = false, ready = false, epoch = 0;
  let state = {}, chart, timer, auto = '', pending = false;
  const endpoint = '/api/local/opendm';
  let analogDraft, backgroundCount = 0;
  const logicLevel = g => g.shape === 'SQU' && g.frequency > 50000;
  const summary = g => `${tr(shapes[g.shape])} (${g.shape}) · ${g.frequency} Hz · ` +
    (logicLevel(g) ? tr('逻辑电平 0 至 3 V（3 Vpp，偏置 1.5 V）') : tr('{0} Vpp · 偏置 {1} V', g.amplitude, g.offset)) +
    (g.shape === 'SQU' ? ' · ' + tr('占空比 {0}%', g.duty) : '');

  // The service may prepend a connection warning or append the .NET argument name.
  function errorText(source) {
    const warning = '通信中断或响应异常，请核实仪表实际输出并重新连接。';
    if (source.startsWith(warning))
      return tr(warning) + ' ' + DM40I18n.message(source.slice(warning.length));
    return DM40I18n.message(source.replace(/\s*[（(][^()（）]*(?:command|settings)[^()（）]*[)）]$/, ''));
  }

  function resourcePrompt() {
    const select = el('resource');
    if (select.length && !select.options[0].value)
      select.options[0].text = tr(select.length > 1 ? '请选择仪表资源' : '未发现仪表资源');
  }

  let errors = [];
  function showError(...messages) {
    errors = messages.filter(Boolean);
    el('error').textContent = errors.map(errorText).join(' ');
  }

  function limitText() {
    const shape = el('shape').value;
    const fixed = logicLevel({shape, frequency:el('frequency').valueAsNumber});
    el('limit').textContent = tr(shape !== 'SQU' ? '频率上限 50 kHz' :
      fixed ? '高频方波固定为 3 Vpp，偏置 1.5 V' : '方波最高 10 MHz，超过 50 kHz 固定为 0 至 3 V');
  }

  function limits() {
    const shape = el('shape').value;
    const fixed = logicLevel({shape, frequency:el('frequency').valueAsNumber});
    el('frequency').max = shape === 'SQU' ? 10000000 : 50000;
    if (fixed) {
      analogDraft ??= [el('amplitude').value, el('offset').value];
      el('amplitude').value = 3;
      el('offset').value = 1.5;
      el('amplitude').disabled = el('offset').disabled = true;
    } else if (analogDraft) {
      [el('amplitude').value, el('offset').value] = analogDraft;
      analogDraft = null;
    }
    limitText();
  }

  function stopAuto() {
    clearTimeout(timer);
    auto = '';
    root.querySelectorAll('[data-auto]').forEach(t => t.checked = false);
  }

  function controls() {
    const connected = ready && state.connected;
    const locked = !active || !local || busy || !connected;
    const resource = el('resource');
    resource.disabled = !local || busy || connected;
    root.querySelectorAll('[data-action]').forEach(b => {
      const a = b.dataset.action;
      b.disabled = locked;
      if (a === 'state') b.disabled = busy;
      if (a === 'resources') b.disabled = !local || busy || connected;
      if (a === 'connect') b.disabled = !ready || !local || busy || connected || !resource.value;
      if (a === 'csv') b.disabled = !local || !state.wave?.volts.length;
      if (a === 'configure') b.disabled = locked || state.output !== false || !state.generator;
      if (a === 'on') b.disabled = locked || state.output === true;
      if (a === 'disconnect') b.hidden = !state.connected;
      if (a === 'connect' || a === 'resources') b.hidden = !!state.connected;
    });
    root.querySelectorAll('[data-auto]').forEach(t => {
      t.checked = auto === t.dataset.auto;
      t.disabled = locked && !t.checked;
    });
    el('shape').disabled = locked || state.output !== false || !state.generator;
    for (const [key] of fields) el(key).disabled = el('shape').disabled ||
      (key === 'duty' && el('shape').value !== 'SQU');
    limits();
    el('command').disabled = !local || !connected;
    root.setAttribute('aria-busy', String(busy));
  }

  function render(next, resetForm) {
    if (state.session !== next.session || !next.connected) {
      stopAuto();
      resetForm = true;
    }
    state = next;
    ready = true;
    const { generator } = state;
    if (resetForm || !generator) {
      analogDraft = null;
      el('shape').value = generator?.shape || 'SIN';
      for (const [key] of fields) el(key).value = generator?.[key] ?? '';
    }
    paint();
  }

  // Keep the original readings and SCPI reply for future locale changes.
  function paint() {
    const { connected, identity, resource, meter, power, wave, generator, output, reply, updatedAt } = state;
    const { locale } = DM40I18n;
    const stamp = time => time ? new Date(time).toLocaleTimeString(locale,{hour12:false}) : '';
    const reading = value => value ? value.replace(/^[\p{Script=Han}]+(?=  )|无有效读数/gu, s => tr(s)) : tr('暂无读数');
    el('status').textContent = tr(!ready ? '状态未知' : connected ? '已连接' : '未连接');
    el('status').classList.toggle('od-ok', ready && connected);
    el('device').textContent = [resource, identity].filter(Boolean).join(' · ');
    el('time').textContent = updatedAt ? tr('更新于 {0}', new Date(updatedAt).toLocaleString(locale)) : '';
    el('meterAt').textContent = stamp(state.meterAt);
    el('powerAt').textContent = stamp(state.powerAt);
    el('meter').textContent = reading(meter);
    el('power').textContent = reading(power);
    el('reply').textContent = reply || tr('暂无应答');
    el('output').textContent = tr(!ready || output == null ? '输出未知' : output ? '输出已开启' : '输出已关闭');
    el('output').classList.toggle('warn', ready && output === true);
    el('actual').textContent = generator ? stamp(state.generatorAt) + ' ' + tr('回读：{0}', summary(generator)) : tr('暂无回读参数');
    draw(wave);
    if (wave) el('meta').textContent += ' · ' + stamp(state.waveAt);
  }

  window.addEventListener('dm40-settings', () => {
    if (!el('status')) return;
    resourcePrompt();
    showError(...errors);
    limitText();
    paint();
  });

  function draw(wave) {
    const plot = el('plot');
    if (!wave?.volts.length) {
      chart?.dispose();
      chart = null;
      plot.textContent = tr('暂无波形');
      el('meta').textContent = '';
      return;
    }
    if (!chart) {
      plot.textContent = '';
      chart = echarts.init(plot);
    }
    const {volts, origin, step} = wave;
    const span = step * volts.length;
    const [scale, unit] = span < 0.001 ? [1e6,'µs'] : span < 1 ? [1e3,'ms'] : [1,'s'];
    const {muted, line, mint, card, fg, gold} = DM40I18n.colors;
    const axis = {
      type:'value', nameTextStyle:{color:muted},
      axisLabel:{color:muted, hideOverlap:true, formatter:v => String(+v.toPrecision(6))},
      splitLine:{lineStyle:{color:line}}, axisLine:{onZero:false,lineStyle:{color:muted}}
    };
    chart.setOption({
      animation:false, grid:{left:6,right:34,top:32,bottom:8,containLabel:true},
      tooltip:{trigger:'axis', confine:true, renderMode:'richText',
        backgroundColor:card, borderColor:line, textStyle:{color:fg}, axisPointer:{lineStyle:{color:gold}},
        formatter:items => items.length ? `${+items[0].value[0].toPrecision(7)} ${unit}   ${items[0].value[1]} V` : ''},
      xAxis:{...axis,name:unit,min:'dataMin',max:'dataMax',splitNumber:plot.clientWidth < 480 ? 3 : 7},
      yAxis:{...axis,name:'V',scale:true,splitNumber:5},
      series:[{type:'line',showSymbol:volts.length === 1,lineStyle:{width:1.6},color:mint,
        data:volts.map((v,i) => [(origin + i * step) * scale, v])}]
    });
    el('meta').textContent = tr('{0} 点 · 点间隔 {1} {2}', volts.length, +(step * scale).toPrecision(6), unit);
  }

  function download() {
    const {volts, origin, step} = state.wave;
    const csv = ['time_s,voltage_V', ...volts.map((v,i) => (origin + i * step) + ',' + v)].join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
    a.download = 'OpenDM40-' + Date.now() + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function request(url, body) {
    const options = {cache:'no-store'};
    if (body) {
      options.method = 'POST';
      options.headers = {'X-DM40':'1','Content-Type':'application/json'};
      options.body = JSON.stringify(body);
    }
    const response = await fetch(url, options).catch(() => {
      throw new Error('无法连接 DM40 Web 服务，请检查服务和网络。');
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !result) throw new Error(result?.error || '请求失败：' + response.status);
    return result;
  }

  async function run(action) {
    if (!active || (!local && action !== 'state')) return;
    if (action === 'csv' && state.wave?.volts.length) return download();
    if (busy || root.querySelector('[data-action="' + action + '"]')?.disabled) return;
    const current = epoch;
    const valid = () => active && current === epoch;
    const session = state.session;
    const sync = async () => {
      const next = await request('/api/opendm/state');
      if (valid()) render(next, !ready || !state.generator);
    };
    clearTimeout(timer);
    busy = true;
    controls();
    showError();
    try {
      if (action === 'state' || action === 'resources') {
        if (action === 'state' || !ready) await sync();
        if (valid() && local && !state.connected) {
          const {resources} = await request(endpoint + '/resources');
          if (!valid()) return;
          const select = el('resource');
          const previous = select.value;
          select.replaceChildren(new Option('', ''),
            ...resources.map(r => new Option(r, r)));
          resourcePrompt();
          if (resources.includes(previous)) select.value = previous;
        }
        return;
      }
      if (action === 'disconnect' && state.output !== false &&
          !confirm(tr('断开连接不会关闭信号输出，确认继续？'))) return;
      const body = {action, session};
      if (action === 'connect') body.resource = el('resource').value;
      if (action === 'query') {
        body.command = el('command').value.trim();
        if (!/^:?[\w*:]+\?$/.test(body.command)) throw new Error('仅允许单条只读查询。');
      }
      if (action === 'configure') {
        const g = {shape:el('shape').value};
        for (const [key] of fields) g[key] = el(key).valueAsNumber;
        if (g.shape !== 'SQU' && g.frequency > 50000) throw new Error('非方波频率不能超过 50 kHz。');
        if (logicLevel(g)) Object.assign(g, {amplitude:3, offset:1.5});
        if (g.shape !== 'SQU') g.duty = state.generator.duty;
        if (g.offset < g.amplitude / 2 || g.offset > 3 - g.amplitude / 2)
          throw new Error('偏置 ± 幅度的一半必须在 0 至 3 V 内。');
        if (!confirm(tr('确认写入发生器参数？') + '\n' + summary(g))) return;
        body.settings = g;
        body.confirm = true;
      }
      if (action === 'on') {
        stopAuto();
        const before = backgroundCount;
        const next = await request(endpoint, {action:'generator', session});
        if (!valid() || !local) return;
        render(next, true);
        if (document.hidden || before !== backgroundCount) return;
        if (state.session !== session || !state.connected || !state.generator || state.output !== false)
          throw new Error('未确认当前设备参数或输出已开启，未发送开启指令。');
        const settings = state.generator;
        if (!confirm([tr('已确认接线和负载允许以下信号，开启输出？'), state.resource,
          tr('设备回读：{0}', summary(settings))].join('\n'))) return;
        if (document.hidden || before !== backgroundCount) return;
        body.settings = settings;
        body.confirm = true;
      }
      if (!valid() || !local) return;
      const next = await request(endpoint, body);
      if (valid()) render(next, ['connect','generator','configure','on'].includes(action));
    } catch (error) {
      if (!valid()) return;
      stopAuto();
      showError(error.message);
      try {
        await sync();
      } catch {
        if (!valid()) return;
        ready = false;
        paint();
        showError(error.message, '状态同步失败，显示上次数据。');
      }
    } finally {
      busy = false;
      controls();
      if (pending && active) {
        pending = false;
        run('state');
      } else if (valid() && !document.hidden) {
        if (!local) timer = setTimeout(() => run('state'), 2000);
        else if (auto) timer = setTimeout(() => run(auto), auto === 'meter' ? 1000 : 2000);
      }
    }
  }

  window.openDmPage = (show, isLocal) => {
    root.hidden = !show;
    if (active === !!show && local === (isLocal === true)) return;
    epoch++;
    active = !!show;
    local = isLocal === true;
    ready = false;
    stopAuto();
    pending = active && busy;
    if (!active) return;
    if (!el('status')) mount();
    root.classList.toggle('od-readonly', !local);
    controls();
    if (!busy) run('state');
  };
  document.addEventListener('visibilitychange', () => {
    if (!active) return;
    if (document.hidden) backgroundCount++;
    stopAuto();
    controls();
    if (!document.hidden) run('state');
  });
})();
