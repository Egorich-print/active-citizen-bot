const assert=require("node:assert/strict"),test=require("node:test"),fs=require("node:fs"),vm=require("node:vm");
const env=vm.createContext({getComputedStyle:e=>({visibility:e.hidden?"hidden":"visible"}),URL});
vm.runInContext(fs.readFileSync(require("node:path").join(__dirname,"core.js"),"utf8"),env);
const C=env.AGroute;
const origin="https://ag.mos.ru";
const element=(innerText="",map={},attrs={})=>({innerText,map,attrs,getClientRects:()=>[{}],closest:()=>null,
  querySelectorAll:s=>map[s]||[],querySelector:s=>map[s]?.[0]??null,getAttribute:k=>attrs[k]??null,
  matches:()=>false,contains:e=>Object.values(map).some(group=>group.includes(e)),isConnected:true});
const documentAt=(path,map)=>Object.assign(element("",map),{location:{origin,pathname:path,search:"?filters=active"}});

const fixtureOrigin="http://127.0.0.1:8765",start=fixtureOrigin+"/polls?filters=active";
const page2=start+"&page=2",group=fixtureOrigin+"/polls/group/7",group2=group+"?filters=active&page=2";
const card=(href,title,open,done)=>element("",{h3:title===null?[]:[{textContent:title}]},{href,"data-ag9-open":open,"data-ag9-done":done});
const more=(href="?filters=active&page=2")=>element("",{},{href});
function fixture(url=start,cards=[],links=[],session="fixture-session"){
  const main=element("",{a:[...cards,...links]},{"data-ag9-session":session,
    "data-ag9-listing":url.startsWith(fixtureOrigin+"/polls/group/")?"group":"polls","data-ag9-last":String(!links.length)});
  return Object.assign(element("",{main:[main],"[data-ag9-more]":links}),{location:{href:url}});
}

test("fixture collector traverses catalog and group pagination and returns deduplicated cards only on completion",()=>{
  const collector=C.createFixturePollCollector(),first=card("/polls/1"," Первый  опрос ","true"),folder=card("/polls/group/7","Группа");
  assert.equal(collector.snapshot().next,start);
  assert.equal(collector.addPage(fixture(start,[first,folder],[more()])).next,page2);
  assert.equal(collector.addPage(fixture(page2,[folder,card("/polls/2","Закрыт","false")])).next,group);
  const detached=fixture(group,[card(fixtureOrigin+"/polls/1","Первый опрос","true","false")],[more()]);
  delete detached.location;
  assert.equal(collector.addPage(detached,group).next,group2);
  assert.equal(collector.snapshot().status,"pending");
  assert.equal(collector.snapshot().cards.length,0);
  const complete=collector.addPage(fixture(group2,[card("/polls/3","Уже пройден","false","true")]));
  assert.equal(complete.status,"complete");assert.equal(complete.next,null);assert.equal(complete.error,null);
  assert.deepEqual(Array.from(complete.cards,c=>[c.url,c.title,c.catalog,c.open,c.done]),[
    ["/polls/1","Первый опрос",false,true,false],["/polls/group/7","Группа",true,undefined,undefined],
    ["/polls/2","Закрыт",false,false,false],["/polls/3","Уже пройден",false,false,true]
  ]);
  complete.cards[0].open=false;
  assert.equal(collector.snapshot().cards[0].open,true);
});

