(async()=>{
  if(globalThis.ag8Boot)return globalThis.ag8Boot.start();
  const AG9_PANEL_FIXTURE=false;
  const SITE="https://ag.mos.ru", LOOPBACK="http://127.0.0.1:8765";
  const fixture=()=>AG9_PANEL_FIXTURE&&location.origin===LOOPBACK;
  if(location.origin!==SITE&&!fixture())return;
  const boot=globalThis.ag8Boot={ready:false,code:"START",pending:null};
  const C=globalThis.AGroute;
  const send=async msg=>{
    let timer;
    try{
      return await Promise.race([chrome.runtime.sendMessage(msg),new Promise((_,reject)=>
        timer=setTimeout(()=>reject(Error("WORKER_TIMEOUT")),3200))]);
    }catch(e){throw Error(e?.message==="WORKER_TIMEOUT"?"WORKER_TIMEOUT":"WORKER_CONNECTION")}
    finally{clearTimeout(timer)}
  };
  const individual=/^\/(polls|novelties)\/[1-9]\d{0,14}$/;
  const path=()=>location.pathname;
  const knownText=s=>typeof s==="string"&&s.length>0&&s.length<=300&&C.clean(s)===s&&!/[\x00-\x1f\x7f]/.test(s);
  const safeError=()=>"Не удалось связаться с расширением. Проверьте подключение панели.";

  async function install(){
    if(!C?.previewPlan)throw Error("CORE");
    const id=await send({type:"ag8-id"});
    if(!Number.isInteger(id))throw Error("NO_TAB_ID");
    // Never read or restore route8:<id> jobs, including previously armed 0.8 jobs.
    const key="route8:"+id+":draft";
    const load=await send({type:"ag8-state",op:"get",key});
    if(!load?.ok)throw Error("STORAGE");
    const dev=fixture();
    let run=null,pending=null,generation=0,stopping=false,detached=false,leaving=false,starting=false;
    const host=document.createElement("div");
    host.setAttribute("data-ag-panel","0.9");
    host.style.cssText="position:fixed!important;z-index:2147483640!important;bottom:14px!important;left:14px!important;max-width:calc(100vw - 28px)!important";
    const shadow=host.attachShadow({mode:"closed"});
    function add(parent,tag,text,attrs={}){
      const node=document.createElement(tag);
      if(text)node.textContent=text;
      for(const [k,v] of Object.entries(attrs))node.setAttribute(k,v);
      parent.append(node);
      return node;
    }
    add(shadow,"style",`
      :host{font:14px/1.45 system-ui,sans-serif;color:#142d37}*{box-sizing:border-box}[hidden]{display:none!important}
      section{width:min(410px,calc(100vw - 28px));max-height:82vh;overflow:auto;background:white;border:1px solid #aebfc6;border-radius:12px;padding:12px;box-shadow:0 6px 26px #102f3940}
      header,nav{display:flex;gap:6px;flex-wrap:wrap;align-items:center}header{justify-content:space-between;font-weight:700}
      p{margin:8px 0;overflow-wrap:anywhere}button,a,textarea,select{font:inherit}button{background:#edf5f5;color:#13453f;border:1px solid #a1b9be;border-radius:7px;padding:4px 8px;cursor:pointer}
      button:disabled{opacity:.6;cursor:default}
      :focus-visible{outline:2px solid #9a5c00;outline-offset:2px}textarea{width:100%;min-height:84px;resize:vertical}a{color:#065e58}label{display:block;font-weight:600;margin-top:8px}
      details{margin-top:8px}summary{cursor:pointer}li{margin:5px 0;overflow-wrap:anywhere}ol{padding-left:22px}small{color:#435760}
    `);
    const mini=add(shadow,"button","АГ · Мои решения",{type:"button","aria-expanded":"false","aria-controls":"ag-panel"});
    const section=add(shadow,"section","",{id:"ag-panel","aria-label":"АГ · Мои решения"});
    section.hidden=true;
    const header=add(section,"header","АГ · Мои решения");
    const button=(parent,label,fn)=>{
      const b=add(parent,"button",label,{type:"button"});
      b.onclick=e=>{if(e.isTrusted)return fn()};
      return b;
    };
    button(header,"Свернуть",()=>{section.hidden=true;mini.hidden=false;mini.setAttribute("aria-expanded","false");mini.focus()});
    const expand=()=>{section.hidden=false;mini.hidden=true;mini.setAttribute("aria-expanded","true")};
    mini.onclick=e=>{if(e.isTrusted){expand();review.focus()}};
    const toolbar=add(section,"nav","",{"aria-label":"Основные действия"});
    const review=button(toolbar,"Предпросмотр",()=>showPreview());
    const begin=dev?button(toolbar,"Авто-проход",startFixture):
      add(toolbar,"button","Авто-проход",{type:"button",disabled:"","aria-describedby":"ag-mode"});
    add(section,"p",dev?"Только синтетические карточки. На активных опросах предпросмотр подберёт ответы; для новинок используйте черновик.":
      "Авто-проход недоступен на АГ. Предпросмотр ничего не отправляет; участвуйте вручную на сайте.",{id:"ag-mode"});
    const nav=add(section,"nav","",{"aria-label":"Разделы"});
    for(const [url,label] of [[dev?"/novelties?filters=active":"/novelties","Новинки"],[dev?"/polls?filters=active":"/polls","Опросы"],...(dev?[]:[["/news","Новости"]])]){
      add(nav,"a",label,{href:location.origin+url});
    }
    const status=add(section,"p","",{role:"status","aria-atomic":"true"});
    const say=text=>{status.textContent=text};
    const manual=add(section,"details");
    add(manual,"summary","Ручная подготовка плана");
    add(manual,"label","Черновик этой вкладки",{for:"ag-draft"});
    const draft=add(manual,"textarea","",{id:"ag-draft",maxlength:"50000","aria-describedby":"ag-format"});
    draft.value=typeof load.data?.[key]==="string"?load.data[key].slice(0,50000):"";
    add(manual,"small","Оценка: путь | название | оценка. Опрос: путь | название | вопрос | ответ. Несколько ответов: « +++ ».",{id:"ag-format"});
    button(manual,"В черновик с карточки",()=>showCurrent());
    const current=add(manual,"nav","",{"aria-label":"Черновик открытой карточки"});
    const ruleBox=add(manual,"details");
    add(ruleBox,"summary","Правила по категориям");
    add(ruleBox,"label","Категория | оценка (по одному правилу на строку)",{for:"ag-rules"});
    const rules=add(ruleBox,"textarea","",{id:"ag-rules",maxlength:"10000"});
    add(ruleBox,"small","Точное название категории. Решение для карточки важнее правила. Без проверенной категории правило не применяется.");
    const output=add(section,"ol","",{"aria-label":"Результат предпросмотра"});
    let draftSave=Promise.resolve(),reviewed=null,pollScan=null,pollRevision=0;
    function cancelPollReview(){
      pollRevision++;
      pollScan?.abort();pollScan=null;
      if(reviewed?.snapshot)reviewed=null;
    }
    function invalidate(){cancelPollReview();reviewed=null;output.replaceChildren();if(dev)renderRun()}
    draft.oninput=()=>{
      invalidate();
      const value=draft.value.slice(0,50000);
      draftSave=draftSave.catch(()=>{}).then(async()=>{
        if(!(await send({type:"ag8-state",op:"set",key,value}))?.ok)throw Error("STORAGE");
      }).catch(()=>say("Не удалось сохранить черновик вкладки."));
    };
    rules.oninput=invalidate;

    const MARK="fixture-session", RULES="ag9-fixture-v1", RANDOM="synthetic-random", pollRoot=LOOPBACK+"/polls?filters=active";
    const pollGet=/^\/polls(?:\/[1-9]\d{0,14}|(?:\/group\/[1-9]\d{0,14})?(?:\?filters=active(?:&page=[1-9]\d{0,2})?)?)$/;
    const pollScope=()=>onPage()&&location.href===pollRoot&&filterSelected()&&!C.blocked(document);
    async function readPollHtml(url,signal){
      if(!pollScope()||typeof url!=="string"||!url.startsWith(LOOPBACK+"/")||!pollGet.test(url.slice(LOOPBACK.length))||
        new URL(url).href!==url)throw Error("url");
      signal.throwIfAborted();
      const r=await fetch(url,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",mode:"same-origin",referrerPolicy:"no-referrer",signal});
      if(r.status!==200||r.url!==url||r.redirected||!/^text\/html(?:\s*;|$)/i.test(r.headers.get("content-type")||""))throw Error("response");
      const reader=r.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
      let size=0,html="";
      for(;;){
        const {done,value}=await reader.read();
        signal.throwIfAborted();
        if(done)break;
        if((size+=value.length)>256*1024)throw Error("size");
        html+=decoder.decode(value,{stream:true});
      }
      // Template contents have an inert owner document: never attach or adopt them, even to a detached HTML document.
      const template=document.createElement("template");
      template.innerHTML=html+decoder.decode();
      return {fragment:template.content,url:r.url};
    }
    function pollForm({fragment,url},card){
      if(url!==LOOPBACK+card.url)throw Error("url");
      const mains=fragment.querySelectorAll("main"),main=mains[0];
      const headings=fragment.querySelectorAll("h1.poll-banner__title");
      const open=main?.getAttribute("data-ag9-open"),done=main?.getAttribute("data-ag9-done");
      if(mains.length!==1||main.getAttribute("data-ag9-session")!==MARK||headings.length!==1||!main.contains(headings[0])||
        C.clean(headings[0].textContent)!==card.title||!["true","false"].includes(open)||!["true","false"].includes(done)||
        fragment.querySelectorAll('script[id="ag9-fixture-questions"]').length!==1)throw Error("form");
      const questions=fixtureQuestions(main);
      if(!Array.isArray(questions)||!questions.length)throw Error("questions");
      return {open:open==="true",done:done==="true",questions};
    }
    async function scanPolls(){
      const controller=new AbortController(),{signal}=controller;
      pollScan=controller;
      const timer=setTimeout(()=>controller.abort(),30000),seen=new Set();
      try{
        if(!pollScope())throw Error("catalog");
        const live=syntheticMain().innerHTML;
        const get=url=>{
          if(seen.has(url)||seen.size>=100)throw Error("traversal");
          seen.add(url);
          return readPollHtml(url,signal);
        };
        const collector=C.createFixturePollCollector(),catalog=[];
        let state=collector.snapshot();
        while(state.status==="pending"){
          const {fragment,url}=await get(state.next);
          state=collector.addPage(fragment,url);
          if(state.status==="invalid")throw Error(state.error);
          const html=fragment.querySelector("main").innerHTML;
          if(url===pollRoot&&html!==live)throw Error("live-catalog");
          catalog.push([url,html]);
        }
        const rows=[];
        for(const card of state.cards){
          if(!knownText(card.title)||!card.catalog&&!individual.test(card.url))throw Error("card");
          rows.push({card,form:card.catalog?null:pollForm(await get(LOOPBACK+card.url),card)});
        }
        signal.throwIfAborted();
        if(!pollScope()||syntheticMain().innerHTML!==live)throw Error("catalog");
        return JSON.stringify({catalog,rows});
      }finally{
        clearTimeout(timer);controller.abort();
        if(pollScan===controller)pollScan=null;
      }
    }
    // The stand schema has no extra requirements: one listed option satisfies either type.
    const singleQuestion=q=>q&&Object.keys(q).length===3&&knownText(q.question)&&["radio","checkbox"].includes(q.type)&&
      Array.isArray(q.options)&&q.options.length>0&&q.options.length<=50&&q.options.every(knownText)&&new Set(q.options).size===q.options.length;
    async function previewPolls(){
      if(!pollScope())return say("Откройте каталог стенда с подтверждённым фильтром «Открытые».");
      say("Читаем каталог, группы и формы стенда…");
      const g=generation,revision=pollRevision;
      try{
        const snapshot=await scanPolls();
        if(revision!==pollRevision||!same(g,pollRoot))return;
        const tasks=[];
        for(const {card,form} of JSON.parse(snapshot).rows){
          const li=add(output,"li");
          add(li,"a",card.title,{href:LOOPBACK+card.url});
          let reason;
          if(card.catalog)reason="Группа, не отдельная карточка";
          else if(card.done||form.done)reason="Уже пройден";
          else if(!card.open||!form.open)reason="Закрыт";
          else if(form.questions.length>20||!form.questions.every(singleQuestion)||
            new Set(form.questions.map(q=>q.question)).size!==form.questions.length)reason="Пропущен: нет доказанного одиночного ответа на каждый вопрос";
          else{
            const answers=form.questions.map(({question,options})=>({question,choices:[options[Math.floor(Math.random()*options.length)]]}));
            const questions=form.questions.map(({question,type,options})=>({question,type,options}));
            tasks.push({url:card.url,title:card.title,answers,questions});
            reason=answers.map(a=>a.question+" → "+a.choices[0]).join("; ");
          }
          add(li,"span"," · "+reason);
        }
        say(tasks.length>50?"В стендовой очереди не более 50 карточек. Запуск недоступен.":
          tasks.length?"План стенда зафиксирован. Ничего не отправлено.":"Нет поддержанных открытых опросов. Ничего не отправлено.");
        if(tasks.length&&tasks.length<=50)reviewed=Object.freeze({snapshot,tasks:JSON.stringify(tasks)});
      }catch{
        if(revision===pollRevision&&same(g,pollRoot))say("Каталог или формы не подтверждены. Выполните предпросмотр заново.");
      }finally{renderRun()}
    }
    const syntheticMain=()=>{
      if(!fixture())return null;
      const main=C.nodes(document,"main");
      return main.length===1&&main[0].getAttribute("data-ag9-session")===MARK?main[0]:null;
    };
    // Core intentionally only accepts site evidence. Adapt the location for marked local HTML only.
    const syntheticDoc={get location(){return {origin:SITE,pathname:path()}},
      querySelector:s=>document.querySelector(s),querySelectorAll:s=>document.querySelectorAll(s)};
    const inspect=()=>C.inspect(dev?syntheticDoc:document,path());
    function filterSelected(){
      if(!dev)return C.catalogFilter(document,path());
      if(!syntheticMain())return false;
      if(path()==="/novelties")return C.catalogFilter(syntheticDoc,path());
      if(path()!=="/polls")return false;
      const controls=C.nodes(syntheticMain(),'[role="checkbox"],[role="radio"],button').filter(e=>
        C.clean(e.getAttribute("aria-label")??e.innerText)==="Открытые"&&!e.closest('a,[hidden],[aria-hidden="true"]'));
      return controls.length===1&&controls[0].getAttribute("aria-checked")==="true"&&
        ["aria-selected","aria-pressed"].every(a=>[null,"true"].includes(controls[0].getAttribute(a)));
    }
    function cards(){
      if(!dev){
        if(!["/novelties","/polls","/news"].includes(path()))return [];
        // Catalog recognition is independent of filter proof and never verifies individual cards.
        return C.cards(document.querySelector("main"),path()).map(({open,category,...card})=>card);
      }
      if(!filterSelected()||!["/novelties","/polls"].includes(path()))return [];
      return C.nodes(syntheticMain(),'a[data-ag9-open][href]').flatMap(a=>{
        const u=new URL(a.href,LOOPBACK),open=a.getAttribute("data-ag9-open"),headings=C.nodes(a,"h3");
        const title=headings.length===1?C.clean(headings[0].innerText):"";
        if(u.origin!==LOOPBACK||u.href!==LOOPBACK+u.pathname||!individual.test(u.pathname)||!u.pathname.startsWith(path()+"/")||!knownText(title))return [];
        const category=a.getAttribute("data-ag9-category");
        return [{url:u.pathname,title,open:open==="true"?true:open==="false"?false:undefined,category:knownText(category)?category:undefined}];
      });
    }
    function categoryRules(){
      const seen=new Set();
      return rules.value.split(/\r?\n/).flatMap((line,i)=>{
        if(!line.trim())return [];
        const [category,label,...rest]=line.split("|").map(s=>s.trim());
        if(rest.length||!knownText(category)||!C.ratingLabels("/novelties/1").includes(label)||seen.has(category))
          throw Error("Проверьте правило категории в строке "+(i+1)+".");
        seen.add(category);
        return [{category,label}];
      });
    }
    const reasons={"open-unverified":"Открытость не проверена","not-open":"Закрыта","no-decision":"Нет решения",
      "exact-decision":"Точное решение","category-rule":"Правило категории","title-mismatch":"Название не совпало",
      "already-done":"Уже выполнено или закрыто","group":"Группа, не отдельная карточка","duplicate-card":"Повтор карточки"};
    function plan(){
      const decisions=draft.value.trim()?C.parseDraft(draft.value):[];
      const listed=cards();
      // A draft not present on the current catalog is readable, but does not establish availability.
      const extras=decisions.filter(t=>!listed.some(c=>c.url===t.url)).map(({url,title})=>({url,title}));
      const page=!dev&&C.paths.test(path())?inspect().page:null;
      if(page&&!listed.some(c=>c.url===page.path)&&!extras.some(c=>c.url===page.path))
        extras.push({url:page.path,title:page.title});
      const rows=C.previewPlan([...listed,...extras],decisions,categoryRules());
      return {rows,decisions};
    }
    function showPreview(){
      if(fixture()&&path()==="/polls"){
        if(pending||stopping||active())return;
        invalidate();
        return previewPolls();
      }
      invalidate();
      try{
        if(C.blocked(document))return say("Сначала пройдите проверку на сайте вручную.");
        const {rows,decisions}=plan();
        const catalog=["/novelties","/polls","/news"].includes(path());
        say(dev?(catalog&&!filterSelected()?"На стенде выберите фильтр «Открытые». Ничего не отправлено.":"Предпросмотр стенда. Ничего не отправлено."):catalog?
          (filterSelected()?"Фильтр «Открытые» выбран. Открытость и категории отдельных карточек не проверены.":
            "Выбранный фильтр «Открытые» не подтверждён. Параметр адреса не является подтверждением."):
          "Предпросмотр без отправки. Доступность проверяйте на карточке вручную.");
        for(const row of rows){
          const li=add(output,"li");
          add(li,"a",row.title,{href:location.origin+row.url});
          const decision=decisions.find(t=>t.url===row.url&&t.title===row.title);
          const value=row.choice??decision?.choice??(row.answers??decision?.answers)?.map(a=>a.question+" → "+a.choices.join(", ")).join("; ");
          const unverified=!dev&&catalog&&row.reason==="already-done"?" · "+reasons["open-unverified"]:"";
          add(li,"span"," · "+(reasons[row.reason]||"Пропущено: несоответствие")+unverified+(value?" · Черновик: "+value:""));
        }
        if(!rows.length)add(output,"li",!dev&&catalog?"Нет распознанных карточек или строк черновика.":"Нет видимых карточек или строк черновика.");
        const tasks=rows.filter(r=>r.state==="validated"&&individual.test(r.url)).map(({url,title,choice,answers})=>
          choice?{url,title,choice}:{url,title,answers});
        if(dev&&tasks.length&&tasks.length<=50)reviewed=JSON.stringify(tasks);
        else if(dev&&tasks.length>50)say("Сократите план стенда до 50 карточек.");
      }catch(e){say(/^Строка \d+\.|^Проверьте правило категории/.test(e?.message)?e.message:"Не удалось прочитать черновик или каталог.")}
      if(dev)renderRun();
    }
    function showCurrent(){
      current.replaceChildren();
      if(C.blocked(document)||!C.paths.test(path())||(dev&&!syntheticMain()))return say("Откройте отдельную карточку.");
      const here=path(),page=inspect().page;
      if(!page)return say("Не удалось однозначно определить заголовок и форму карточки.");
      const poll=here.startsWith("/polls/")?C.pollView(document):null;
      const labels=poll?poll.options?.map(o=>o.label):C.ratingLabels(here);
      if(!labels?.length)return say("На карточке нет доступных полей для черновика.");
      const pick=add(current,"select","",{"aria-label":poll?poll.question:"Оценка для черновика"});
      if(poll&&poll.options.every(o=>o.input.type==="checkbox"))pick.multiple=true;
      else add(pick,"option","Выберите решение",{value:""});
      for(const label of new Set(labels))add(pick,"option",label,{value:label});
      add(current,"small",poll?.question||page.title);
      button(current,"Добавить",()=>{
        const now=inspect().page,values=[...pick.selectedOptions].map(o=>o.value);
        if(path()!==here||now?.surface!==page.surface||now?.title!==page.title||C.blocked(document)||
          poll&&C.pollView(document).question!==poll.question)return say("Карточка изменилась. Откройте её поля заново.");
        const fields=[here,page.title,...(poll?[poll.question]:[]),values.join(" +++ ")];
        if(!values.length||fields.some(s=>!s||/[|\t\r\n]/.test(s)))return say("Проверьте поля и выберите решение.");
        const lines=draft.value.split(/\r?\n/).filter(Boolean).filter(l=>{
          const [url,,q]=l.split(/[|\t]/).map(C.clean);
          return url.replace(SITE+"/","/").replace(/\/$/,"")!==here||(poll&&q!==poll.question);
        });
        const value=[...lines,fields.join(" | ")].join("\n");
        if(value.length>50000)return say("Черновик слишком большой.");
        draft.value=value;draft.oninput();say("Решение добавлено только в черновик.");
      });
    }

    // Everything below that can write to a card is behind both the build and origin gates.
    const active=()=>["running","paused"].includes(run?.state);
    const task=()=>run?.tasks[run.index];
    const q=async(op,fields={})=>{
      if(!fixture())throw Error("execute-disabled");
      const r=await send({type:"ag9-queue",op,runId:run?.runId,rev:run?.rev,...fields});
      if(r?.ok){run=r.run;renderRun()}
      return r;
    };
    const verified={sessionMark:MARK,rulesVersion:RULES,revalidated:true};
    const onPage=()=>fixture()&&document.visibilityState==="visible"&&!detached&&!leaving&&!!chrome.runtime.id;
    const here=t=>!!t&&individual.test(t.url)&&location.href===LOOPBACK+t.url;
    const same=(g,url)=>g===generation&&onPage()&&location.href===url;
    function startFixture(){
      return work(async(g,url)=>{
        const expected=reviewed;
        if(expected?.snapshot){
          reviewed=null;
          if(active()||!same(g,url))return;
          starting=true;renderRun();
          const revision=pollRevision;
          try{
            say("Сверяем каталог и формы с предпросмотром…");
            const fresh=await scanPolls();
            if(revision!==pollRevision||!same(g,url)||fresh!==expected.snapshot)throw Error("changed");
            await executePlan(expected.tasks,g,url,RANDOM);
          }catch{say("План изменился или сверка прервана. Выполните предпросмотр заново.")}
          finally{starting=false}
          return;
        }
        if(!expected||path()==="/polls"||active()||!syntheticMain()||C.blocked(document))return;
        showPreview();
        if(expected!==reviewed||!same(g,url)){
          reviewed=null;
          return say("План изменился. Проверьте предпросмотр заново.");
        }
        starting=true;renderRun();
        try{await executePlan(expected,g,url)}finally{starting=false}
      });
    }
    async function executePlan(tasks,g,url,planKind){
      const r=await q("start",{mode:"execute",...verified,tasks:JSON.parse(tasks),...(planKind?{planKind}:{})});
      if(r?.ok)await drive(g,url);
      else queueError(r);
    }
    let queue,resume,pause,stop,progress;
    if(dev){
      queue=add(section,"nav","",{"aria-label":"Очередь стенда"});
      resume=button(queue,"Продолжить",()=>work(async(g,url)=>{
        const r=await q("read"),t=task();
        if(!r?.ok||!same(g,url)||run.state!=="paused"||run.rulesVersion!==RULES||!here(t))
          return say("Для продолжения откройте текущую карточку по ссылке очереди.");
        const first=look(t,{i:0,clicked:[],submitted:false});
        if(!first?.target&&!first?.done)return say("Путь, заголовок, вопрос или действие не подтверждены.");
        if((await q("resume",verified))?.ok)await drive(g,url);
        else say("Не удалось возобновить очередь. Обновите состояние панели.");
      }));
      pause=button(queue,"Пауза",()=>interrupt("pause"));
      stop=button(queue,"Остановить",()=>interrupt("stop"));
      progress=add(section,"p","",{role:"status","aria-atomic":"true"});
      renderRun();
      const cancel=()=>{generation++;cancelPollReview();renderRun()};
      window.addEventListener("pagehide",()=>{detached=true;cancel()});
      window.addEventListener("pageshow",e=>{if(e.persisted){detached=leaving=false;work(()=>q("read"))}});
      window.addEventListener("popstate",()=>{cancel();if(active()||pending)interrupt("pause")});
      window.addEventListener("hashchange",()=>{cancel();if(active()||pending)interrupt("pause")});
      // Navigation API covers same-document pushState/replaceState; the URL check is also made before each write.
      globalThis.navigation?.addEventListener("currententrychange",()=>{cancel();if(active()||pending)interrupt("pause")});
      document.addEventListener("visibilitychange",()=>{
        if(document.visibilityState==="visible")return;
        // The approved handoff survives either ordering of hidden and pagehide, but local work cannot.
        if(leaving)cancel();
        else if(active()||pending)return interrupt("pause");
        else cancel();
      });
      document.addEventListener("click",e=>{
        if(e.isTrusted&&!e.composedPath().includes(host)&&active()&&run.state==="running")interrupt("pause");
      },true);
    }
    function renderRun(){
      if(!progress)return;
      begin.disabled=!reviewed||active()||!!pending||stopping||
        (reviewed.snapshot?!onPage()||location.href!==pollRoot:path()==="/polls");
      queue.hidden=!active()&&!starting;
      resume.hidden=run?.state!=="paused";
      resume.disabled=resume.hidden||!!pending||stopping;
      pause.hidden=run?.state!=="running"&&!starting&&!(active()&&pending);
      pause.disabled=(!pending&&run?.state!=="running")||stopping;
      stop.disabled=(!pending&&!active())||stopping;
      const states={running:"В работе",paused:"Пауза",complete:"Завершено",stopped:"Остановлено",expired:"Срок истёк"};
      const labels={validated:"Проверено",skipped:"Пропущено",blocked:"Не проверено",confirmed:"Подтверждено стендом",unknown:"Не подтверждено; без повтора",error:"Ошибка; без повтора","already-done":"Уже выполнено"};
      progress.replaceChildren();
      if(!run)return;
      add(progress,"span",(states[run.state]||"Нет очереди")+" · "+run.index+"/"+run.tasks.length+
        (run.results.length?" · "+labels[run.results.at(-1)]:""));
      const t=task();
      if(active()&&t&&individual.test(t.url))add(progress,"a"," · Открыть текущую карточку",{href:LOOPBACK+t.url});
    }
    function queueError(r){
      say(r?.code==="busy"?"Очередь уже занята. Вернитесь в её вкладку.":"Очередь не подтвердила шаг. Проверьте состояние; запись не повторяется.");
    }
    function work(fn){
      if(pending||stopping||!fixture())return;
      const g=generation,url=location.href;
      pending=Promise.resolve().then(()=>fn(g,url)).catch(()=>{
        say("Шаг прерван. Повтор отключён; поставьте очередь на паузу перед продолжением.");
      }).finally(()=>{pending=null;renderRun()});
      renderRun();
      return pending;
    }
    async function interrupt(op){
      generation++; // synchronous, even when reserve/attach/finish is still in flight
      cancelPollReview();
      if(stopping||!fixture())return;
      stopping=true;renderRun();
      try{
        const wait=pending;
        // Send the first cancellation immediately (W1 also cancels a matching in-flight check).
        const first=active()?q(op).catch(()=>null):null;
        await wait;
        if((await first)?.ok)return;
        if((await q("read"))?.ok&&active()&&!(await q(op))?.ok)queueError();
      }catch{say(safeError())}finally{stopping=false;renderRun()}
    }
    function fixtureQuestions(root){
      const scripts=root.querySelectorAll('script#ag9-fixture-questions[type="application/json"]');
      if(scripts.length!==1||scripts[0].textContent.length>100000)return null;
      try{return JSON.parse(scripts[0].textContent)}catch{return null}
    }
    function pollMetadata(t,main,random){
      const questions=fixtureQuestions(random?main:document);
      if(!Array.isArray(questions)||questions.length!==t.answers.length)return null;
      if(random){
        if(document.querySelectorAll('script[id="ag9-fixture-questions"]').length!==1||
          !Array.isArray(t.questions)||!questions.every(singleQuestion))return null;
        const observed=questions.map(({question,type,options})=>({question,type,options}));
        return observed.length===t.questions.length&&observed.every(({question,type,options},i)=>{
          const planned=t.questions[i];
          return question===planned?.question&&type===planned.type&&Array.isArray(planned.options)&&
            options.length===planned.options.length&&options.every((label,j)=>label===planned.options[j]);
        })?observed:null;
      }
      return questions.every((q,i)=>q?.question===t.answers[i].question&&["radio","checkbox"].includes(q.type)&&
        Array.isArray(q.options)&&q.options.length>0&&q.options.length<=50&&q.options.every(knownText)&&
        new Set(q.options).size===q.options.length&&(q.type==="checkbox"||t.answers[i].choices.length===1)&&
        t.answers[i].choices.every(choice=>q.options.includes(choice)))?questions:null;
    }
    function look(t,step){
      const main=syntheticMain();
      if(!here(t)||main?.getAttribute("data-ag9-open")!=="true"||C.blocked(document)||
        C.nodes(document,'[role="dialog"],[aria-modal="true"],.cdk-overlay-backdrop').length)return null;
      const data=inspect(),page=data.page;
      if(page?.path!==t.url||page.title!==t.title||!page.surface.isConnected)return null;
      const random=run.planKind===RANDOM;
      const questions=random&&!t.choice&&pollMetadata(t,main,true);
      if(random&&!questions)return null;
      if(page.terminal||t.choice&&page.ratings.some(r=>r.prior))return {data,done:true};
      let action,kind;
      if(t.choice){
        if(page.ratings.filter(r=>r.label===t.choice&&r.enabled).length!==1)return null;
        action={target:C.targetFor(document,path(),t).button,label:t.choice};kind="rating";
      }else{
        const metadata=questions||pollMetadata(t,main,false),view=C.pollView(document);
        if(!metadata||view.title!==t.title||view.total!==t.answers.length)return null;
        action=C.decidePoll(document,path(),t,step);
        const declared=metadata[step.i+(action.next?1:0)];
        if(data.question!==declared?.question||view.question!==declared.question||
          view.options.length!==declared.options.length||view.options.some((o,i)=>o.input.type!==declared.type||
            (random?o.label!==declared.options[i]:!declared.options.includes(o.label)))||
          new Set(view.options.map(o=>o.label)).size!==view.options.length||
          action.pause||action.stop||action.known)return null;
        if(action.next)return {data,next:true};
        kind=action.submit?"submit":"option";
      }
      const e=action.target;
      if(e&&e.getAttribute("data-ag9-action")===kind&&e.isConnected&&!e.form&&page.surface.contains(e)&&
        !e.matches(':disabled,[aria-disabled="true"],[hidden],[aria-hidden="true"]')&&
        !e.closest('a,form,[inert],[hidden],[aria-hidden="true"]')&&
        getComputedStyle(e).opacity!=="0"&&e.checkVisibility?.({opacityProperty:true,visibilityProperty:true})!==false&&
        (kind==="option"?e.tagName==="INPUT"&&["checkbox","radio"].includes(e.type):e.tagName==="BUTTON"&&e.type!=="reset"))
        return {data,...action,...(random?{questions}:{})};
      return null;
    }
    async function drive(g,url){
      while(same(g,url)&&run?.state==="running"&&run.mode==="execute"&&run.rulesVersion===RULES){
        const t=task();
        if(!t||!individual.test(t.url)||!syntheticMain())return;
        if(!here(t)){
          if(path()===t.url)return say("Откройте точный адрес карточки без параметров.");
          const r=await q("navigate");
          if(r?.ok&&same(g,url)&&!C.blocked(document)&&syntheticMain()&&run.navigation?.path===t.url&&Date.now()<run.navigation.expiresAt){
            leaving=true;
            try{location.assign(LOOPBACK+t.url);return}catch{leaving=false}
          }
          if(same(g,url)){queueError(r);if(active())await q("pause")}
          return;
        }
        const result=await exercise(t,g,url);
        if(!result?.ok){if(same(g,url)){queueError(result);if(active())await q("pause")}return}
      }
    }
    const delay=()=>new Promise(resolve=>setTimeout(resolve,150));
    async function exercise(t,g,url){
      let step={i:0,clicked:[],submitted:false};
      const initial=look(t,step);
      if(initial?.done)return q("advance",{status:"already-done"});
      if(!initial?.target)return q("advance",{status:"blocked"});
      const reserved=await q("reserve",initial.questions?{...verified,questions:initial.questions}:verified);
      if(!same(g,url))return;
      if(!reserved?.ok)return reserved?.code==="attempted"?q("advance",{status:"skipped"}):reserved;
      const grant=reserved.grant; // only this invocation, never persisted or sent to diagnostics
      const signature=JSON.stringify(t);
      const valid=()=>same(g,url)&&here(t)&&grant?.id&&run?.runId===grant.runId&&run.index===grant.index&&
        JSON.stringify(task())===signature&&grant.path===t.url&&run.reserved&&run.state==="running"&&Date.now()<Math.min(grant.expiresAt,run.expiresAt);
      const surface=initial.data.page.surface;
      let expected=initial,before=null,until=Date.now()+5000;
      const finish=async status=>{
        if(!valid())return;
        const r=await q("finish",{grantId:grant.id,status});
        if(status!=="confirmed"&&same(g,url)){
          generation++;
          if(r?.ok&&active()&&!(await q("pause"))?.ok)queueError();
        }
        return r;
      };
      while(valid()&&Date.now()<until){
        if(!syntheticMain()||C.blocked(document))return finish("unknown");
        if(before&&C.resultProof(before,inspect(),t))return finish("confirmed");
        if(!before){
          const action=look(t,step);
          if(action&&action.data.page.surface!==surface)return finish("unknown");
          if(action?.next){step={i:step.i+1,clicked:[],submitted:false};continue}
          if(action?.target){
            if(expected&&(action.target!==expected.target||action.label!==expected.label||action.submit!==expected.submit))return finish("unknown");
            const checked=look(t,step);
            if(!valid()||checked?.target!==action.target||checked.label!==action.label||checked.submit!==action.submit||
              checked.data.page.surface!==surface||checked.data.question!==action.data.question)return finish("unknown");
            expected=null;
            if(t.choice||action.submit&&step.i===t.answers.length-1)before=checked.data;
            if(action.submit)step.submitted=true;
            else if(!t.choice)step.clicked.push(action.label);
            until=Date.now()+5000;
            checked.target.click();
          }else if(expected||action?.done)return finish("unknown");
        }
        await delay();
      }
      return finish("unknown");
    }
    boot.reply=show=>{
      if(!host.isConnected)document.documentElement.append(host);
      if(show)expand();
      return {ok:true,version:chrome.runtime.getManifest().version,main:!!document.querySelector("main"),blocked:C.blocked(document),fixture:dev};
    };
    document.documentElement.append(host);
    if(dev)work(async(g,url)=>{
      if(!(await q("read"))?.ok||!run.navigation||!same(g,url)||!syntheticMain()||!here(task())||run.navigation.path!==task().url)return;
      if(document.readyState!=="complete")await new Promise(resolve=>window.addEventListener("load",resolve,{once:true}));
      if(!same(g,url)||!syntheticMain()||C.blocked(document))return;
      const r=await q("attach");
      if(r?.ok&&same(g,url)){expand();await drive(g,url)}else if(same(g,url))queueError(r);
    });
  }
  boot.start=()=>{
    if(boot.ready)return Promise.resolve();
    if(!boot.pending)boot.pending=install().then(()=>{boot.ready=true;boot.code="READY"}).catch(err=>{
      boot.code=["CORE","NO_TAB_ID","STORAGE","WORKER_CONNECTION","WORKER_TIMEOUT"].includes(err?.message)?err.message:"UI";
    }).finally(()=>{boot.pending=null});
    return boot.pending;
  };
  chrome.runtime.onMessage.addListener((msg,_sender,reply)=>{
    if(!["ag8-open","ag8-probe"].includes(msg?.type))return;
    const deliver=()=>{
      try{reply(boot.ready?boot.reply(msg.type==="ag8-open"):{ok:false,code:boot.code})}
      catch{reply({ok:false,code:"RENDER"})}
    };
    if(boot.pending){boot.pending.then(deliver);return true}
    deliver();
  });
  await boot.start();
})();
