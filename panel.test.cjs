const assert=require('node:assert/strict'),test=require('node:test'),fs=require('node:fs'),vm=require('node:vm');
const read=name=>fs.readFileSync(require('node:path').join(__dirname,name),'utf8');
const site='https://ag.mos.ru',local='http://127.0.0.1:8765';
const card='/novelties/21',title='Парк стенда',label='Хорошо';
const build='const AG9_PANEL_FIXTURE=false;';
const filterKey='input[type="checkbox"],input[type="radio"],button,[role="checkbox"],[role="radio"],[role="switch"],[role="tab"],[role="button"],[role="option"],option';
const flush=()=>new Promise(setImmediate);
function node(parts={}){
  return Object.assign({textContent:'',innerText:'',value:'',children:[],map:{},attrs:{},style:{},isConnected:true,
    setAttribute(k,v){this.attrs[k]=v},getAttribute(k){return this.attrs[k]??null},
    append(n){this.children.push(n)},replaceChildren(){this.children=[]},focus(){},
    getClientRects:()=>[{}],closest:()=>null,matches:()=>false,
    querySelectorAll(s){return this.map[s]||[]},querySelector(s){return this.querySelectorAll(s)[0]??null},
    contains(e){return Object.values(this.map).some(group=>group.includes(e))}},parts);
}
async function mount({origin=local,path='/novelties?filters=active',dev=true,selected=true,answer,prepare,transport,globals={},queue=()=>({ok:false,code:'not-owner'})}={}){
  const ui=node(),events={},messages=[],moves=[],draft=card+' | '+title+' | '+label;
  const location=new URL(origin+path);
  location.assign=url=>moves.push(url);
  const heading=node({innerText:title}),button=node({tagName:'BUTTON',type:'button',innerText:label,attrs:{'aria-pressed':'false','data-ag9-action':'rating'}});
  const surface=node({map:{button:[button]}});
  button.click=()=>{button.clicks=(button.clicks||0)+1;answer?.(button)};
  const main=node({attrs:{'data-ag9-session':'fixture-session','data-ag9-open':'true'},map:{
    '.novelty-banner__title':[heading],'agmui-rating-stars':[surface]}});
  const link=node({href:origin+card,attrs:{'data-ag9-open':'true','data-ag9-category':'Досуг'},map:{h3:[heading]}});
  const next=node({href:origin+'/novelties/22',attrs:{'data-ag9-open':'true'},map:{h3:[node({innerText:'Без решения'})]}});
  main.map['a[data-ag9-open][href]']=[link,next];main.map['a[href]']=[link];link.map['agmui-card-title,.title,h3,h2']=[heading];
  const filter=node({innerText:'Открытые',attrs:{'aria-checked':String(selected)}});
  const document=node({location,visibilityState:'visible',readyState:'complete',map:{main:[main],[filterKey]:[filter]},documentElement:node(),
    createElement:tagName=>node({tagName,attachShadow:()=>ui}),addEventListener:(k,fn)=>events[k]=fn});
  if(prepare)prepare({main,document});
  let listener;
  const context=vm.createContext({document,location,URL,window:{addEventListener:(k,fn)=>events[k]=fn},
    setTimeout,clearTimeout,AbortController,TextDecoder,...globals,getComputedStyle:()=>({visibility:'visible',opacity:'1'}),chrome:{runtime:{id:'ext',getManifest:()=>({version:'0.9.0'}),
      onMessage:{addListener:fn=>listener=fn},sendMessage:async m=>{
        messages.push(m);
        if(transport)return transport(structuredClone(m));
        if(m.type==='ag8-id')return 17;
        if(m.type==='ag8-state')return {ok:true,data:{'route8:17:draft':draft,'route8:17':{running:true,tasks:[{url:card,choice:label}]}}};
        return structuredClone(await queue(m));
      }}}});
  vm.runInContext(read('core.js'),context);await vm.runInContext(dev?read('panel.js').replace(build,build.replace('false','true')):read('panel.js'),context);
  const find=(name,attr)=>{const scan=n=>(attr?n.attrs[attr]:n.textContent)===name?n:n.children.map(scan).find(Boolean);return scan(ui)};
  const click=(name,isTrusted=true)=>{const b=find(name);assert(b,name);return b.onclick({isTrusted})};
  await flush();
  return {context,click,find,messages,moves,button,events,main,surface,document,location,listener};
}
const task={url:card,title,choice:label};
const run=(fields={})=>({runId:'local',rev:1,mode:'execute',rulesVersion:'ag9-fixture-v1',state:'running',index:0,tasks:[task],results:[],expiresAt:Date.now()+10000,...fields});
const grant=()=>({id:'local-grant',runId:'local',index:0,path:card,expiresAt:Date.now()+10000});

