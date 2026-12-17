'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=__dirname;
const files=['core.js','panel.js','launch.js','popup.html','popup.js','LICENSE'];
const site='https://ag.mos.ru', fixture='http://127.0.0.1:8765';
function replaceOnce(text,from,to){
  if(text.split(from).length!==2)throw Error('Missing or repeated safety marker: '+from);
  return text.replace(from,to);
}
function build(source,out,isFixture=false){
  const manifest=JSON.parse(fs.readFileSync(path.join(source,'manifest.json'),'utf8'));
  const input=Object.fromEntries(files.map(f=>[f,fs.readFileSync(path.join(source,f),'utf8')]));
  // Refuse to package pre-W2 panels and accidentally enabled fixture execution.
  replaceOnce(input['panel.js'],'const AG9_PANEL_FIXTURE=false;','const AG9_PANEL_FIXTURE=false;');
  replaceOnce(input['launch.js'],'const AG9_FIXTURE_EXECUTE=false,','const AG9_FIXTURE_EXECUTE=false,');
  if(!input['panel.js'].includes('runtime.getManifest().version'))throw Error('Panel must report manifest version');
  if(!input['popup.html'].includes('id="version"'))throw Error('Missing popup version field');
  if(isFixture){
    input['panel.js']=replaceOnce(input['panel.js'],'const AG9_PANEL_FIXTURE=false;','const AG9_PANEL_FIXTURE=true;');
    input['launch.js']=replaceOnce(input['launch.js'],'const AG9_FIXTURE_EXECUTE=false,','const AG9_FIXTURE_EXECUTE=true,');
    // Popup is a launcher, not a fixture source: never navigate from fixture to AG.
    input['popup.js']=input['popup.js'].split(site).join(fixture).replace('http://127.0.0.1:8765/*','http://127.0.0.1/*');
    input['popup.html']=input['popup.html'].split(site).join(fixture);
    manifest.description='Локальный разработческий стенд; не релиз.';
    manifest.host_permissions=['http://127.0.0.1/*'];
    manifest.content_scripts[0].matches=['http://127.0.0.1/*'];
  }
  // Firefox may lack storage.session or another required API. Do not register any
  // handlers without the full API surface; no fallback to persistent storage.
  const guard='if (globalThis.chrome?.runtime?.onMessage?.addListener && chrome.runtime?.onInstalled?.addListener && chrome.runtime?.getURL && chrome.tabs?.create && chrome.tabs?.get && chrome.tabs?.onUpdated?.addListener && chrome.tabs?.onRemoved?.addListener && chrome.tabs?.onReplaced?.addListener && chrome.storage?.session?.get && chrome.storage.session.set && chrome.storage.session.remove && chrome.storage?.local?.get && chrome.storage.local.set && chrome.scripting?.executeScript && globalThis.crypto?.randomUUID) {\n';
  input['launch.js']=guard+input['launch.js']+'\n}\n';
  for(const browser of ['chromium','firefox']){
    const target=path.join(out,browser);
    fs.rmSync(target,{recursive:true,force:true});fs.mkdirSync(target,{recursive:true});
    const m=structuredClone(manifest);
    if(browser==='firefox'){
      m.background={scripts:['launch.js']};
      m.browser_specific_settings={gecko:{id:'ag-my-decisions@example.invalid',strict_min_version:'121.0'}};
    }
    fs.writeFileSync(path.join(target,'manifest.json'),JSON.stringify(m,null,2)+'\n');
    for(const f of files)fs.writeFileSync(path.join(target,f),input[f]);
  }
}
if(require.main===module){
  const args=process.argv.slice(2);
  if(args.length>1||(args.length&&args[0]!=='--fixture'))throw Error('Usage: node build.cjs [--fixture]');
  build(root,path.join(root,'dist',args.length?'fixture':'release'),!!args.length);
}
module.exports={build};
