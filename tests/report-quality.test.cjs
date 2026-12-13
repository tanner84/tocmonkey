const { test } = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const q = require('../netlify/functions/_report-quality');
const FIXED = Date.parse('2026-12-12T20:00:00Z');
const H = 3600000;
const item=(name,h,url='https://example.test/'+name)=>({source:'Archive fixture',sourceHandle:'USNI',title:name,url,pubDate:new Date(FIXED-h*H).toISOString(),desc:'Public meeting record.'});
const fixtures = [item('source-one',1),item('source-two',2),item('source-three',3),
  item('source-one',3,'https://example.test/source-one?utm_source=rss'),
  item('stale-input',25),item('future-input',-1),{...item('undated-input',1),pubDate:''},
  item('invalid-url',1,'javascript:alert(1)')];
const coded = (area,count)=>JSON.stringify({items:Array.from({length:count},(_,i)=>({sourceId:area+'-'+(i+1),text:'The commission published public update '+(i+1)+'.'}))});
const nowClass = Date;
const cases = [
 ['sigactbrief','NORTHCOM',2],
 ['sigactsummary','EUCOM',3],
 ['tocsitrep',null,null],
 ['maritimesitrep',null,null],
 ['ocgbrief',null,null],
];
function sandbox(name, {verify='SKIP', verifyThrows=false, inputs=fixtures, area='EUCOM', generator, cached, stopUnknown=true}={}){
  const main=Module._load, oldFetch=global.fetch, oldDate=global.Date, oldWarn=console.warn;
  const oldEnv = {...process.env};
  const stats={calls:[],posts:[],requests:[],writes:[],diagnostics:[]};
  let phase=0;
  global.Date=class extends oldDate{constructor(...args){super(...(args.length?args:[FIXED]));}static now(){return FIXED;}};
  console.warn=(...args)=>stats.diagnostics.push(args.join(' '));
  process.env.FACEBOOK_PAGE_ID='offline-fixture';
  process.env.FACEBOOK_ACCESS_TOKEN='offline-fixture';
  delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
  process.env.URL='https://offline.example.test';
  Module._load=function(request,parent,isMain){
    if(request==='@netlify/blobs')return {getStore:()=>({get:async()=>cached??null,set:async(...v)=>{stats.writes.push(v)},setJSON:async(...v)=>{stats.writes.push(v)}})};
    if(request==='./_openai')return {DEFAULT_MODEL:'fixture',generateText:async(options)=>{
      stats.calls.push(options.prompt);
      if(generator)return generator(options,phase++);
      if(phase++===0)return {text:name==='ocgbrief'?'POST_BEGIN\n- Demo reported outcome\nPOST_END\nSOURCES_BEGIN\nDemo public reporting\nSOURCES_END':'Unverified synthetic draft'};
      if(verifyThrows) throw new Error('simulated verifier timeout');
      return {text:verify};
    }};
    return main.call(this,request,parent,isMain);
  };
  global.fetch=async(input,opts)=>{
    const u=new URL(String(input));
    stats.requests.push(u.href);
    if(u.hostname==='graph.facebook.com'){
      stats.posts.push(JSON.parse(opts.body).message);
      return {ok:true,json:async()=>({id:'fixture_post_id'})};
    }
    if(u.hostname==='offline.example.test'&&u.pathname==='/.netlify/functions/rss'){
      const v=name==='sigactsummary'&&u.searchParams.get('cocom')!==area?[]:inputs;
      return {ok:true,json:async()=>v};
    }
    if(stopUnknown)throw new Error('No network allowed in tests');
    return {ok:false};
  };
  const path=require.resolve('../netlify/functions/'+name);
  delete require.cache[path];
  const handler=require(path);
  return {handler,stats,cleanup(){
    Module._load=main;global.fetch=oldFetch;global.Date=oldDate;console.warn=oldWarn;
    for(const k of ['FACEBOOK_PAGE_ID','FACEBOOK_PAGE_ACCESS_TOKEN','FACEBOOK_ACCESS_TOKEN','URL']){
      if(oldEnv[k]===undefined)delete process.env[k];else process.env[k]=oldEnv[k];
    }
    delete require.cache[path];
  }};
}
// No real networks, provider calls, publishing, or production storage.
test('candidate packet uses one canonical URL, real dates, and the exact preceding 24 hours',()=>{
  const rows=q.datedSources(fixtures,'EUCOM',FIXED);
  assert.deepEqual(rows.map(x=>x.id),['EUCOM-1','EUCOM-2','EUCOM-3']);
  assert.ok(rows.every(x=>x.published.endsWith('Z')));
  assert.equal(q.datedSources([item('boundary',24)],'EUCOM',FIXED).length,1);
});
test('a fabricated ID or model-provided URL cannot be published',()=>{
  const args={min:1,max:5,digest:false,header:'header',footer:'footer'};
  const source=q.datedSources(fixtures,'EUCOM',FIXED);
  for(const review of ['junk',coded('CENTCOM',2),JSON.stringify({items:[{sourceId:'EUCOM-1',text:'https://bad.example/a'}]})])
    assert.equal(q.verifiedReport(review,source,args),null);
});
test('duplicate source or claim is not counted twice',()=>{
  const good=JSON.parse(coded('EUCOM',2));
  good.items.push(good.items[0],{sourceId:'EUCOM-3',text:good.items[1].text});
  const out=q.verifiedReport(JSON.stringify(good),q.datedSources(fixtures,'EUCOM',FIXED),{min:2,max:6,digest:false,header:'h',footer:'f'});
  assert.equal((out.match(/Source: /g)||[]).length,2);
});
for(const [name,area,min] of cases){
  test(name+': verifier exception holds, never calls the publisher',async()=>{
    const m=sandbox(name,{verifyThrows:true});
    try{
      const res=await m.handler.handler();
      assert.equal(JSON.parse(res.body).reason,'verification_unavailable');
      assert.equal(res.statusCode,503);assert.equal(m.stats.calls.length,2);
      assert.equal(m.stats.posts.length,0);assert.equal(m.stats.writes.length,0);
    }finally{m.cleanup();}
  });
  test(name+': verifier SKIP holds',async()=>{
    const m=sandbox(name);
    try{assert.equal(JSON.parse((await m.handler.handler()).body).held,true);assert.equal(m.stats.posts.length,0);}
    finally{m.cleanup();}
  });
  if(min)test(name+': eligible evidence and verified IDs produce source links only to approved items',async()=>{
    const m=sandbox(name,{verify:coded(area,min)});
    try{
      const body=JSON.parse((await m.handler.handler()).body);
      assert.equal(body.ok,true);assert.equal(m.stats.posts.length,1);
      assert.match(m.stats.posts[0],/https:\/\/example\.test\/source-one/);
      assert.doesNotMatch(m.stats.posts[0],/Unverified synthetic draft|stale-input/);
      assert.doesNotMatch(m.stats.calls[0],/stale-input|undated-input|future-input/);
      assert.match(m.stats.calls[1],/sourceId/);
      assert.equal((m.stats.posts[0].match(/Source: /g)||[]).length,min);
    }finally{m.cleanup();}
  });
}
test('SIGACT digest ignores an all-stale packet, with no provider call',async()=>{
  const m=sandbox('sigactsummary',{inputs:[item('stale-input',25)]});
  try{
    const res=await m.handler.handler();
    assert.equal(JSON.parse(res.body).reason,'insufficient_dated_sources');
    assert.equal(m.stats.calls.length,0);assert.equal(m.stats.posts.length,0);
  }finally{m.cleanup();}
});
test('4h-old source-only cache retries at the existing scheduled opportunity',async()=>{
  const m=sandbox('_sitrep-service',{cached:{mode:'SOURCE_ONLY',text:'Sources only',ts:FIXED-4*H},generator:()=>({text:'Fixture assessment',model:'fixture'})});
  try{const r=await m.handler.generateCocom('EUCOM'); assert.equal(r.report.mode,'AI');assert.equal(m.stats.calls.length,1);assert.equal(m.stats.writes.length,1);}
  finally{m.cleanup();}
});
test('4h-old healthy cache does not retry',async()=>{
  const m=sandbox('_sitrep-service',{cached:{mode:'AI',text:'Good previous report',ts:FIXED-4*H}});
  try{const r=await m.handler.generateCocom('EUCOM');assert.equal(r.skipped,true);assert.equal(m.stats.calls.length,0);assert.equal(m.stats.writes.length,0);}
  finally{m.cleanup();}
});
test('provider failure is classified without echoing raw error text',async()=>{
  const m=sandbox('_sitrep-service',{generator:()=>{throw Object.assign(new Error('raw synthetic message'),{status:429});}});
  try{const r=await m.handler.generateCocom('EUCOM');assert.equal(r.report.mode,'SOURCE_ONLY');assert.equal(r.report.generationError,'provider_rate_limit_or_quota');assert.ok(!JSON.stringify(m.stats.diagnostics).includes('raw synthetic'));assert.equal(m.stats.posts.length,0);}
  finally{m.cleanup();}
});