test('production (even in dev) previews catalog rows without filter proof and ignores legacy jobs',async()=>{
  const p=await mount({origin:site,dev:true,selected:false,prepare:({main})=>{
    const listed=node({href:site+'/novelties/22',attrs:{'data-ag9-open':'true','data-ag9-category':'Досуг'},
      map:{'agmui-card-title,.title,h3,h2':[node({innerText:'Новинка без решения'})]}});
    main.map['a[href]'].push(listed);
  }});
  assert.equal(p.context.ag8Boot.ready,true);
  p.find('ag-rules','id').value='Досуг | '+label;
  p.click('Предпросмотр');
  assert(p.find('Выбранный фильтр «Открытые» не подтверждён. Параметр адреса не является подтверждением.'));
  assert.deepEqual(p.find('Результат предпросмотра','aria-label').children.map(li=>li.children.map(n=>n.textContent)),[
    [title,' · Открытость не проверена · Черновик: '+label],['Новинка без решения',' · Открытость не проверена']
  ]);
  assert.deepEqual(p.messages.map(m=>m.key??m.type),['ag8-id','route8:17:draft']);
  const actions=p.find('Основные действия','aria-label');
  assert.deepEqual(actions.children.map(n=>n.textContent),['Предпросмотр','Авто-проход']);
  assert.equal(p.find('Авто-проход').getAttribute('disabled'),'');
  assert.equal(p.find('Авто-проход').onclick,undefined);
  assert.match(p.find('ag-mode','id').textContent,/Авто-проход недоступен/);
  assert.equal(p.find('Очередь стенда','aria-label'),undefined);
  assert.equal(p.button.clicks,undefined);assert.deepEqual(p.moves,[]);
  for(const options of [{dev:false},{origin:'http://127.0.0.1:8766'},{origin:'http://localhost:8765'}]){
    const denied=await mount(options);assert.equal(denied.context.ag8Boot,undefined);assert.deepEqual(denied.messages,[]);
  }
});

test('production preview keeps poll groups distinct from unverified individual polls',async()=>{
  const p=await mount({origin:site,dev:false,path:'/polls?filters=active',prepare:({main})=>{
    main.map['a[href]']=[['/polls/12','Опрос'],['/polls/group/7','Подборка']].map(([path,title])=>
      node({href:site+path,map:{'agmui-card-title,.title,h3,h2':[node({innerText:title})]}}));
  }});
  assert.equal(p.find('Авто-проход').getAttribute('disabled'),'');
  assert.equal(p.find('Авто-проход').onclick,undefined);
  p.find('ag-draft','id').value='';
  p.click('Предпросмотр');
  assert(p.find('Выбранный фильтр «Открытые» не подтверждён. Параметр адреса не является подтверждением.'));
  assert.deepEqual(p.find('Результат предпросмотра','aria-label').children.map(li=>li.children.map(n=>n.textContent)),[
    ['Опрос',' · Открытость не проверена'],['Подборка',' · Группа, не отдельная карточка']
  ]);
  assert.deepEqual(p.messages.map(m=>m.key??m.type),['ag8-id','route8:17:draft']);
  assert.deepEqual(p.moves,[]);
});

