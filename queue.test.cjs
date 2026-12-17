const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs"), {randomUUID}=require("node:crypto");
const vm=require("node:vm"), {test}=require("node:test");
const source=readFileSync(require("node:path").join(__dirname,"launch.js"),"utf8");
const site="https://ag.mos.ru", fixture="http://127.0.0.1:8765";
const poll={url:"/polls/42",title:"private plan title",answers:[{question:"First?",choices:["private selected answer"]},{question:"Next?",choices:["One","Two"]}]};
const rating={url:"/novelties/9",title:"Rating",choice:"Хорошо"};
const ack={sessionMark:"private session marker",rulesVersion:"w1",revalidated:true};
const runKey="ag9:run", attempt="ag9:attempt:"+poll.url;
const sender=(origin=fixture,task=poll,tab=7,documentId="doc-a")=>({id:"extension",tab:{id:tab},frameId:0,origin,documentId,url:origin+task.url,documentLifecycle:"active"});
function harness(dev=false){
  const session={},local={},tabs=new Map(), hooks={};
  let now=100000;
  const store=(name,mem)=>({
    async get(key){await hooks[name+"Get"]?.(key);return {[key]:structuredClone(mem[key])}},
    async set(value){await hooks[name+"Set"]?.(value);Object.assign(mem,structuredClone(value));await hooks[name+"Saved"]?.(value)},
    async remove(keys){for(const key of [].concat(keys))delete mem[key]}
  });
  function boot(){
    const events={};
    const event=key=>({addListener:fn=>(events[key]??=[]).push(fn)});
    const fire=async (key,...args)=>Promise.all(events[key].map(fn=>fn(...args)));
    const chrome={runtime:{id:"extension",getURL:path=>"chrome-extension://extension/"+path,onMessage:event("message"),onInstalled:event("installed")},
      tabs:{onUpdated:event("updated"),onRemoved:event("removed"),onReplaced:event("replaced"),
        async get(tab){await hooks.tabsGet?.();return tabs.get(tab)},async create(options){hooks.created=options}},
      storage:{local:store("local",local),session:store("session",session)}};
    if(dev)assert(source.includes("AG9_FIXTURE_EXECUTE=false"));
    vm.runInNewContext(dev?source.replace("AG9_FIXTURE_EXECUTE=false","AG9_FIXTURE_EXECUTE=true"):source,
      {chrome,URL,crypto:{randomUUID},Date:{now:()=>now}});
    const send=(op,fields={},who=sender())=>raw({type:"ag9-queue",op,...fields},who);
    function raw(msg,who){return new Promise(resolve=>events.message[0](msg,who,result=>resolve(structuredClone(result))))}
    return {send,raw,fire,dispatch:(msg,who)=>events.message[0](msg,who,()=>{})};
  }
  return {boot,session,local,tabs,hooks,clock:ms=>{now+=ms},setTab:who=>tabs.set(who.tab.id,{url:who.url,status:"complete",active:true,documentId:who.documentId})};
}
const start=(worker,who,mode="execute",tasks=[poll])=>worker.send("start",{mode,tasks,...ack},who);
const refs=run=>({runId:run.runId,rev:run.rev});
const mutate=(w,op,run,who,fields={})=>w.send(op,{...refs(run),...fields},who);
const reserve=(w,run,who)=>mutate(w,"reserve",run,who,ack);
const resume=(w,run,who,fields=ack)=>mutate(w,"resume",run,who,fields);
const error=(result,code)=>assert.deepEqual(result,{ok:false,code});
const setup=async(tasks=[poll])=>{
  const h=harness(true),w=h.boot(),who=sender();
  h.setTab(who);
  const {run}=await start(w,who,"execute",tasks);
  assert(run);
  return {h,w,who,run};
};

