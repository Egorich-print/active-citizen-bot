// Keep state in the current Chrome session, isolated by the sender's tab.
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.type==="ag9-queue"){
    queueRequest(msg,sender).then(reply);
    return true;
  }
  if(msg?.type==="ag8-health"&&sender.id===chrome.runtime.id&&sender.url?.startsWith(chrome.runtime.getURL("popup.html"))){
    chrome.storage.session.get("ag8-health").then(()=>reply({ok:true}),()=>reply({ok:false}));
    return true;
  }
  const id=sender.tab?.id;
  if(!Number.isInteger(id)||sender.frameId!==0)return;
  if(!sender.url?.startsWith("https://ag.mos.ru/")){
    const who=AG9_FIXTURE_EXECUTE&&queueSender(sender);
    if(!who||!queueFixture(who.url))return;
  }
  if(msg?.type==="ag8-id"){reply(id);return}
  if(msg?.type!=="ag8-state"||!["get","set","remove"].includes(msg.op))return;
  const key="route8:"+id;
  if(![key,key+":open",key+":draft"].includes(msg.key))return;
  const arg=msg.op==="set"?{[msg.key]:msg.value}:msg.key;
  chrome.storage.session[msg.op](arg).then(data=>reply({ok:true,data}),()=>reply({ok:false}));
  return true;
});
// Show the same independent launcher once when the user installs the package.
chrome.runtime.onInstalled.addListener(({reason})=>{
  if(reason==="install")chrome.tabs.create({url:chrome.runtime.getURL("popup.html?welcome")}).catch(()=>{});
});

// W1 release hard disable: only an explicit developer build may change this literal.
const AG9_FIXTURE_EXECUTE=false, AG9_FIXTURE="http://127.0.0.1:8765", AG9_SITE="https://ag.mos.ru";
const AG9_RUN="ag9:run", AG9_TTL=30*60*1000, AG9_NAV_TTL=30*1000, AG9_MAX_TASKS=50;
const ag9Path=/^\/(polls|novelties)\/[1-9]\d{0,14}$/;
const ag9Ratings=["Отлично","Хорошо","Не знаю","Не очень","Плохо"];
const ag9NoWrite=["validated","skipped","already-done","blocked"];
const ag9Terminal=["confirmed","unknown","error"];
let ag9Tail=Promise.resolve(), ag9Fault=false, ag9Boot=true, ag9Permit=null, ag9Checking=null, ag9Navigation=null, ag9Binding=null;
const ag9Pending=new Set();
const queueError=code=>({ok:false,code});