test('trusted start previews exact rows, then navigates; attaching only a handoff reserves and confirms once',async()=>{
  let current;
  const queue=m=>{
    switch(m.op){
      case 'start':assert.deepEqual(structuredClone(m.tasks),[task]);assert.equal(m.sessionMark,'fixture-session');current=run();break;
      case 'navigate':assert.equal(m.rev,1);current=run({rev:2,navigation:{path:card,expiresAt:Date.now()+10000}});break;
      case 'attach':assert.equal(m.rev,2);current=run({rev:3,navigation:null});break;
      case 'reserve':assert.equal(m.rev,3);current=run({rev:4,reserved:true});return {ok:true,run:current,grant:grant()};
      case 'finish':assert.equal(m.rev,4);assert.equal(m.grantId,'local-grant');assert.equal(m.status,'confirmed');current=run({rev:5,state:'complete',index:1,results:['confirmed']});break;
      case 'read':if(!current)return {ok:false,code:'not-owner'};break;
      default:assert.fail(m.op);
    }
    return {ok:true,run:current};
  };
  const catalog=await mount({queue}),auto=catalog.find('Авто-проход');
  assert.equal(auto.disabled,true);
  assert.equal(catalog.find('Очередь стенда','aria-label').hidden,true);
  catalog.click('Предпросмотр');
  assert.equal(auto.disabled,false);
  assert.equal(catalog.button.clicks,undefined);assert.deepEqual(catalog.moves,[]);
  catalog.click('Авто-проход',false);
  assert(catalog.find(' · Нет решения'));assert(catalog.find(' · Точное решение · Черновик: '+label));
  assert.deepEqual(catalog.messages.filter(m=>m.op).map(m=>m.op),['get','read']);
  await catalog.click('Авто-проход');assert.deepEqual(catalog.moves,[local+card]);
  assert.equal(auto.disabled,true);
  await catalog.click('Авто-проход');
  assert.deepEqual(queueOps(catalog),['read','start','navigate']);
  const detail=await mount({path:card,queue,answer:b=>b.setAttribute('aria-pressed','true')});
  await new Promise(resolve=>setTimeout(resolve,250));
  assert.equal(detail.button.clicks,1);assert.equal(current.state,'complete');
  assert.deepEqual(detail.messages.filter(m=>m.type==='ag9-queue').map(m=>m.op),['read','attach','reserve','finish']);
});

test('manual draft, card transfer and category rules stay in the collapsed disclosure',async()=>{
  const p=await mount({origin:site,dev:false,path:card});
  const section=p.find('ag-panel','id');
  const manual=section.children.find(n=>n.tagName==='details');
  assert.equal(manual.children[0].textContent,'Ручная подготовка плана');
  assert.equal(manual.getAttribute('open'),null);
  assert(manual.children.includes(p.find('ag-draft','id')));
  assert(manual.children.includes(p.find('В черновик с карточки')));
  assert(manual.children.some(n=>n.tagName==='details'&&n.children.includes(p.find('ag-rules','id'))));
  const draft=p.find('ag-draft','id');draft.value='';
  p.click('В черновик с карточки');
  p.find('Оценка для черновика','aria-label').selectedOptions=[{value:label}];
  p.click('Добавить');await flush();
  assert.equal(draft.value,card+' | '+title+' | '+label);
  assert.equal(p.messages.at(-1).op,'set');
  assert.deepEqual(queueOps(p),[]);assert.equal(p.button.clicks,undefined);
});

test('fixture rejects a plan changed since preview without starting a queue',async()=>{
  const p=await mount();
  p.find('ag-rules','id').value='Досуг | '+label;
  const [first,second]=p.main.map['a[data-ag9-open][href]'];
  second.setAttribute('data-ag9-category','Досуг');
  p.click('Предпросмотр');
  first.setAttribute('data-ag9-open','false'); // The other task is still valid.
  await p.click('Авто-проход');
  assert(p.find('План изменился. Проверьте предпросмотр заново.'));
  assert.equal(p.find('Авто-проход').disabled,true);
  await p.click('Авто-проход');
  assert.deepEqual(queueOps(p),['read']);
  assert.deepEqual(p.moves,[]);assert.equal(p.button.clicks,undefined);
  p.click('Предпросмотр');
  assert.equal(p.find('Авто-проход').disabled,false);
});

test('paused fixture queue can resume and stop; controls disappear when stopped',async()=>{
  let current=run({state:'paused'});
  const p=await mount({path:card,queue:m=>{
    if(m.op==='resume')current=run({rev:2,state:'running'});
    if(m.op==='reserve')return {ok:false,code:'blocked'};
    if(m.op==='pause')current=run({rev:3,state:'paused'});
    if(m.op==='stop')current=run({rev:4,state:'stopped'});
    return {ok:true,run:current};
  }});
  const controls=p.find('Очередь стенда','aria-label');
  assert.equal(controls.hidden,false);
  assert.equal(p.find('Пауза').hidden,true);
  assert.equal(p.find('Продолжить').disabled,false);
  assert.equal(p.find('Остановить').disabled,false);
  await p.click('Продолжить');
  await p.click('Остановить');
  assert.deepEqual(queueOps(p),['read','read','resume','reserve','pause','stop']);
  assert.equal(controls.hidden,true);
  assert(p.find('Остановлено · 0/1'));
});

