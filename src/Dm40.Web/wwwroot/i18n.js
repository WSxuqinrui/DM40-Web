'use strict';
// The Chinese source text is the fallback. Catalogs are loaded locally before mount.
const DM40I18n = (() => {
  const languages = ['zh-CN','en','ru','ja','de'];
  const themes = ['dark','light','ocean','contrast','system'];
  const systemLight = window.matchMedia('(prefers-color-scheme: light)');
  const key = 'dm40.appearance';
  const root = document.documentElement;
  const entries = new Map(), patterns = [], bindings = [];
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch {}
  let locale = languages.includes(saved?.locale) ? saved.locale : 'zh-CN';
  let theme = themes.includes(saved?.theme) ? saved.theme : 'dark';
  function setRoot() {
    root.lang = locale;
    root.dataset.theme = theme === 'system' ? (systemLight.matches ? 'light' : 'dark') : theme;
  }
  setRoot();

  function add(catalog) {
    for (const [source,translations] of Object.entries(catalog)) {
      if (translations.length !== languages.length-1) throw Error('Incomplete translation: '+source);
      entries.set(source, [source,...translations]);
      // Match server messages by the fixed parts of the message, never by user data.
      if (!source.includes('{0}')) continue;
      const parts = source.split(/\{\d+\}/);
      const escape = s => s.replace(/[.*+?^$()|[\]{}\\]/g,'\\$&');
      const pattern = new RegExp('^'+parts.map(escape).join('([\\s\\S]*?)')+'$');
      patterns.push({source,pattern,specificity:parts.join('').length});
    }
    patterns.sort((a,b)=>b.specificity-a.specificity);
  }
  function translate(source,...args) {
    const value = entries.get(source)?.[languages.indexOf(locale)] ?? source;
    if (!args.length) return value;
    return value.replace(/\{(\d+)\}/g,(raw,index)=>args[index] ?? raw);
  }
  function message(source) {
    if (!source || locale==='zh-CN' || typeof source!=='string') return source;
    if (entries.has(source)) return translate(source);
    for (const {source:key,pattern} of patterns) {
      const match = pattern.exec(source);
      if (match) return translate(key,...match.slice(1));
    }
    return source;
  }
  // Bind only authored strings, before the first render. No observer runs on
  // measurement rows, device names, user files or raw instrument responses.
  function bind(container) {
    const start = bindings.length;
    for (const el of [container,...container.querySelectorAll('*')]) {
      if (el.matches('script,style,svg,option[lang]')) continue;
      for (const attribute of ['aria-label','title','placeholder','alt']) {
        const source = el.getAttribute(attribute);
        if (entries.has(source)) bindings.push(()=>el.setAttribute(attribute,translate(source)));
      }
      for (const node of el.childNodes) {
        if (node.nodeType !== Node.TEXT_NODE) continue;
        const original = node.data, source = original.trim();
        if (entries.has(source)) bindings.push(()=>{node.data=original.replace(source,()=>translate(source))});
      }
    }
    for (let i=start;i<bindings.length;i++) bindings[i]();
  }

  const colors = {};
  function refreshPalette() {
    const style = getComputedStyle(root);
    for (const token of ['muted','red','gold','card','fg','bg','line','mint','grid'])
      colors[token] = style.getPropertyValue('--'+token).trim();
    colors.trace = colors.mint;
    document.querySelector('meta[name=theme-color]').content=colors.bg;
  }
  function mount() {
    const dialog=document.getElementById('preferencesDialog');
    const language=document.getElementById('language');
    const choices=dialog.querySelectorAll('input[name=theme]');
    const button=document.getElementById('preferences');
    const storageWarning=document.getElementById('storageWarning');
    language.value=locale;
    for(const choice of choices) choice.checked=choice.value===theme;
    const title=document.title;
    function label() {
      document.getElementById('localeCode').textContent=locale==='zh-CN'?'中文':locale.toUpperCase();
      document.title=title.replace('浏览器直连',translate('浏览器直连'));
    }
    function apply(persist=true) {
      setRoot();
      refreshPalette();
      for(const update of bindings) update();
      label();
      if (persist) {
        try {
          localStorage.setItem(key,JSON.stringify({locale,theme}));
          storageWarning.hidden=true;
        } catch { storageWarning.hidden=false; }
      }
      window.dispatchEvent(new CustomEvent('dm40-settings',{detail:{locale,theme}}));
    }
    function open() { dialog.showModal(); language.focus(); }
    button.onclick=open;
    const pair=document.getElementById('pairPreferences');
    if(pair) pair.onclick=open;
    document.getElementById('preferencesClose').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{
      if (e.target!==dialog) return;
      const box=dialog.getBoundingClientRect();
      if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
    });
    language.onchange=()=>{locale=language.value;apply()};
    for(const choice of choices) choice.onchange=()=>{theme=choice.value;apply()};
    systemLight.addEventListener('change',()=>{if(theme==='system')apply(false)});
    refreshPalette();
    bind(document.body);
    label();
  }
  return {add,bind,mount,translate,message,colors,get locale(){return locale},get theme(){return theme}};
})();
function tr(source,...args) { return DM40I18n.translate(source,...args); }