const catalog={url:"/polls?filters=active"};
async function travel(h,w,from,to){
  await w.fire("updated",7,{status:"loading"},{url:from.url});
  h.setTab(to);
  await w.fire("updated",7,{url:to.url},{url:to.url});
  await w.fire("updated",7,{status:"complete"},{url:to.url});
}
async function planned(dev=false){
  const h=harness(dev),w=h.boot(),origin=dev?fixture:site;
  const from=sender(origin,catalog),to=sender(origin,poll,7,"doc-b");
  h.setTab(from);
  const {run}=await start(w,from,dev?"execute":"preview",[poll,rating]);
  const reply=await mutate(w,"navigate",run,from,{url:"https://other.invalid/news/123"});
  assert(reply.ok);
  assert.deepEqual(reply.run.navigation,{path:poll.url,expiresAt:130000});
  assert.equal(reply.run.rev,run.rev+1);
  assert.equal(reply.grant,undefined);
  assert.equal(h.session[runKey].navigation,undefined);
  return {h,w,from,to,run:reply.run};
}

test("planned catalog → first card → second card needs no resume for preview or fixture execute",async()=>{
  for(const dev of [false,true]){
    const {h,w,from,to,run}=await planned(dev);
    error(await mutate(w,"navigate",run,from),"navigation-pending");
    error(await start(w,from,dev?"execute":"preview"),"busy");
    error(await mutate(w,"attach",run,from),"location");
    await travel(h,w,from,to);
    let read=await w.send("read",{},to);
    assert.deepEqual(read.run,run);
    error(await mutate(w,"attach",run,to,{rev:run.rev-1}),"stale-rev");
    error(await mutate(w,"attach",run,{...to,documentId:from.documentId}),"document");
    error(await reserve(w,run,to),"document");
    let bound=await mutate(w,"attach",read.run,to);
    assert.equal(bound.run.rev,run.rev+1);
    assert.equal(bound.run.navigation,null);
    assert.equal(bound.grant,undefined);
    error(await mutate(w,"attach",bound.run,to),"no-navigation");
    error(await mutate(w,"advance",bound.run,from,{status:"validated"}),"document");
    if(dev){
      const yes=await reserve(w,bound.run,to);
      assert(yes.grant.id);
      error(await mutate(w,"navigate",yes.run,to),"reserved");
      bound=await mutate(w,"finish",yes.run,to,{grantId:yes.grant.id,status:"confirmed"});
    }else{
      error(await reserve(w,bound.run,to),"preview");
      bound=await mutate(w,"advance",bound.run,to,{status:"validated"});
    }
    const next=sender(to.origin,rating,7,"doc-c"), nav=await mutate(w,"navigate",bound.run,to);
    assert.equal(nav.run.navigation.path,rating.url);
    await travel(h,w,to,next);
    read=await w.send("read",{},next);
    const last=await mutate(w,"attach",read.run,next);
    assert(last.ok);
    assert.equal(last.run.index,1);
    if(dev)assert.equal((await reserve(w,last.run,next)).grant.path,rating.url);
    else assert.equal((await mutate(w,"advance",last.run,next,{status:"validated"})).run.state,"complete");
  }
});

test("without document IDs, attach requires a loading transition and exact active complete tab URL",async()=>{
  const h=harness(),w=h.boot(),from={...sender(site,catalog),documentId:undefined},to={...sender(site),documentId:undefined};
  h.setTab(from);
  const {run}=await start(w,from,"preview");
  const nav=await mutate(w,"navigate",run,from);
  h.setTab(to);
  await w.fire("updated",7,{url:to.url});
  error(await mutate(w,"attach",nav.run,to),"no-navigation");
  await w.fire("updated",7,{status:"loading"},{url:from.url});
  assert((await mutate(w,"attach",nav.run,to)).ok);
  for(const tabPatch of [{active:false},{status:"loading"},{pendingUrl:site+rating.url},{url:to.url+"?wrong=1"},{documentId:"not-sender"}]){
    const p=await planned();
    await travel(p.h,p.w,p.from,p.to);
    Object.assign(p.h.tabs.get(7),tabPatch);
    error(await mutate(p.w,"attach",p.run,p.to),"location");
    assert.equal((await p.w.send("read",{},p.to)).run.state,"paused");
    assert.equal(p.h.session[runKey].documentId,p.from.documentId);
  }
});