function fixtureWorker(){
  const session={'route8:17:draft':card+' | '+title+' | '+label},attempts={},events={};
  const store=mem=>({async get(key){return {[key]:structuredClone(mem[key])}},
    async set(values){Object.assign(mem,structuredClone(values))}});
  const event=key=>({addListener:fn=>events[key]=fn});
  let tab;
  const chrome={runtime:{id:'ext',onMessage:event('message'),onInstalled:event('installed')},
    storage:{session:store(session),local:store(attempts)},tabs:{get:async()=>structuredClone(tab),
      onUpdated:event('updated'),onRemoved:event('removed'),onReplaced:event('replaced')}};
  const source=read('launch.js'),flag='const AG9_FIXTURE_EXECUTE=false,';
  assert(source.includes(flag));
  vm.runInNewContext(source.replace(flag,flag.replace('false','true')),{chrome,URL,crypto:require('node:crypto')});
  return {session,attempts,transport:(path,documentId)=>m=>new Promise(resolve=>events.message(m,
    {id:'ext',tab:{id:17},frameId:0,url:local+path,origin:local,documentId,documentLifecycle:'active'},
    r=>resolve(structuredClone(r)))),async open(path,documentId,{navigate=false}={}){
      tab={url:local+path,documentId,status:'complete',active:true};
      if(navigate){
        await events.updated(17,{status:'loading'},{...tab,status:'loading'});
        await events.updated(17,{status:'complete',url:tab.url},tab);
      }
    }};
}
const queueOps=p=>p.messages.filter(m=>m.type==='ag9-queue').map(m=>m.op);
async function startHandoff(worker,order=[]){
  const path='/novelties?filters=active';
  await worker.open(path,'catalog');
  const p=await mount({path,transport:worker.transport(path,'catalog')});
  p.location.assign=url=>{
    p.moves.push(url);
    for(const event of order){
      if(event==='visibilitychange')p.document.visibilityState='hidden';
      p.events[event]();
    }
  };
  p.click('Предпросмотр');
  await p.click('Авто-проход');await flush();
  assert.deepEqual(p.moves,[local+card]);
  assert.deepEqual(queueOps(p),['read','start','navigate']);
  assert.equal(p.button.clicks,undefined);
  assert.equal(worker.session['ag9:run'].state,'running');
  await worker.open(card,'card',{navigate:true});
  return worker.transport(card,'card');
}
for(const order of [['visibilitychange','pagehide'],['pagehide','visibilitychange']]){
  test('real worker hands off from catalog to card: '+order.join(' then '),{timeout:3000},async()=>{
    const worker=fixtureWorker(),transport=await startHandoff(worker,order);
    const {promise:finished,resolve:done}=defer();
    const p=await mount({path:card,answer:b=>b.setAttribute('aria-pressed','true'),transport:async m=>{
      const r=await transport(m);if(m.op==='finish')done(r);return r;
    }});
    assert.equal((await finished).ok,true);
    assert.equal(p.button.clicks,1);
    assert.deepEqual(queueOps(p),['read','attach','reserve','finish']);
    assert.equal(worker.session['ag9:run'].state,'complete');
    assert.equal(worker.attempts['ag9:attempt:'+card].status,'confirmed');
  });
}

function defer(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}}

for(const detached of [false,true]){
  test('real worker never clicks when a reserved card becomes '+(detached?'detached':'hidden'),{timeout:3000},async()=>{
    const worker=fixtureWorker(),transport=await startHandoff(worker);
    const reserved=defer(),release=defer();
    const p=await mount({path:card,transport:async m=>{
      const r=await transport(m);
      if(m.op==='reserve'){reserved.resolve(r);await release.promise}
      return r;
    }});
    assert.equal((await reserved.promise).ok,true);
    if(detached)p.events.pagehide(); // Keep visibility visible to isolate the detachment guard.
    else p.document.visibilityState='hidden';
    const pause=detached?null:p.events.visibilitychange();
    release.resolve();
    await pause;await flush();
    assert.equal(p.button.clicks,undefined);
    assert(!queueOps(p).includes('finish'));
    if(!detached){
      assert(queueOps(p).includes('pause'));
      assert.equal(worker.attempts['ag9:attempt:'+card].status,'unknown');
    }
  });
}

