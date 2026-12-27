'use strict';
const {chromium} = require('playwright');
const {spawn} = require('node:child_process');
const net = require('node:net');
const {once} = require('node:events');
const {setTimeout: delay} = require('node:timers/promises');
const path = require('node:path');
const fs = require('node:fs/promises');
const assert = require('node:assert/strict');

async function run() {
  const exe = path.resolve(process.argv[2] || path.join(__dirname,'../publish/DM40Web.exe'));
  await fs.access(exe);
  const listener = net.createServer().listen(0,'127.0.0.1');
  await once(listener,'listening');
  const {port} = listener.address();
  listener.close();
  await once(listener,'close');
  const url = 'http://127.0.0.1:'+port;
  const server = spawn(exe,['--port',String(port)],{windowsHide:true,stdio:'inherit'});
  let browser;
  try {
    let ready = false;
    for(let i=0;i<100 && server.exitCode===null;i++) {
      try {
        ready=(await (await fetch(url+'/api/info')).json()).local;
        if(ready)break;
      } catch {}
      await delay(100);
    }
    assert.ok(ready,'Local server did not start');
    browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const page = await browser.newPage();
    page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(url);
    const wait = (id,v)=>page.waitForFunction(([id,v])=>document.getElementById(id).textContent===v,[id,v]);
    await wait('sync','服务在线');
    await wait('count','64 个样本');
    await require('./appearance.cjs')(browser,url);
    // A phone must be able to change language before entering the pairing code.
    const phone=await browser.newPage({viewport:{width:320,height:720}});
    await phone.route('**/api/info',route=>route.fulfill({status:401}));
    await phone.goto(url);
    await phone.fill('#code','1234');
    await phone.click('#pairPreferences');
    await phone.selectOption('#language','de');
    await phone.click('#preferencesClose');
    assert.equal(await phone.inputValue('#code'),'1234');
    assert.equal(await phone.getAttribute('#code','placeholder'),'8-stelliger Code');
    assert.equal(await phone.isVisible('#login'),true);
    assert.equal(await page.getAttribute('html','lang'),'zh-CN');
    await phone.close();
    await page.click('#play');
    await page.waitForFunction(()=>document.querySelector('#play').title==='暂停');
    await page.click('#play');
    await page.waitForFunction(()=>document.querySelector('#play').title==='播放');
    assert.notEqual(await page.textContent('#count'),'64 个样本');
    const csv = [
      'Timestamp,Value,Unit,Mode,Range,Aux1,Aux2,Alarm',
      '2026-01-01 12:00:00.000,0.000002,µA,ADC,AUTO,1.25,-2,high',
      '2026-01-01 12:00:01.000,0.000004,µA,ADC,AUTO,,,'
    ];
    await page.setInputFiles('#file',{name:'data.csv',mimeType:'text/csv',buffer:Buffer.from(csv.join('\n'))});
    await wait('signal','CSV 回放');
    await wait('value','4.0000');
    await page.locator('#seek').press('Home');
    await wait('value','2.0000');
    const saved=page.waitForEvent('download');
    await page.click('#export');
    const data=await fs.readFile(await (await saved).path(),'utf8');
    const rows=data.trim().split(/\r?\n/);
    assert.equal(rows.length,3);
    assert.ok(rows[1].endsWith(',µA,ADC,AUTO,1.25,-2,high'));
    assert.equal(Number(rows[2].split(',')[1]),0.000004);
    await page.click('#scopeTab');
    await page.click('#fftView');
    assert.match(await page.textContent('#scopeMeta'),/Hann/);
    await page.click('#monitor');

    // Feed simulated snapshots directly to the view. Never scan or control a device.
    const view=await page.evaluate(()=>{
      const data={...s,reset:false,samples:[],frames:[]};
      const first=document.querySelector('#lines tr');
      receive(data);
      const unchanged=first===document.querySelector('#lines tr');
      document.querySelector('#connect').click();
      const bridge={...s.bridge,device:'DM40A',state:'connecting'};
      receive({...data,bridge});
      const live={...data,bridge:{...bridge,state:'connected'},source:'live',total:6500,
        samples:[{...points.at(-1),mode:'VDC',unit:'V'}],deviceInfo:{},reset:true};
      receive(live);
      const closed=!document.querySelector('#modal').open;
      const count=document.querySelector('#liveinfo').textContent;
      receive({...live,reset:false,samples:[],recording:true,recordedCount:11});
      const recorded=document.querySelector('#liveinfo').textContent;
      document.querySelector('#high').value='1';
      document.querySelector('#enabled').click();
      document.querySelector('#freeze').click();
      const last=live.samples[0];
      receive({...live,reset:false,samples:[{...last,mode:'ADC',unit:'A'},last]});
      const reset=!document.querySelector('#enabled').checked && document.querySelector('#high').value==='' &&
        document.querySelector('#freeze').textContent==='暂停波形';
      return {unchanged,closed,count,recorded,reset};
    });
    assert.deepEqual(view,{unchanged:true,closed:true,count:'蓝牙采集 · 6500 点',recorded:'正在录制 · 11 点',reset:true});
    assert.deepEqual(errors,[]);
    console.log('Local WebSocket, playback, export, scope and simulated BLE UI passed.');
  } finally {
    await browser?.close();
    server.kill();
  }
}
run().catch(e=>{console.error(e);process.exitCode=1});