test("wrong destination, previous-path reload, duplicate load, restart, pause, stop, expiry and close break the handoff",async()=>{
  for(const event of ["wrong","previous","duplicate","restart","pause","stop","intent-expiry","run-expiry","close"]){
    const {h,w,from,to,run}=await planned(true);
    let active=w;
    if(event==="wrong")await travel(h,w,from,sender(fixture,rating,7,"wrong"));
    if(event==="previous"){
      await w.fire("updated",7,{status:"loading"},{url:from.url});
      await w.fire("updated",7,{status:"complete"},{url:from.url});
    }
    if(event==="duplicate"){
      await travel(h,w,from,to);
      await w.fire("updated",7,{status:"loading"},{url:to.url});
    }
    if(event==="restart")active=h.boot();
    if(event==="pause"||event==="stop")assert((await mutate(w,event,run,from)).ok);
    if(event==="intent-expiry"||event==="run-expiry")h.clock(event==="run-expiry"?30*60*1000:30*1000);
    if(event==="close")await w.fire("removed",7);
    h.setTab(to);
    const read=await active.send("read",{},to);
    const expected=event==="run-expiry"?"expired":["stop","close"].includes(event)?"stopped":"paused";
    assert.equal(read.run.state,expected,event);
    assert.equal(read.run.navigation,null);
    error(await mutate(active,"attach",read.run,to),expected==="paused"?"not-running":"not-active");
    assert.deepEqual(h.local,{});
    assert.equal(h.session[runKey].documentId,from.documentId);
  }
});

test("attach in flight cannot bind across unexpected navigation, pause/stop, or storage failure",async()=>{
  for(const event of ["wrong","pause","stop","failure"]){
    const {h,w,from,to,run}=await planned(true);
    await travel(h,w,from,to);
    let competing, fired=false;
    h.hooks.sessionSaved=()=>{
      if(fired)return;
      fired=true;
      if(event==="wrong")competing=w.fire("updated",7,{url:fixture+rating.url});
      else if(event==="failure")throw Error("after write");
      else competing=mutate(w,event,run,from);
    };
    const attaching=await mutate(w,"attach",run,to);
    error(attaching,event==="failure"?"storage":"cancelled");
    if(competing)await competing;
    delete h.hooks.sessionSaved;
    const active=event==="failure"?h.boot():w;
    const {run:current}=await active.send("read",{},to);
    assert.equal(current.state,event==="stop"?"stopped":"paused");
    assert.equal(current.navigation,null);
    assert.deepEqual(h.local,{});
    assert.equal(h.session[runKey].documentId,from.documentId);
  }
});

test("fixture ag8 bootstrap requires the dev flag and strict sender; draft keys stay per-tab",async()=>{
  const who=sender(), msg={type:"ag8-id"}, h=harness(true), dev=h.boot(), prod=harness().boot();
  assert.equal(prod.dispatch(msg,who),undefined);
  for(const rejected of [{...who,id:"other"},{...who,frameId:2},{...who,origin:"null"},sender("http://127.0.0.1:8766")])
    assert.equal(dev.dispatch(msg,rejected),undefined);
  assert.equal(await dev.raw(msg,who),7);
  const draft={type:"ag8-state",op:"set",key:"route8:7:draft",value:"fixture draft"};
  assert.equal((await dev.raw(draft,who)).ok,true);
  assert.equal(dev.dispatch({...draft,key:"route8:8:draft"},who),undefined);
  await dev.fire("removed",7);
  assert.equal(h.session[draft.key],undefined);
});

