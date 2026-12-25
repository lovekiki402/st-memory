const test=require('node:test')
const assert=require('node:assert/strict')
const plugin=require('./server/index.cjs')
const rows=['林夏答应带铜钥匙去旧图书馆','1','2','3','4']
test('中文召回、隔离、重启、过期任务、后台提交',async t=>{
 const file=require('node:os').tmpdir()+'/'+require('node:crypto').randomUUID()+'.sqlite'
 let db=plugin.open(file)
 t.after(()=>{db.close();require('fs').unlinkSync(file)})
 const put=(rev,data)=>db.sync('a',{rev,start:0,rows:data})
 const {rev}=put('',rows)
 assert.equal(db.search('b','铜钥匙').length,0)
 assert.equal(db.search('a','还记得旧图书馆吗')[0].i,0)
 assert.equal(put('',[]),null)
 db.close()
 db=plugin.open(file)
 const task=db.work(async()=>'过期摘要')
 assert.match(db.search('a','铜钥匙')[0].text,/林夏/)
 put(rev,['改为带雨伞',...rows.slice(1)])
 await task
 assert.deepEqual(db.search('a','过期铜钥匙'),[])
 await db.work(async()=>'林夏拿伞')
 assert.equal(db.search('a','雨伞')[0].text,'林夏拿伞')
})
test('浏览器同源检索、注入和切换清空',async()=>{
 let prompt,listener
 const c={characters:[{avatar:'a'}],characterId:0,chatId:'x',chat:rows.map(mes=>({mes})),
 eventSource:{on:(_,fn)=>listener=fn},eventTypes:{CHAT_CHANGED:'change'},
 getRequestHeaders:()=>({}),setExtensionPrompt:(_,s)=>prompt=s,getTokenCountAsync:async()=>50}
 const env={SillyTavern:{getContext:()=>c},AbortSignal,TextEncoder,console,fetch:async url=>{
 assert.equal(url,'/api/plugins/st-memory/recall')
 return {ok:true,json:async()=>({rev:'',n:5,hits:[{text:'铜钥匙'}]})}
 }}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 await env.stMemoryRecall([],8192)
 assert.match(prompt,/铜钥匙/)
 listener()
 assert.equal(prompt,'')
})
test('历史分批提交、只读召回、重启续传和重复请求',t=>{
 const file=require('node:os').tmpdir()+'/'+require('node:crypto').randomUUID()+'.sqlite'
 let db=plugin.open(file)
 t.after(()=>{db.close();require('fs').unlinkSync(file)})
 const first={rev:'',start:0,rows}
 const {rev}=db.sync('old',first)
 assert.equal(db.sync('old',first),null)
 assert.equal(db.sync('old',{rev,start:rows.length,rows:[]}).rev,rev)
 assert.equal(db.search('old','铜钥匙').length,1)
 db.close()
 db=plugin.open(file)
 const cursor=db.state('old')
 const next={rev:cursor.rev,start:cursor.n,rows:['新消息']}
 assert.equal(db.sync('old',next).n,6)
 assert.equal(db.sync('old',next),null)
 assert.equal(db.list('old').length,6)
})
