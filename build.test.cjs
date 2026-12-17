'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {build}=require('./build.cjs');
const root=__dirname, dir=path.join(root,'dist','packaging-test'), src=path.join(dir,'source'), out=path.join(dir,'output');
fs.rmSync(dir,{recursive:true,force:true});fs.mkdirSync(src,{recursive:true});
try{
  for(const f of ['manifest.json','core.js','launch.js','panel.js','popup.html','popup.js','LICENSE'])fs.copyFileSync(path.join(root,f),path.join(src,f));
  const realPanel=fs.readFileSync(path.join(src,'panel.js'),'utf8');
  const realLaunch=fs.readFileSync(path.join(src,'launch.js'),'utf8');
  for(const fixture of [false,true]){
    build(src,out,fixture);
    for(const browser of ['chromium','firefox']){
      const target=path.join(out,browser), m=JSON.parse(fs.readFileSync(path.join(target,'manifest.json')));
      assert.deepEqual(fs.readdirSync(target).sort(),['LICENSE','core.js','launch.js','manifest.json','panel.js','popup.html','popup.js'].sort());
      assert.equal(m.version,'0.9.0');
      assert.deepEqual(m.host_permissions,[fixture?'http://127.0.0.1/*':'https://ag.mos.ru/*']);
      assert.deepEqual(m.content_scripts[0].matches,m.host_permissions);
      assert.deepEqual(m.background,browser==='firefox'?{scripts:['launch.js']}:{service_worker:'launch.js'});
      const launch=fs.readFileSync(path.join(target,'launch.js'),'utf8'),panel=fs.readFileSync(path.join(target,'panel.js'),'utf8');
      assert.ok(launch.includes('const AG9_FIXTURE_EXECUTE='+fixture+','));
      assert.equal(panel,fixture?realPanel.replace('const AG9_PANEL_FIXTURE=false;','const AG9_PANEL_FIXTURE=true;'):realPanel);
      assert.ok(launch.includes(fixture?realLaunch.replace('const AG9_FIXTURE_EXECUTE=false,','const AG9_FIXTURE_EXECUTE=true,'):realLaunch));
      for(const file of ['core.js','launch.js','panel.js','popup.js']){
        new vm.Script(fs.readFileSync(path.join(target,file),'utf8'),{filename:file});
      }
      assert.doesNotThrow(()=>vm.runInNewContext(launch,{chrome:{}}));
      if(fixture){assert.ok(!JSON.stringify(m).includes('ag.mos.ru'));assert.ok(!fs.readFileSync(path.join(target,'popup.js'),'utf8').includes('https://ag.mos.ru'));}
    }
  }
  fs.writeFileSync(path.join(src,'panel.js'),'old panel');
  assert.throws(()=>build(src,out),/safety marker/);
  console.log('Packaging checks passed against the actual panel and background source.');
} finally {fs.rmSync(dir,{recursive:true,force:true})}