test("legacy health, per-tab drafts and launcher still work",async()=>{
  const h=harness(),w=h.boot(),who=sender(site), key="route8:7:draft";
  assert.equal(await w.raw({type:"ag8-id"},who),7);
  assert.equal((await w.raw({type:"ag8-state",op:"set",key,value:"draft"},who)).ok,true);
  assert.equal((await w.raw({type:"ag8-state",op:"get",key},who)).data[key],"draft");
  await w.fire("removed",7);
  assert.equal(h.session[key],undefined);
  assert.equal((await w.raw({type:"ag8-health"},{id:"extension",url:"chrome-extension://extension/popup.html"})).ok,true);
  await w.fire("installed",{reason:"install"});
  assert.equal(h.hooks.created.url,"chrome-extension://extension/popup.html?welcome");
});

test("production denies execute everywhere; dev gate is exact origin and top active extension frame",async()=>{
  const prod=harness(),w=prod.boot();
  error(await start(w,sender()),"execute-disabled");
  error(await start(w,sender(site)),"execute-disabled");
  const dev=harness(true).boot();
  error(await start(dev,sender(site)),"execute-disabled");
  for(const origin of ["http://127.0.0.1","http://127.0.0.1:8766","http://localhost:8765","http://127.0.0.1.evil:8765","https://ag.mos.ru.evil"])
    error(await start(dev,sender(origin)),"sender");
  for(const fields of [{frameId:1},{id:"other"},{origin:"null"},{documentLifecycle:"cached"},{tab:{id:7,incognito:true}}])
    error(await start(dev,{...sender(),...fields}),"sender");
  assert.deepEqual(prod.local,{});
});

test("concurrent starts have one owner; strict revisions; preview cannot reserve or finish",async()=>{
  const h=harness(),w=h.boot(),owner=sender(site),other=sender(site,poll,8);
  const [yes,no]=await Promise.all([start(w,owner,"preview",[poll,rating]),start(w,other,"preview")]);
  error(no,"busy");
  const run=yes.run;
  assert.equal(run.rev,1);
  assert.equal(run.sessionMark,undefined);
  error(await w.send("read",{},other),"not-owner");
  assert.deepEqual(await w.send("read",{runId:"ignored",rev:-1},owner),yes);
  error(await w.send("advance",{runId:run.runId,rev:"1",status:"validated"},owner),"stale-rev");
  error(await w.send("advance",{runId:"wrong",rev:1,status:"validated"},owner),"run-id");
  error(await reserve(w,run,owner),"preview");
  error(await mutate(w,"finish",run,owner,{status:"confirmed"}),"grant");
  error(await mutate(w,"advance",run,owner,{status:"confirmed"}),"status");
  const next=await mutate(w,"advance",run,owner,{status:"validated"});
  assert.deepEqual(next.run.results,["validated"]);
  error(await mutate(w,"advance",run,owner,{status:"skipped"}),"stale-rev");
  error(await mutate(w,"advance",next.run,owner,{status:"skipped"}),"location");
  assert.deepEqual(h.local,{});
});

test("task validation rejects aliases, duplicates, inferred and ambiguous decisions, excessive queues",async()=>{
  const w=harness().boot(),who=sender(site);
  for(const tasks of [[],[poll,poll],Array.from({length:51},(_,i)=>({...poll,url:"/polls/"+(i+1)})),
    ...["https://ag.mos.ru/polls/42","/polls/42/","/polls/42\n","/polls/042","/polls/42?x=1","/polls/%34%32","/polls/group/42","/news/42"].map(url=>[{...poll,url}]),
    [{...rating,choice:"хорошо"}],[{...rating,choice:undefined,category:"anything"}],
    [{...poll,answers:[]}],[{...poll,answers:[poll.answers[0],poll.answers[0]]}],
    [{...poll,answers:[{question:"Question",choices:["One","One"]}]}],[{...poll,answers:[{question:"Question",choices:[" "]}]}]])
    error(await start(w,who,"preview",tasks),"invalid-plan");
});

