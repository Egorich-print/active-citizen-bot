(async()=>{
  // Register the message listener synchronously. "Ready" only after the panel is usable.
  if(globalThis.ag8Boot)return globalThis.ag8Boot.start();
  let C=globalThis.AGroute;
  const boot={pending:null,ready:false,host:null,code:"START",reply:null};
  globalThis.ag8Boot=boot;
  const valid=()=>!!chrome.runtime?.id;
  function limit(promise){
    let timer;
    return Promise.race([promise,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("WORKER_TIMEOUT")),3200))]).finally(()=>clearTimeout(timer));
  }
  async function send(msg){
    try{return await limit(chrome.runtime.sendMessage(msg))}
    catch(e){throw Error(e?.message==="WORKER_TIMEOUT"?"WORKER_TIMEOUT":"WORKER_CONNECTION")}
  }
  const install=async()=>{
    boot.code="CORE";
    C=globalThis.AGroute;
    if(!C?.inspect)throw Error("CORE");
    boot.code="WORKER";
  async function access(op,key,value){
    const r=await send({type:"ag8-state",op,key,value});
    if(!r?.ok)throw Error("STORAGE");
    return r.data;
  }
  const store={get:k=>access("get",k),set:o=>access("set",Object.keys(o)[0],Object.values(o)[0]),remove:k=>access("remove",k)};
  const id=await send({type:"ag8-id"});
  if(!Number.isInteger(id))throw Error("NO_TAB_ID");
  boot.code="STORAGE";
  const key="route8:"+id, origin="https://ag.mos.ru";
  const saved=(await store.get(key))[key];
  boot.code="UI";
  const host=document.createElement("div");
  boot.host=host;
  host.setAttribute("data-ag-panel","0.8.0");
  host.style.cssText="display:block!important;position:fixed!important;z-index:2147483640!important;bottom:14px!important;left:14px!important;visibility:visible!important;opacity:1!important;pointer-events:auto!important;max-width:calc(100vw - 28px)!important";
  const shadow=host.attachShadow({mode:"closed"});
  function empty(node){
    if(typeof node.replaceChildren==="function")node.replaceChildren();
    else node.textContent="";
  }
  function mount(root,children){
    for(const spec of children){
      if(typeof spec==="string"){root.append(spec);continue}
      const [tag,attrs,parts]=spec,child=document.createElement(tag);
      for(const [key,value] of Object.entries(attrs))child.setAttribute(key,value);
      mount(child,parts);root.append(child);
    }
  }
  mount(shadow,[
 [
  "style",
  {},
  [
   "\n  :host{all:initial;display:block;position:fixed;bottom:14px;left:14px;z-index:2147483600;font:14px/1.4 system-ui,sans-serif;color:#132939;max-width:calc(100vw - 28px)}\n  *{box-sizing:border-box}button,a{font:inherit;cursor:pointer;border-radius:9px;border:1px solid #c7d7df;color:#143e51;background:white;padding:7px 11px;text-decoration:none}\n  button:hover,a:hover{background:#e6f3f6}button:focus-visible,a:focus-visible{outline:3px solid #eda800}\n  .green{color:white;background:#08675c;border-color:#08675c;font-weight:600}.green:hover{background:#064c43}\n  section{width:344px;max-width:100%;background:#fff;border-radius:18px;padding:16px;box-shadow:0 8px 34px #0a263430;border:1px solid #ccdae0;max-height:75vh;overflow:auto}\n  header,nav{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap}header{font-weight:700;font-size:16px}\n  nav{justify-content:flex-start;margin-top:10px}#hide{line-height:1;font-size:18px;padding:5px 10px}p{margin:9px 0;overflow-wrap:anywhere}\n  #counter,#hint,small{font-size:12px;color:#526974}#status{background:#edf6f6;padding:10px;border-radius:9px}#name{font-weight:650}\n  #log p{border-top:1px solid #d5e2e5;padding-top:7px;font-size:13px}details{margin-top:12px}summary{cursor:pointer}#mini{box-shadow:0 3px 15px #10324130}[hidden]{display:none!important}\n  #editor{background:white;border:1px solid #bdcdd5;box-shadow:0 10px 60px #0c202c40;border-radius:18px;width:min(635px,calc(100vw - 30px));padding:17px}\n  #picks{max-height:55vh;overflow:auto;padding:0 5px 0 0}\n  #editor .row{padding:12px 0;border-top:1px solid #dce7ea}\n  .row a{display:inline;padding:0;border:none;font-weight:600;line-height:1.5}\n  .row button{font-size:13px;padding:6px 10px}\n  .row button[aria-pressed=true]{background:#08675c;color:white;border-color:#08675c}\n  #send:disabled{cursor:default;opacity:.55}#send{margin-top:12px}\n  #planner{padding:18px;border:1px solid #c8d8dd;background:white;border-radius:16px;box-shadow:0 12px 55px #102e4340;width:min(670px,calc(100vw - 30px));max-height:88vh;overflow:auto}\n  #answers [aria-pressed=true]{color:white;background:#08675c}\n  #draft{width:100%;font:13px/1.5 monospace;padding:10px;resize:vertical;min-height:110px;border:1px solid #91a6b0;border-radius:9px;color:#112630;background:#f8fbfc}\n  #preview p{white-space:pre-line;background:#eef5f7;border-radius:8px;padding:8px}\n  #issue{font-weight:600}#context{color:#165b56}\n  "
  ]
 ],
 [
  "div",
  {
   "hidden": "",
   "id": "planner"
  },
  [
   [
    "header",
    {},
    [
     "Мои решения ",
     [
      "button",
      {
       "id": "closePlan"
      },
      [
       "Закрыть"
      ]
     ]
    ]
   ],
   [
    "p",
    {
     "id": "context"
    },
    []
   ],
   [
    "nav",
    {
     "id": "answers"
    },
    []
   ],
   [
    "p",
    {},
    [
     "Одна строка на вопрос или оценку. Разделитель — вертикальная черта или табуляция из Excel."
    ]
   ],
   [
    "textarea",
    {
     "id": "draft",
     "rows": "6",
     "spellcheck": "false",
     "aria-label": "Сохранённые решения",
     "placeholder": "/novelties/123 | Заголовок | Хорошо\n/polls/456 | Заголовок | Вопрос | Ответ"
    },
    []
   ],
   [
    "nav",
    {},
    [
     [
      "button",
      {
       "id": "review",
       "class": "green"
      },
      [
       "Проверить список"
      ]
     ],
     [
      "button",
      {
       "id": "wipe"
      },
      [
       "Очистить черновик"
      ]
     ]
    ]
   ],
   [
    "div",
    {
     "id": "preview"
    },
    []
   ],
   [
    "p",
    {
     "id": "issue",
     "role": "status"
    },
    []
   ],
   [
    "button",
    {
     "class": "green",
     "hidden": "",
     "id": "go"
    },
    [
     "Отправить решения"
    ]
   ]
  ]
 ],
 [
  "div",
  {
   "hidden": "",
   "id": "editor"
  },
  [
   [
    "header",
    {},
    [
     [
      "strong",
      {
       "id": "heading"
      },
      []
     ],
     [
      "button",
      {
       "id": "cancel"
      },
      [
       "Закрыть"
      ]
     ]
    ]
   ],
   [
    "p",
    {},
    [
     "Выберите оценку у нужных публикаций. Повторное нажатие снимает выбор. Название открывает материал в отдельной вкладке."
    ]
   ],
   [
    "div",
    {
     "id": "picks"
    },
    []
   ],
   [
    "button",
    {
     "id": "send",
     "class": "green",
     "disabled": ""
    },
    [
     "Отправить выбранные"
    ]
   ]
  ]
 ],
 [
  "button",
  {
   "id": "mini",
   "class": "green"
  },
  [
   "АГ · Маршрут"
  ]
 ],
 [
  "section",
  {
   "hidden": ""
  },
  [
   [
    "header",
    {},
    [
     "АГ · Маршрут ",
     [
      "small",
      {},
      [
       "0.8"
      ]
     ],
     [
      "button",
      {
       "id": "hide",
       "aria-label": "Свернуть"
      },
      [
       "−"
      ]
     ]
    ]
   ],
   [
    "p",
    {
     "id": "counter"
    },
    []
   ],
   [
    "p",
    {
     "id": "name"
    },
    []
   ],
   [
    "p",
    {
     "id": "status",
     "role": "status"
    },
    []
   ],
   [
    "nav",
    {
     "id": "controls"
    },
    []
   ],
   [
    "p",
    {
     "id": "hint"
    },
    [
     "Выбирайте ответ на сайте. Маршрут перейдёт дальше после сообщения об успехе."
    ]
   ],
   [
    "details",
    {},
    [
     [
      "summary",
      {},
      [
       "Журнал и диагностика"
      ]
     ],
     [
      "p",
      {
       "id": "diag"
      },
      []
     ],
     [
      "button",
      {
       "id": "copy"
      },
      [
       "Копировать сводку"
      ]
     ],
     [
      "div",
      {
       "id": "log"
      },
      []
     ]
    ]
   ]
  ]
 ]
]);
  document.documentElement.append(host);
  const el=s=>shadow.querySelector(s),txt=(s,v)=>{if(el(s).textContent!==v)el(s).textContent=v};
  const expand=()=>{el("#planner").hidden=true;el("#editor").hidden=true;el("section").hidden=false;el("#mini").hidden=true;render()};
  el("#hide").onclick=()=>{el("section").hidden=true;el("#mini").hidden=false};
  el("#mini").onclick=expand;
  let job=saved&&Date.now()-saved.savedAt<86400000?saved:null;
  let attempt=null,paused=false,busy=false,leaving=false,start=Date.now(),moreAt=0,focused=null;
  let msg="",diag="",lastButtons="",lastLog="",runningAction=false;
  const path=()=>location.pathname.replace(/\/$/,"")||"/",current=()=>job?.tasks[0];
  const matches=task=>{const u=new URL(task.url,origin);return path()===u.pathname&&(!u.search||new URLSearchParams(location.search).get("filters")==="active")};
  // User chooses the exact rating alongside each publication title.
  const sourceHere=()=>[C.roots[0],C.roots[2]].find(url=>matches({url}));
  function pickList(source){
    if(C.blocked(document)){say("Сначала пройдите проверку сайта.");return}
    if(!matches({url:source})){
      openCatalog(source).catch(fail);return;
    }
    const read=()=>C.cards(document.querySelector("main"),path()).filter(c=>!c.done&&C.ratingLabels(c.url).length);
    const items=read();
    if(!items.length){say("Карточек пока нет. Дождитесь списка и снова откройте оценки.");return}
    const box=el("#editor"),list=el("#picks"),approve=el("#send"),choices=new Map();
    box.hidden=false;el("section").hidden=true;el("#mini").hidden=true;
    el("#cancel").onclick=()=>{box.hidden=true;empty(list);approve.onclick=null;expand()};
    txt("#heading",source===C.roots[0]?"Городские новинки":"Новости проекта");
    const update=()=>{approve.disabled=!choices.size;approve.textContent="Отправить выбранные ("+choices.size+")"};
    empty(list);
    for(const card of items){
      const row=document.createElement("div"),a=document.createElement("a"),options=document.createElement("nav");
      row.className="row";a.href=origin+card.url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=card.title;
      row.append(a);row.append(options);list.append(row);
      for(const label of C.ratingLabels(card.url)){
        const b=document.createElement("button");b.textContent=label;b.setAttribute("aria-pressed","false");
        b.onclick=e=>{
          if(!e.isTrusted||runningAction)return;
          if(choices.get(card.url)?.label===label)choices.delete(card.url);
          else choices.set(card.url,{title:card.title,label});
          for(const other of options.children)other.setAttribute("aria-pressed",String(other.textContent===choices.get(card.url)?.label));
          update();
        };
        options.append(b);
      }
    }
    update();
    approve.onclick=async e=>{
      if(!e.isTrusted||!choices.size||runningAction||busy||leaving)return;
      runningAction=true;approve.disabled=true;
      try{
        if(!matches({url:source})||C.blocked(document))throw Error("Проверьте страницу каталога.");
        const next=C.planRatings(source,read(),choices,Date.now());
        job=next;box.hidden=true;empty(list);approve.onclick=null;expand();await move();
      }catch(error){box.hidden=true;fail(error)}finally{runningAction=false}
    };
  }
  async function openCatalog(source){
    await store.set({[key+":open"]:{source,at:Date.now()}});
    location.assign(origin+source);
  }
  async function openRequested(){
    const k=key+":open",pending=(await store.get(k))[k];
    if(!pending)return false;
    await store.remove(k);
    if(job?.tasks.length||pending.source!==sourceHere()||Date.now()-pending.at>90000)return false;
    expand();say("Загружаю список публикаций…");
    const started=Date.now();
    const wait=setInterval(()=>{
      if(current()||C.blocked(document)||pending.source!==sourceHere()||Date.now()-started>45000){
        clearInterval(wait);if(!current())say("Проверьте каталог. Откройте список оценок после загрузки.");return;
      }
      if(C.cards(document.querySelector("main"),path()).length){
        clearInterval(wait);msg="";pickList(pending.source);
      }
    },550);
    return true;
  }
  async function sendChoice(t,data){
    if(t.reserved){
      if(data.selectedRating||data.state)return advance("existing","После прерывания на сайте виден результат. Начисление не проверено");
      if(Date.now()-start<1800)return;
      return advance("unknown","Предыдущая попытка прервалась. Повтор отключён");
    }
    if(Date.now()>job.expires)return advance("skip","Истёк срок запуска");
    if(Date.now()-start<1200)return;
    if(data.state||data.selectedRating)return advance("existing","На странице уже есть результат");
    const probe=C.targetFor(document,path(),t);
    if(probe.stop)return advance("skip",probe.stop);
    if(!probe.button){
      if(Date.now()-start>45000)return advance("closed","Нужная кнопка недоступна");
      say("Жду кнопку «"+t.choice+"» на этой странице.");return;
    }
    // Persist the reservation before one click, so reload cannot replay the choice.
    t.reserved=true;
    await save();
    if(attempt)return;
    if(C.blocked(document))return halt("Проверка сайта. Проверьте карточку вручную перед продолжением.");
    const checked=C.targetFor(document,path(),t),now=C.inspect(document,path());
    if(checked.button!==probe.button||now.selectedRating||now.state||Date.now()>job.expires)return advance("skip","Карточка изменилась до отправки");
    attempt={at:Date.now(),alerts:now.alerts,local:now.local,question:""};
    say("Отправляю «"+t.choice+"». Жду подтверждения сайта.");
    checked.button.click();
  }
  // The text box is in the extension's shadow tree. Choosing a draft never touches the form.
  async function openPlan(){
    if(current()||leaving)return;
    const k=key+":draft",draft=el("#draft"),editor=el("#planner"),options=el("#answers");
    const saved=(await store.get(k))[k]||"";
    draft.value=saved;editor.hidden=false;el("section").hidden=true;el("#mini").hidden=true;
    const preview=el("#preview"),run=el("#go"),review=el("#review");
    let reviewed="",pending=Promise.resolve();
    function changed(){
      reviewed="";run.hidden=true;empty(preview);txt("#issue","");
      const value=draft.value;
      pending=pending.then(()=>store.set({[k]:value})).catch(()=>txt("#issue","Не удалось сохранить черновик."));
    }
    draft.oninput=changed;
    el("#closePlan").onclick=async()=>{if(runningAction)return;await pending;editor.hidden=true;expand()};
    el("#wipe").onclick=()=>{draft.value="";changed()};
    function addRow(fields){
      if(fields.some(f=>!f||/[|\t\r\n]/.test(f))){txt("#issue","Проверьте название и поля.");return}
      const existing=draft.value.split(/\r?\n/).filter(Boolean);
      const n=fields.length-1;
      const match=existing.findIndex(l=>l.split(/\t|\|/).slice(0,n).map(C.clean).join("|")===fields.slice(0,n).join("|"));
      const value=fields.join(" | ");
      if(match>=0)existing[match]=value;else existing.push(value);
      draft.value=existing.join("\n");changed();txt("#issue","Добавлено в черновик этой вкладки.");
    }
    empty(options);
    const url=path();
    const button=(label,action)=>{
      const b=document.createElement("button");b.textContent=label;
      b.onclick=e=>{if(e.isTrusted&&!runningAction)action()};options.append(b);return b;
    };
    if(/^\/polls\/\d+$/.test(url)){
      const view=C.pollView(document);
      if(view.question){
        txt("#context",view.question);
        const picked=new Set();
        for(const o of view.options){
          const b=button(o.label,()=>{
            if(o.input.type==="radio")picked.clear();
            if(picked.has(o.label))picked.delete(o.label);else picked.add(o.label);
            for(const other of options.children)other.setAttribute("aria-pressed",String(picked.has(other.textContent)));
            if(picked.size)addRow([url,view.title,view.question,[...picked].join(" +++ ")]);
            else {draft.value=draft.value.split("\n").filter(l=>!l.startsWith([url,view.title,view.question,""].join(" | "))).join("\n");changed()}
          });b.setAttribute("aria-pressed","false");
        }
      }else txt("#context","Откройте вопрос или вставьте готовые строки ниже.");
    }else{
      const selector=url.startsWith("/news/")?".news-page__title":".novelty-banner__title";
      const title=C.clean(C.nodes(document.querySelector("main"),selector)[0]?.innerText);
      const choices=C.ratingLabels(url);
      txt("#context",title&&choices.length?title:"Вставьте решения или добавьте их прямо из открытой карточки.");
      if(title)for(const choice of choices)button(choice,()=>addRow([url,title,choice]));
    }
    changed();
    review.onclick=()=>{
      try{
        const tasks=C.parseDraft(draft.value);empty(preview);
        for(const t of tasks){
          const p=document.createElement("p");
          p.textContent=t.title+" · "+t.url+"\n"+(t.choice||t.answers.map((a,i)=>(i+1)+". "+a.question+" → "+a.choices.join(", ")).join("\n"));preview.append(p);
        }
        reviewed=draft.value;run.hidden=false;run.textContent="Отправить решения ("+tasks.length+")";
        txt("#issue","Проверьте список. Запуск отправит ответы и оценки на АГ.");
      }catch(e){run.hidden=true;txt("#issue",e.message)}
    };
    run.onclick=async e=>{
      if(!e.isTrusted||busy||runningAction||current()||leaving||!reviewed||draft.value!==reviewed)return;
      if(C.blocked(document)){txt("#issue","Сначала завершите проверку на сайте.");return}
      const tasks=C.parseDraft(reviewed);
      runningAction=true;run.disabled=true;draft.disabled=true;
      try{
        await pending;
        job={tasks,entries:[],running:false,prepared:true,expires:Date.now()+3600000,seen:tasks.map(t=>t.url)};
        await save();await store.remove(k);job.running=true;
        editor.hidden=true;expand();await move();
      }catch(err){fail(err)}finally{runningAction=false;run.disabled=false;draft.disabled=false}
    };
  }
  let step=null;
  async function applyPlan(t,data){
    if(t.reserved&&!step){
      if(data.state&&!data.incomplete)return advance("existing","После обновления сайт показывает результат");
      if(Date.now()-start<1800)return;
      return advance("unknown","Шаг был прерван. Повтор отключён");
    }
    if(Date.now()>job.expires)return advance("skip","Истёк срок запуска");
    if(!step)step={i:0,clicked:[],submitted:false,since:Date.now()};
    if(Date.now()-start<1200)return;
    const action=C.decidePoll(document,path(),t,step);
    if(action.pause)return halt(action.pause);
    if(action.stop)return advance(t.reserved?"unknown":"skip",action.stop);
    if(action.next){
      step={i:step.i+1,clicked:[],submitted:false,since:Date.now()};
      attempt=null;say("Открыт следующий вопрос.");return;
    }
    if(action.known){step.clicked.push(action.known);return}
    if(!action.target){
      if(Date.now()-step.since>(t.reserved?18000:45000))return advance(t.reserved?"unknown":"closed","Нет доступного действия или подтверждения");
      say("Вопрос "+(step.i+1)+" из "+t.answers.length+" · жду ответа сайта.");return;
    }
    if(!t.reserved){t.reserved=true;await save()}
    if(!job.running||!matches(t)||C.blocked(document))return halt("Проверьте текущую страницу.");
    const checked=C.decidePoll(document,path(),t,step);
    if(checked.pause)return halt(checked.pause);
    if(checked.target!==action.target||action.label!==checked.label||action.submit!==checked.submit)return advance("unknown","Форма изменилась во время проверки");
    if(!attempt)attempt={at:Date.now(),alerts:data.alerts,local:data.local,question:data.question};
    if(action.submit)step.submitted=true;else step.clicked.push(action.label);
    step.since=Date.now();
    say("Вопрос "+(step.i+1)+" из "+t.answers.length+" · "+(action.submit?"ожидаю подтверждения":"применяю сохранённый ответ"));
    checked.target.click();
  }
  const labels={confirmed:"Подтверждено сайтом",existing:"Уже было отмечено",skip:"Пропущено",unknown:"Нет подтверждения",error:"Ошибка",closed:"Недоступно"};
  const summary=()=>{
    const all=job?.entries||[],count=s=>all.filter(x=>x.state===s).length;
    const earned=all.reduce((n,r)=>n+(r.state==="confirmed"&&r.amount||0),0);
    return "Подтверждено "+count("confirmed")+" · ранее "+count("existing")+" · прочее "+(all.length-count("confirmed")-count("existing"))+" · явно начислено "+(earned?"+"+earned+" Б":"нет данных");
  };
  const logLine=e=>e.url+" · "+labels[e.state]+(e.amount&&e.state==="confirmed"?" +"+e.amount+" Б":"")+(e.reason?" · "+e.reason:"");
  const say=s=>{msg=s;render()};
  const save=async()=>{job.savedAt=Date.now();await store.set({[key]:job})};
  function render(){
    const t=current(),live=job?.running&&t;
    txt("#hint",job?.source||job?.prepared?"В журнале отдельно показаны подтверждения и начисления. Для остановки нажмите «Пауза».":"В ручном маршруте отвечайте на сайте. Для отправки готовых ответов используйте «Мои решения».");
    txt("#counter",job?summary():"Одна вкладка · данные хранятся в Chrome");
    txt("#name",t?[t.title,t.choice||({"novelties":"Городские новинки","news":"Новости","polls":"Голосования"}[t.url.split(/[/?]/)[1]]||"Каталог"),t.points?"предложено +"+t.points+" Б":"",t.deadline].filter(Boolean).join(" · "):job?"Маршрут завершён":"Мои решения");
    txt("#status",msg||(live?"Открываю страницу…":t?"Маршрут на паузе.":job?"Результаты сохранены в журнале.":"В «Моих решениях» можно сохранить ответ на текущий вопрос или вставить таблицу."));
    txt("#diag",diag||"Текущая страница "+path());
    txt("#mini",live?"АГ · "+(t.catalog?"Список":attempt?"Проверка":"Маршрут"):"АГ · Маршрут");
    const signature=[!!live,!!t,t?.url,paused,!!job?.archive,!!attempt].join("|");
    if(signature!==lastButtons){
      lastButtons=signature;
      const bar=el("#controls");empty(bar);
      const add=(name,action,primary=false)=>{
        const b=document.createElement("button");b.textContent=name;if(primary)b.className="green";
        b.onclick=async()=>{if(runningAction||leaving||busy)return;runningAction=true;
          try{await action()}catch(e){fail(e)}finally{runningAction=false}};
        bar.append(b);
      };
      if(live){
        if(!t.catalog)add("К вопросу / оценке",()=>focus(C.inspect(document,path()).focus),true);
        add("Дальше →",()=>advance(attempt?"unknown":"skip",attempt?"Переход без подтверждения":"По кнопке пользователя"));
        add("Пауза",()=>halt("Остановлено. Текущая карточка сохранена."));
      }else{
        if(t)add("Продолжить",async()=>{if(C.blocked(document)){say("Завершите проверку на сайте.");return}job.running=true;await move()},true);
        if(!t&&job?.archive)add("Ещё новости",async()=>{job.tasks.push(job.archive);job.archive=null;job.running=true;await move()},true);
        if(!t){
          add("Мои решения",()=>openPlan(),true);
          add("Оценки новинок",()=>pickList(C.roots[0]),true);
          add("Оценки новостей",()=>pickList(C.roots[2]),true);
          add("Начать маршрут",()=>begin());add("Новинки",()=>begin(C.roots[0]));add("Опросы",()=>begin(C.roots[1]));add("Новости",()=>begin(C.roots[2]));}
        else add("Пропустить",async()=>{if(C.blocked(document))return;job.running=true;await advance("skip","По кнопке пользователя")});
        if(!t&&C.paths.test(path())&&!path().includes("group"))add("С этой карточки",async()=>{
          job=C.fresh();job.tasks.unshift({url:path(),title:"Текущая карточка"});job.seen.push(path());await move();
        });
        if(t)add("Завершить маршрут",async()=>{job.tasks=[];job.running=false;delete job.source;await move()});
      }
      if(t&&/^викторина(?:[\s«:]|$)/iu.test(t.title||"")){
        const a=document.createElement("a");a.textContent="Поиск по названию";a.href="https://yandex.ru/search/?text="+encodeURIComponent(t.title);a.target="_blank";a.rel="noopener noreferrer";bar.append(a);
      }
    }
    const fingerprint=job?.entries.length+":"+job?.entries.slice(-1)[0]?.url;
    if(fingerprint!==lastLog){
      lastLog=fingerprint;empty(el("#log"));
      for(const entry of [...(job?.entries||[])].reverse()){
        const p=document.createElement("p");p.textContent=(entry.title||"Раздел")+(entry.choice?" · "+entry.choice:"")+" · "+logLine(entry);el("#log").append(p);
      }
    }
  }
  el("#copy").onclick=async()=>{
    const report=["АГ 0.8",summary(),diag,msg,...(job?.entries||[]).map(logLine)].join("\n");
    try{await navigator.clipboard.writeText(report);txt("#copy","Скопировано")}catch{txt("#diag",report)}
  };
  function fail(e){if(job)job.running=false;leaving=false;say("Работа приостановлена. "+String(e.message||e).slice(0,130));expand()}
  function focus(node){if(node){focused=node;node.scrollIntoView({block:"center",behavior:"instant"})}}
  async function halt(message){
    job.running=false;job.pauseMessage=message;paused=true;await save();say(message);expand();
  }
  async function begin(root){job=C.fresh(root);await move()}
  async function move(){
    step=null;attempt=null;paused=false;focused=null;start=Date.now();moreAt=0;moreAtCount=0;msg="";diag="";lastButtons="";
    const t=current();
    delete job.pauseMessage;
    if(!t)job.running=false;
    await save();render();
    if(!t){
      if(job.prepared)el("details").open=true;
      if(job.source&&!matches({url:job.source})&&!C.blocked(document)){
        job.returned=true;await save();leaving=true;location.assign(origin+job.source);return;
      }
      expand();return;
    }
    if(C.blocked(document))return halt("Проверка сайта. Завершите её вручную и нажмите «Продолжить».");
    if(!matches(t)){
      const u=new URL(t.url,origin);
      if(u.origin!==origin||!(C.paths.test(u.pathname)||C.roots.includes(t.url)))throw Error("Неизвестный адрес карточки");
      leaving=true;location.assign(u.href);
    }
  }
  async function advance(state,reason,amount){
    if(!current())return;
    delete current().answers;
    C.finish(job,state,reason,amount);
    await move();
  }
  function onAction(e){
    const t=current();
    if(!e.isTrusted||!job?.running||!t||t.catalog||!matches(t)||leaving||!e.target.closest)return;
    const target=e.target.closest("button,label,input,ag-poll-variant,[role=radio],[role=checkbox]");
    if(!target||!target.closest("main")||target.closest("a,.swiper-container"))return;
    const isVote=path().startsWith("/polls/");
    if(isVote){
      if(!target.closest("ag-poll-process,ag-poll-item-page .poll-page__content"))return;
      if(target.tagName==="BUTTON"&&!/^(завершить|проголосовать|далее|ответить|следующий вопрос|отправить ответ|отправить)$/i.test(C.clean(target.innerText)))return;
    }else if(!target.closest(C.scope(path())))return;
    const data=C.inspect(document,path());
    if(t.answers){t.reserved=true;halt("Ручное действие во время обработки. Проверьте результат.").catch(fail);return}
    if(t.choice){t.reserved=true;save().catch(fail)}
    if(attempt&&Date.now()-attempt.at<200)return;
    attempt={at:Date.now(),alerts:data.alerts,local:data.local,question:data.question};
    say("Выбор замечен. Жду сообщения сайта.");
  }

  function catalog(t){
    const m=document.querySelector("main"),cards=C.cards(m,path());
    const more=C.nodes(m,"button").find(b=>/^(?:Больше|Показать ещ[её]|Загрузить ещ[её])(?: (?:голосований|новостей|новинок))?$/i.test(C.clean(b.innerText)));
    const offset=t.offset||0;
    diag=path()+" · карточек "+cards.length+" · ранее просмотрено "+offset;
    if(cards.length>offset||cards.length&&offset&&cards.some(c=>!job.seen.includes(c.url))&&!more){
      if(Date.now()-start<750)return;
      C.collect(job,cards,!!more);
      return move();
    }
    if(moreAt&&cards.length>moreAtCount){moreAt=0;start=Date.now()}
    if(cards.length&&more&&!more.disabled&&!moreAt&&Date.now()-start>=800){
      moreAtCount=cards.length;moreAt=Date.now();more.click();return;
    }
    if(cards.length&&!more&&cards.length<=offset&&Date.now()-start>3500){
      C.collect(job,cards,false);return move();
    }
    if(Date.now()-start>45000)return halt("Список не загрузился за 45 секунд. Проверьте вкладку или пропустите раздел.");
    say("Читаю список… "+cards.length+" карточек.");
  }
  let moreAtCount=0;
  async function tick(){
    const t=current();if(busy||leaving||!job?.running||!t||runningAction)return;
    busy=true;
    try{
      if(C.blocked(document))return await halt("Проверка сайта. Завершите её и нажмите «Продолжить».");
      if(!matches(t))return await halt("Открыта другая страница. Можно вернуться к маршруту.");
      if((t.answers||t.choice||t.catalog)&&Date.now()-start>6000&&!attempt&&!t.reserved&&C.networkFailure(document)){
        if(t.recovered)return await halt("Ошибка сети повторилась. Очередь сохранена.");
        t.recovered=true;await save();
        if(C.blocked(document)||!C.networkFailure(document)||!matches(t)||t.reserved||attempt||!job.running)return;
        leaving=true;location.reload();return;
      }
      if(job.expires&&Date.now()>job.expires&&!attempt&&!t.reserved){
        while(current()){delete current().answers; C.finish(job,"skip","Прошёл час с начала запуска")}
        await move();return;
      }
      if(t.catalog){await catalog(t);return}
      const data=C.inspect(document,path());
      diag=path()+" · "+(data.progress||(path().startsWith("/polls/")?(data.available?"вопрос найден":"нет вопроса"):"оценки "+(data.labels.join(", ")||"не видны")))+" · "+(attempt?"было нажатие":"ожидание")+" · сообщений "+data.alerts.length;
      const v=C.verdict(data,attempt);
      if(v?.state==="error")return await halt("Сайт показал ошибку или запрос подтверждения. Проверьте карточку.");
      if(attempt&&(!t.answers||step?.i===t.answers.length-1&&step.clicked.length===t.answers[step.i].choices.length)&&v?.state==="confirmed"&&(!attempt.proof||v.amount))attempt.proof=v;
      if(attempt?.proof&&!data.incomplete&&Date.now()-attempt.at>1150){
        const proof=attempt.proof;
        return await advance(proof.state,proof.reason,proof.amount);
      }
      if(!t.reserved&&v&&Date.now()-start>950){
        if(!attempt&&v.state==="existing")return await advance(v.state,v.reason);

      }
      if(t.answers)return await applyPlan(t,data);
      if(t.choice&&!attempt)return await sendChoice(t,data);
      if(t.choice&&attempt&&Date.now()-attempt.at>16000)return await advance("unknown","Нет сообщения сайта. Повтор отключён");
      if(t.choice&&attempt){say("Жду результата оценки «"+t.choice+"»…");return}
      if(data.focus&&focused!==data.focus){focus(data.focus)}
      if(attempt&&data.question&&data.question!==attempt.question){attempt=null}
      if(attempt&&Date.now()-attempt.at>12000){
        say("Подтверждения нет. Проверьте, нужно ли завершить опрос. «Дальше» оставит запись без подтверждения.");return;
      }
      if(attempt){say(data.incomplete?data.progress+". Продолжите на сайте.":"Жду сообщения сайта. При необходимости нажмите «Завершить» на сайте.");return}
      if(data.available){say(data.progress|| (data.question?"Выберите ответ в форме на сайте.":"Выберите оценку на сайте."));return}
      if(Date.now()-start>45000)return await halt("За 45 секунд форма не появилась. Проверьте вход и доступность карточки.");
      say("Жду загрузки формы…");
    }catch(e){fail(e)}finally{busy=false}
  }
  boot.code="RESTORE";
  if(job?.running&&current()){
    if(!matches(current())){await halt("Маршрут приостановлен при смене страницы.")}
    else expand();
  }
  if(current()&&!job.running){paused=true;msg=job.pauseMessage||"Очередь на паузе.";expand()}
  if(job?.returned&&!job.running&&job.source===sourceHere()){job.returned=false;await save();expand();el("details").open=true}
  await openRequested().catch(e=>{fail(e)});
  document.addEventListener("click",onAction,true);
  const timer=setInterval(()=>{
    if(!valid()){clearInterval(timer);host.remove();document.removeEventListener("click",onAction,true);return}
    if(!host.isConnected)document.documentElement.append(host);
    return tick();
  },450);
  window.addEventListener("pageshow",async event=>{
    if(event.persisted){leaving=false;job=(await store.get(key))[key];if(job?.running)await halt("Возврат назад. Маршрут на паузе.")}
  });
  boot.reply=show=>{
    if(!host.isConnected)document.documentElement.append(host);
    if(show)expand();
    return {ok:true,version:"0.8.0",main:!!document.querySelector("main"),blocked:C.blocked(document),count:job?.tasks.length||0};
  };
  boot.ready=true;boot.code="READY";
  };
  function errorBox(code){
    try{
      if(!valid())return;
      const button=document.createElement("button");
      button.textContent="АГ · Сбой запуска · "+code+" · Повторить";
      button.style.cssText="position:fixed!important;left:12px!important;bottom:12px!important;z-index:2147483647!important;padding:14px!important;font:15px system-ui!important;color:white!important;background:#873f1c!important;border:0!important;border-radius:10px!important";
      button.onclick=()=>boot.start().then(()=>{if(boot.ready)boot.reply(true)});
      document.documentElement.append(button);boot.host=button;
    }catch{}
  }
  boot.start=()=>{
    if(boot.ready)return Promise.resolve();
    if(boot.pending)return boot.pending;
    boot.host?.remove();boot.host=null;
    boot.pending=install().catch(err=>{
      const code=String(err?.message||"");
      boot.code=/^(?:WORKER_CONNECTION|WORKER_TIMEOUT|NO_TAB_ID|STORAGE|CORE)$/.test(code)?code:boot.code;
      boot.host?.remove();boot.host=null;boot.ready=false;boot.reply=null;
      errorBox(boot.code);
    }).finally(()=>{boot.pending=null});
    return boot.pending;
  };
  chrome.runtime.onMessage.addListener((msg,s,reply)=>{
    if(!["ag8-open","ag8-probe"].includes(msg?.type))return;
    const deliver=()=>{
      if(!boot.ready)return reply({ok:false,code:boot.code});
      try{reply(boot.reply(msg.type==="ag8-open"))}catch{reply({ok:false,code:"RENDER"})}
    };
    if(boot.pending){boot.pending.then(deliver);return true}
    deliver();
  });
  await boot.start();
})();
