"use strict";
(()=>{
 const $=id=>document.getElementById(id);
 const address="https://ag.mos.ru/novelties?filters=active";
 const welcome=location.search==="?welcome";
 $("welcome").hidden=!welcome;
 const manifest=chrome.runtime.getManifest();
 const version=manifest.version;
 $("version").textContent=version;
 const site="https://ag.mos.ru",fixture="http://127.0.0.1:8765";
 const origins=manifest.host_permissions?.includes("http://127.0.0.1/*")?[fixture]:[site];
 let report="",active=false;
 function status(title,text,code="",type="ok"){
   $("state").textContent=title;$("state").dataset.type=type;
   $("info").textContent=text;$("problem").textContent=code;$("problem").hidden=!code;
   report=["АГ "+version,title,text,code].filter(Boolean).join("\n");
 }
 function deadline(p,ms=6000){
   let timer;
   return Promise.race([p,new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("TIMEOUT")),ms))]).finally(()=>clearTimeout(timer));
 }
 async function run(mode){
   if(active)return;active=true;
   $("show").disabled=$("retry").disabled=true;
   $("show").textContent="Открыть панель АГ";
   status("Подключение…","Проверяю доступ к вкладке.");
   let stage="TABS";
   deadline(chrome.runtime.sendMessage({type:"ag8-health"}),4000).then(r=>{
     $("worker").textContent=r?.ok?"Фоновый процесс и хранилище доступны":"Хранилище недоступно · STORAGE";
   }).catch(()=>{$("worker").textContent="Фоновый процесс не отвечает · WORKER"});
   try{
     const [here]=await deadline(chrome.tabs.query({active:true,currentWindow:true}));
     const ag=t=>{try{return origins.includes(new URL(t.url).origin)}catch{return false}};
     let tab=ag(here)?here:null;
     if(!tab){
       const candidates=await deadline(chrome.tabs.query({currentWindow:true,url:origins.map(origin=>origin===fixture?"http://127.0.0.1/*":origin+"/*")}));
       const allowed=candidates.filter(ag);
       if(allowed.length>1){
         status("Открыто несколько вкладок АГ","Перейдите на нужную вкладку и нажмите значок расширения ещё раз.");return;
       }
       if(allowed.length===1)tab=allowed[0];
     }
     if(!tab){
       if(mode==="show"){
         await chrome.tabs.create({url:address});
         if(welcome)window.close();
         return;
       }
       $("show").textContent="Открыть городские новинки";
       status("Окно расширения работает","Откройте сайт. Если он уже открыт, разрешите расширению доступ к ag.mos.ru в настройках Chrome.","NO_TAB","warn");return;
     }
     stage="PANEL";
     const ask=()=>deadline(chrome.tabs.sendMessage(tab.id,{type:mode==="probe"?"ag8-probe":"ag8-open"},{frameId:0}));
     let result;
     try{result=await ask()}catch(e){if(mode==="probe")throw e}
     if(!result?.ok&&mode!=="probe"){
       stage="INJECT";
       await deadline(chrome.scripting.executeScript({target:{tabId:tab.id},files:["core.js","panel.js"]}),10500);
       stage="RECONNECT";result=await ask();
     }
     if(!result?.ok){
       status("Нет связи с панелью","Нажмите «Переподключить». Если ошибка повторится, скопируйте отчёт.",stage+" · "+(result?.code||"NOT_READY"),"warn");return;
     }
     const info=result.blocked?"На странице проверка. Завершите её самостоятельно.":!result.main?"Страница ещё загружается. Панель уже доступна.":result.fixture?"Локальный стенд с синтетическими карточками.":"Доступны черновик и предпросмотр. Автоотправка на АГ отключена.";
     status("Панель подключена",info,"AG "+result.version+" · "+(result.blocked?"CHECK":result.main?"READY":"WAIT_SITE"));
     if(mode!=="probe"){
       if(welcome||here?.id!==tab.id)await chrome.tabs.update(tab.id,{active:true});
       window.close();
     }
   }catch(e){
     const raw=String(e.message||e);
     const fail=/cannot access|missing host permission|extensions gallery|permission/i.test(raw)?"ACCESS":/receiving end|establish connection/i.test(raw)?"NO_LISTENER":/TIMEOUT/.test(raw)?"TIMEOUT":/closed|no tab/i.test(raw)?"TAB_CHANGED":"START";
     const explain=fail==="ACCESS"?"Разрешите расширению доступ к ag.mos.ru в Chrome.":fail==="NO_LISTENER"?"Нажмите «Открыть панель АГ». Скрипты подключатся к уже открытой странице.":fail==="TAB_CHANGED"?"Вкладка изменилась. Откройте меню ещё раз.":"Проверьте подключение к сайту и нажмите «Переподключить».";
     status("Расширение открыто, панель недоступна",explain,stage+" · "+fail,"warn");
   }finally{active=false;$("show").disabled=$("retry").disabled=false}
 }
 $("show").onclick=()=>run("show");
 $("retry").onclick=()=>run("repair");
 $("copy").onclick=async()=>{
   const data=report+"\n"+$("worker").textContent;
   try{await navigator.clipboard.writeText(data);$("copy").textContent="Скопировано"}
   catch{$("problem").hidden=false;$("problem").textContent=data}
 };
 run("probe");
})();