test("synthetic random plans require a bounded exact snapshot at start and reserve",async()=>{
  const h=harness(true),w=h.boot(),who=sender();
  h.setTab(who);
  const questions=[{question:poll.answers[0].question,type:"radio",options:[poll.answers[0].choices[0],"Other"]},
    {question:poll.answers[1].question,type:"checkbox",options:["One","Two"]}];
  const random={...poll,answers:[poll.answers[0],{...poll.answers[1],choices:["One"]}],questions};
  const startRandom=(tasks,mode="execute")=>w.send("start",{...ack,mode,planKind:"synthetic-random",tasks},who);
  const change=q=>[questions[0],{...questions[1],...q}];
  for(const invalid of [undefined,[],change({type:"text"}),change({options:["Two"]}),change({options:["One","One"]}),
    change({options:["One",...Array.from({length:50},(_,i)=>String(i))]}),change({options:["One","X".repeat(301)]}),change({min:2})])
    error(await startRandom([{...random,questions:invalid}]),"invalid-plan");
  error(await startRandom([poll]),"invalid-plan");
  error(await startRandom([rating]),"invalid-plan");
  error(await startRandom([random],"preview"),"invalid-plan");
  error(await start(w,who,"execute",[random]),"invalid-plan");
  const {run}=await startRandom([random]);
  assert.equal(run.planKind,"synthetic-random");
  assert.deepEqual(run.tasks,[random]);
  for(const observed of [undefined,change({options:["One","Three"]}),change({options:["Two","One"]}),change({type:"radio"})])
    error(await mutate(w,"reserve",run,who,{...ack,questions:observed}),"revalidation");
  assert.deepEqual(h.local,{});
  // Chromium storage may reconstruct object fields in a different order.
  h.session[runKey].tasks[0].questions=questions.map(({question,type,options})=>({options,question,type}));
  assert((await mutate(w,"reserve",run,who,{...ack,questions})).grant);
});

test("one durable reserve per card; result binds grant, document and revision; no journal secrets",async()=>{
  const {h,w,who,run}=await setup([poll,rating]);
  error(await mutate(w,"reserve",run,who,{...ack,revalidated:false}),"revalidation");
  const [yes,no]=await Promise.all([reserve(w,run,who),reserve(w,run,who)]);
  assert(yes.grant.id);
  assert.equal(yes.grant.documentId,who.documentId);
  assert.equal(yes.grant.path,poll.url);
  error(no,"stale-rev");
  assert.deepEqual(h.local,{[attempt]:{status:"reserved",at:100000}});
  error(await reserve(w,yes.run,who),"reserved");
  assert.equal((await w.send("read",{},who)).grant,undefined);
  const finish={grantId:yes.grant.id,status:"confirmed",account:"do not store",cookie:"do not store"};
  error(await mutate(w,"finish",yes.run,{...who,documentId:"new-document"},finish),"document");
  error(await mutate(w,"finish",yes.run,who,{...finish,grantId:"wrong"}),"grant");
  const next=await mutate(w,"finish",yes.run,who,finish);
  assert.deepEqual(next.run.results,["confirmed"]);
  assert.equal(next.run.index,1);
  assert.deepEqual(h.local,{[attempt]:{status:"confirmed",at:100000}});
  error(await mutate(w,"finish",next.run,who,finish),"grant");
  const paused=await mutate(w,"pause",next.run,who);
  assert.deepEqual(paused.run.results,["confirmed"]);
});

