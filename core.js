(() => {
  const roots=["/novelties?filters=active","/polls?filters=active","/news"];
  const paths=/^\/(?:polls\/(?:group\/)?|news\/|novelties\/)\d+$/;
  const clean=t=>(t||"").replace(/\s+/g," ").trim();
  const visible=e=>!!(e&&e.getClientRects().length&&getComputedStyle(e).visibility!=="hidden");
  const nodes=(root,css)=>root?[...root.querySelectorAll(css)].filter(visible):[];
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
      incomplete,local,state,alerts,selectedRating,available:!!(active||enabled.length),labels:enabled.map(b=>clean(b.innerText)),root};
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
  function pollView(doc){
    const main=doc.querySelector("main");
    const title=clean(nodes(main,".poll-banner__title")[0]?.innerText);
    const roots=nodes(main,"ag-poll-process");
    if(!title||roots.length!==1)return {};
    const root=roots[0],all=nodes(root,"ag-poll-question");
    const open=all.filter(b=>b.closest(".question-block")?.querySelector(".question-button_active"));
    const block=open.length===1?open[0]:all.length===1?all[0]:null;
    const question=clean(block?.querySelector("h3.text-question")?.innerText);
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
      if(step.clicked.length===a.choices.length&&t.answers[i+1]?.question===view.question)return {next:true};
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
    if(last&&/^(далее|следующий вопрос)$/i.test(label)||!last&&/^(проголосовать|завершить)$/i.test(label))return {stop:"Кнопка не соответствует шагу"};
    if(last&&!view.total&&!/^(завершить|проголосовать)$/i.test(label))return {stop:"Сайт не показал, что это последний шаг"};
    return {target:buttons[0],label,submit:true};
  }
  // Recover once only on explicit network errors, before any interaction.
  function networkFailure(doc){
    if(blocked(doc)||/captcha|капч|не робот|робот|проверка|подтвердите|слишком много запросов|доступ ограничен|авторизуйтесь/i.test(doc.body?.innerText||""))return false;
    return nodes(doc,'main [role="alert"],main .error-message,main .network-error').some(e=>
      /^(?:ошибка сети|соединение прервано|нет подключения к интернету|не удалось загрузить данные)[.!]?$/iu.test(clean(e.innerText)));
  }
  globalThis.AGroute={parseDraft,pollView,decidePoll,networkFailure,ratingLabels,planRatings,targetFor,roots,clean,visible,nodes,fresh,cards,collect,finish,scope,blocked,inspect,verdict,evidence,paths};
})();