test('real worker never reserves an unmarked fixture rating', {timeout:3000},async()=>{
  const worker=fixtureWorker(),transport=await startHandoff(worker),advanced=defer();
  const p=await mount({path:card,prepare:({main})=>{
    delete main.querySelector('agmui-rating-stars').querySelector('button').attrs['data-ag9-action'];
  },transport:async m=>{
    const r=await transport(m);if(m.op==='advance')advanced.resolve(r);return r;
  }});
  assert.deepEqual((await advanced.promise).run.results,['blocked']);
  assert.deepEqual(queueOps(p),['read','attach','advance']);
  assert.equal(p.button.clicks,undefined);
});

test('pause invalidates an in-flight reserve before any synthetic click',async()=>{
  let release, reserved;
  const started=new Promise(resolve=>reserved=resolve);
  let current=run({rev:2,navigation:{path:card,expiresAt:Date.now()+10000}});
  const queue=async m=>{
    if(m.op==='attach')current=run({rev:3,navigation:null});
    if(m.op==='reserve'){reserved();await new Promise(resolve=>release=resolve);return {ok:true,run:run({rev:4,reserved:true}),grant:grant()}}
    if(m.op==='pause')current=run({rev:5,state:'paused'});
    return {ok:true,run:current};
  };
  const p=await mount({path:card,queue});await started;
  const pause=p.click('Пауза');release();await pause;
  assert.equal(p.button.clicks,undefined);
  assert.deepEqual(p.messages.filter(m=>m.type==='ag9-queue').map(m=>m.op),['read','attach','reserve','pause']);
});

test('synthetic poll checks all prepared prompts before reserve and applies exact radio and checkbox options',async()=>{
  const t={url:'/polls/12',title:'Опрос стенда',answers:[{question:'Время?',choices:['Утро']},{question:'Дни?',choices:['Суббота','Воскресенье']}]};
  const metadata=[{question:'Время?',type:'radio',options:['Утро','Вечер']},{question:'Дни?',type:'checkbox',options:['Суббота','Воскресенье','Пятница']}];
  async function scenario(mismatch){
    const clicks=[];
    let current=run({tasks:[t],rev:2,navigation:{path:t.url,expiresAt:Date.now()+10000}}),notify;
    const done=new Promise(resolve=>notify=resolve);
    function prepare({main,document}){
      const process=node(), region=node({map:{'ag-poll-process':[process]}});
      main.map={'.poll-banner__title':[node({innerText:t.title})],'ag-poll-process':[process],'ag-poll-item-page .poll-page__content':[region]};
      document.map['script#ag9-fixture-questions[type="application/json"]']=[node({textContent:JSON.stringify(mismatch?[metadata[0],{...metadata[1],question:'Другой вопрос?'}]:metadata)})];
      function render(i){
        const q=metadata[i],heading=node({innerText:q.question}),submit=node({tagName:'BUTTON',type:'button',innerText:i?'Проголосовать':'Далее',disabled:true,attrs:{'data-ag9-action':'submit'}});
        const options=q.options.map(label=>{
          const inp=node({tagName:'INPUT',type:q.type,checked:false,attrs:{'data-ag9-action':'option'}});
          inp.click=()=>{clicks.push(label);inp.checked=true;submit.disabled=false};
          return node({map:{input:[inp],'.text':[node({innerText:label})]}});
        });
        submit.click=()=>{
          clicks.push(submit.innerText);
          if(i===0)render(1);
          else{
            main.map['ag-poll-process']=[];
            region.map['p,span,div,h2,h3,[role=status],[role=alert]']=[node({innerText:'Ваш голос учтён'})];
          }
        };
        const active=node({innerText:'Вопрос '+(i+1),matches:s=>s==='.question-button_active'});
        const wrapper=node({map:{'.question-button_active':[active]}});
        const host=map=>node({map,closest:s=>s==='.question-block'?wrapper:null});
        const expanded=host({'h3.text-question':[heading],'ag-poll-variant':options}),collapsed=host({});
        process.innerText='Вы ответили на '+i+' вопросов из 2';
        process.map={'ag-poll-question h3.text-question':[heading],'ag-poll-question':i?[collapsed,expanded]:[expanded,collapsed],button:[active,submit]};
        region.contains=e=>e===process||e===submit||options.some(o=>o.querySelector('input')===e);
      }
      render(0);
    }
    const queue=m=>{
      if(m.op==='attach')current=run({tasks:[t],rev:3,navigation:null});
      if(m.op==='reserve'){
        current=run({tasks:[t],rev:4,reserved:true});
        return {ok:true,run:current,grant:{...grant(),path:t.url}};
      }
      if(m.op==='advance'||m.op==='finish'){
        current=run({tasks:[t],rev:5,state:'complete',index:1,results:[m.status]});notify();
      }
      return {ok:true,run:current};
    };
    const p=await mount({path:t.url,queue,prepare});
    await done;await flush();
    assert.deepEqual(clicks,mismatch?[]:['Утро','Далее','Суббота','Воскресенье','Проголосовать']);
    assert.deepEqual(current.results,[mismatch?'blocked':'confirmed']);
    assert.equal(p.messages.some(m=>m.op==='reserve'),!mismatch);
  }
  await scenario(false);
  await scenario(true);
});

