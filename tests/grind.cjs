const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Module=require('node:module');
const ts=require('typescript');
const http=require('node:http');
function loadApi(){const filename=path.resolve(__dirname,'../lib/grind.ts');const compiled=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;const m=new Module(filename,module);m.filename=filename;m.paths=module.paths;m._compile(compiled,filename);return m.exports;}
const row=(id,over={})=>({id,type:'habit_days',text:'A recorded milestone',value:7,unit:'days',occurredOn:'2026-11-22',publishedAt:'2026-11-22T10:00:00.000Z',...over});
test('pagination merges by ID, updates totals, and preserves reading order',()=>{const {mergeGrindItems}=loadApi();const result=mergeGrindItems([row('a'),row('b')],[row('b',{value:15}),row('c')]);assert.deepEqual(result.map(r=>r.id),['a','b','c']);assert.equal(result[1].value,15)});
test('historical wins do not become just-now achievements when shared later',()=>{const {winTimestamp}=loadApi();assert.notEqual(winTimestamp(row('a',{occurredOn:'2026-10-01'}),new Date('2026-11-22T10:00:01Z')),'Just shared');assert.equal(winTimestamp(row('a'),new Date('2026-11-22T10:20:00Z')),'20m ago');assert.equal(winTimestamp(row('a',{type:'community_run'}),new Date('2026-11-22T10:00:00Z')),'Today · UTC')});
test('polling updates existing totals without inserting new rows, and removes withdrawn head entries',()=>{const {updateVisibleWins}=loadApi();const current=[row('z',{publishedAt:'2026-11-22T12:00:00.000Z'}),row('y',{publishedAt:'2026-11-22T11:00:00.000Z'}),row('x',{publishedAt:'2026-11-22T09:00:00.000Z'})];const page={items:[row('new',{publishedAt:'2026-11-22T13:00:00.000Z'}),row('y',{publishedAt:'2026-11-22T11:00:00.000Z',value:15})],nextCursor:'older',communityTimezone:'UTC'};const visible=updateVisibleWins(current,page);assert.deepEqual(visible.map(r=>r.id),['y','x']);assert.equal(visible[0].value,15);assert.deepEqual(updateVisibleWins(visible,{items:[],nextCursor:null,communityTimezone:'UTC'}),[])});
test('Grind API uses real contracts, encoded cursor, exact-text approval and cancellation',async()=>{
 let mode='normal';const calls=[];
 const server=http.createServer((req,res)=>{let raw='';req.on('data',chunk=>raw+=chunk);req.on('end',()=>{calls.push({url:req.url,method:req.method,auth:req.headers.authorization,body:raw?JSON.parse(raw):null});res.setHeader('Content-Type','application/json');if(mode==='unavailable'){res.writeHead(404);res.end('{}');return;}if(mode==='invalid'){res.end(JSON.stringify({items:[{id:'broken'}],nextCursor:null}));return;}if(mode==='hang')return;
 if(req.method==='DELETE'){res.writeHead(204);res.end();return;}res.end(JSON.stringify(req.url.includes('/feed')?{items:[row('a')],nextCursor:'next+/=',communityTimezone:'UTC'}:req.url.includes('/share')?{...row('a'),status:'published'}:{anonymousActivityTotals:false,offerMilestones:false}));});});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const old=process.env.EXPO_PUBLIC_API_BASE;process.env.EXPO_PUBLIC_API_BASE=`http://127.0.0.1:${server.address().port}`;const {grind,GrindApiError}=loadApi();
 try{
  const page=await grind.feed('test-token');assert.equal(page.items.length,1);await grind.feed('test-token',page.nextCursor);assert.ok(calls.at(-1).url.includes('cursor=next%2B%2F%3D'));assert.equal(calls[0].auth,'Bearer test-token');
  await grind.share('test-token',row('a'));assert.deepEqual(calls.at(-1).body,{expectedText:'A recorded milestone'});
  await grind.updateSharing('test-token',{offerMilestones:true});assert.equal(calls.at(-1).method,'PATCH');assert.deepEqual(calls.at(-1).body,{offerMilestones:true});
  assert.equal(await grind.withdraw('test-token','a'),null);assert.equal(calls.at(-1).method,'DELETE');
  mode='invalid';await assert.rejects(grind.feed('test-token'),/Could not read/);
  mode='unavailable';await assert.rejects(grind.feed('test-token'),e=>e instanceof GrindApiError&&e.status===404);
  mode='hang';const controller=new AbortController();const pending=grind.feed('test-token',undefined,controller.signal);setTimeout(()=>controller.abort(),20);await assert.rejects(pending,e=>e.name==='AbortError');
 }finally{if(old===undefined)delete process.env.EXPO_PUBLIC_API_BASE;else process.env.EXPO_PUBLIC_API_BASE=old;server.closeAllConnections();await new Promise(r=>server.close(r));}
});

test('polling removes withdrawn head rows without inserting new wins into a reading position',()=>{
 const {updateVisibleWins}=loadApi();const old=row('old',{publishedAt:'2026-11-20T10:00:00.000Z'}),removed=row('gone',{publishedAt:'2026-11-22T10:00:00.000Z'}),updated=row('known',{publishedAt:'2026-11-21T10:00:00.000Z'});
 const incoming={items:[row('new'),{...updated,value:10}],nextCursor:'more',communityTimezone:'UTC'};
 assert.deepEqual(updateVisibleWins([removed,updated,old],incoming).map(r=>r.id),['known','old']);assert.equal(updateVisibleWins([updated],incoming)[0].value,10);
 assert.deepEqual(updateVisibleWins([removed,updated,old],{...incoming,items:[],nextCursor:null}),[]);
});
