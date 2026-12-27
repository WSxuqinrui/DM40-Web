'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const src = path.join(__dirname,'../src/Dm40.Web/wwwroot');
const read = name => fs.readFileSync(path.join(src,name),'utf8');
const catalogs = ['ui','errors','scope','opendm'].map(name=>read('i18n-'+name+'.js'));

test('every translation has four variants and retains all placeholders',()=>{
  const keys=new Set();
  const params=s=>(s.match(/\{\d+\}/g)||[]).sort();
  for(const source of catalogs) vm.runInNewContext(source,{DM40I18n:{add(dict){
    for(const [key,words] of Object.entries(dict)) {
      assert.ok(!keys.has(key),'Duplicate translation: '+key);
      keys.add(key);
      assert.equal(words.length,4,key);
      for(const text of words) {
        assert.ok(text.trim(),key);
        assert.deepEqual(params(text),params(key),key);
      }
    }
  }}});
  const html=read('index.html');
  for(const match of html.matchAll(/>([^<>\n]*\p{Script=Han}[^<>\n]*)<|(?:title|placeholder|aria-label|alt)="([^"]*\p{Script=Han}[^"]*)"/gu)){
    const key=(match[1]||match[2]).trim();
    if (['中文','简体中文','日本語'].includes(key)||key.startsWith('DM40 Standalone '))continue;
    assert.ok(keys.has(key),'Untranslated static label: '+key);
  }
});

test('localization preserves arbitrary device names and measurement strings',()=>{
  for(const locale of ['zh-CN','en','ru','ja','de']){
    const env={window:{matchMedia:()=>({matches:true})},document:{documentElement:{dataset:{}}},
      localStorage:{getItem:()=>JSON.stringify({locale,theme:'system'})}};
    vm.runInNewContext([read('i18n.js'),...catalogs,'globalThis.strings=DM40I18n;'].join('\n'),env);
    const api=env.strings;
    assert.equal(api.locale,locale);
    assert.equal(env.document.documentElement.dataset.theme,'light');
    const device='DM40 $& {1} <USB> · 02';
    assert.ok(api.translate('仪表：{0}',device).includes(device));
    assert.equal(api.message('VOLT 1.20E-3,0.001'),'VOLT 1.20E-3,0.001');
    const error='CSV 第 42 行引号位置错误。';
    assert.equal(api.message(error),api.translate('CSV 第 {0} 行引号位置错误。',42));
    if(locale!=='zh-CN')assert.notEqual(api.message(error),error);
  }
});
