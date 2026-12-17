const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const read=n=>fs.readFileSync(path.join(__dirname,n),"utf8");
const base="https://ag.mos.ru";
const element=(innerText="",map={})=>({innerText,tagName:"DIV",getClientRects:()=>[{}],closest:()=>null,querySelectorAll:s=>map[s]||[],querySelector:s=>(map[s]||[])[0]||null,matches:()=>false});
function fixture(){
  const header=element("Каким новогодним деревом вы планируете украсить дом в этом году?");
  const block=element("Вопрос 1\nВы ответили на 0 вопросов из 2",{"ag-poll-question h3.text-question":[header]});
  const unrelated=element("ваш голос учтён");
  unrelated.closest=()=>({});
  const zone=element("",{"p,span,div,h2,h3,[role=status],[role=alert]":[unrelated]});
  const main=element(block.innerText+"\nМатериалы по теме\nВикторина «Заботимся об экологии города»\nваш голос учтён",{"ag-poll-process":[block],"ag-poll-item-page .poll-page__content":[zone]});
  return element("",{main:[main]});
}
const env=vm.createContext({getComputedStyle:()=>({visibility:"visible"}),URL,document:fixture(),location:{pathname:"/polls/18234"}});
vm.runInContext(read("core.js"),env);
const C=env.AGroute;
if(process.argv.includes("--compare-04")&&fs.existsSync(path.join(__dirname,"../ag-stage4/act.js"))){
  vm.runInContext(read("../ag-stage4/act.js"),env);
  assert.equal(env.agOutcome("/polls/18234",""),"confirmed");
  console.log("0.4: reproduced false confirmation for 0/2");
}
const data=C.inspect(env.document,env.location.pathname);
assert.equal(data.incomplete,true);assert.equal(data.available,true);assert.equal(C.verdict(data,null),null);
const attempt={alerts:[],local:[]};
assert.equal(C.verdict({...data,alerts:["Действие выполнено"]},attempt),null);
const rating={available:true,alerts:[],local:[],incomplete:false,state:null};
assert.equal(C.verdict(rating,attempt),null);
assert.equal(C.verdict({...rating,alerts:["Действие выполнено"]},null),null);
assert.equal(C.verdict({...rating,alerts:["Действие выполнено"]},{alerts:["Действие выполнено"],local:[]}),null);
assert.equal(C.verdict({...rating,alerts:["Ошибка. Действие не выполнено"]},attempt).state,"error");
assert.equal(C.verdict({...rating,alerts:["Действие выполнено\nВам начислено 3 балла"]},attempt).amount,3);
assert.equal(C.verdict({...rating,local:["Ваша оценка принята"]},attempt).amount,null);
assert.equal(C.verdict({...rating,selectedRating:true},null).state,"existing");
for(const x of ["+3 Б","+20 баллов","Вам будет начислено 3 балла","Вы уже не можете участвовать","Ваш голос не учтён","Вам начислено 0 баллов"])assert.equal(C.evidence([x]),null);
console.log("0.8: separate current poll, prior result, error, click, award and offer");
const anchor=(route,title,body)=>Object.assign(element(body,{"agmui-card-title,.title,h3,h2":[element(title)]}),{href:base+route});
const n=anchor("/novelties/24573","Новый комплекс","+3 Б\n122 217\nНовый комплекс\nдо завершения — 11 дней");
const g=anchor("/polls/group/18278","Сборник","3 голосования");
const p=anchor("/polls/18234","Круговорот","+20 Б\nКруговорот");
const past=anchor("/polls/17303","Другая викторина","ваш голос учтён");
const article=anchor("/news/7360","Праздник","Праздник");
const m=element("",{"a[href]":[n,n,g,p,past,article]});
let job=C.fresh();
C.collect(job,C.cards(m,"/novelties"),true);assert.equal(job.tasks[0].points,3);assert.equal(job.tasks[0].deadline,"до завершения — 11 дней");
C.finish(job,"unknown");C.collect(job,C.cards(m,"/polls"),false);
assert.equal(job.tasks[0].url,"/polls/group/18278");
C.collect(job,C.cards(m,"/polls/group/18278"),false);
assert.equal(job.tasks[0].url,"/polls/18234");
C.finish(job,"confirmed","Участие");C.collect(job,C.cards(m,"/news"),true);
assert.equal(job.archive.offset,1);assert.equal(job.tasks[0].url,"/news/7360");C.finish(job,"skip");
assert.equal(job.tasks[0].offset,1);C.collect(job,C.cards(m,"/novelties"),false);
assert.equal(job.tasks.length,0);assert.equal(job.entries.filter(e=>e.state==="existing").length,1);
console.log("Catalogs: active filters, groups, duplicate links, news archive and queue OK");
const manifest=JSON.parse(read("manifest.json"));for(const f of [manifest.background.service_worker,...manifest.content_scripts[0].js])new vm.Script(read(f));
assert.deepEqual(manifest.host_permissions,[base+"/*"]);
// Active execution is covered by panel.test.cjs using loopback, not the production origin.
async function workerTest(){
 let listener,closed;
 const mem={};
 const worker=vm.createContext({chrome:{action:{onClicked:{addListener(){}}},runtime:{onInstalled:{addListener(){}},onMessage:{addListener:f=>listener=f}},tabs:{onRemoved:{addListener:f=>closed=f}},storage:{session:{get:async k=>({[k]:mem[k]}),set:async o=>{Object.assign(mem,o)},remove:async k=>{for(const a of [].concat(k))delete mem[a]}}}}});
 vm.runInContext(read("launch.js"),worker);
 const sender={tab:{id:42},frameId:0,url:base+"/news"};
 const send=msg=>new Promise(resolve=>listener(msg,sender,resolve));
 const obj={type:"ag8-state",op:"set",key:"route8:42",value:123};
 assert.equal(await send({type:"ag8-id"}),42);
 assert.equal(listener({...obj,key:"route8:43"},sender,()=>assert.fail()),undefined);
 assert.equal(listener(obj,{...sender,frameId:1},()=>assert.fail()),undefined);
 assert.equal((await send(obj)).ok,true);
 assert.equal((await send({...obj,op:"get"})).data[obj.key],123);
 await closed(42);assert.equal(mem[obj.key],undefined);
 console.log("Session storage: parent tab only, tab isolation, cleanup OK");
}
workerTest().catch(e=>{console.error(e);process.exitCode=1});
