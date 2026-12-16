const fs=require('node:fs'),vm=require('node:vm'),a=require('node:assert/strict');
const read=n=>fs.readFileSync(__dirname+'/'+n,'utf8');
const manifest=JSON.parse(read('manifest.json'));
const html=read(manifest.action.default_popup);
const bootScript=read("panel.js");
async function test(){
 let connected=false,worker,front,connects=0,clicked=0,installed,closed=0,spawned=[],tabs=[{id:5,url:'https://ag.mos.ru/news'}];
 const base={id:'ext',getURL:p=>'chrome-extension://ext/'+p,getManifest:()=>manifest};
 const tabApis={onRemoved:{addListener(){}},create:async t=>spawned.push(t)};
 const backend={runtime:{...base,onMessage:{addListener:f=>worker=f},onInstalled:{addListener:f=>installed=f}},storage:{session:{get:async()=>({})}},tabs:tabApis};
 vm.runInNewContext(read('launch.js'),{chrome:backend});
 installed({reason:'install'});a.equal(spawned[0].url,base.getURL('popup.html?welcome'));
 installed({reason:'update'});a.equal(spawned.length,1);
 const node=()=>({style:{},dataset:{},textContent:"",children:[],isConnected:true,append(x){this.children.push(x)},setAttribute(k,v){this[k]=v},remove(){this.isConnected=false},replaceChildren(){this.children=[]},attachShadow:()=>({...node(),querySelector:s=>elements[s]??=node()})});
 const elements={},doc={documentElement:node(),createElement:node,querySelector:()=>null,querySelectorAll:()=>[],addEventListener:()=>{}};
 const page=vm.createContext({setTimeout,clearTimeout,URL,URLSearchParams,location:{pathname:'/news',search:''},document:doc,window:{addEventListener(){}},setInterval:()=>++clicked,chrome:{runtime:{...base,onMessage:{addListener:f=>front=f},sendMessage:async m=>{
   connects++;
   if(!connected)throw Error('No receiver');
   return new Promise(res=>worker(m,{tab:tabs[0],frameId:0,url:tabs[0].url},res));
 }}}});
 const inject=()=>vm.runInContext(bootScript,page);
 vm.runInContext(read('core.js'),page);await inject();
 a.equal(page.ag8Boot.ready,false);a.equal(page.ag8Boot.code,'WORKER_CONNECTION');
 a.equal(connects,1);
 const pop=Object.fromEntries([...html.matchAll(/id="(.*?)"/g)].map(x=>[x[1],node()]));
 const api={runtime:{...base,sendMessage:m=>new Promise(res=>worker(m,{id:'ext',url:base.getURL("popup.html")},res))},tabs:{...tabApis,query:async()=>tabs,sendMessage:async(id,m)=>new Promise(res=>front(m,{},res))},scripting:{executeScript:async()=>inject()}};
 const popup=()=>vm.runInNewContext(read("popup.js"),{setTimeout,clearTimeout,location:{search:''},chrome:api,document:{getElementById:id=>pop[id]},window:{close(){closed++}}});
 popup();await new Promise(setImmediate);
 a.match(pop.problem.textContent,/WORKER_CONNECTION/);
 connected=true;await pop.retry.onclick();
 a.equal(page.ag8Boot.ready,true);a.equal(closed,1);a.equal(clicked,1);
 await Promise.all([inject(),inject()]);a.equal(clicked,1);
 a.equal(elements.section.hidden,false);a.match(pop.problem.textContent,/WAIT_SITE/);
 tabs=[];popup();await new Promise(setImmediate);a.equal(pop.problem.textContent,'NO_TAB');
 await pop.show.onclick();a.equal(spawned.at(-1).url,"https://ag.mos.ru/novelties?filters=active");
 console.log("0.8: install, injected worker failure, popup, reconnect, no duplicate listeners, missing site, direct launch OK");
}
test().catch(e=>{console.error(e);process.exitCode=1});