const pollsRoot='/polls?filters=active',more=pollsRoot+'&page=2',group='/polls/group/7',groupMore=group+'?filters=active&page=2';
const pollCards=Object.fromEntries([
  [11,'Направление',[['Куда?','radio','Север','Юг']]],
  [12,'Два шага',[['Когда?','radio','Утро','Вечер'],['Дни?','checkbox','Суббота','Воскресенье']]],
  [13,'Закрытый',[['Куда?','radio','Север','Юг']],false],
  [14,'Пройденный',[['Куда?','radio','Север','Юг']],true,true],
  [15,'Из группы',[['Что?','radio','Первый','Второй']]],
  [16,'Нужен текст',[['Почему?','text','А']]],
  [17,'Несколько обязательны',[['Дни?','checkbox','Суббота','Воскресенье']]],
  [18,'Неизвестный тип',[['Сколько?','number','1']]],
].map(([id,title,questions,open=true,done=false])=>['/polls/'+id,{title,open,done,questions:questions.map(([question,type,...options])=>({question,type,options}))}]));
pollCards['/polls/17'].questions[0].min=2;

function pollNetwork(){
  const requests=[],responses=new Map(),settings={random:0,randomCalls:0,intercept:null};
  const session={'data-ag9-session':'fixture-session'};
  const heading=textContent=>node({textContent});
  function catalog(url,links,next){
    const anchors=links.map(href=>{
      const card=pollCards[href],meta=card?{'data-ag9-open':String(card.open),'data-ag9-done':String(card.done)}:{};
      return node({attrs:{href,...meta},map:{h3:[heading(card?.title??'Группа опросов')]}});
    });
    const more=next?[node({attrs:{href:next,'data-ag9-more':''}})]:[];
    const attrs={...session,'data-ag9-listing':url.startsWith('/polls/group/')?'group':'polls','data-ag9-last':String(!next)};
    const main=node({attrs,innerHTML:JSON.stringify({links,next}),map:{a:[...anchors,...more]}});
    responses.set(url,node({map:{main:[main],'[data-ag9-more]':more}}));
  }
  catalog(pollsRoot,['/polls/11','/polls/13',group],more);
  catalog(more,['/polls/12','/polls/14']);
  catalog(group,['/polls/15'],groupMore);
  catalog(groupMore,['/polls/15','/polls/11','/polls/16','/polls/17','/polls/18']);
  const update=(url,updates={})=>{
    const {title,open,done,questions}={...pollCards[url],...updates};
    const h=heading(title),script=heading(JSON.stringify(questions));
    const main=node({attrs:{...session,'data-ag9-open':String(open),'data-ag9-done':String(done)},
      map:{'h1.poll-banner__title':[h],'script#ag9-fixture-questions[type="application/json"]':[script]}});
    responses.set(url,node({map:{main:[main],'h1.poll-banner__title':[h],'script[id="ag9-fixture-questions"]':[script]}}));
  };
  Object.keys(pollCards).forEach(url=>update(url));
  const globals={Math:Object.assign(Object.create(Math),{random:()=>{settings.randomCalls++;return settings.random}}),
    fetch:async(url,options)=>{
      requests.push({url,options});
      assert.equal(options.method,'GET');assert.equal(options.credentials,'omit');assert.equal(options.redirect,'error');
      assert(url.startsWith(local+'/polls'));assert(responses.has(url.slice(local.length)),url);
      const overrides=await settings.intercept?.(url,options);
      return {url,status:200,redirected:false,headers:new Headers({'content-type':'text/html'}),
        body:new Response(url.slice(local.length)).body,...overrides};
    }};
  function prepare({main,document}){
    const listing=responses.get(pollsRoot).querySelector('main');
    Object.assign(main.attrs,listing.attrs);
    main.innerHTML=listing.innerHTML;
    main.map['[role="checkbox"],[role="radio"],button']=[node({innerText:'Открытые',attrs:{'aria-checked':'true'}})];
    const create=document.createElement;
    document.createElement=tag=>tag!=='template'?create(tag):{set innerHTML(body){
      assert(responses.has(body),body);this.content=responses.get(body);
    }};
  }
  return {requests,responses,settings,globals,prepare,update,catalog};
}