test("fixture collector fails closed on interrupted, cyclic and contradictory traversals",()=>{
  const folder=card("/polls/group/7","Группа"),first=card("/polls/1","Первый","true");
  const branch=card("/polls/group/8","Вторая группа"),branchUrl=fixtureOrigin+"/polls/group/8";
  const cases=[
    ["unexpected-page",[fixture(group)]],
    ["invalid-page",[fixture(page2,[],[],null)]],
    ["invalid-page",[fixture(page2,[],[more()])]],
    ["group-cycle",[fixture(page2),fixture(group,[branch]),fixture(branchUrl,[folder])]],
    ["conflicting-card",[fixture(page2),fixture(group,[card("/polls/1","Первый","false")])]],
    ["conflicting-card",[fixture(page2,[card("/polls/1","Первый","true","true")])]]
  ];
  for(const [reason,pages] of cases){
    const collector=C.createFixturePollCollector();
    assert.equal(collector.addPage(fixture(start,[folder,first],[more()])).status,"pending");
    assert.equal(collector.snapshot().cards.length,0); // No completion just because the caller stops.
    for(const doc of pages)collector.addPage(doc);
    assert.equal(collector.snapshot().status,"invalid");
    assert.equal(collector.snapshot().error,reason);
    assert.equal(collector.addPage(fixture(page2)).next,null); // Errors are terminal.
    assert.equal(collector.snapshot().cards.length,0);
  }
});

test("fixture collector rejects foreign origins, malformed cards and ambiguous continuation",()=>{
  const cards=[card("/polls/1","Без статуса"),card("/polls/1","Неверный статус","True"),
    card("/polls/1",null,"true"),card("/polls/1?x=1","Неканонический адрес","true"),
    card("https://ag.mos.ru/polls/1","Чужой адрес","true")];
  const pages=[...cards.map(c=>fixture(start,[c])),fixture(start,[],[more(),more()]),
    fixture(start,[],[more("/polls/group/7?filters=active&page=2")]),
    fixture(start,[],[more("http://localhost:8765/polls?filters=active&page=2")]),
    fixture(start,[],[more("?filters=active&page=3")]),fixture(start,[],[more(null)]),
    fixture(start.replace("127.0.0.1","localhost")),fixture("https://ag.mos.ru/polls?filters=active")];
  for(const doc of pages)assert.equal(C.createFixturePollCollector().addPage(doc,start).status,"invalid");
  assert.equal(C.createFixturePollCollector().addPage(fixture()).status,"complete");
});

test("fixture collector requires an explicit listing type and consistent last marker",()=>{
  const cases=[
    [fixture(),"data-ag9-listing",null],
    [fixture(),"data-ag9-listing","group"],
    [fixture(),"data-ag9-last",null],
    [fixture(),"data-ag9-last","True"],
    [fixture(start,[],[more()]),"data-ag9-last","true"]
  ];
  for(const [doc,key,value] of cases){
    doc.querySelector("main").attrs[key]=value;
    const result=C.createFixturePollCollector().addPage(doc);
    assert.equal(result.status,"invalid");
    assert.equal(result.error,"invalid-page");
  }
});

test("catalog needs a unique visible, exactly labeled, explicitly selected novelties control",()=>{
  const key='input[type="checkbox"],input[type="radio"],button,[role="checkbox"],[role="radio"],[role="switch"],[role="tab"],[role="button"],[role="option"],option';
  const open=element("Открытые",{},{"aria-checked":"true"});
  const doc=documentAt("/novelties",{[key]:[open]});
  const checked=()=>C.catalogFilter(doc,"/novelties?filters=active");
  assert.equal(checked(),true);
  delete doc.location.search;
  assert.equal(checked(),true);
  const duplicate=element("Открытые",{},{"aria-checked":"false"});
  doc.map[key].push(duplicate);
  assert.equal(checked(),false);
  duplicate.hidden=true;
  assert.equal(checked(),true);
  open.attrs["aria-selected"]="false";
  assert.equal(checked(),false);
  delete open.attrs["aria-selected"];
  delete open.attrs["aria-checked"];
  open.checked=true;
  doc.location.search="?filters=active";
  assert.equal(checked(),false);
  open.matches=()=>true; // Native input[checked], corroborated by the live property.
  assert.equal(checked(),true);
  open.checked=false;
  assert.equal(checked(),false);
  open.checked=true;open.innerText="Только открытые";
  assert.equal(checked(),false);
  open.innerText="Открытые";
  doc.location.pathname="/polls";
  assert.equal(checked(),false);
  assert.equal(C.catalogFilter(doc,"/polls"),false);
});

