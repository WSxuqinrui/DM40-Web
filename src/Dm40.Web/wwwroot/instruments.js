'use strict';
// The scope can also be loaded independently, without the page's language module.
function instTr(key,...args){
  return typeof tr==='function' ? tr(key,...args) : key.replace(/\{(\d+)\}/g,(_,i)=>args[i]);
}
function instMessage(message){
  return typeof DM40I18n==='undefined' ? message : DM40I18n.message(message);
}
let controlBusy=false;
function updateControl(online) {
  const p=points.at(-1), d=s?.deviceInfo;
  const ready=online && s?.source==='live' && s.bridge.state==='connected' && !!p && !!d;
  const disabled=!ready || controlBusy || !!s?.control?.pending;
  const auto=!!p?.range?.startsWith('AUTO');
  for(const id of ['targetMode','switchMode','holdMode','relative','autoMode']) $(id).disabled=disabled;
  $('switchMode').disabled ||= !$('targetMode').value;
  $('autoMode').disabled ||= !['VDC','VAC','ADC','AAC','RES','ADC+AC','VDC+AC','RES_ONLINE'].includes(p?.mode);
  for(const [id,on] of [['holdMode',d?.hold],['autoMode',auto]]){
    $(id).classList.toggle('selected',ready && !!on);
    $(id).setAttribute('aria-pressed',String(ready && !!on));
  }
  const status=!online?instTr('服务离线'):!ready?instTr('等待仪表连接'):controlBusy?instTr('正在提交…'):
    s.control?.message?instMessage(s.control.message):s.control?.pending?instTr('等待仪表回读…'):
    instTr('已连接 · {0}',instTr(names[p.mode]||p.mode));
  if($('controlStatus').textContent!==status) text('controlStatus',status);
}

function mountControl(){
  const refresh=()=>updateControl(typeof online==='undefined'||online);
  $('targetMode').onchange=refresh;
  if(typeof window!=='undefined')window.addEventListener('dm40-settings',refresh);
  async function send(command,label) {
    if(!command || controlBusy || s.control?.pending || s.bridge.state!=='connected')return;
    const switching=command===$('targetMode').value;
    const prompt=[instTr('仪表：{0}',s.bridge.device),label];
    if(switching)prompt.push(instTr('请先将表笔与被测回路断开，确认表笔插孔和目标档位匹配。'));
    if(!confirm(prompt.join('\n')))return;
    controlBusy=true; refresh();
    try{
      const ok=await action('control',{command});
      if(ok)$('targetMode').value='';
    }catch(e){toast(instMessage(e.message))}
    finally {controlBusy=false;refresh()}
  }
  $('switchMode').onclick=()=>send($('targetMode').value,instTr('切换到{0}？',$('targetMode').selectedOptions[0].textContent));
  $('holdMode').onclick=()=>send(s.deviceInfo.hold?'hold-off':'hold-on',instTr(s.deviceInfo.hold?'解除读数保持？':'保持读数？'));
  $('autoMode').onclick=()=>{
    const auto=points.at(-1).range.startsWith('AUTO');
    send(auto?'auto-off':'auto-on',instTr(auto?'关闭自动量程？':'开启自动量程？'));
  };
  $('relative').onclick=()=>send('rel',instTr('切换 REL 相对测量？请在仪表上确认结果。'));
}
document.addEventListener('DOMContentLoaded',mountControl);