const expectedPollTasks=[['/polls/11',['Север']],['/polls/12',['Утро','Суббота']],['/polls/15',['Первый']]]
  .map(([url,choices])=>({url,title:pollCards[url].title,answers:choices.map((choice,i)=>({question:pollCards[url].questions[i].question,choices:[choice]})),
    questions:pollCards[url].questions}));
test('W2 fixture preview is read-only and starts the exact displayed poll answers through the worker',async()=>{
  const worker=fixtureWorker(),network=pollNetwork();
  await worker.open(pollsRoot,'poll-catalog');
  const p=await mount({path:pollsRoot,...network,transport:worker.transport(pollsRoot,'poll-catalog')});
  const begin=p.find('Авто-проход');
  assert.equal(begin.disabled,true);
  await p.click('Предпросмотр');
  assert.equal(begin.disabled,false);
  const list=p.find('Результат предпросмотра','aria-label');
  for(const t of expectedPollTasks)assert(p.find(' · '+t.answers.map(a=>a.question+' → '+a.choices[0]).join('; ')));
  assert.deepEqual(list.children.map(row=>row.children[0].attrs.href.slice(local.length)),
    ['/polls/11','/polls/13',group,'/polls/12','/polls/14','/polls/15','/polls/16','/polls/17','/polls/18']);
  assert(p.find(' · Закрыт'));assert(p.find(' · Уже пройден'));assert(p.find(' · Группа, не отдельная карточка'));
  assert.equal(list.children.filter(row=>row.children[1].textContent.includes('нет доказанного')).length,3);
  assert.deepEqual(queueOps(p),['read']);assert.equal(worker.session['ag9:run'],undefined);
  assert.deepEqual(worker.attempts,{});assert.deepEqual(p.moves,[]);assert.equal(p.button.clicks,undefined);
  const observed=network.requests.map(req=>req.url.slice(local.length));
  assert.deepEqual(observed,[pollsRoot,more,group,groupMore,...[11,13,12,14,15,16,17,18].map(id=>'/polls/'+id)]);
  network.settings.random=0.99;
  await p.click('Авто-проход');
  assert.deepEqual(network.requests.slice(observed.length).map(req=>req.url.slice(local.length)),observed);
  assert.equal(network.settings.randomCalls,4);
  assert.equal(worker.session['ag9:run'].planKind,'synthetic-random');
  assert.deepEqual(worker.session['ag9:run'].tasks,expectedPollTasks);
  assert.deepEqual(queueOps(p),['read','start','navigate']);
  assert.deepEqual(p.moves,[local+'/polls/11']);
  assert.equal(begin.disabled,true);
  await p.click('Авто-проход');assert.deepEqual(queueOps(p),['read','start','navigate']);
});