test("preview validates only explicitly open cards with an exact decision or one exact category rule",()=>{
  const n={url:"/novelties/1",title:"Парк",open:true,category:"Город"};
  const p={url:"/polls/2",title:"Опрос",open:true,category:"Город"};
  const decisions=C.parseDraft("/novelties/1 | Парк | Отлично\n/polls/2 | Опрос | Вопрос? | Да +++ Нет");
  const rule={category:"Город",label:"Хорошо"};
  const [exact,poll,category]=C.previewPlan([n,p,{...n,url:"/novelties/3"}],decisions,[rule]);
  assert.equal(exact.state,"validated");assert.equal(exact.reason,"exact-decision");assert.equal(exact.choice,"Отлично");
  assert.equal(poll.state,"validated");assert.equal(poll.answers[0].choices.join("/"),"Да/Нет");
  assert.equal(category.reason,"category-rule");assert.equal(category.choice,"Хорошо");
  const preview=(card,d=[],r=[rule])=>C.previewPlan([card],d,r)[0];
  assert.equal(preview(n,decisions,[rule,rule]).choice,"Отлично");
  const cases=[
    [preview(n,[],[rule,rule]),"ambiguous-category"],
    [preview(n,[],[rule,{...rule,label:"Плохо"}]),"ambiguous-category"],
    [preview(n,[decisions[0],decisions[0]]),"duplicate-decision"],
    [preview({...n,title:"Новый парк"},decisions),"title-mismatch"],
    [preview({...n,open:undefined},decisions),"open-unverified"],
    [preview({...n,open:false},decisions),"not-open"],
    [preview({...n,category:"город"}),"no-decision"],
    [preview({...n,url:"/news/4"}),"invalid-choice"],
    [preview(p),"no-decision"],
    [preview({...n,url:"/polls/group/4"}),"group"],
    [C.previewPlan([n,n],decisions,[rule])[0],"duplicate-card"]
  ];
  for(const [row,reason] of cases){assert.equal(row.state,"skipped");assert.equal(row.reason,reason);assert.equal(row.choice,undefined);}
  assert.equal(preview({...n,done:true,open:undefined},decisions).state,"already-done");
});

const statusKey="p,span,div,h2,h3,[role=status],[role=alert]";
const alertKey='[role="dialog"],[role="alert"],[role="status"],.cdk-overlay-pane,.cdk-overlay-container,.mat-mdc-snack-bar-container';
const n={url:"/novelties/1",title:"Парк",choice:"Хорошо"};
function novelty(){
  const wanted=element(n.choice,{},{"aria-pressed":"false"}),other=element("Плохо",{},{"aria-pressed":"false"});
  const root=element("",{button:[wanted,other]});
  const main=element("",{"agmui-rating-stars":[root],".novelty-banner__title":[element(n.title)]});
  const doc=documentAt(n.url,{main:[main]});
  return {wanted,other,root,main,doc,snapshot:()=>C.inspect(doc,n.url)};
}
test("result proof ignores global alerts, points, wrong selections, stale selections and cross-surface changes",()=>{
  const {wanted,other,root,main,doc,snapshot}=novelty();
  const before=snapshot();
  assert.equal(before.page.path,n.url);assert.equal(before.page.title,n.title);
  doc.map[alertKey]=[element("Ваша оценка принята"),element("Вам начислено 3 балла")];
  root.map[statusKey]=[element("Вам начислено 3 балла")];
  assert.equal(C.resultProof(before,snapshot(),n),null);
  other.attrs["aria-pressed"]="true";
  assert.equal(C.resultProof(before,snapshot(),n),null);
  other.attrs["aria-pressed"]="false";
  wanted.matches=()=>true;
  assert.equal(C.resultProof(before,snapshot(),n),null);
  wanted.matches=()=>false;
  wanted.attrs["aria-pressed"]="true";
  const after=snapshot();
  assert.equal(C.resultProof(before,after,n)?.reason,"exact-rating-selected");
  assert.equal(C.resultProof(before,after,n)?.amount,null);
  assert.equal(C.resultProof(after,after,n),null);
  assert.equal(C.resultProof(before,after,{...n,title:"Другая карточка"}),null);
  assert.equal(C.resultProof(before,after,{...n,url:"/novelties/2"}),null);
  doc.location.pathname="/novelties/2";
  assert.equal(snapshot().page,null);
  doc.location.pathname=n.url;
  main.map["agmui-rating-stars"].push(element());
  assert.equal(snapshot().page,null);
  main.map["agmui-rating-stars"]=[element("",root.map)];
  assert.equal(C.resultProof(before,snapshot(),n),null);
});