test("pause and stop settle outstanding attempts and block replay across new runs",async()=>{
  for(const op of ["pause","stop"]){
    const {h,w,who,run}=await setup([poll,rating]);
    const yes=await reserve(w,run,who);
    const interrupted=await mutate(w,op,yes.run,who);
    assert.equal(interrupted.run.state,op==="pause"?"paused":"stopped");
    assert.deepEqual(interrupted.run.results,["unknown"]);
    assert.deepEqual(h.local,{[attempt]:{status:"unknown",at:100000}});
    error(await mutate(w,"finish",interrupted.run,who,{grantId:yes.grant.id,status:"confirmed"}),op==="pause"?"not-running":"not-active");
    if(op==="pause"){
      error(await start(w,who),"busy");
      await mutate(w,"stop",interrupted.run,who);
    }
    const newer=await start(w,who);
    error(await reserve(w,newer.run,who),"attempted");
  }
});

test("reload pauses, and restart requires explicit same-session revalidation; neither reissues a grant",async()=>{
  for(const restart of [false,true]){
    const {h,w,who,run}=await setup([poll,rating]);
    const yes=await reserve(w,run,who);
    const active=restart?h.boot():w;
    const next=sender(fixture,rating,7,"doc-b");
    if(!restart)await w.fire("updated",7,{status:"loading"});
    h.setTab(next);
    const read=await active.send("read",{},next);
    assert.equal(read.run.state,"paused");
    assert.deepEqual(read.run.results,["unknown"]);
    assert.equal(read.grant,undefined);
    error(await resume(active,yes.run,next),"stale-rev");
    error(await resume(active,read.run,next,{...ack,sessionMark:"different"}),"revalidation");
    error(await resume(active,read.run,next,{...ack,revalidated:false}),"revalidation");
    error(await resume(active,read.run,who),"location");
    const resumed=await resume(active,read.run,next);
    assert.equal(resumed.run.state,"running");
    assert.equal(resumed.grant,undefined);
    error(await reserve(active,resumed.run,who),"document");
    const grant=await reserve(active,resumed.run,next);
    assert.equal(grant.grant.path,rating.url);
    await active.fire("removed",7);
    assert.equal(h.session[runKey].state,"stopped");
    assert.deepEqual(h.session[runKey].results,["unknown","unknown"]);
  }
});

test("current replacement document can stop a paused run without inheriting its binding",async()=>{
  for(const reason of ["reload","handoff-restart"]){
    let h,w,from,to;
    if(reason==="reload"){
      const setupRun=await setup([poll,rating]);
      ({h,w,who:from}=setupRun);
      assert((await reserve(w,setupRun.run,from)).grant);
      await w.fire("updated",7,{status:"loading"});
      to=sender(fixture,poll,7,"doc-b");
    }else{
      ({h,from,to}=await planned(true));
      w=h.boot();
      to=sender(fixture,catalog,7,"doc-b");
    }
    h.setTab(to);
    const {run}=await w.send("read",{},to);
    assert.equal(run.state,"paused");
    error(await start(w,to),"busy");
    error(await mutate(w,"stop",run,to,{rev:run.rev-1}),"stale-rev");
    error(await mutate(w,"stop",run,to,{runId:"foreign"}),"run-id");
    error(await mutate(w,"stop",run,sender(fixture,poll,8,"doc-b")),"not-owner");
    error(await mutate(w,"stop",run,sender(site,poll,7,"doc-b")),"not-owner");
    error(await mutate(w,"stop",run,{...to,frameId:2}),"sender");
    error(await mutate(w,"stop",run,{...to,documentLifecycle:"cached"}),"sender");
    error(await mutate(w,"pause",run,to),"document");
    error(await reserve(w,run,to),"document");
    error(await mutate(w,"stop",run,{...to,documentId:"not-current"}),"document");
    for(const patch of [{active:false},{status:"loading"},{pendingUrl:fixture+rating.url},{url:fixture+rating.url}]){
      Object.assign(h.tabs.get(7),patch);
      error(await mutate(w,"stop",run,to),"document");
      h.setTab(to);
    }
    if(reason==="handoff-restart")delete h.tabs.get(7).documentId; // Chrome may not report a tab document ID.
    const stopped=await mutate(w,"stop",run,to);
    assert.equal(stopped.run.state,"stopped");
    assert.equal(stopped.run.rev,run.rev+1);
    assert.equal(stopped.run.navigation,null);
    assert.equal(stopped.grant,undefined);
    assert.equal(h.session[runKey].documentId,from.documentId);
    assert.deepEqual(stopped.run.results,reason==="reload"?["unknown"]:[]);
    assert((await start(w,to)).ok);
  }
});

