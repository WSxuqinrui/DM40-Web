'use strict';
const assert = require('node:assert/strict');

// Exercise each client independently of the meter tests and their browser storage.
module.exports = async function verifyPreferences(browser, url) {
  const local = url.startsWith('file:');
  const page = await browser.newPage({offline:local,viewport:{width:390,height:840}});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(6000);
  const ready=()=>page.waitForFunction(()=>document.querySelector('#count').textContent.includes('64'));
  const settings=async (locale,theme)=>{
    await page.click('#preferences');
    await page.selectOption('#language',locale);
    await page.check('#preferencesDialog input[value="'+theme+'"]');
    await page.click('#preferencesClose');
  };
  try {
    await page.emulateMedia({colorScheme:'light'});
    await page.goto(url);
    await ready();
    const initial=await page.textContent('#value');
    assert.equal(await page.getAttribute('html','data-theme'),'dark');
    await page.fill('#high','2');
    await page.click('#enabled');
    await page.evaluate(()=>{
      const chart=echarts.getInstanceByDom(document.getElementById('chart'));
      chart.dispatchAction({type:'dataZoom',start:20,end:80});
    });
    const modes={'zh-CN':'直流电压',en:'DC voltage',ru:'Пост. напряжение',ja:'直流電圧',de:'Gleichspannung'};
    const palettes=new Set();
    await page.click('#preferences');
    for(const [locale,mode] of Object.entries(modes)){
      await page.selectOption('#language',locale);
      assert.equal(await page.getAttribute('html','lang'),locale);
      assert.equal(await page.textContent('#mode'),mode);
      assert.equal(await page.locator('#targetMode option[value=vdc]').textContent(),mode);
      for(const theme of ['light','contrast','dark','ocean','system']){
        await page.check('input[name=theme][value='+theme+']');
        const state=await page.evaluate(()=>{
          const root=document.documentElement;
          const chart=echarts.getInstanceByDom(document.getElementById('chart')).getOption();
          return {theme:root.dataset.theme,bg:getComputedStyle(root).getPropertyValue('--bg'),
            color:chart.series[0].lineStyle.color,trace:getComputedStyle(root).getPropertyValue('--mint'),
            bounds:[chart.dataZoom[0].start,chart.dataZoom[0].end],width:root.scrollWidth,
            high:document.getElementById('high').value,alerts:document.getElementById('alarmLog').children.length};
        });
        assert.equal(state.theme,theme==='system'?'light':theme);
        assert.equal(state.color,state.trace);
        assert.deepEqual(state.bounds,[20,80]);
        assert.ok(state.width<=390);
        assert.equal(state.high,'2');
        assert.equal(state.alerts,1);
        palettes.add(state.bg);
      }
    }
    assert.equal(palettes.size,4);
    await page.keyboard.press('Escape');
    assert.equal(await page.textContent('#value'),initial);
    assert.match(await page.textContent('#alarmLog'),/Über Obergrenze/);
    await page.emulateMedia({colorScheme:'dark'});
    await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
    await page.click('#scopeTab');
    await page.locator('#cursorA').press('ArrowRight');
    const cursor=await page.inputValue('#cursorA');
    await page.click('#scopeSettings');
    await page.selectOption('#timeCol','2');
    await page.click('#fftView');
    await page.evaluate(()=>echarts.getInstanceByDom(document.querySelector('#scopePlot'))
      .dispatchAction({type:'dataZoom',start:10,end:40}));
    await settings('en','ocean');
    assert.equal(await page.inputValue('#cursorA'),cursor);
    assert.equal(await page.inputValue('#timeCol'),'2');
    assert.match(await page.textContent('#scopeMeta'),/Hann/);
    assert.equal(await page.evaluate(()=>echarts.getInstanceByDom(document.querySelector('#scopePlot'))
      .getOption().dataZoom[0].start),10);

    await page.reload();
    await ready();
    assert.equal(await page.getAttribute('html','lang'),'en');
    assert.equal(await page.getAttribute('html','data-theme'),'ocean');
    assert.equal(await page.textContent('#mode'),modes.en);
    assert.equal(await page.textContent('#value'),initial);
    // An unavailable localStorage must never block capture or local selection.
    await page.addInitScript(()=>Object.defineProperty(window,'localStorage',{
      get(){throw new DOMException('Storage disabled','SecurityError')}
    }));
    await page.reload();
    await ready();
    await settings('ja','light');
    assert.equal(await page.textContent('#mode'),modes.ja);
    assert.equal(await page.getAttribute('#storageWarning','hidden'),null);
    assert.deepEqual(errors,[]);
    console.log('Five languages, four palettes, system preference, reload, privacy mode and chart state passed.');
  } finally { await page.close(); }
};
