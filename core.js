(() => {
  const roots=["/novelties?filters=active","/polls?filters=active","/news"];
  const paths=/^\/(?:polls\/(?:group\/)?|news\/|novelties\/)\d+$/;
  const clean=t=>(t||"").replace(/\s+/g," ").trim();
  const visible=e=>!!(e&&e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden");
  const nodes=(root,css)=>root?[...root.querySelectorAll(css)].filter(visible):[];
  const individual=/^\/(?:polls|novelties|news)\/\d+$/;
  const attr=(e,name)=>e?.getAttribute?.(name)??null;
  const outsideCard='a,article,.swiper-container,[role="dialog"],[aria-modal="true"],.cdk-overlay-container,.cdk-overlay-pane,.mat-mdc-snack-bar-container';
  const shown=e=>visible(e)&&!e.closest('[hidden],[aria-hidden="true"]')&&getComputedStyle(e).visibility!=="collapse"&&
    getComputedStyle(e).opacity!=="0"&&
    e.checkVisibility?.({opacityProperty:true,visibilityProperty:true,contentVisibilityAuto:true})!==false;
  const shownNodes=(root,css)=>nodes(root,css).filter(shown);
  function pagePath(doc){
    const loc=doc?.location??globalThis.location;
    return loc&&(!loc.origin||loc.origin==="https://ag.mos.ru")?loc.pathname?.replace(/\/$/,""):null;
  }
  function marked(e){
    const states=["aria-checked","aria-pressed","aria-selected"].map(name=>attr(e,name)).filter(v=>v!==null);
    if(states.some(v=>v!=="true")||e.checked===false||e.selected===false)return false;
    return !!states.length||e.matches('input[type="checkbox"][checked],input[type="radio"][checked],option[selected]');
  }
  function controlLabel(doc,e){
    const ids=clean(attr(e,"aria-labelledby"));
    if(ids){
      const labels=ids.split(" ").map(id=>doc.getElementById?.(id));
      return labels.every(shown)?clean(labels.map(l=>l.innerText).join(" ")):"";
    }
    return clean(attr(e,"aria-label")??(e.labels?.length?[...e.labels].filter(shown).map(l=>l.innerText).join(" "):e.innerText));
  }
  function catalogFilter(doc,path){
    // The smoke only established the novelties label. Do not infer the polls label from the query string.
    if(!["/novelties",roots[0]].includes(path)||pagePath(doc)!=="/novelties")return false;
    const controls=shownNodes(doc,'input[type="checkbox"],input[type="radio"],button,[role="checkbox"],[role="radio"],[role="switch"],[role="tab"],[role="button"],[role="option"],option')
      .filter(e=>!e.closest(outsideCard)&&controlLabel(doc,e)==="Открытые");
    return controls.length===1&&marked(controls[0]);
  }
  const cat=(url,offset=0)=>({url,offset,catalog:true});
  function fresh(root){
    return {tasks:(root?[root]:roots).map(u=>cat(u)),seen:[],entries:[],running:true,archive:null};
  }
  function cards(main,path){
    const base="https://ag.mos.ru",prefix=path.split("/")[1];
    const found=new Map();
    for(const a of nodes(main,"a[href]")){
      const u=new URL(a.href,base),url=u.pathname.replace(/\/$/,"");
      if(u.origin!==base||!paths.test(url)||!url.startsWith("/"+prefix+"/")||url===path||found.has(url))continue;
      const title=clean(nodes(a,"agmui-card-title,.title,h3,h2")[0]?.innerText);
      if(!title)continue;
      const text=clean(a.innerText);
      const done=/(?:ваш голос учт[её]н|вы (?:уже )?(?:проголосовали|оценили)|голосование завершено|оценка завершена)/i.test(text);
      const reward=text.match(/\+\s*(\d+)\s*Б(?:\s|$)/iu);
      const deadline=text.match(/до (?:завершения\s*[—–-]\s*)?\d+\s+[а-яё]+(?:\s+\d{4})?/iu);
      found.set(url,{url,title,done,points:reward?+reward[1]:null,deadline:deadline?.[0]||"",catalog:url.startsWith("/polls/group/"),offset:0});
    }
    return [...found.values()];
  }
  const fixtureOrigin="http://127.0.0.1:8765",fixtureStart=fixtureOrigin+roots[1];
  const fixtureCard=/^\/polls\/(?:group\/)?\d+$(?!\s)/;
  const fixtureCatalog=/^(\/polls(?:\/group\/\d+)?)(\?filters=active(?:&page=([1-9]\d*))?)?$(?!\s)/;
  const fixturePath=url=>typeof url==="string"&&url.startsWith(fixtureOrigin+"/")?url.slice(fixtureOrigin.length):null;
  function parseFixturePollPage(doc,url=doc?.location?.href){
    const path=fixturePath(url),route=fixtureCatalog.exec(path);
    // Detached documents need the actual response URL. An attached document cannot be relabeled.
    if(!route||doc?.location&&doc.location.href!==url)return null;
    const [,catalog,filter,page]=route,index=Number(page??1);
    if((catalog==="/polls"&&!filter)||!Number.isSafeInteger(index)||page&&index<2)return null;
    const mains=doc?.querySelectorAll("main");
    if(mains?.length!==1||attr(mains[0],"data-ag9-session")!=="fixture-session")return null;
    const main=mains[0],last=attr(main,"data-ag9-last"),links=doc.querySelectorAll("[data-ag9-more]");
    if(attr(main,"data-ag9-listing")!==(catalog==="/polls"?"polls":"group")||
      !["true","false"].includes(last)||links.length!==(last==="true"?0:1))return null;
    const anchors=[...main.querySelectorAll("a")];
    let more=null;
    if(links.length){
      if(!anchors.includes(links[0])||!Number.isSafeInteger(index+1))return null;
      const href=attr(links[0],"href"),query="?filters=active&page="+(index+1);
      if(href!==query&&href!==catalog+query&&href!==fixtureOrigin+catalog+query)return null;
      more=fixtureOrigin+catalog+query;
    }
    const cards=[];
    for(const a of anchors){
      if(a===links[0])continue;
      const href=attr(a,"href"),url=fixturePath(href)??href;
      const headings=a.querySelectorAll("h3"),open=attr(a,"data-ag9-open"),done=attr(a,"data-ag9-done");
      if(!fixtureCard.test(url)&&!headings.length&&open===null&&done===null)continue;
      const title=headings.length===1?clean(headings[0].textContent):"";
      if(!fixtureCard.test(url)||!title)return null;
      const catalog=url.startsWith("/polls/group/");
      if(catalog?open!==null||done!==null:!["true","false"].includes(open)||![null,"true","false"].includes(done))return null;
      cards.push(catalog?{url,title,catalog}:{url,title,catalog,open:open==="true",done:done==="true"});
    }
    return {url,cards,more};
  }
  // Read-only protocol for W2: addPage(Document, actualUrl?) and snapshot() return the same state shape.
  // next is absolute; cards are copies, available only when every advertised page and group was read.
  function createFixturePollCollector(){
    const pending=[fixtureStart],cards=new Map(),edges=new Map();
    let error=null;
    const snapshot=()=>({status:error?"invalid":pending.length?"pending":"complete",next:error?null:pending[0]??null,
      cards:!error&&!pending.length?[...cards.values()].map(card=>({...card})):[],error});
    const fail=reason=>{error=reason;return snapshot();};
    function addPage(doc,url=doc?.location?.href){
      if(error||!pending.length)return snapshot();
      if(url!==pending[0])return fail("unexpected-page");
      const page=parseFixturePollPage(doc,url);
      if(!page)return fail("invalid-page");
      const source=fixturePath(url).split("?")[0];
      if(!edges.has(source))edges.set(source,new Set());
      const groups=edges.get(source);
      pending.shift();
      if(page.more)pending.unshift(page.more);
      for(const card of page.cards){
        const previous=cards.get(card.url);
        if(previous&&(previous.title!==card.title||previous.open!==card.open||previous.done!==card.done))return fail("conflicting-card");
        if(!previous){
          cards.set(card.url,card);
          if(card.catalog)pending.push(fixtureOrigin+card.url);
        }
        if(!card.catalog||groups.has(card.url))continue;
        // Repeated group URLs are fine if the new edge does not lead back to its source.
        const stack=[card.url],seen=new Set();
        while(stack.length){
          const group=stack.pop();
          if(group===source)return fail("group-cycle");
          if(seen.has(group))continue;
          seen.add(group);
          for(const child of edges.get(group)??[])stack.push(child);
        }
        groups.add(card.url);
      }
      return snapshot();
    }
    return {addPage,snapshot};
  }
  function collect(job,items,more){
    const source=job.tasks.shift(),batch=[];
    for(const i of items){
      if(job.seen.includes(i.url))continue;
      job.seen.push(i.url);
      if(i.done&&!i.catalog){job.entries.push({...i,state:"existing"});continue;}
      batch.push(i);
    }
    if(more&&items.length>source.offset){
      const continuation=cat(source.url,items.length);
      if(source.url==="/news")job.archive=continuation;
      else job.tasks.push(continuation);
    }
    job.tasks.unshift(...batch);
  }
  function finish(job,state,reason="",amount=null){
    const current=job.tasks.shift();
    if(current)job.entries.push({...current,state,reason,amount});
    if(!job.tasks.length)job.running=false;
  }
  const poll="ag-poll-process",novelty="agmui-rating-stars",news=".likes-block__share";
  const scope=path=>path.startsWith("/polls/")?poll:path.startsWith("/novelties/")?novelty:news;
  const reaction=/^(?:Отлично|Хорошо|Не знаю|Не очень|Плохо|Нейтрально|Отношусь нейтрально|Мне понравилось)$/i;
  const selected=b=>b.matches('[aria-pressed="true"],[aria-checked="true"],.active,.is-active,.liked,.selected');
  const positive=/(?:^|[.!?]\s+)(?:ваш голос (?:принят|учт[её]н)|вы (?:уже )?(?:проголосовали|прошли викторину|оценили(?: новость| новинку)?)|спасибо за (?:ваш голос|участие|вашу оценку)|ваша оценка (?:принята|учтена)|действие выполнено)(?:[.!\s]|$)/i;
  function evidence(lines){
    for(const value of lines){
      const raw=clean(value);
      if(!raw||raw.length>300||/ошиб|не удалось|не учт|не приня|не начисл|будет начисл|не выполн|попробуйте/i.test(raw))continue;
      const award=raw.match(/^(?:вам\s+)?начислен[оыа]?\s*[:+]?\s*(\d{1,5})\s*(?:балл(?:а|ов)?|Б)(?:[.!\s]|$)/iu);
      if(award&&Number(award[1])>0)return {reason:"Сайт сообщил о начислении",amount:+award[1]};
    }
    for(const value of lines){
      const raw=clean(value);
      if(raw.length<=180&&positive.test(raw)&&!/ошиб|не удалось|не учт|не приня|не выполн|попробуйте/i.test(raw))
        return {reason:"Сообщение сайта",amount:null};
    }
    return null;
  }
  function blocked(doc){
    return /captcha|challenge/i.test(location.pathname)||/введите (?:код|символы) с картинки|подтвердите, что вы не робот|проверка браузера|пройдите проверку безопасности/i.test(doc.body?.innerText||"")||
      nodes(doc,'iframe[title*="captcha" i],iframe[src*="captcha" i],[id*="captcha" i],[class*="captcha" i]').some(e=>e.getBoundingClientRect().height>0&&e.getBoundingClientRect().width>0)||/подтвердите, что вы не робот|доступ ограничен|проверка браузера/i.test(doc.title)||
      nodes(doc,'iframe[src*="captcha"],iframe[src*="challenge"],[role="dialog"] [class*="captcha"],.smart-captcha').length>0;
  }
  const titleSelector={polls:".poll-banner__title",novelties:".novelty-banner__title",news:".news-page__title"};
  const terminalText={
    polls:/^(?:Ваш голос (?:учт[её]н|принят)|Вы (?:уже )?(?:проголосовали|прошли викторину))[.!]?$/iu,
    novelties:/^(?:Ваша оценка (?:учтена|принята)|Вы (?:уже )?оценили новинку)[.!]?$/iu,
    news:/^(?:Ваша оценка (?:учтена|принята)|Вы (?:уже )?оценили новость)[.!]?$/iu
  };
  function pageEvidence(doc,main,path){
    if(!individual.test(path)||pagePath(doc)!==path||shownNodes(doc,"main").length!==1)return null;
    const kind=path.split("/")[1],isPoll=kind==="polls";
    const titles=shownNodes(main,titleSelector[kind]).filter(e=>!e.closest(outsideCard));
    const fields=shownNodes(main,scope(path)).filter(e=>!e.closest(outsideCard));
    if(titles.length!==1||!clean(titles[0].innerText)||fields.length>1)return null;
    const root=fields[0];
    const regions=isPoll?shownNodes(main,"ag-poll-item-page .poll-page__content").filter(e=>!e.closest(outsideCard)):[];
    if(regions.length>1||root&&regions.length&&!regions[0].contains(root))return null;
    const surface=regions[0]||root;
    if(!surface)return null;
    const ignore=outsideCard+',ag-poll-question,ag-poll-variant,button';
    const terminal=shownNodes(surface,"p,span,div,h2,h3,[role=status],[role=alert]").some(e=>
      !e.closest(ignore)&&!e.querySelector(ignore)&&terminalText[kind].test(clean(e.innerText)));
    const ratings=isPoll?[]:shownNodes(root,"button").filter(b=>!b.closest(outsideCard)&&reaction.test(clean(b.innerText))).map(b=>{
      const explicit=marked(b);
      return {label:clean(b.innerText),selected:explicit,prior:explicit||selected(b),enabled:!b.disabled&&attr(b,"aria-disabled")!=="true"};
    });
    return {path,title:clean(titles[0].innerText),surface,terminal,ratings};
  }
  function inspect(doc,path){
    const main=doc.querySelector("main"),root=nodes(main,scope(path))[0];
    const isPoll=scope(path)===poll;
    const region=nodes(main,isPoll?"ag-poll-item-page .poll-page__content":scope(path)===novelty?".novelty-page__aside-column-content":"ag-entity-social-actions-wrapper,.likes-block")[0]||root;
    const questions=isPoll?nodes(root,"ag-poll-question h3.text-question"):[];
    const active=questions.find(e=>e.closest(".question-block")?.querySelector(".question-button_active"))||questions[questions.length-1];
    const buttons=nodes(root,"button").filter(b=>reaction.test(clean(b.innerText)));
    const enabled=buttons.filter(b=>!b.disabled&&b.getAttribute("aria-disabled")!=="true");
    const progress=clean(root?.innerText).match(/вы ответили на (\d+) вопрос[а-яё]* из (\d+)/i);
    const incomplete=!!progress&&Number(progress[1])<Number(progress[2]);
    // Only read short status lines in the current control, never recommendations or the article.
    const local=nodes(region,"p,span,div,h2,h3,[role=status],[role=alert]").filter(e=>
      !e.closest("a,article,ag-poll-question,ag-poll-variant,.swiper-container,button")&&
      !e.querySelector("a,article,button,ag-poll-question")&&clean(e.innerText).length<180
    ).map(e=>clean(e.innerText)).filter(Boolean);
    const selectedRating=buttons.some(selected);
    const state=(!incomplete&&evidence(local))||null;
    const alerts=nodes(doc,'[role="dialog"],[role="alert"],[role="status"],.cdk-overlay-pane,.cdk-overlay-container,.mat-mdc-snack-bar-container').filter(e=>!e.closest("a,article,.swiper-container")).map(e=>e.innerText.trim()).filter(v=>v&&v.length<=350);
    return {focus:active||enabled[0]||null,question:clean(active?.innerText),progress:progress?.[0]||"",
      incomplete,local,state,alerts,selectedRating,available:!!(active||enabled.length),labels:enabled.map(b=>clean(b.innerText)),root,
      page:pageEvidence(doc,main,path)};
  }
  // before is the in-memory snapshot taken immediately before this attempt's action.
  function resultProof(before,after,task){
    const a=before?.page,b=after?.page,path=task?.url;
    if(!a||!b||!individual.test(path)||task.catalog||a.path!==path||b.path!==path||
      !task.title||a.title!==task.title||b.title!==task.title||!a.surface||a.surface!==b.surface||
      b.surface.isConnected===false||a.terminal!==false||after.incomplete)return null;
    if(path.startsWith("/polls/")){
      if(!before.question||!before.available||after.available||!b.terminal||
        task.answers&&task.answers.at(-1)?.question!==before.question)return null;
    }else{
      if(!ratingLabels(path).includes(task.choice)||a.ratings.some(r=>r.prior)||
        a.ratings.filter(r=>r.label===task.choice).length!==1||!a.ratings.some(r=>r.label===task.choice&&r.enabled))return null;
      const selected=b.ratings.filter(r=>r.prior);
      if(selected.length&&(selected.length!==1||selected[0].label!==task.choice))return null;
      if(selected.length===1&&selected[0].selected&&b.ratings.filter(r=>r.label===task.choice).length===1)
        return {reason:"exact-rating-selected",amount:null};
      if(!b.terminal)return null;
    }
    return {reason:"new-card-terminal",amount:null};
  }
  function verdict(data,attempt){
    const fresh=attempt?data.alerts.filter(v=>!attempt.alerts.includes(v)):[];
    const lines=fresh.flatMap(s=>s.split(/\n+/));
    if(lines.some(s=>/не удалось|ошибк|попробуйте|не выполн|подтвердите|не учт[её]н/i.test(s)))return {state:"error",reason:"Сайт показал ошибку или запрос подтверждения"};
    if(data.incomplete||!attempt&&data.available&&!data.selectedRating)return null;
    const changed=attempt?data.local.filter(x=>!attempt.local.includes(x)):[];
    const proof=attempt?evidence([...lines,...changed]):data.state;
    if(proof)return {...proof,state:attempt?"confirmed":"existing"};
    if(data.selectedRating&&!attempt)return {state:"existing",reason:"Сайт показывает выбранную оценку"};
    return null;
  }
  // Only individual choices from the displayed catalog can become a plan.
  const ratingLabels=url=>/^\/novelties\/\d+$/.test(url)?["Отлично","Хорошо","Не знаю","Не очень","Плохо"]:
    /^\/news\/\d+$/.test(url)?["Мне понравилось"]:[];
  function planRatings(source,items,choices,time){
    if(![roots[0],roots[2]].includes(source))throw Error("Выберите каталог новинок или новостей.");
    const prefix=source.split("?")[0]+"/",tasks=[],seen=new Set();
    for(const card of items){
      const pick=choices.get(card.url);
      if(!pick||!card.url.startsWith(prefix)||!card.title||card.done||seen.has(card.url)||
        pick.title!==card.title||!ratingLabels(card.url).includes(pick.label))continue;
      tasks.push({url:card.url,title:card.title,choice:pick.label,points:card.points||null});
      seen.add(card.url);
    }
    if(!tasks.length||tasks.length!==choices.size)throw Error("Состав списка изменился. Откройте его заново.");
    return {tasks,entries:[],seen:[...seen],running:true,source,expires:time+3600000};
  }
  function targetFor(doc,path,t){
    if(path!==t.url||!ratingLabels(path).includes(t.choice)||blocked(doc))return {stop:"Адрес, оценка или доступ изменились"};
    const main=doc.querySelector("main"),isNews=path.startsWith("/news/");
    const titles=nodes(main,isNews?".news-page__title":".novelty-banner__title");
    if(!titles.length)return {};
    if(titles.length!==1||clean(titles[0].innerText)!==t.title)return {stop:"Заголовок изменился"};
    const fields=nodes(main,scope(path));
    if(!fields.length)return {};
    if(fields.length!==1||fields[0].closest("a,.swiper-container"))return {stop:"Несколько блоков оценок или рекомендация"};
    const buttons=nodes(fields[0],"button");
    if(buttons.some(selected))return {stop:"На странице уже есть оценка"};
    const matches=buttons.filter(b=>clean(b.innerText)===t.choice);
    if(matches.length>1)return {stop:"Две одинаковые кнопки"};
    if(!matches.length||matches[0].disabled||matches[0].getAttribute("aria-disabled")==="true")return {};
    if(nodes(doc,'[role=dialog],[aria-modal=true],.cdk-overlay-backdrop').length)return {stop:"Мешает окно сайта"};
    return {button:matches[0]};
  }
  // Typed decisions are scoped by the full path, title and question.
  function parseDraft(text){
    const cards=new Map();
    for(const [index,line] of text.split(/\r?\n/).entries()){
      if(!line.trim())continue;
      const fail=reason=>{throw Error("Строка "+(index+1)+". "+reason)};
      const [address,title,value,answer,...rest]=line.split(/\t|\|/).map(clean);
      const url=address.replace(/^https:\/\/ag\.mos\.ru\//,"/").replace(/\/$/,"");
      if(!/^\/(?:polls|novelties|news)\/\d+$/.test(url)||!title||!value||rest.length)fail("Нужны адрес карточки, название и решение.");
      let card=cards.get(url);
      if(card&&card.title!==title)fail("У одного адреса разные названия.");
      if(url.startsWith("/polls/")){
        if(!answer)fail("Для опроса укажите вопрос и точный ответ.");
        if(!card)card={url,title,answers:[]};
        const choices=answer.split(" +++ ").map(clean);
        if(choices.some(x=>!x)||new Set(choices).size!==choices.length)fail("Пустой или повторный вариант.");
        if(card.answers.some(a=>a.question===value))fail("Повтор вопроса. Варианты разделяются пробелом, +++ и пробелом.");
        card.answers.push({question:value,choices});
      }else{
        if(card||answer!==undefined||!ratingLabels(url).includes(value))fail("Проверьте подпись оценки и повторы адреса.");
        card={url,title,choice:value};
      }
      cards.set(url,card);
    }
    if(!cards.size)throw Error("Пока нет решений.");
    return [...cards.values()];
  }
  function previewPlan(cards,decisions=[],categoryRules=[]){
    return cards.map(card=>{
      const {choice,answers,...item}=card;
      const row=(state,reason,payload)=>({...item,state,reason,...payload});
      const skip=reason=>row("skipped",reason);
      if(card.catalog||/^\/polls\/group\//.test(card.url))return skip("group");
      if(!individual.test(card.url)||typeof card.title!=="string"||!card.title.trim())return skip("invalid-card");
      if(cards.filter(c=>c.url===card.url).length!==1)return skip("duplicate-card");
      if(card.done===true)return row("already-done","already-done");
      if(card.open!==true)return skip(card.open===false?"not-open":"open-unverified");
      const exact=decisions.filter(d=>d?.url===card.url);
      const labels=ratingLabels(card.url);
      if(exact.length>1)return skip("duplicate-decision");
      if(exact.length){
        const decision=exact[0];
        if(decision.title!==card.title)return skip("title-mismatch");
        if(labels.length){
          if(!labels.includes(decision.choice))return skip("invalid-choice");
          return row("validated","exact-decision",{choice:decision.choice});
        }
        if(!Array.isArray(decision.answers)||!decision.answers.length||
          decision.answers.some(a=>typeof a?.question!=="string"||!a.question.trim()||!Array.isArray(a.choices)||!a.choices.length||
            a.choices.some(c=>typeof c!=="string"||!c.trim())||new Set(a.choices).size!==a.choices.length)||
          new Set(decision.answers.map(a=>a.question)).size!==decision.answers.length)return skip("invalid-answers");
        return row("validated","exact-decision",{answers:decision.answers.map(a=>({question:a.question,choices:[...a.choices]}))});
      }
      if(!labels.length||typeof card.category!=="string"||!card.category.trim())return skip("no-decision");
      const rules=categoryRules.filter(r=>r?.category===card.category);
      if(rules.length>1)return skip("ambiguous-category");
      if(!rules.length)return skip("no-decision");
      if(!labels.includes(rules[0].label))return skip("invalid-choice");
      return row("validated","category-rule",{choice:rules[0].label});
    });
  }
  function pollView(doc){
    const main=doc.querySelector("main");
    const title=clean(nodes(main,".poll-banner__title")[0]?.innerText);
    const roots=nodes(main,"ag-poll-process");
    if(!title||roots.length!==1)return {};
    const root=roots[0],all=shownNodes(root,"ag-poll-question");
    // Expanded and collapsed question hosts can share the same active marker.
    const candidates=all.map(block=>({block,headings:shownNodes(block,"h3.text-question")}))
      .filter(({block,headings})=>headings.length===1&&
        (all.length===1||block.closest(".question-block")?.querySelector(".question-button_active")));
    if(candidates.length!==1)return {title};
    const {block,headings:[heading]}=candidates[0];
    const question=clean(heading.innerText);
    if(!question)return {title};
    const options=[];
    for(const row of nodes(block,"ag-poll-variant")){
      if(row.querySelector("ag-poll-answer-input-text"))continue;
      const input=row.querySelector("input"),label=clean(row.querySelector(".text")?.innerText);
      if(input&&label&&["radio","checkbox"].includes(input.type))options.push({label,input});
    }
    const progress=clean(root.innerText).match(/вы ответили на (\d+) вопрос[а-яё]* из (\d+)/iu);
    const stepButtons=nodes(root,"button").filter(b=>/^Вопрос \d+$/i.test(clean(b.innerText)));
    const total=progress?Number(progress[2]):stepButtons.length||null;
    const current=stepButtons.find(b=>b.matches(".question-button_active"));
    const index=current?Number(clean(current.innerText).split(" ")[1])-1:null;
    return {title,root,question,options,total,index};
  }
  function decidePoll(doc,path,t,step){
    if(blocked(doc)||path!==t.url||!/^\/polls\/\d+$/.test(path))return {pause:"Проверьте страницу сайта"};
    if(nodes(doc,'[role=dialog],[aria-modal=true],.cdk-overlay-backdrop').length)return {pause:"Проверьте открытое окно сайта"};
    const view=pollView(doc),i=step.i,a=t.answers[i];
    if(view.title&&view.title!==t.title)return {stop:"У опроса изменилось название"};
    if(!view.question||!view.options.length)return {};
    if(!a)return {stop:"Нет решения для этого шага"};
    if(view.total&&view.total!==t.answers.length)return {stop:"В плане и на сайте разное количество вопросов"};
    if(view.question!==a.question){
      if(step.submitted&&step.clicked.length===a.choices.length&&t.answers[i+1]?.question===view.question&&
        (view.index===null||view.index===i+1))return {next:true};
      return {stop:"Вопрос отличается от сохранённого"};
    }
    if(view.index!==null&&view.index!==i)return {stop:"Изменился номер вопроса"};
    const wanted=a.choices.map(name=>view.options.filter(o=>o.label===name));
    if(wanted.some(group=>group.length!==1))return {stop:"Ответ отсутствует или неоднозначен"};
    if(wanted.length>1&&wanted.some(([o])=>o.input.type!=="checkbox"))return {stop:"Нельзя выбрать несколько ответов"};
    if(view.options.some(o=>o.input.checked&&!a.choices.includes(o.label)))return {stop:"На сайте уже выбрано другое значение"};
    if(step.submitted)return {};
    for(const [option] of wanted){
      if(step.clicked.includes(option.label)){
        if(!option.input.checked)return {};
        continue;
      }
      if(option.input.disabled||option.input.getAttribute("aria-disabled")==="true")return {};
      return option.input.checked?{known:option.label}:{target:option.input,label:option.label};
    }
    const area=view.root.closest("ag-poll-item-page .poll-page__content")||view.root;
    const last=i===t.answers.length-1;
    const buttons=nodes(area,"button").filter(b=>!b.disabled&&b.getAttribute("aria-disabled")!=="true"&&
      !b.closest("a,.swiper-container,ag-poll-variant")&&/^(завершить|проголосовать|отправить ответ|ответить|далее|следующий вопрос)$/i.test(clean(b.innerText)));
    if(buttons.length!==1)return {};
    const label=clean(buttons[0].innerText);
    const next=/^(далее|следующий вопрос)$/i.test(label);
    if(last===next)return {stop:"Кнопка не соответствует шагу"};
    if(last&&!view.total&&!/^(завершить|проголосовать)$/i.test(label))return {stop:"Сайт не показал, что это последний шаг"};
    return {target:buttons[0],label,submit:true};
  }
  // Recover once only on explicit network errors, before any interaction.
  function networkFailure(doc){
    if(blocked(doc)||/captcha|капч|не робот|робот|проверка|подтвердите|слишком много запросов|доступ ограничен|авторизуйтесь/i.test(doc.body?.innerText||""))return false;
    return nodes(doc,'main [role="alert"],main .error-message,main .network-error').some(e=>
      /^(?:ошибка сети|соединение прервано|нет подключения к интернету|не удалось загрузить данные)[.!]?$/iu.test(clean(e.innerText)));
  }
  globalThis.AGroute={createFixturePollCollector,catalogFilter,previewPlan,resultProof,parseDraft,pollView,decidePoll,networkFailure,ratingLabels,planRatings,targetFor,roots,clean,visible,nodes,fresh,cards,collect,finish,scope,blocked,inspect,verdict,evidence,paths};
})();