test("TTL also settles outstanding attempts without a new grant",async()=>{
  const {h,w,who,run}=await setup();
  await reserve(w,run,who);
  h.clock(30*60*1000);
  const expired=await w.send("read",{},who);
  assert.equal(expired.run.state,"expired");
  assert.deepEqual(expired.run.results,["unknown"]);
  assert.equal(h.local[attempt].status,"unknown");
});

test("a changed or unavailable tab URL denies reserve before and after the durable write",async()=>{
  for(const timing of ["before","after"]){
    const {h,w,who,run}=await setup();
    if(timing==="before")h.tabs.delete(who.tab.id);
    else h.hooks.localSaved=()=>h.setTab(sender(fixture,rating));
    error(await reserve(w,run,who),"location");
    assert.equal(h.local[attempt]?.status,timing==="after"?"unknown":undefined);
  }
});

test("reserve requires the active fixture tab, matching document when reported, and exact canonical URL",async()=>{
  for(const timing of ["before","after"]){
    for(const patch of [{active:false},{documentId:"other-doc"},{url:fixture+poll.url+"?"},{url:fixture+poll.url+"#"}]){
      const {h,w,who,run}=await setup([poll,rating]);
      const change=()=>Object.assign(h.tabs.get(7),patch);
      if(timing==="before")change();
      else h.hooks.localSaved=value=>{if(value[attempt].status==="reserved")change()};
      error(await reserve(w,run,who),"location");
      assert.equal(h.local[attempt]?.status,timing==="before"?undefined:"unknown");
      assert.equal((await w.send("read",{},who)).run.state,timing==="before"?"running":"paused");
    }
  }
  const {h,w,who,run}=await setup();
  for(const suffix of ["?","?q=1","#","#step","/","\n"]){
    const altered={...who,url:who.url+suffix};
    h.setTab({...altered,url:new URL(altered.url).href});
    error(await reserve(w,run,altered),"location");
  }
  for(const path of ["/polls/042","/polls/%34%32","/polls/./42","/other/../polls/42"]){
    const altered={...who,url:fixture+path};
    h.setTab({...altered,url:new URL(altered.url).href});
    error(await reserve(w,run,altered),"location");
  }
  for(const origin of ["http://127.0.0.1:8766","http://localhost:8765","http://127.1:8765"])
    error(await reserve(w,run,sender(origin)),"sender");
  error(await reserve(w,run,sender(site)),"not-owner");
  assert.deepEqual(h.local,{});
  h.setTab(who);
  delete h.tabs.get(7).documentId;
  assert((await reserve(w,run,who)).grant);
});

test("navigation, pause or stop in flight can prevent a grant response after its journal write",async()=>{
  for(const op of ["navigation","pause","stop"]){
    const {h,w,who,run}=await setup([poll,rating]);
    let competing;
    h.hooks.localSaved=value=>{
      if(value[attempt].status!=="reserved")return;
      competing=op==="navigation"?w.fire("updated",7,{status:"loading"}):mutate(w,op,run,who);
    };
    error(await reserve(w,run,who),"cancelled");
    if(op!=="navigation")error(await competing,"stale-rev");
    else await competing;
    const {run:current}=await w.send("read",{},who);
    assert.equal(current.state,op==="stop"?"stopped":"paused");
    assert.deepEqual(current.results,["unknown"]);
  }
});