for(const change of [{options:['Суббота','Пятница']},{type:'radio'}]){
  test('W3 blocks a later question change after start: '+Object.keys(change)[0],{timeout:3000},async()=>{
    const worker=fixtureWorker(),network=pollNetwork(),path='/polls/12';
    network.catalog(pollsRoot,[path]);
    await worker.open(pollsRoot,'catalog');
    const listing=await mount({path:pollsRoot,...network,transport:worker.transport(pollsRoot,'catalog')});
    await listing.click('Предпросмотр');
    await listing.click('Авто-проход');
    assert.deepEqual(listing.moves,[local+path]);
    const {title,questions}=pollCards[path],first=questions[0];
    const changed=[first,{...questions[1],...change}]; // Same questions and selected answers; only later metadata differs.
    let clicks=0;
    const advanced=defer(),transport=worker.transport(path,'changed-poll');
    await worker.open(path,'changed-poll',{navigate:true});
    const detail=await mount({path,prepare:({main,document})=>{
      const script=node({textContent:JSON.stringify(changed)}),heading=node({innerText:first.question});
      const options=first.options.map(label=>node({map:{'.text':[node({innerText:label})],input:[node({tagName:'INPUT',type:first.type,
        attrs:{'data-ag9-action':'option'},click:()=>clicks++})]}}));
      const question=node({map:{'h3.text-question':[heading],'ag-poll-variant':options}});
      const process=node({innerText:'Вы ответили на 0 вопросов из 2',map:{'ag-poll-question':[question],
        'ag-poll-question h3.text-question':[heading]}});
      process.contains=e=>options.some(o=>o.querySelector('input')===e);
      main.map={'.poll-banner__title':[node({innerText:title})],'ag-poll-process':[process],
        'script#ag9-fixture-questions[type="application/json"]':[script]};
      document.map['script[id="ag9-fixture-questions"]']=[script];
      document.map['script#ag9-fixture-questions[type="application/json"]']=[script];
    },transport:async m=>{
      const r=await transport(m);
      if(m.op==='advance'||m.op==='reserve')advanced.resolve(r);
      return r;
    }});
    assert.deepEqual((await advanced.promise).run.results,['blocked']);
    assert.deepEqual(queueOps(detail),['read','attach','advance']);
    assert.equal(clicks,0);
    assert.deepEqual(worker.attempts,{});
  });
}

for(const problem of ['формы','каталог','редирект','другой URL','обрыв','устаревший результат']){
  test('W2 не запускается после изменения или обрыва: '+problem,async()=>{
    const network=pollNetwork(),p=await mount({path:pollsRoot,...network});
    await p.click('Предпросмотр');
    assert.equal(p.find('Авто-проход').disabled,false);
    const wait=defer(),release=defer();
    if(problem==='формы')network.update('/polls/12',{questions:[...pollCards['/polls/12'].questions,
      {question:'Новый вопрос?',type:'radio',options:['Да']}]});
    else if(problem==='каталог')network.catalog(groupMore,['/polls/11','/polls/16','/polls/17','/polls/18']); // same unique tasks, different membership
    else network.settings.intercept=async(url,{signal})=>{
      if(url!==local+more)return;
      if(problem==='редирект')return {redirected:true};
      if(problem==='другой URL')return {url:local+group};
      if(problem==='обрыв')throw Error('network');
      wait.resolve(signal);await release.promise;
    };
    const work=p.click('Авто-проход');
    if(problem==='устаревший результат'){
      const signal=await wait.promise;p.events.popstate();assert.equal(signal.aborted,true);release.resolve();
    }
    await work;await flush();
    assert.equal(p.find('Авто-проход').disabled,true);
    await p.click('Авто-проход');
    assert(!queueOps(p).includes('start'));assert.deepEqual(p.moves,[]);
  });
}

test('W2 ignores a superseded preview even if its response arrives last',async()=>{
  const network=pollNetwork(),p=await mount({path:pollsRoot,...network});
  const wait=defer(),release=defer();
  network.settings.intercept=async(_,{signal})=>{wait.resolve(signal);await release.promise};
  const old=p.click('Предпросмотр'),signal=await wait.promise;
  network.settings.intercept=()=>{throw Error('network')};
  await p.click('Предпросмотр');
  assert.equal(signal.aborted,true);
  release.resolve();await old;
  assert.equal(p.find('Авто-проход').disabled,true);
  assert.equal(network.settings.randomCalls,0);
  assert(p.find('Каталог или формы не подтверждены. Выполните предпросмотр заново.'));
  await p.click('Авто-проход');
  assert.deepEqual(queueOps(p),['read']);
});

test('W2 does not fetch with synthetic markup outside the exact fixture build and origin',async()=>{
  const network=pollNetwork();
  for(const options of [{origin:site},{dev:false},{origin:'http://localhost:8765'},{origin:'http://127.0.0.1:8766'},
    {path:'/polls?filters=active&page=2'},{path:'/polls?filters=active#test'}]){
    const p=await mount({path:pollsRoot,...network,...options});
    if(p.context.ag8Boot){
      await p.click('Предпросмотр');
      const auto=p.find('Авто-проход');
      assert(auto.disabled||auto.getAttribute('disabled')==='');
      if(auto.onclick)await p.click('Авто-проход');
    }
    assert(!queueOps(p).includes('start'));
    assert.deepEqual(p.moves,[]);
  }
  assert.deepEqual(network.requests,[]);
});