test("a fresh, exact terminal message on the current surface is proof, never an award",()=>{
  const {root,snapshot}=novelty();
  const before=snapshot();
  const message=element("Ваша оценка принята");
  root.map[statusKey]=[message];
  assert.equal(C.resultProof(before,snapshot(),n)?.reason,"new-card-terminal");
  const already=snapshot();
  assert.equal(C.resultProof(already,snapshot(),n),null);
  message.closest=()=>message; // Not a status that belongs to the card surface.
  assert.equal(C.resultProof(before,snapshot(),n),null);
  message.closest=()=>null;
  message.innerText="Действие выполнено";
  assert.equal(C.resultProof(before,snapshot(),n),null);
  message.innerText="Ваша оценка не принята";
  assert.equal(C.resultProof(before,snapshot(),n),null);
});

test("synthetic 0/2 poll: card evidence does not establish a draftable question or options",()=>{
  const path="/polls/12",title=element("Опрос из двух шагов");
  const heading=element("Первый вопрос?"),secondHeading=element("Второй вопрос?");
  const plain=element("",{input:[{type:"radio"}],".text":[element("Обычный вариант")]});
  const withText=element("",{input:[{type:"radio"}],".text":[element("Вариант с пояснением")],"ag-poll-answer-input-text":[element()]});
  const first=element("",{"h3.text-question":[heading],"ag-poll-variant":[plain,withText]});
  const second=element("",{"h3.text-question":[secondHeading]});
  const step1=element("Вопрос 1"),step2=element("Вопрос 2");
  const root=element("Вопрос 1\nВопрос 2\nВы ответили на 0 вопросов из 2",{
    "ag-poll-question":[first,second],"ag-poll-question h3.text-question":[heading],button:[step1,step2]
  });
  const region=element("",{"ag-poll-process":[root]});
  const main=element("",{".poll-banner__title":[title],"ag-poll-process":[root],"ag-poll-item-page .poll-page__content":[region]});
  const doc=documentAt(path,{main:[main]});
  const view=()=>C.pollView(doc),inspect=()=>C.inspect(doc,path);

  const data=inspect();
  assert.equal(data.page.title,title.innerText);
  assert.equal(data.incomplete,true);
  assert.equal(data.question,heading.innerText);
  assert.equal(view().title,title.innerText);
  assert.equal(view().options,undefined); // Two laid-out hosts; the second has no visible heading and there is no unique active host.

  const wrapper=element("",{".question-button_active":[step1]});
  first.closest=second.closest=s=>s===".question-block"?wrapper:null;
  step1.matches=s=>s===".question-button_active";
  assert.equal(view().options,undefined); // Two visible headings with the same active marker: do not guess.
  secondHeading.hidden=true;
  assert.equal(view().question,heading.innerText);
  assert.equal(view().total,2);
  assert.deepEqual(Array.from(view().options,o=>o.label),["Обычный вариант"]);
  delete second.map["h3.text-question"]; // The collapsed host still has a layout box.
  assert.equal(view().question,heading.innerText);

  second.getClientRects=()=>[];
  const recognized=view();
  assert.equal(recognized.question,heading.innerText);
  assert.equal(recognized.total,2); // Total, not two recognized questions.
  assert.equal(recognized.index,0);
  assert.deepEqual(Array.from(recognized.options,o=>o.label),["Обычный вариант"]);

  delete first.map["h3.text-question"];
  assert.equal(view().options,undefined);
  first.map["h3.text-question"]=[heading];
  delete plain.map[".text"];
  assert.equal(view().question,heading.innerText);
  assert.equal(view().options.length,0); // Missing .text plus an explicitly excluded free-text row.
  main.map["ag-poll-process"]=[];
  assert.equal(inspect().page.surface,region); // A poll surface can exist without a process.
  assert.equal(view().title,undefined);
});

