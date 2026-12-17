'use strict';
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {test}=require('node:test');
const {Script,runInNewContext}=require('node:vm');
const {readFileSync}=require('node:fs');
const {createStand,host,port,origin}=require('./stand.cjs');
const createCollector=runInNewContext(readFileSync(require.resolve('../core.js'),'utf8')+'\nAGroute.createFixturePollCollector');

// Model only the DOM selectors used by the collector, against the stand's literal HTML.
function listingDocument(html){
  const node=(attrs,selectors={})=>({
    getAttribute:name=>attrs.match(new RegExp('(?:^|\\s)'+name+'="([^"]*)"'))?.[1]??null,
    querySelectorAll:selector=>selectors[selector]??[],
  });
  const [,attrs,body]=html.match(/<main([^>]*)>([\s\S]*?)<\/main>/);
  const tags=[...body.matchAll(/<a([^>]*)>(.*?)<\/a>/g)];
  const anchors=tags.map(([,attrs,body])=>node(attrs,{h3:[...body.matchAll(/<h3>(.*?)<\/h3>/g)].map(([,textContent])=>({textContent}))}));
  return node('',{main:[node(attrs,{a:anchors})],
    '[data-ag9-more]':anchors.filter((_,i)=>/\sdata-ag9-more(?:\s|$)/.test(tags[i][1]))});
}

test('synthetic catalog exposes pages, group nesting, card state, questions and safe retry semantics',async()=>{
  const server=createStand({loseResponse:'/polls/12'});server.listen(port,host);await once(server,'listening');
  const get=path=>fetch(origin+path);const post=(path,value,from=origin)=>fetch(origin+'/__fixture/submit',{method:'POST',headers:{Origin:from,'Content-Type':'application/json'},body:JSON.stringify({path,value})});
  const state=async()=>await (await get('/__fixture/state')).json();
  try{
    const first=await (await get('/polls?filters=active')).text();assert.match(first,/data-ag9-session="fixture-session"/);assert.match(first,/href="\/polls\/group\/7"/);assert.match(first,/data-ag9-more href="\/polls\?filters=active&page=2"/);
    assert.match(first,/data-ag9-open="false"/);assert.match(first,/data-ag9-done="false"/);
    const second=await (await get('/polls?filters=active&page=2')).text();assert.match(second,/Опрос из двух шагов/);assert.match(second,/Уже пройденный опрос/);assert.doesNotMatch(second,/data-ag9-more/);
    const groupPages=[];let groupUrl='/polls/group/7';for(let pageIndex=1;pageIndex<=2;pageIndex++){const response=await get(groupUrl);assert.equal(response.status,200);const groupHtml=await response.text();groupPages.push(groupHtml);const more=groupHtml.match(/<a data-ag9-more href="([^"]+)"/);if(!more)break;const next=new URL(more[1],origin);assert.equal(Number(next.searchParams.get('page')),pageIndex+1);groupUrl=next.pathname+next.search;}assert.equal(groupPages.length,2);assert.match(groupPages[0],/href="\/polls\/15"/);assert.match(groupPages[0],/data-ag9-more/);assert.match(groupPages[1],/href="\/polls\/15"/);assert.doesNotMatch(groupPages[1],/data-ag9-more/);assert.doesNotMatch(groupPages[1],/page=1/);
    const html=await (await get('/polls/14')).text();assert.match(html,/data-ag9-open="true" data-ag9-done="true"/);assert.match(html,/<script type="application\/json" id="ag9-fixture-questions">/);assert.deepEqual(JSON.parse(html.match(/id="ag9-fixture-questions">([^<]+)/)[1]).map(q=>q.question),['Выберите вариант']);
    assert.match(first,/<main [^>]*data-ag9-listing="polls" data-ag9-last="false"/);
    assert.match(second,/<main [^>]*data-ag9-listing="polls" data-ag9-last="true"/);
    assert.match(groupPages[0],/<main [^>]*data-ag9-listing="group" data-ag9-last="false"/);
    assert.match(groupPages[1],/<main [^>]*data-ag9-listing="group" data-ag9-last="true"/);
    assert.match(html,/<main data-ag9-session="fixture-session"/);
    assert.doesNotMatch(html,/data-ag9-(?:listing|last)/);

    const paths=['/polls?filters=active','/polls?filters=active&page=2','/polls/group/7','/polls/group/7?filters=active&page=2'];
    const pages=[first,second,...groupPages];
    const collect=substitutions=>{
      const collector=createCollector();
      for(const [i,page] of pages.entries()){
        assert.equal(collector.snapshot().next,origin+paths[i]);
        const result=collector.addPage(listingDocument(substitutions[i]??page),origin+paths[i]);
        if(result.status!=='pending')return result;
      }
      return collector.snapshot();
    };
    assert.equal(collect({}).status,'complete');
    for(const substitutions of [{1:html},{2:groupPages[0].replace(' data-ag9-more','')}]){
      const result=collect(substitutions);
      assert.equal(result.status,'invalid');assert.equal(result.error,'invalid-page');
      assert.equal(result.next,null);assert.equal(result.cards.length,0);
    }

    const activeNovelty=await (await get('/novelties?filters=active')).text();assert.match(activeNovelty,/aria-checked="true"/);assert.doesNotMatch(activeNovelty,/Закрытая новинка/);
    new Script(await (await get('/fixture.js')).text());assert.deepEqual((await state()).attempts,[]);
    assert.equal((await post('/polls/11',[['Север']],'https://outside.invalid')).status,403);assert.equal((await post('/polls/13',[['А']])).status,422);assert.equal((await post('/polls/14',[['А']])).status,422);
    assert.equal((await post('/polls/11',[['Север']])).status,200);assert.equal((await post('/polls/11',[['Юг']])).status,409);assert.equal((await post('/novelties/21','Хорошо')).status,200);
    await assert.rejects(post('/polls/12',[['Утро'],['Суббота','Воскресенье']]));assert.equal((await post('/polls/12',[['Вечер'],['Пятница']])).status,409);
    const after=await state();assert.deepEqual(after.accepted['/polls/12'],[['Утро'],['Суббота','Воскресенье']]);assert.deepEqual(after.attempts.filter(x=>x.path==='/polls/12').map(x=>x.status),[200,409]);
    assert.deepEqual(after.accepted,{'/polls/11':[['Север']],'/novelties/21':'Хорошо','/polls/12':[['Утро'],['Суббота','Воскресенье']]});
  }finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
});
