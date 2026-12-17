'use strict';

// Synthetic pages only: no proxy, external network requests or real account data.
const {createServer}=require('node:http');
const host='127.0.0.1', port=8765, origin='http://'+host+':'+port;
const cards={
  '/polls/11':{title:'Опрос стенда',questions:[{question:'Выберите направление',type:'radio',options:['Север','Юг']}]},
  '/polls/12':{title:'Опрос из двух шагов',questions:[{question:'Выберите время',type:'radio',options:['Утро','Вечер']},{question:'Выберите дни',type:'checkbox',options:['Суббота','Воскресенье','Пятница']}]},
  '/polls/13':{title:'Закрытый опрос',closed:true,questions:[{question:'Выберите вариант',type:'radio',options:['А','Б']}]},
  '/polls/14':{title:'Уже пройденный опрос',done:true,questions:[{question:'Выберите вариант',type:'radio',options:['А','Б']}]},
  '/polls/15':{title:'Опрос отдельной группы',questions:[{question:'Выберите вариант группы',type:'radio',options:['Первый','Второй']}]},
  '/novelties/21':{title:'Парк стенда',category:'Досуг',ratings:['Отлично','Хорошо','Не знаю','Не очень','Плохо']},
  '/novelties/22':{title:'Закрытая новинка',category:'Досуг',closed:true},
};
const main='<main data-ag9-session="fixture-session"';
const json=value=>JSON.stringify(value).replaceAll('<','\u003c');
function shell(body){
  return '<!doctype html><html lang="ru"><meta charset="utf-8"><title>Локальный стенд АГ</title>'+
    '<style>body{font:18px system-ui;margin:2rem;color:#172734} nav,a,button,label{margin:.4rem}main{display:block;max-width:48rem}ag-poll-item-page,ag-poll-process,ag-poll-question,ag-poll-variant,agmui-rating-stars{display:block;margin:.4rem}</style>'+
    '<nav><a href="/polls?filters=active">Опросы</a><a href="/novelties?filters=active">Новинки</a></nav>'+body+'</html>';
}
function cardLink(path){const c=cards[path],closed=!!c.closed,done=!!c.done;
  return '<a href="'+path+'" data-ag9-open="'+!closed+'" data-ag9-done="'+done+'"><h3>'+c.title+'</h3>'+(closed?'Опрос закрыт':done?'Уже пройден':'до завершения 21 декабря')+'</a>';
}
function catalog(path,url){
  const active=url.searchParams.get('filters')==='active', page=Number(url.searchParams.get('page')||'1');
  const novelty=path==='/novelties',last=page!==1;
  const listing=novelty?'':' data-ag9-listing="polls" data-ag9-last="'+last+'"';
  let body;
  if(novelty){const rows=['/novelties/21','/novelties/22'].filter(p=>!active||!cards[p].closed);body=rows.map(p=>'<a href="'+p+'" data-ag9-open="'+!cards[p].closed+'" data-ag9-done="false"><h3>'+cards[p].title+'</h3></a>').join('');}
  else if(!last){body=cardLink('/polls/11')+cardLink('/polls/13')+'<a href="/polls/group/7"><h3>Группа опросов района</h3></a><a data-ag9-more href="/polls?filters='+ (active?'active':'all') +'&page=2"><h3>Показать ещё</h3></a>';}
  else if(page===2){body=cardLink('/polls/12')+cardLink('/polls/14');}
  return shell(main+listing+'><h1>Каталог стенда</h1><a href="'+path+'?filters=all">Все</a><button type="button" role="checkbox" aria-checked="'+active+'" onclick="location.search=&quot;filters=active&quot;">Открытые</button>'+body+'</main>');
}
function group(url){
  const active=url.searchParams.get('filters')==='active',last=Number(url.searchParams.get('page')||'1')!==1;
  const item=(!active||!cards['/polls/15'].closed)?cardLink('/polls/15'):'';
  const more=last?'':'<a data-ag9-more href="/polls/group/7?filters=active&page=2">Показать ещё</a>';
  return shell(main+' data-ag9-listing="group" data-ag9-last="'+last+'"><h1>Группа опросов района</h1>'+item+more+'</main>');
}
function detail(path,card,prior){
  const heading='<h1 class="'+(card.questions?'poll-banner__title':'novelty-banner__title')+'">'+card.title+'</h1>';
  const data='<script type="application/json" id="ag9-fixture-data">'+json({path,card,prior:prior??null})+'</script>';
  const questions=card.questions?'<script type="application/json" id="ag9-fixture-questions">'+json(card.questions)+'</script>':'';
  const surface=card.questions?'<ag-poll-item-page><section class="poll-page__content"><ag-poll-process></ag-poll-process><p role="status" id="result"></p></section></ag-poll-item-page>':'<agmui-rating-stars><p role="status" id="result"></p></agmui-rating-stars>';
  return shell(main+' data-ag9-open="'+!card.closed+'" data-ag9-done="'+!!(card.done||prior)+'">'+heading+surface+questions+'</main>'+data+'<script src="/fixture.js"></script>');
}
function client(){
  const {path,card,prior}=JSON.parse(document.getElementById('ag9-fixture-data').textContent),result=document.getElementById('result');
  const el=(name,text)=>Object.assign(document.createElement(name),{textContent:text??''});let busy=false,i=0;const answers=[];
  async function submit(value,apply){if(busy)return;busy=true;try{const response=await fetch('/__fixture/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path,value})});if(!response.ok){result.textContent='Не удалось отправить';return}apply(value)}catch{result.textContent=''} }
  if(card.questions){const process=document.querySelector('ag-poll-process');function done(){process.replaceChildren();result.textContent='Ваш голос учтён'}
    function render(){const q=card.questions[i],block=el('ag-poll-question'),title=el('h3',q.question),inputs=[];title.className='text-question';block.append(title);
      for(const option of q.options){const row=el('ag-poll-variant'),label=el('label'),input=el('input'),caption=el('span',option);Object.assign(input,{type:q.type,name:'option',value:option});caption.className='text';input.setAttribute('data-ag9-action','option');inputs.push(input);label.append(input,caption);row.append(label);block.append(row)}
      const next=el('button',i+1===card.questions.length?'Проголосовать':'Далее');next.type='button';next.disabled=true;next.setAttribute('data-ag9-action','submit');for(const input of inputs)input.addEventListener('change',()=>{next.disabled=!inputs.some(x=>x.checked)});
      next.addEventListener('click',()=>{const selected=inputs.filter(x=>x.checked).map(x=>x.value);if(!selected.length||busy)return;answers[i]=selected;if(i+1===card.questions.length)void submit(answers,done);else{i++;render()}});process.replaceChildren(el('p','Вы ответили на '+i+' вопросов из '+card.questions.length),block,next)}
    if(card.closed&&!prior&&!card.done){process.replaceChildren();result.textContent='Опрос закрыт'}else if(prior||card.done)done();else render();
  }else if(card.closed){result.textContent='Оценка завершена'}else{const stars=document.querySelector('agmui-rating-stars'),buttons=card.ratings.map(label=>el('button',label));function selected(value){for(const b of buttons){b.setAttribute('aria-pressed',String(b.textContent===value));b.disabled=true}result.textContent='Ваша оценка принята'}for(const button of buttons){button.type='button';button.setAttribute('aria-pressed','false');button.setAttribute('data-ag9-action','rating');button.addEventListener('click',()=>{void submit(button.textContent,selected)});stars.append(button)}if(prior)selected(prior)}
}
function valid(card,value){if(!card||card.closed||card.done)return false;if(card.ratings)return card.ratings.includes(value);return Array.isArray(value)&&value.length===card.questions.length&&card.questions.every((q,i)=>{const v=value[i];return Array.isArray(v)&&v.length>0&&(q.type!=='radio'||v.length===1)&&new Set(v).size===v.length&&v.every(x=>q.options.includes(x))})}
function createStand({loseResponse}={}){
 const attempts=[],accepted=new Map();return createServer(async(req,res)=>{const send=(status,body,type='text/plain; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)};
  if(req.headers.host!==host+':'+port||!req.url?.startsWith('/')||req.url.startsWith('//'))return send(403,'Local fixture only');const url=new URL(req.url,origin),path=url.pathname;
  try{if(req.method==='GET'){if(path==='/__fixture/state')return send(200,json({attempts,accepted:Object.fromEntries(accepted)}),'application/json');if(path==='/fixture.js')return send(200,'('+client.toString()+')();','text/javascript; charset=utf-8');if(path==='/polls'||path==='/novelties')return send(200,catalog(path,url),'text/html; charset=utf-8');if(path==='/polls/group/7')return send(200,group(url),'text/html; charset=utf-8');if(Object.hasOwn(cards,path))return send(200,detail(path,cards[path],accepted.get(path)),'text/html; charset=utf-8');return send(404,'Unknown fixture')}
   if(req.method!=='POST'||path!=='/__fixture/submit'||req.headers.origin!==origin||req.headers['content-type']!=='application/json')return send(403,'Local fixture only');let body='';for await(const chunk of req){body+=chunk;if(body.length>4096)return send(413,'Too large')}const record=JSON.parse(body),target=record?.path,value=record?.value,card=Object.hasOwn(cards,target)?cards[target]:null;const status=!valid(card,value)?422:accepted.has(target)?409:200;attempts.push({path:card?target:null,status});if(status!==200)return send(status,'Not accepted');accepted.set(target,value);if(loseResponse===target)return res.destroy();return send(200,'Accepted')
  }catch{return send(400,'Invalid fixture request')}})}
if(require.main===module)createStand({loseResponse:process.env.AG_FIXTURE_LOST}).listen(port,host,()=>console.log('АГ fixture: '+origin+'/polls?filters=active'));
module.exports={createStand,host,port,origin};
