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
async function simulation(){
  let now=100000, state={},url=base+"/novelties?filters=active",click,tick,loaded=0,reloads=0;
  async function boot(){
    const ui={},events={},listeners=[],nodes={};
    const make=()=>({style:{},remove(){},isConnected:true,textContent:"",setAttribute(k,v){this[k]=v},children:[],append(e){this.children.push(e)},replaceChildren(){this.children=[]},attachShadow:()=>({append(){},querySelector:s=>ui[s]??=make()})});
    const location={origin:base,get pathname(){return new URL(url).pathname},get search(){return new URL(url).search},assign(u){url=u;loaded++},reload(){reloads++}};
    const doc=Object.assign(element("",nodes),{title:"АГ",documentElement:make(),createElement:make,addEventListener:(k,fn)=>events[k]=fn});
    const ctx=vm.createContext({location,URL,URLSearchParams,document:doc,setTimeout,clearTimeout,Date:{now:()=>now},getComputedStyle:()=>({visibility:"visible"}),window:{addEventListener(){}},setInterval:f=>tick=f,chrome:{runtime:{id:"mock",sendMessage:async msg=>{
      if(msg.type==="ag8-id")return 17;
      if(msg.op==="get")return {ok:true,data:structuredClone(state)};
      if(msg.op==="set")state[msg.key]=structuredClone(msg.value);
      if(msg.op==="remove")delete state[msg.key];
      return {ok:true};
    },onMessage:{addListener:f=>listeners.push(f)}},storage:{local:{get:async()=>structuredClone(state),set:async o=>Object.assign(state,structuredClone(o))}}}});
    vm.runInContext(read("core.js"),ctx);await vm.runInContext(read("panel.js"),ctx);
    listeners[0]({type:"ag8-open"},{},()=>{});
    click=async title=>{const b=ui["#controls"].children.find(e=>e.textContent===title);assert(b,title);await b.onclick()};
    return {ui,events,nodes};
  }
  let page=await boot();page.nodes.main=[m];await click("Начать маршрут");now+=1500;await tick();
  assert.equal(url,base+"/novelties/24573");assert.equal(loaded,1);
  page=await boot();
  const btn=Object.assign(element("Хорошо"),{tagName:"BUTTON",scrollIntoView(){},getAttribute(){return null},click(){throw Error("unexpected click")},closest(s){return s==="a,.swiper-container"?null:this}});
  const details=element("",{"agmui-rating-stars":[element("",{button:[btn]})]});
  page.nodes.main=[details];now+=1000;await tick();
  assert.match(page.ui["#status"].textContent,/Выберите оценку/);
  page.events.click({isTrusted:true,target:btn});now+=13000;await tick();assert.equal(loaded,1);assert.match(page.ui["#status"].textContent,/Подтверждения нет/);
  page.nodes['[role="dialog"],[role="alert"],[role="status"],.cdk-overlay-pane,.cdk-overlay-container,.mat-mdc-snack-bar-container']=[element("Действие выполнено\nВам начислено 3 балла")];
  now+=500;await tick();
  assert.equal(url,base+"/polls?filters=active");assert.equal(state["route8:17"].entries[0].amount,3);
  page=await boot();page.nodes.main=[m];page.nodes['iframe[src*="captcha"],iframe[src*="challenge"],[role="dialog"] [class*="captcha"],.smart-captcha']=[element()];
  await tick();assert.equal(state["route8:17"].running,false);assert.equal(loaded,2);
  console.log("Panel: launch, reload, native user click, timeout, delayed confirmation, next section, CAPTCHA pause OK");
  // End-to-end test of the choice UI and the content script across mocked navigations.
  const alertKey='[role="dialog"],[role="alert"],[role="status"],.cdk-overlay-pane,.cdk-overlay-container,.mat-mdc-snack-bar-container';
  let clicks=[];
  const asButton=title=>Object.assign(element(title),{getAttribute:()=>null,click(){clicks.push(title)}});
  const display=(title,labels,news=false)=>element("",{
    [news?".news-page__title":".novelty-banner__title"]:[element(title)],
    [news?".likes-block__share":"agmui-rating-stars"]:[element("",{button:labels.map(asButton)})]
  });
  const a2=anchor("/novelties/24787","Почта","Почта"), a3=anchor("/novelties/24321","Не выбрана","Не выбрана");
  state={};url=base+"/novelties?filters=active";page=await boot();
  page.nodes.main=[element("",{"a[href]":[n,a2,a3]})];
  await click("Оценки новинок");
  const rows=page.ui["#picks"].children;
  assert.equal(rows.length,3);assert(page.ui["#send"].disabled);
  const mark=(i,label)=>rows[i].children[1].children.find(b=>b.textContent===label).onclick({isTrusted:true});
  mark(0,"Хорошо");mark(1,"Не знаю");mark(2,"Отлично");mark(2,"Отлично");
  await page.ui["#send"].onclick({isTrusted:false});assert.equal(state["route8:17"],undefined);
  await page.ui["#send"].onclick({isTrusted:true});
  assert.equal(state["route8:17"].tasks.length,2);
  assert.equal(url,base+"/novelties/24573");
  page=await boot();page.nodes.main=[display("Новый комплекс",["Плохо","Не знаю","Хорошо"])];
  now+=2000;await tick();assert.deepEqual(clicks,["Хорошо"]);
  page.nodes[alertKey]=[element("Спасибо за вашу оценку")];
  now+=1500;await tick();assert.equal(url,base+"/novelties/24787");
  page=await boot();page.nodes.main=[display("Почта",["Не знаю","Хорошо"])];
  now+=2000;await tick();assert.deepEqual(clicks,["Хорошо","Не знаю"]);
  page=await boot();page.nodes.main=[display("Почта",["Не знаю","Хорошо"])];
  now+=2000;await tick();assert.equal(clicks.length,2);
  assert.equal(url,base+"/novelties?filters=active");
  assert.deepEqual(state["route8:17"].entries.map(e=>e.state),["confirmed","unknown"]);
  url=base+"/news";page=await boot();page.nodes.main=[m];await click("Оценки новостей");
  page.ui["#picks"].children[0].children[1].children[0].onclick({isTrusted:true});
  await page.ui["#send"].onclick({isTrusted:true});
  assert.equal(url,base+"/news/7360");
  page=await boot();page.nodes.main=[display("Праздник",["Мне понравилось"],true)];
  now+=2000;await tick();assert.equal(clicks[2],"Мне понравилось");
  now+=17500;await tick();assert.equal(url,base+"/news");
  assert.equal(state["route8:17"].entries[0].state,"unknown");
  const task={url:"/news/7360",title:"Праздник",choice:"Мне понравилось"};
  const root=element("",{main:[display("Другой заголовок",["Мне понравилось"],true)]});
  assert(C.targetFor(root,task.url,task).stop);
  assert(C.targetFor(root,"/polls/42",task).stop);
  assert.throws(()=>C.planRatings("/news",C.cards(m,"/news"),new Map([["/news/7360",{title:"Праздник",label:"Хорошо"}]]),now));
  assert.throws(()=>C.planRatings("/news",C.cards(m,"/news"),new Map(),now));
  console.log("0.8: explicit choice, deselection, changed order, no unselected clicks, reload, news timeout, wrong title/route OK");
  // 0.8: staged answers and interrupted navigation
  const lines="/polls/111 | Зима | Первый? | Берёза\nhttps://ag.mos.ru/polls/111\tЗима\tВторой?\tОдин +++ Два\n/news/7360 | Праздник | Мне понравилось";
  assert.equal(C.parseDraft(lines).length,2);
  assert.throws(()=>C.parseDraft(lines+"\n/news/7360 | Праздник | Мне понравилось"));
  assert.throws(()=>C.parseDraft("https://other.ru/news/123 | Подмена | Мне понравилось"));
  assert.throws(()=>C.parseDraft("/polls/123 | Заголовок | Первый? | "));
  assert.throws(()=>C.parseDraft("/news/123 | Заголовок | Хорошо"));
  function votePage(title,question,labels,index,total,mode="radio"){
    const rows=labels.map(label=>{
      const control={type:mode,checked:false,getAttribute(){return null},click(){this.checked=true;clicks.push(label)}};
      return element(label,{input:[control],".text":[element(label)]});
    });
    const h=element(question);
    const block=element("",{"h3.text-question":[h],"ag-poll-variant":rows});
    const buttons=[asButton(index+1===total?"Завершить":"Далее")];
    const root=element("Вы ответили на "+index+" вопросов из "+total,{"ag-poll-question":[block],"ag-poll-question h3.text-question":[h],button:buttons});
    return element("",{".poll-banner__title":[element(title)],"ag-poll-process":[root]});
  }
  state={};clicks=[];url=base+"/polls/111";
  const firstQuestion=()=>votePage("Зима","Первый?",["Тополь","Берёза"],0,2);
  page=await boot();page.nodes.main=[firstQuestion()];
  await click("Мои решения");
  page.ui["#answers"].children[1].onclick({isTrusted:true});
  assert.equal(page.ui["#draft"].value,lines.split("\n")[0]);assert.equal(clicks.length,0);
  await page.ui["#closePlan"].onclick();
  page=await boot();page.nodes.main=[firstQuestion()];await click("Мои решения");
  assert.equal(page.ui["#draft"].value,lines.split("\n")[0]);
  async function runDraft(text){
    page.ui["#draft"].value=text;page.ui["#draft"].oninput();page.ui["#review"].onclick();
    assert.equal(page.ui["#go"].hidden,false);
    await page.ui["#go"].onclick({isTrusted:true});
  }
  await runDraft(lines);now+=2000;await tick();assert.deepEqual(clicks,["Берёза"]);
  now+=500;await tick();assert.deepEqual(clicks,["Берёза","Далее"]);
  now+=500;await tick();assert.equal(clicks.length,2);
  page.nodes.main=[votePage("Зима","Второй?",["Два","Три","Один"],1,2,"checkbox")];
  for(let i=0;i<5;i++){now+=500;await tick()}
  assert.deepEqual(clicks,["Берёза","Далее","Один","Два","Завершить"]);
  page.nodes.main=[element("Результат")];page.nodes[alertKey]=[element("Ваш голос учтён")];
  now+=2000;await tick();
  assert.equal(url,base+"/news/7360");assert.equal(state["route8:17"].entries[0].answers,undefined);
  page=await boot();page.nodes.main=[display("Праздник",["Мне понравилось"],true)];
  now+=1500;await tick();assert.equal(clicks.at(-1),"Мне понравилось");
  const captchaKey='iframe[src*="captcha"],iframe[src*="challenge"],[role="dialog"] [class*="captcha"],.smart-captcha';
  page.nodes[captchaKey]=[element()];now+=1500;await tick();assert.equal(state["route8:17"].running,false);
  page=await boot();page.nodes.main=[display("Праздник",["Мне понравилось"],true)];
  now+=1500;await tick();assert.equal(state["route8:17"].running,false);
  await click("Продолжить");now+=2000;await tick();
  assert.equal(clicks.length,6);assert.deepEqual(state["route8:17"].entries.map(e=>e.state),["confirmed","unknown"]);
  url=base+"/polls/111";page=await boot();page.nodes.main=[votePage("Зима","Другой?",["Берёза"],0,1)];
  await click("Мои решения");await runDraft(lines.split("\n")[0]);now+=2000;await tick();
  assert.equal(state["route8:17"].entries[0].state,"skip");assert.equal(clicks.length,6);
  console.log("0.8: saved draft, exact prompt, two steps, checkbox, no replay after CAPTCHA/manual reload, changed prompt OK");
  const networkKey='main [role="alert"],main .error-message,main .network-error';
  url=base+"/polls/111";page=await boot();page.nodes[networkKey]=[element("Ошибка сети")];
  await click("Мои решения");await runDraft(lines.split("\n")[0]);now+=7000;await tick();assert.equal(reloads,1);
  page=await boot();page.nodes[networkKey]=[element("Ошибка сети")];now+=7000;await tick();
  assert.equal(reloads,1);assert.equal(state["route8:17"].running,false);
  state={};page=await boot();await click("Мои решения");await runDraft(lines.split("\n")[0]);
  page.nodes[networkKey]=[element("Ошибка сети")];page.nodes[captchaKey]=[element()];now+=7000;await tick();
  assert.equal(reloads,1);assert.equal(state["route8:17"].running,false);
  console.log("0.8: one network recovery before click only, challenge takes precedence OK");
}
simulation().catch(e=>{console.error(e);process.exitCode=1});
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