test("first synthetic poll step selects the exact radio and recognizes the next question without result proof",()=>{
  const path="/polls/12";
  const task=C.parseDraft("/polls/12 | Опрос стенда | Первый вопрос? | Север\n/polls/12 | Опрос стенда | Второй вопрос? | Да")[0];
  const option=label=>element("",{input:[Object.assign(element(),{type:"radio",checked:false})],".text":[element(label)]});
  const firstHeading=element("Первый вопрос?"),secondHeading=element("Второй вопрос?");
  const north=option("Север"),south=option("Юг");
  const question=(heading,options)=>element("",{"h3.text-question":[heading],"ag-poll-variant":options});
  const next=element("Далее"),final=element("Проголосовать");
  const root=element("Вы ответили на 0 вопросов из 2",{
    "ag-poll-question":[question(firstHeading,[south,north])],"ag-poll-question h3.text-question":[firstHeading],button:[]
  });
  const main=element("",{".poll-banner__title":[element(task.title)],"ag-poll-process":[root]});
  const doc=documentAt(path,{main:[main]});
  env.location=new URL("http://127.0.0.1:8765"+path);
  try{
    const before=C.inspect(doc,path),step={i:0,clicked:[],submitted:false};
    const decide=()=>C.decidePoll(doc,path,task,step);
    assert.equal(decide().target,north.querySelector("input"));
    assert.equal(decide().label,"Север");
    south.querySelector("input").checked=true;
    assert.equal(decide().target,undefined);
    assert.ok(decide().stop);
    south.querySelector("input").checked=false;
    north.querySelector("input").checked=true;step.clicked.push("Север");
    root.map.button=[final];
    assert.ok(decide().stop);
    root.map.button=[element("Отправить ответ")];
    assert.ok(decide().stop); // A generic submit is not a verified intermediate navigation.
    root.map.button=[next];
    assert.equal(decide().target,next);
    assert.equal(decide().submit,true);
    root.innerText="Вы ответили на 1 вопрос из 2";
    root.map["ag-poll-question"]=[question(secondHeading,[option("Да"),option("Нет")])];
    root.map["ag-poll-question h3.text-question"]=[secondHeading];
    const activeStep=n=>Object.assign(element("Вопрос "+n),{matches:s=>s===".question-button_active"});
    root.map.button=[activeStep(2)];
    assert.equal(decide().next,undefined); // The page changed before we clicked Next.
    step.submitted=true;
    root.map.button=[activeStep(1)];
    assert.equal(decide().next,undefined); // Correct caption, but wrong active step.
    root.map.button=[activeStep(2)];
    assert.equal(decide().next,true);
    assert.equal(decide().target,undefined);
    assert.equal(C.resultProof(before,C.inspect(doc,path),task),null);
  }finally{delete env.location;}
});

test("poll proof needs the final attempted question to become a local terminal state",()=>{
  const task=C.parseDraft("/polls/2 | Опрос | Вопрос? | Да")[0];
  const root=element("Вы ответили на 0 вопросов из 1",{"ag-poll-question h3.text-question":[element("Вопрос?")]});
  const zone=element("",{"ag-poll-process":[root]});
  const main=element("",{"ag-poll-item-page .poll-page__content":[zone],".poll-banner__title":[element(task.title)],"ag-poll-process":[root]});
  const doc=documentAt(task.url,{main:[main]});
  const snapshot=()=>C.inspect(doc,task.url),before=snapshot();
  zone.map[statusKey]=[element("Ваш голос учтён")];
  assert.equal(C.resultProof(before,snapshot(),task),null);
  main.map["ag-poll-process"]=[];
  const after=snapshot();
  assert.equal(C.resultProof(before,after,task)?.reason,"new-card-terminal");
  assert.equal(C.resultProof(before,after,{...task,answers:[{question:"Иной вопрос?",choices:["Да"]}]}),null);
});