function queueSerial(work){
  // ponytail: serialize the single profile-wide owner rather than lock each storage key.
  const result=ag9Tail.then(async()=>{
    if(ag9Fault)return queueError("storage");
    try{return await work()}catch{
      // A rejected write may already have landed. Never issue another permit in this worker.
      ag9Fault=true;
      ag9Permit=ag9Navigation=ag9Binding=null;
      return queueError("storage");
    }
  });
  ag9Tail=result;
  return result;
}
function queueUrl(value){
  if(typeof value!=="string")return null;
  try{
    const url=new URL(value);
    return !url.username&&!url.password&&value.startsWith(url.origin+"/")?url:null;
  }catch{return null}
}
function queueSender(sender){
  const url=queueUrl(sender.url), tab=sender.tab?.id;
  if(sender.id!==chrome.runtime.id||!Number.isInteger(tab)||tab<0||sender.frameId!==0||sender.tab.incognito||
    !url||(url.origin!==AG9_SITE&&url.origin!==AG9_FIXTURE)||
    (sender.origin!==undefined&&sender.origin!==url.origin)||
    (sender.documentLifecycle!==undefined&&sender.documentLifecycle!=="active"))return null;
  return {tab,url,rawUrl:sender.url,doc:sender.documentId||null};
}
const queueText=(s,n)=>typeof s==="string"&&s.length>0&&s.length<=n&&s.trim()===s&&!/[\x00-\x1f\x7f]/.test(s);
const ag9Random="synthetic-random";
const queuePollText=s=>queueText(s,300)&&s.replace(/\s+/g," ")===s;
function queueQuestions(list,answers){
  if(!Array.isArray(list)||list.length!==answers.length)return null;
  const questions=[];
  for(const [i,answer] of answers.entries()){
    const q=list[i];
    if(!q||Object.keys(q).length!==3||!queuePollText(q.question)||q.question!==answer.question||!["radio","checkbox"].includes(q.type)||
      !Array.isArray(q.options)||!q.options.length||q.options.length>50||new Set(q.options).size!==q.options.length||
      answer.choices.length!==1||!q.options.includes(answer.choices[0]))return null;
    for(const label of q.options)if(!queuePollText(label))return null;
    questions.push({question:q.question,type:q.type,options:[...q.options]});
  }
  return questions;
}
function queueTasks(list,random){
  if(!Array.isArray(list)||!list.length||list.length>AG9_MAX_TASKS)return null;
  const seen=new Set(), tasks=[];
  let metadataSize=0;
  for(const item of list){
    if(!queueText(item?.url,26)||!ag9Path.test(item.url)||!queueText(item.title,300)||seen.has(item.url))return null;
    const {url,title,choice,answers,questions:metadata}=item;
    if(!random&&metadata!==undefined)return null;
    seen.add(url);
    if(url.startsWith("/novelties/")){
      if(random||!ag9Ratings.includes(choice)||answers!==undefined)return null;
      tasks.push({url,title,choice});
    }else{
      if(choice!==undefined||!Array.isArray(answers)||!answers.length||answers.length>20)return null;
      const questions=new Set(), prepared=[];
      for(const answer of answers){
        if(!queueText(answer?.question,300)||questions.has(answer.question)||!Array.isArray(answer.choices)||
          !answer.choices.length||answer.choices.length>10||new Set(answer.choices).size!==answer.choices.length)return null;
        for(const label of answer.choices)if(!queueText(label,300))return null;
        questions.add(answer.question);
        prepared.push({question:answer.question,choices:[...answer.choices]});
      }
      const task={url,title,answers:prepared};
      if(random){
        task.questions=queueQuestions(metadata,prepared);
        if(!task.questions||(metadataSize+=JSON.stringify(task.questions).length)>1_000_000)return null;
      }
      tasks.push(task);
    }
  }
  return tasks;
}
const queueActive=run=>run?.state==="running"||run?.state==="paused";
const queueNavigation=run=>ag9Navigation?.runId===run?.runId&&ag9Navigation?.rev===run?.rev?ag9Navigation:null;
function queueSummary({sessionMark,tab,origin,documentId,...run}){
  const nav=queueNavigation(run);
  return {ok:true,run:{...run,navigation:nav&&!nav.cancelled?{path:nav.path,expiresAt:nav.expiresAt}:null}};
}
const queueSave=run=>chrome.storage.session.set({[AG9_RUN]:run});
const queueKey=task=>"ag9:attempt:"+task.url; // Canonical path includes kind; no account, plan, or grant in local storage.
async function queueAttempt(task){
  const key=queueKey(task), record=(await chrome.storage.local.get(key))[key];
  return record;
}
const queueRecord=(task,status)=>chrome.storage.local.set({[queueKey(task)]:{status,at:Date.now()}});
function queueStep(run,status){
  run.results.push(status);
  run.index++;
  run.reserved=false;
  if(run.index===run.tasks.length)run.state="complete";
}
async function queueInterrupt(run,state){
  ag9Permit=ag9Navigation=null;
  if(run.reserved){
    const task=run.tasks[run.index], record=await queueAttempt(task);
    if(!record||!["reserved",...ag9Terminal].includes(record.status))throw Error("missing attempt");
    // Recover a finish that landed in local storage before the session write failed.
    if(record.status==="reserved")await queueRecord(task,"unknown");
    queueStep(run,record.status==="reserved"?"unknown":record.status);
  }
  if(state!=="paused"||run.state!=="complete")run.state=state;
  run.rev++;
  await queueSave(run);
}
async function queueLoad(){
  const run=(await chrome.storage.session.get(AG9_RUN))[AG9_RUN];
  if(ag9Binding&&run?.runId===ag9Binding.runId&&run.rev===ag9Binding.rev)run.documentId=ag9Binding.doc;
  if(queueActive(run)&&Date.now()>=run.expiresAt)await queueInterrupt(run,"expired");
  else if(run?.state==="running"&&(ag9Boot||queueNavigation(run)?.expiresAt<=Date.now()))await queueInterrupt(run,"paused");
  ag9Boot=false;
  return run;
}
const queueFixture=url=>AG9_FIXTURE_EXECUTE&&url.origin===AG9_FIXTURE;
async function queueHere(who,check,active=false){
  let tab;
  try{tab=await chrome.tabs.get(who.tab)}catch{return false}
  // tabs.get must actually expose the URL; do not fall back to a potentially stale sender URL.
  return !check?.cancelled&&tab?.url===who.rawUrl&&!tab.pendingUrl&&tab.status==="complete"&&
    (!active||tab.active===true&&(tab.documentId===undefined||tab.documentId===who.doc));
}
function queueRequest(msg,sender){
  const who=queueSender(sender);
  if(!who)return Promise.resolve(queueError("sender"));
  if(["pause","stop"].includes(msg.op)){
    for(const check of [ag9Checking,ag9Navigation,...[...ag9Pending].filter(p=>p.op==="reserve")]){
      if(!check||check.tab!==who.tab||check.doc!==who.doc||check.origin!==who.url.origin||
        check.runId!==msg.runId||check.rev!==msg.rev)continue;
      check.cancelled=true;
      if(msg.op==="stop")check.stop=true;
    }
  }
  const pending=["reserve","resume","navigate","attach"].includes(msg.op)?{
    tab:who.tab,doc:who.doc,origin:who.url.origin,runId:msg.runId,rev:msg.rev,op:msg.op,cancelled:false
  }:null;
  if(pending)ag9Pending.add(pending);
  return queueSerial(()=>queueOp(msg,who,pending)).finally(()=>ag9Pending.delete(pending));
}
async function queueOp(msg,who,pending){
  if(!["start","read","advance","reserve","finish","pause","resume","stop","navigate","attach"].includes(msg.op))return queueError("op");
  let run=await queueLoad();
  if(msg.op==="start"){
    if(msg.mode==="execute"&&!queueFixture(who.url))return queueError("execute-disabled");
    if(queueActive(run))return queueError("busy");
    const random=msg.planKind===ag9Random;
    if(msg.planKind!==undefined&&(!random||msg.mode!=="execute"||!queueFixture(who.url)))return queueError("invalid-plan");
    const tasks=queueTasks(msg.tasks,random);
    if(!tasks||!["preview","execute"].includes(msg.mode)||!queueText(msg.sessionMark,128)||
      !queueText(msg.rulesVersion,80))return queueError("invalid-plan");
    run={runId:crypto.randomUUID(),rev:1,tab:who.tab,origin:who.url.origin,documentId:who.doc,
      sessionMark:msg.sessionMark,rulesVersion:msg.rulesVersion,mode:msg.mode,state:"running",
      expiresAt:Date.now()+AG9_TTL,tasks,index:0,results:[],reserved:false};
    if(random)run.planKind=ag9Random;
    await queueSave(run);
    return queueSummary(run);
  }
  if(!run||run.tab!==who.tab||run.origin!==who.url.origin)return queueError("not-owner");
  if(msg.op==="read")return queueSummary(run); // Does not return an approval or a grant.
  if(msg.runId!==run.runId)return queueError("run-id");
  if(msg.rev!==run.rev)return queueError("stale-rev");
  if(!queueActive(run))return queueError("not-active");
  if(!["resume","attach"].includes(msg.op)&&run.documentId!==who.doc){
    // A replacement may release a paused slot, but does not inherit the old binding.
    if(msg.op!=="stop"||run.state!=="paused"||!who.doc||!await queueHere(who,null,true))return queueError("document");
  }
  if(msg.op==="pause"||msg.op==="stop"){
    await queueInterrupt(run,msg.op==="stop"?"stopped":"paused");
    return queueSummary(run);
  }

  const task=run.tasks[run.index], nav=queueNavigation(run);
  if(msg.op==="attach"||msg.op==="navigate"){
    if(run.state!=="running")return queueError("not-running");
    if(run.reserved||ag9Permit)return queueError("reserved");
    return queueHandoff(run,who,msg.op,task,nav,pending);
  }
  if(nav)return queueError("navigation-pending");
  if(msg.op==="resume"){
    if(run.state!=="paused")return queueError("not-paused");
    if(msg.sessionMark!==run.sessionMark||msg.rulesVersion!==run.rulesVersion)return queueError("revalidation");
    if(run.mode==="execute"){
      if(!queueFixture(who.url))return queueError("execute-disabled");
      if(msg.revalidated!==true)return queueError("revalidation");
      if(who.url.pathname!==task.url||!await queueHere(who,pending))return queueError(pending.cancelled?"cancelled":"location");
    }
    if(Date.now()>=run.expiresAt){
      await queueInterrupt(run,"expired");
      return queueError("not-active");
    }
    run.documentId=who.doc;
    run.state="running";
  }else if(run.state!=="running")return queueError("not-running");
  else if(msg.op==="advance"){
    if(run.reserved)return queueError("reserved");
    if(!ag9NoWrite.includes(msg.status))return queueError("status");
    if(who.url.pathname!==task.url)return queueError("location");
    queueStep(run,msg.status);
  }else if(msg.op==="reserve")return queueReserve(run,who,msg,task,pending);
  else if(msg.op==="finish"){
    if(!run.reserved||!ag9Permit||msg.grantId!==ag9Permit.id)return queueError("grant");
    if(who.url.pathname!==task.url)return queueError("location");
    if(!ag9Terminal.includes(msg.status))return queueError("status");
    await queueRecord(task,msg.status);
    ag9Permit=null;
    queueStep(run,msg.status);
  }
  run.rev++;
  await queueSave(run);
  return queueSummary(run);
}
async function queueHandoff(run,who,op,task,nav,check){
  const target=run.origin+task.url, adopting=op==="attach";
  if(adopting){
    if(!nav)return queueError("no-navigation");
    if(who.url.href!==nav.target)return queueError("location");
    if((nav.doc!==null&&(!who.doc||who.doc===nav.doc)))return queueError("document");
    // Without browser document IDs, require a full loading transition, not just an SPA URL change.
    if(!nav.loading&&!(nav.arrived&&nav.doc&&who.doc))return queueError("no-navigation");
  }else{
    if(nav)return queueError("navigation-pending");
    if(who.url.pathname===task.url)return queueError("location"); // Never authorize an in-place reload.
  }
  ag9Checking=Object.assign(check,{doc:run.documentId,origin:run.origin,runId:run.runId,rev:run.rev});
  const expired=()=>Date.now()>=run.expiresAt;
  const cancelled=()=>check.cancelled||nav?.cancelled||nav?.expiresAt<=Date.now()||expired();
  try{
    if(cancelled()||!await queueHere(who,check,adopting)||cancelled()){
      await queueInterrupt(run,expired()?"expired":check.stop||nav?.stop?"stopped":"paused");
      return queueError(cancelled()?"cancelled":"location");
    }
    run.rev++;
    await queueSave(run);
    if(cancelled()||!await queueHere(who,check,adopting)||cancelled()){
      await queueInterrupt(run,expired()?"expired":check.stop||nav?.stop?"stopped":"paused");
      return queueError(cancelled()?"cancelled":"location");
    }
    // Do not persist the new binding until a later queue operation: an ambiguous attach write
    // or a worker restart must leave the previous durable document bound and the run paused.
    if(adopting)ag9Binding={runId:run.runId,rev:run.rev,doc:who.doc};
    ag9Navigation=adopting?null:{tab:who.tab,runId:run.runId,rev:run.rev,doc:who.doc,origin:run.origin,path:task.url,target,
      expiresAt:Math.min(run.expiresAt,Date.now()+AG9_NAV_TTL),loading:false,arrived:false,cancelled:false};
    return queueSummary(run);
  }finally{ag9Checking=null}
}
async function queueReserve(run,who,msg,task,check){
  if(run.mode!=="execute")return queueError("preview");
  if(!queueFixture(who.url))return queueError("execute-disabled");
  if(run.reserved)return queueError("reserved");
  if(msg.sessionMark!==run.sessionMark||msg.rulesVersion!==run.rulesVersion||msg.revalidated!==true)return queueError("revalidation");
  if(who.rawUrl!==AG9_FIXTURE+task.url)return queueError("location");
  if(run.planKind===ag9Random){
    const observed=queueQuestions(msg.questions,task.answers);
    if(!observed||!Array.isArray(task.questions)||observed.length!==task.questions.length||
      observed.some(({question,type,options},i)=>{
        const planned=task.questions[i];
        return question!==planned?.question||type!==planned.type||!Array.isArray(planned.options)||
          options.length!==planned.options.length||options.some((label,j)=>label!==planned.options[j]);
      }))return queueError("revalidation");
  }
  if(check.cancelled)return queueError("cancelled");
  const prior=await queueAttempt(task);
  if(check.cancelled)return queueError("cancelled");
  if(prior!==undefined){
    // A previous worker may have died between the durable write and the session write.
    if(prior?.status==="reserved")await queueRecord(task,"unknown");
    return queueError("attempted"); // Never prune/retry uncertain attempts automatically.
  }
  if(!await queueHere(who,check,true)||check.cancelled||Date.now()>=run.expiresAt)return queueError(check.cancelled?"cancelled":"location");
  const grant={id:crypto.randomUUID(),runId:run.runId,index:run.index,path:task.url,documentId:who.doc,expiresAt:run.expiresAt};
  await queueRecord(task,"reserved"); // Durable before grant. A split write can only deny future execution.
  run.reserved=true;
  run.rev++;
  await queueSave(run);
  if(!await queueHere(who,check,true)||check.cancelled||Date.now()>=run.expiresAt){
    await queueInterrupt(run,Date.now()>=run.expiresAt?"expired":check.stop?"stopped":"paused");
    return queueError(check.cancelled?"cancelled":"location");
  }
  ag9Permit=grant;
  return {...queueSummary(run),grant};
}
function queueLifecycle(tab,stop,change,info){
  const nav=ag9Navigation;
  if(nav?.tab===tab&&!nav.cancelled){
    if(!stop){
      // Loading may arrive before the browser updates the visible URL. Only a URL change or
      // a completed load can disprove the exact target; a second loading transition is not planned.
      const url=change.url??(change.status==="complete"?info?.url:undefined);
      if((url===undefined||url===nav.target)&&!(change.status==="loading"&&nav.loading)){
        if(change.status==="loading")nav.loading=true;
        if(url===nav.target)nav.arrived=true;
        return;
      }
    }
    nav.cancelled=true;
    if(stop)nav.stop=true;
  }else if(!stop&&change.status==="complete"&&change.url===undefined)return;
  for(const pending of ag9Pending){
    if(pending.tab!==tab)continue;
    pending.cancelled=true;
    if(stop)pending.stop=true;
  }
  return queueSerial(async()=>{
    const run=await queueLoad();
    if(queueActive(run)&&run.tab===tab&&(stop||run.state==="running"))await queueInterrupt(run,stop?"stopped":"paused");
  });
}
// Already-delivered grants are not revocable atomically. W2 must cancel locally on pause/stop/navigation,
// keep a permit in memory for one card only, and recheck DOM, route, deadline and cancellation before every click.
chrome.tabs.onUpdated?.addListener((tab,change,info)=>{
  if(change.status==="loading"||change.status==="complete"||change.url!==undefined)return queueLifecycle(tab,false,change,info);
});
chrome.tabs.onRemoved.addListener(async tab=>{
  const stopped=queueLifecycle(tab,true);
  await chrome.storage.session.remove(["route8:"+tab,"route8:"+tab+":open","route8:"+tab+":draft"]);
  await stopped;
});
chrome.tabs.onReplaced?.addListener((_added,removed)=>queueLifecycle(removed,true));
