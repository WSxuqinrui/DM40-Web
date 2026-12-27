'use strict';
const $=id=>document.getElementById(id);
const text=(id,s)=>{const el=$(id);if(el.textContent!==s)el.textContent=s};
const visible=(id,on)=>$(id).hidden=!on;
const names={VDC:'直流电压',VAC:'交流电压','VDC+AC':'交直流电压',ADC:'直流电流',AAC:'交流电流','ADC+AC':'交直流电流',RES:'电阻',RES_ONLINE:'在线电阻',CAP:'电容',CONT:'通断',DIODE:'二极管',FREQ:'频率',TEMP:'温度'};
const colors={trace:'#51e3bb',muted:'#95a0a6',grid:'#31373a',red:'#ff826c'};
const clock=(t,ms=false)=>{const d=new Date(t);return d.toTimeString().slice(0,8)+(ms?'.'+String(d.getMilliseconds()).padStart(3,'0'):'')};
const duration=ms=>{const s=Math.floor(ms/1000);return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')};
const fmt=x=>Number.isFinite(x)?(Math.abs(x)>=1e6 || (Math.abs(x)<.0001&&x!==0)?x.toExponential(3):x.toFixed(4)):'—';
const row=(s,cls='')=>{let d=document.createElement('div');d.className=cls;d.textContent=s;return d};
const icons=()=>lucide.createIcons();
const chart=echarts.init($('chart'),null,{renderer:'canvas'});
let s,points=[],frames=[],ws,online=false,local=false,freeze=false,paused=false,drag=false,tab='monitor',lastUpdate=0,lastMode,alarmEvents=[],previous='',audio,toastTimer,retry;
const toast=m=>{text('toast',m);visible('toast',true);clearTimeout(toastTimer);toastTimer=setTimeout(()=>visible('toast',false),3500)};
const post=(url,body)=>fetch('/api/'+url,{method:'POST',headers:{'Content-Type':typeof body==='string'?'text/plain':'application/json','X-DM40':'1'},body:typeof body==='string'?body:JSON.stringify(body)});
async function action(action,params={}){
 if(!online){toast('服务未连接');return false}
 try{
  const res=await post('action',{action,...params});
  if(!res.ok)throw Error((await res.json()).error||'操作失败');
  return true;
 }catch(e){toast(e.message);return false}
}
function dialog(page,title){
 for(const id of ['devices','link','login'])visible(id,page===id);
 visible('close',page!=='login'); text('dialogTitle',title);
 if(!$('modal').open)$('modal').showModal();
}
$('close').onclick=()=>$('modal').close();
$('modal').oncancel=e=>{if(!$('login').hidden)e.preventDefault()};
async function pair(code){
 try{
 const res=await post('pair',{pin:code});
 if(!res.ok){text('pairError',res.status===429?'尝试次数过多，请一分钟后重试。':'配对码不正确。');return}
 $('modal').close();$('code').value='';start();
 }catch{ text('pairError','无法连接电脑。') }
}
$('login').onsubmit=e=>{e.preventDefault();pair($('code').value)};
async function start(){
 clearTimeout(retry);
 try{
 const info=await fetch('/api/info');
 if(info.status===401){
  dialog('login','连接 DM40 工作站');
  const code=location.hash.slice(1);
  if(/^\d{8}$/.test(code)){history.replaceState(null,'',location.pathname);await pair(code)}
  return;
 }
 if(!info.ok)throw Error();
 if(location.hash)history.replaceState(null,'',location.pathname);
 local=(await info.json()).local;
 visible('phone',local);
 if(tab==='openProtocol')window.openDmPage(true,local);
 ws=new WebSocket('ws://'+location.host+'/api/feed');
 ws.onmessage=e=>{
  lastUpdate=Date.now();online=true;
  $('sync').className='ok';text('sync','服务在线');
  receive(JSON.parse(e.data));
 };
 ws.onclose=offline;
 }catch{offline()}
}
function offline(){
 online=false;updateControl(false);text('sync','连接中断，重试中');$('sync').className='';
 text('signal','服务离线');$('signal').classList.remove('active');
 text('notice','已停止更新，当前为断线前的记录。');visible('notice',true);
 clearTimeout(retry);retry=setTimeout(start,2000);
}
setInterval(()=>{text('clock',clock(Date.now()));if(online && Date.now()-lastUpdate>8500)ws.close()},1000);
$('phone').onclick=async()=>{
 try{
 const r=await (await fetch('/api/local/link')).json();
 if(!r.url)return toast('当前只监听本机，请通过局域网启动器重启。');
 $('qr').src=r.qr;text('pin',r.pin);text('url',r.url);dialog('link','手机访问');
 }catch{toast('获取配对信息失败')}
};
function devices(){
 const b=s.bridge;
 const label={connected:'断开连接',scanning:'停止扫描',connecting:'取消连接',disconnected:'扫描设备'};
 text('scan',label[b.state]);$('list').replaceChildren();
 text('btStatus',b.error||({scanning:'正在扫描附近的 DM40…',connecting:'正在连接 '+b.device,connected:'已连接 '+b.device,disconnected:b.devices.length?'选择需要连接的设备':'开启万用表蓝牙，然后扫描附近设备。'})[b.state]);
 if(['scanning','disconnected'].includes(b.state))for(const d of b.devices){
  let btn=document.createElement('button');btn.append(row(d.name+' · '+d.mac),row(d.rssi+' dBm'));
  btn.onclick=()=>action('connect',{mac:d.mac});$('list').append(btn);
 }
}
$('connect').onclick=()=>{if(!online)return toast('服务未连接');devices();dialog('devices','蓝牙设备')};
$('scan').onclick=async()=>{
 const a={connected:'disconnect',connecting:'disconnect',scanning:'stopScan',disconnected:'scan'}[s.bridge.state];
 if(a==='disconnect'&&!confirm('断开仪表将停止所有客户端的采集，确认断开？'))return;
 if(await action(a) && a==='scan')setTimeout(()=>{if(s.bridge.state==='disconnected'&&!s.bridge.devices.length&&!s.bridge.error)text('btStatus','未发现设备，请检查蓝牙和仪表后重新扫描。')},10500)
};
$('sample').onclick=()=>action('demo');
$('import').onclick=()=>$('file').click();
$('file').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 if(f.size>8388608)return toast('CSV 文件不能大于 8 MB');
 try{const r=await post('upload',await f.text());toast(r.ok?'已载入 CSV':(await r.json()).error)}catch{toast('载入失败')}
};
async function download(path){
 try{let r=await fetch('/api/'+path);if(!r.ok)return toast((await r.json()).error);
 const a=document.createElement('a');a.download='DM40-'+path+'-'+Date.now()+'.csv';a.href=URL.createObjectURL(await r.blob());a.click();setTimeout(()=>URL.revokeObjectURL(a.href),15000)}catch{toast('下载失败')}
}
$('export').onclick=()=>download('export');$('save').onclick=()=>download('recording');
$('record').onclick=()=>action(s.recording?'finish':'record');
$('clear').onclick=()=>{if(confirm('清空本次实时缓存和统计？已录制的文件不受影响。'))action('clear')};
$('play').onclick=()=>action(s.playing?'pause':'play');
$('speed').onchange=e=>action('speed',{value:+e.target.value});
$('seek').oninput=e=>{drag=true;text('elapsed',duration(+e.target.value))};
$('seek').onchange=async e=>{await action('seek',{value:+e.target.value});drag=false};
$('freeze').onclick=()=>{freeze=!freeze;text('freeze',freeze?'继续波形':'暂停波形');if(!freeze)plot(true)};
$('span').onchange=()=>plot(true);
$('home').onclick=()=>plot(true);
$('expand').onclick=()=>{document.querySelector('.wave').classList.toggle('full');chart.resize()};
document.onkeydown=e=>{if(e.key==='Escape')document.querySelector('.wave').classList.remove('full')};
for(const id of ['monitor','scopeTab','packets','openProtocol'])$(id).onclick=()=>{
 tab=id;
 visible('instrument',id==='monitor');visible('scopePanel',id==='scopeTab');
 const isOpen=id==='openProtocol';
 visible('meterBar',id!=='scopeTab'&&!isOpen);
 visible('connect',!isOpen);
 visible('openTab',isOpen);
 window.openDmPage(isOpen,local);
 if(id==='scopeTab')openScope();
 visible('dashboard',id==='monitor');visible('raw',id==='packets');
 for(const n of ['monitor','scopeTab','packets','openProtocol'])$(n).classList.toggle('on',n===id);
 if(id==='monitor'){chart.resize();plot(true)}else if(id==='packets')raw();
};
$('filter').oninput=raw;
$('stoplog').onclick=()=>{paused=!paused;text('stoplog',paused?'继续':'暂停');if(!paused)raw()};
function raw(){
 if(paused||!s)return;
 const q=$('filter').value.replace(/\s/g,'').toUpperCase();
 text('packetInfo','缓存 '+frames.length+' 帧 · 校验失败 '+s.failures);
 const rows=frames.filter(f=>f.hex.replace(/\s/g,'').includes(q)).reverse();
 $('rawList').replaceChildren(...rows.map(f=>row(clock(f.time,true)+'  RX  '+f.hex+'   '+(f.ok?'OK':'CRC ERR'),f.ok?'':'warn')));
 if(!rows.length)text('rawList',q?'没有匹配的帧':'暂无蓝牙接收报文');
}
const limits=()=>['low','high'].map(k=>$(k).value===''?null:+$(k).value);
function status(p){
 if(p.value==null)return '过载';
 if(!$('enabled').checked||p.mode!==points.at(-1)?.mode||p.unit!==points.at(-1)?.unit)return '正常';
 const [lo,hi]=limits();
 return hi!=null&&p.value>hi?'超上限':lo!=null&&p.value<lo?'低于下限':'正常';
}
function testAlarm(p){
 const st=status(p);
 if($('enabled').checked&&st!=='正常'&&st!==previous){
  alarmEvents.unshift(clock(p.time)+'  '+st+'  '+p.text+' '+p.unit);
  alarmEvents.length=Math.min(50,alarmEvents.length);
  if(audio&&$('sound').checked){
   let tone=audio.createOscillator(),amp=audio.createGain();amp.gain.value=.09;tone.frequency.value=850;tone.connect(amp).connect(audio.destination);tone.start();tone.stop(audio.currentTime+.18);
  }
 }
 previous=st;
}
$('sound').onchange=async()=>{if($('sound').checked){try{audio??=new AudioContext();await audio.resume()}catch{$('sound').checked=false;toast('浏览器不支持提示音')}}};
for(const id of ['low','high','enabled'])$(id).onchange=()=>{
 const [lo,hi]=limits();
 if($('enabled').checked&&((lo==null&&hi==null)||(lo!=null&&hi!=null&&lo>=hi))){
  $('enabled').checked=false;toast('请设置有效限值，下限应低于上限');
 }
 previous='';if(points.length)testAlarm(points.at(-1));render();plot(true);
};
function receive(data){
 const old=s;s=data;
 if(s.reset){
  points=s.samples.slice(-6000);frames=[];previous='';alarmEvents=[];freeze=false;paused=false;
  text('freeze','暂停波形');text('stoplog','暂停');
 }
 const tail=s.samples.at(-1);
 let switched=false;
 // One WebSocket message may contain several mode transitions. On seek, only
 // the final sample represents a new reading, the rest is retained history.
 for(const p of s.reset?s.samples.slice(-1):s.samples){
  const key=p.mode+'|'+p.unit;
  if(lastMode&&key!==lastMode){
   switched=true;previous='';alarmEvents=[];
   $('enabled').checked=false;$('low').value='';$('high').value='';
  }
  lastMode=key;
  if(!s.reset)points.push(p);
  testAlarm(p);
 }
 if(switched&&!s.reset){
  freeze=false;text('freeze','暂停波形');
  toast('已切换到'+(names[tail.mode]||tail.mode)+'，阈值已复位');
 }
 if(points.length>6000)points.splice(0,points.length-6000);
 frames.push(...s.frames);frames=frames.slice(-250);
 // The first measurement resets history, and a fast connection can skip "connecting".
 if(old?.bridge.state!=='connected'&&s.bridge.state==='connected'&&$('modal').open&&!$('devices').hidden)$('modal').close();
 render(s.reset||!!tail);if(s.reset||tail)plot(s.reset||switched);
 if(tab==='packets')raw();
}
function render(refreshReadings=true){
 if(!s)return;
 const b=s.bridge,connected=b.state==='connected',live=s.source==='live',p=points.at(-1),unit=p?.unit||'',stats=s.stats;
 const label={connected:b.device||'已连接',disconnected:'连接设备',connecting:'连接中',scanning:'扫描中'};
 $('connect').querySelector('span').textContent=label[b.state];
 if(!$('devices').hidden&&$('modal').open)devices();
 text('signal',live?(connected?'实时采集':b.state==='connecting'?'正在连接':'已断开'):s.source==='demo'?'示例回放':'CSV 回放');
 $('signal').classList.toggle('active',live&&connected);
 text('src',live?(connected?b.device:'已停止采集'):(s.source==='demo'?'replay-test.csv':'CSV')+' · '+s.position+' / '+s.total);
 text('notice',s.message||b.error||'');visible('notice',!!(s.message||b.error));
 visible('playbar',!live);visible('livebar',live);visible('record',connected);visible('save',s.recorded);
 visible('sample',s.source!=='demo'&&b.state==='disconnected');
 $('import').disabled=b.state!=='disconnected';$('export').disabled=!points.length;
 $('record').classList.toggle('busy',s.recording);$('record').querySelector('span').textContent=s.recording?'停止录制':'录制';
 visible('clear',live);
 text('liveinfo',s.recording?'正在录制 · '+s.recordedCount+' 点':connected?'蓝牙采集 · '+s.total+' 点':'保留最后读数');
 if(!live){
  if($('play').dataset.playing!==String(s.playing)){
   $('play').dataset.playing=s.playing;$('play').title=s.playing?'暂停':'播放';
   $('play').innerHTML=s.playing?'<i data-lucide="pause"></i>':'<i data-lucide="play"></i>';icons();
  }
  if(!drag){$('seek').max=Math.max(s.duration,1);$('seek').value=s.playhead;text('elapsed',duration(s.playhead))}
  text('duration',duration(s.duration));$('speed').value=s.speed===.5?'.5':String(s.speed);
 }
 text('mode',p?names[p.mode]||p.mode:'等待读数');text('kind',p?.mode||'');text('range',p?.range||'');text('unit',unit);
 text('value',p?.text||'----');$('value').classList.toggle('warn',!!p&&status(p)!=='正常');
 updateControl(online);
 const d=s.deviceInfo;
 text('battery',d?('电量 '+d.batteryLevel+'/5'+(d.charging?' · 充电中':'')):'');
 $('secondary').replaceChildren(row(d?[d.hold?'HOLD':'',d.locked?'LOCK':'',d.secondaryText+d.secondaryUnit,d.thirdText+d.thirdUnit].filter(Boolean).join(' '):live?'BLE':'CSV'),row(p?clock(p.time,true):'--:--:--'));
 // A heartbeat or playhead update has no new rows to render.
 if(!refreshReadings)return;
 text('count',stats.count+' 个样本');
 for(const k of ['max','min','mean','delta']){
  const v=stats.count?fmt(k==='delta'?stats.max-stats.min:stats[k]):'—';
  const em=document.createElement('em');em.textContent=' '+unit;$(k).replaceChildren(v,em);$(k).title=v+' '+unit;
 }
 text('recent','最近 '+Math.min(100,points.length)+' 条');
 const lines=points.slice(-100).reverse().map(pt=>{
  let tr=document.createElement('tr'),st=status(pt);
  for(const v of [clock(pt.time,true),names[pt.mode]||pt.mode,pt.text+' '+pt.unit,pt.range,st])tr.insertCell().textContent=v;
  if(st!=='正常')tr.lastChild.className='warn';return tr;
 });
 $('lines').replaceChildren(...lines);
 document.querySelectorAll('#bounds span').forEach(el=>el.textContent=unit);
 text('alarms',!$('enabled').checked?'未启用':'已启用 · '+alarmEvents.length+' 条');
 $('alarmLog').replaceChildren(...(alarmEvents.length?alarmEvents.map(t=>row(t)):['暂无报警事件']));
 fit();
}
function fit(){
 const w=$('value').parentElement.clientWidth-$('unit').offsetWidth-13;
 if(w>0)$('value').style.fontSize=Math.min(67,Math.floor(w/(Math.max(4,$('value').textContent.length)*.61)))+'px';
}
function plot(reset=false){
 if(tab!=='monitor'||freeze)return;
 const p=points.at(-1),windowMs=+$('span').value*1000;
 let start=points.length;
 while(start>0){
  const x=points[start-1];if(x.mode!==p.mode||x.unit!==p.unit||(windowMs&&p.time-x.time>windowMs))break;start--;
 }
 const values=points.slice(start).map(x=>[x.time,x.value]);
 const valuesOnly=values.map(v=>v[1]).filter(v=>v!==null);
 const marks=$('enabled').checked?limits().filter(v=>v!=null):[];
 const ys=valuesOnly.concat(marks);let lo=ys.length?Math.min(...ys):0,hi=ys.length?Math.max(...ys):1;
 const pad=hi===lo?(Math.abs(lo)*.005||.001):(hi-lo)*.19;
 const unit=p?.unit||'';
 const axis={axisLine:{show:false},axisTick:{show:false},splitLine:{show:true,lineStyle:{color:colors.grid,type:'dashed'}},axisLabel:{color:colors.muted,fontFamily:'Consolas, monospace',fontSize:12,hideOverlap:true}};
 if(reset)chart.clear();
 chart.setOption({
  animation:false,grid:{top:25,left:6,right:22,bottom:9,containLabel:true},
  tooltip:{trigger:'axis',confine:true,renderMode:'richText',backgroundColor:'#252c2f',borderColor:colors.grid,textStyle:{color:'#fff'},formatter:a=>a.length?clock(a[0].value[0],true)+'\n'+fmt(a[0].value[1])+' '+unit:''},
  dataZoom:[{type:'inside',filterMode:'filter',zoomOnMouseWheel:true,moveOnMouseMove:true}],
  xAxis:{...axis,type:'time',splitNumber:$('chart').clientWidth>500?6:3,axisLabel:{...axis.axisLabel,formatter:t=>clock(t),margin:14}},
  yAxis:{...axis,type:'value',min:lo-pad,max:hi+pad,splitNumber:5,axisLabel:{...axis.axisLabel,formatter:n=>Number(n.toPrecision(7)).toString(),margin:12}},
  series:[{type:'line',showSymbol:values.length===1,symbol:'circle',symbolSize:6,clip:true,sampling:'lttb',data:values,
  lineStyle:{width:2.3,color:colors.trace},itemStyle:{color:colors.trace},
  areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'#51e3bb55'},{offset:1,color:'#51e3bb04'}])},
  markLine:{symbol:'none',silent:true,lineStyle:{color:colors.red},label:{position:'insideEndTop'},data:marks.map(yAxis=>({yAxis}))}}]
 });
}
new ResizeObserver(()=>{if(tab==='monitor'){chart.resize();fit()}}).observe($('chart'));
icons();start();