let openScope;
{
  let graph,data,metrics,fft,filename='',csv='',isFFT=false,sourceName='',problemText;
  const f=(x,unit='')=>Number.isFinite(x)?Number(x.toPrecision(6))+' '+unit:'—';
  const timeFmt=x=>Math.abs(x)>=1?f(x,'s'):Math.abs(x)>=1e-3?f(x*1e3,'ms'):Math.abs(x)>=1e-6||!x?f(x*1e6,'μs'):f(x*1e9,'ns');
  const hz=x=>x>=1e6?f(x/1e6,'MHz'):x>=1000?f(x/1000,'kHz'):f(x,'Hz');
  const cursors=()=>['cursorA','cursorB'].map(id=>+$(id).value);
  function cursorLines(){
    const [a,b]=cursors();
    const dt=data.time[b]-data.time[a], dv=data.volts[b]-data.volts[a];
    text('cursorDiff','Δt '+timeFmt(dt)+'   ·   ΔV '+f(Math.abs(dv)<1e-14*metrics.vpp?0:dv,'V')+'   ·   1/|Δt| '+(dt?hz(1/Math.abs(dt)):'—'));
    return {symbol:'none',precision:15,silent:true,animation:false,data:[a,b].map((i,k)=>({
      xAxis:data.time[i],lineStyle:{color:k?colors.trace:colors.gold,type:'dashed'},
      label:{formatter:k?'B':'A',color:k?colors.trace:colors.gold,position:'insideEndTop',rotate:0,fontWeight:'bold'}
    }))};
  }
  // A flat typed series avoids allocating and cloning up to 500,000 point arrays.
  function timeSeries(){
    const values=new Float64Array(data.time.length*2);
    for(let i=0;i<data.time.length;i++){
      values[2*i]=data.time[i];
      values[2*i+1]=data.volts[i];
    }
    return values;
  }
  function draw(refresh=false){
    const n=data.time.length;
    const tone=isFFT?colors.trace:colors.gold;
    const xfmt=isFFT?hz:timeFmt;
    const axis={type:'value',scale:true,axisLine:{show:false},axisTick:{show:false},
      splitLine:{lineStyle:{color:colors.grid,type:'dashed'}},splitNumber:$('scopePlot').clientWidth>540?8:4};
    const label={fontFamily:'Consolas, monospace',fontSize:12,color:colors.muted,hideOverlap:true};
    $('timeView').classList.toggle('selected',!isFFT);
    $('fftView').classList.toggle('selected',isFFT);
    visible('scopeCursors',!isFFT);
    const meta=[instTr('{0} 点',n),data.uniform?instTr('{0} 采样',hz(1/data.dt)):instTr('非等间隔'),timeFmt(data.time[n-1]-data.time[0])];
    if(isFFT)meta.push(instTr('FFT 前 {0} 点 · Δf {1} · Hann 窗 · 峰值谱',(fft.length-1)*2,hz(fft[1][0])));
    text('scopeMeta',meta.join(' · '));
    // Merge styles only on settings changes, keeping the zoom and the original data.
    const series={type:'line',dimensions:['x','voltage'],showSymbol:false,lineStyle:{width:1.6,color:tone},sampling:'lttb',
      itemStyle:{color:tone},markLine:isFFT?undefined:cursorLines()};
    if(!refresh)series.data=isFFT?fft:timeSeries();
    graph.setOption({
      animation:false,grid:{left:8,right:20,bottom:48,top:20,containLabel:true},
      tooltip:{trigger:'axis',confine:true,renderMode:'richText',backgroundColor:colors.card,borderColor:colors.grid,
        textStyle:{color:colors.fg},formatter:a=>a.length?xfmt(a[0].value[0])+'\n'+f(a[0].value[1],'V'):''},
      xAxis:{...axis,min:'dataMin',max:'dataMax',axisLabel:{...label,showMaxLabel:false,formatter:xfmt}},
      yAxis:{...axis,splitNumber:5,axisLabel:{...label,formatter:n=>f(n,'V')}},
      // Filter before LTTB sampling so zooming in restores the original detail.
      dataZoom:[{type:'inside',filterMode:'filter'},{type:'slider',filterMode:'filter',bottom:5,height:20,borderColor:colors.grid,
        backgroundColor:colors.card,handleStyle:{color:colors.card,borderColor:colors.muted},moveHandleStyle:{color:colors.muted},
        dataBackground:{lineStyle:{color:colors.muted},areaStyle:{color:colors.muted}},
        selectedDataBackground:{lineStyle:{color:tone},areaStyle:{color:tone}},
        textStyle:{color:colors.muted},fillerColor:echarts.color?.modifyAlpha(colors.trace,.15),showDetail:false}],
      series:[series]
    },!refresh);
  }
  function renderStats(){
    text('scopeName',sourceName||instTr('1 kHz · 合成信号'));
    text('scopeKind',instTr(sourceName?'本地 CSV':'离线示例'));
    const m=metrics;
    $('scopeStats').replaceChildren(...[
      ['峰峰值',f(m.vpp,'V')],['有效值',f(m.rms,'V')],['平均值',f(m.mean,'V')],
      ['最小值',f(m.min,'V')],['最大值',f(m.max,'V')],['频率估计',m.frequency?hz(m.frequency):'—'],
      ['周期估计',m.frequency?timeFmt(1/m.frequency):'—']
    ].map(([label,v])=>{const item=row('');item.append(row(instTr(label),'muted'),row(v,'reading'));return item}));
  }
  function loadData(next,title) {
    const analysis=DM40Scope.analyze(next);
    data=next;metrics=analysis;fft=null;isFFT=false;sourceName=title;
    const n=data.time.length;
    for(const id of ['cursorA','cursorB'])$(id).max=n-1;
    $('cursorA').value=Math.floor(n/4);
    $('cursorB').value=Math.min(n-1,Math.floor(n/4)+(metrics.frequency&&data.uniform?Math.max(1,Math.round(1/data.dt/metrics.frequency)):Math.ceil(n/4)));
    renderStats();clearProblem();visible('columnForm',false);draw();
  }
  function example(){
    const dt=1/256000;
    const time=Array.from({length:2048},(_,i)=>i*dt);
    const volts=time.map(t=>1.2*Math.sin(2*Math.PI*1000*t)+.22*Math.sin(6*Math.PI*1000*t)+.15);
    loadData({time,volts,dt,uniform:true},'');
  }
  function problem(render){problemText=render;text('scopeMsg',render());visible('scopeMsg',true)}
  function clearProblem(){problemText=null;visible('scopeMsg',false)}
  function parseFile(){
    if(!csv)return problem(()=>instTr('请先选择示波器 CSV 文件。'));
    const options={timeUnit:$('timeScale').value,voltageUnit:$('voltScale').value};
    for(const [key,id] of [['timeColumn','timeCol'],['voltageColumn','voltCol'],['intervalUs','stepUs']]){
      if($(id).value!=='')options[key]=Number($(id).value);
    }
    try{loadData(DM40Scope.parse(csv,options),filename)}
    catch(e){
      problem(()=>instTr('{0}：{1} 当前仍显示{2}。',filename,instMessage(e.message),sourceName||instTr('示例')));
      visible('columnForm',true);
    }
  }
  function setup(){
    graph=echarts.init($('scopePlot'));
    new ResizeObserver(()=>{if(tab==='scopeTab')graph.resize()}).observe($('scopePlot'));
    for(const key of ['timeCol','voltCol']){
      for(let i=0;i<32;i++)$(key).add(new Option(instTr('第 {0} 列',i+1),String(i)));
    }
    if(typeof window!=='undefined')window.addEventListener('dm40-settings',()=>{
      for(const key of ['timeCol','voltCol']){
        for(const option of $(key).options){
          if(/^\d+$/.test(option.value))option.text=instTr('第 {0} 列',Number(option.value)+1);
        }
      }
      if(problemText)text('scopeMsg',problemText());
      renderStats();draw(true);
    });
    $('scopeOpen').onclick=()=>$('oscFile').click();
    $('scopeSettings').onclick=()=>visible('columnForm',$('columnForm').hidden);
    $('oscFile').onchange=async e=>{
      const file=e.target.files[0];e.target.value='';if(!file)return;
      if(file.size>32*1024*1024)return problem(()=>instTr('示波 CSV 文件不能超过 32 MiB。'));
      $('scopeOpen').disabled=true;
      try{
        const buffer=await file.arrayBuffer();
        try{csv=new TextDecoder('utf-8',{fatal:true}).decode(buffer)}
        catch{csv=new TextDecoder('gb18030').decode(buffer)}
        filename=file.name;
        $('columnForm').reset();
        text('scopePreview',filename+'\n'+csv.slice(0,800).split(/\r?\n/).slice(0,5).join('\n'));
        parseFile();
      }catch(e){problem(()=>instTr('无法打开文件：{0}',instMessage(e.message)))}
      finally{$('scopeOpen').disabled=false}
    };
    $('columnForm').onsubmit=e=>{e.preventDefault();parseFile()};
    $('scopeDemo').onclick=example;
    $('scopeReset').onclick=()=>graph.dispatchAction({type:'dataZoom',start:0,end:100});
    $('timeView').onclick=()=>{isFFT=false;clearProblem();draw()};
    $('fftView').onclick=()=>{
      try{fft??=DM40Scope.spectrum(data);isFFT=true;clearProblem();draw()}
      catch(e){problem(()=>instMessage(e.message))}
    };
    for(const id of ['cursorA','cursorB'])$(id).oninput=()=>graph.setOption({series:[{markLine:cursorLines()}]});
    example();
  }
  openScope=()=>{if(!graph)setup();else graph.resize()};
}