test("a same-URL reload cancels reserve even before its serialized operation starts",async()=>{
  const {h,w,who,run}=await setup();
  let unblock;
  const blocked=new Promise(resolve=>unblock=resolve);
  h.hooks.sessionGet=()=>blocked;
  const reading=w.send("read",{},who);
  const reserving=reserve(w,run,who);
  const navigating=w.fire("updated",7,{status:"loading"});
  unblock();
  await reading;
  error(await reserving,"cancelled");
  await navigating;
  assert.equal((await w.send("read",{},who)).run.state,"paused");
  assert.deepEqual(h.local,{});
});

test("matching pause or stop cancels every reserve queued behind a delayed read without journaling",async()=>{
  for(const op of ["pause","stop"]){
    const {h,w,who,run}=await setup();
    let unblock,entered;
    const blocked=new Promise(resolve=>unblock=resolve), readingStarted=new Promise(resolve=>entered=resolve);
    h.hooks.sessionGet=()=>{entered();return blocked};
    const reading=w.send("read",{},who);
    await readingStarted;
    const first=reserve(w,run,who), second=reserve(w,run,who), interrupt=mutate(w,op,run,who);
    unblock();
    assert.equal((await reading).run.rev,run.rev);
    error(await first,"cancelled");
    error(await second,"cancelled");
    const settled=await interrupt;
    assert.equal(settled.run.state,op==="stop"?"stopped":"paused");
    assert.equal(settled.run.rev,run.rev+1);
    assert.equal(settled.run.reserved,false);
    assert.deepEqual(settled.run.results,[]);
    assert.deepEqual(h.local,{});
  }
});

test("stale revision or foreign document cannot cancel a queued reservation",async()=>{
  for(const op of ["pause","stop"]){
    for(const mismatch of ["rev","doc"]){
      const {h,w,who,run}=await setup();
      let unblock;
      const blocked=new Promise(resolve=>unblock=resolve);
      h.hooks.sessionGet=()=>blocked;
      const reading=w.send("read",{},who), reserving=reserve(w,run,who);
      const interrupt=mismatch==="rev"?mutate(w,op,run,who,{rev:run.rev-1}):
        mutate(w,op,run,{...who,documentId:"other-doc"});
      unblock();
      await reading;
      const granted=await reserving;
      assert(granted.grant);
      error(await interrupt,"stale-rev"); // The successful reserve already advanced the revision.
      error(await mutate(w,op,granted.run,{...who,documentId:"other-doc"}),"document");
      assert.equal((await w.send("read",{},who)).run.state,"running");
      assert.equal(h.local[attempt].status,"reserved");
    }
  }
});

test("storage exceptions fail closed, including ambiguous writes and a finish already durably recorded",async()=>{
  for(const failure of ["sessionGet","localGet","localSet","localSaved","sessionSet","sessionSaved"]){
    const {h,w,who,run}=await setup();
    h.hooks[failure]=()=>{throw Error("storage failure")};
    error(await reserve(w,run,who),"storage");
    delete h.hooks[failure];
    error(await reserve(w,run,who),"storage");
    const restarted=h.boot(), recovered=await restarted.send("read",{},who);
    assert.equal(recovered.grant,undefined);
    if(failure==="localSaved"||failure.startsWith("sessionS")){
      if(recovered.run.state==="paused")await mutate(restarted,"stop",recovered.run,who);
      const newer=await start(restarted,who);
      error(await reserve(restarted,newer.run,who),"attempted");
      assert.equal(h.local[attempt].status,"unknown");
    }
  }
  const {h,w,who,run}=await setup();
  const yes=await reserve(w,run,who);
  h.hooks.sessionSet=()=>{throw Error("finish session write failure")};
  error(await mutate(w,"finish",yes.run,who,{grantId:yes.grant.id,status:"confirmed"}),"storage");
  delete h.hooks.sessionSet;
  const restarted=h.boot(), {run:recovered}=await restarted.send("read",{},who);
  assert.deepEqual(recovered.results,["confirmed"]);
  assert.equal(recovered.state,"complete");
  assert.equal(h.local[attempt].status,"confirmed");
});
