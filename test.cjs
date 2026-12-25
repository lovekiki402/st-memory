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
test('批次边界、锁定、秘密来源、失败重试、历史修改与聊天隔离',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const k='role',m=db.memory
 db.save(k,{auto:true,interval:3,mode:'api'})
 let s=db.sync(k,{rev:'',start:0,rows:[...rows,'第五条']})
 assert.equal(db.next(),k)
 const job=m.claim(k)
 assert.equal(m.claim(k),null)
 const item={category:'身体状态',layer:'动态',slot:'林夏/伤势',body:'左肩受伤',weight:4}
 m.put(k,{...item,locked:true})
 s=db.sync(k,{rev:s.rev,start:6,rows:['新剧情']})
 assert.ok(m.finish(k,job.token,JSON.stringify([{...item,body:'已恢复',source:1},
  {category:'秘密记忆',body:'铜钥匙',source:0,weight:5},
  {category:'承诺约定',body:'明天去图书馆',source:2,weight:5}])))
 assert.equal(m.cursor(k).pos,6)
 assert.deepEqual(db.recall(k,'铜钥匙').hits,[])
 assert.deepEqual(db.recall(k,'图书馆').cards.map(x=>x.body),['左肩受伤','明天去图书馆'])
 assert.deepEqual(m.browse('other'),[])
 assert.equal(m.browse(k,'承诺约定','图书馆').length,1)
 assert.equal(m.finish(k,m.claim(k,true).token,'[{"source":99}]'),false)
 assert.equal(m.cursor(k).pos,6)
 const stale=m.claim(k,true)
 db.sync(k,{rev:s.rev,start:0,rows:['重写']})
 assert.equal(m.finish(k,stale.token,'[]'),false)
 assert.equal(m.cursor(k).pos,0)
 assert.equal(m.browse(k).length,1)
 assert.equal(m.browse(k)[0].locked,1)
})
test('分类兼容外层对象和数字字符串，错误来源不推进进度',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 db.save('a',{mode:'api'})
 db.sync('a',{rev:'',start:0,rows})
 const finish=source=>db.memory.finish('a',db.memory.claim('a',true).token,JSON.stringify({
  memories:[{category:'承诺约定',body:'林夏答应带钥匙',source,weight:'4'}]
 }))
 assert.equal(finish('99'),false)
 assert.equal(db.memory.cursor('a').pos,0)
 assert.equal(finish('0'),true)
 assert.equal(db.memory.browse('a','承诺约定')[0].source,0)
})
test('万层聊天只裁剪已提取副本，保护积压、关闭时恢复及顺序异常',async()=>{
 const chat=Array.from({length:10000},(_,i)=>({mes:'发言'+i,send_date:i}))
 const c={characters:[{avatar:'a'}],characterId:0,chatId:'x',chat,
 eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt(){},getTokenCountAsync:async()=>80}
 const result={rev:'v',n:chat.length,keep:24,processed:9990,ranges:[[0,9990]],cards:[{layer:'摘要',body:'共同经历',stop:9990}],trim:true,hits:[{text:'共同经历'}]}
 const env={SillyTavern:{getContext:()=>c},AbortSignal,TextEncoder,console,fetch:async(url,opts)=>{
  assert.ok((JSON.parse(opts.body).rows?.length||0)<=4)
  return {ok:true,json:async()=>result}
 }}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 async function run(change={},reverse=false){
  Object.assign(result,change)
  const copy=chat.map((m,index)=>({...m,index}))
  if(reverse)copy.reverse()
  await env.stMemoryRecall(copy,12000)
  return copy.length
 }
 assert.equal(await run(),24)
 assert.equal(await run({processed:9500,ranges:[[0,9500]]}),500)
 assert.equal(await run({trim:false}),10000)
 assert.equal(await run({trim:true},true),10000)
 assert.equal(await run({ranges:[[0,100],[200,9500]]}),600)
 assert.equal(await run({ranges:[[0,100],[99,9500]]}),10000)
 assert.equal(await run({ranges:[[0,9500]],cards:[{layer:'摘要',body:'手写'}]}),10000)
 let injected=''
 c.setExtensionPrompt=(_,text)=>injected=text
 c.getTokenCountAsync=async text=>text.includes('额外')?180:80
 assert.equal(await run({budget:128,cards:[{layer:'章节',body:'章节梗概',stop:5000}],hits:[{text:'额外'}]}),5000)
 assert.match(injected,/章节梗概/)
 assert.doesNotMatch(injected,/额外/)
 c.getTokenCountAsync=async()=>200
 assert.equal(await run(),10000)
 assert.equal(injected,'')
 assert.equal(await run({cards:[]}),10000)
 await env.stMemoryRecall(chat,12000)
 assert.equal(chat.length,10000)
})
test('动态只取最新值，历史重写恢复前值，后台任务跨聊天互斥',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 for(const k of ['a','b']){
  db.save(k,{mode:'st',interval:1,auto:true})
  db.sync(k,{rev:'',start:0,rows})
 }
 const m=db.memory
 for(const [source,body] of [[0,'受伤'],[2,'痊愈']]){
  const task=m.claim('a')
  assert.equal(m.claim('b'),null)
  assert.ok(m.finish('a',task.token,JSON.stringify([{category:'身体状态',layer:'动态',slot:'伤势',weight:4,source,body}])))
  assert.deepEqual(m.recall('a','').cards.map(x=>x.body),[body])
 }
 db.sync('a',{rev:db.state('a').rev,start:2,rows:['变化']})
 assert.equal(m.recall('a','').cards[0].body,'受伤')
})
test('伏笔闭合、证据核验、检索隔离、回退和手动重开',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const k='x',m=db.memory
 db.save(k,{mode:'st',auto:true,interval:1})
 const {rev}=db.sync(k,{rev:'',start:0,rows:['谁留下了银钥匙','疑问','真相是林夏留下的','4','5','6']})
 const finish=entries=>m.finish(k,m.claim(k).token,JSON.stringify(entries))
 assert.ok(finish([{category:'剧情伏笔',body:'银钥匙主人未知',weight:4,source:0}]))
 const card=m.browse(k)[0]
 const close={close:card.id,source:2,quote:'不存在的句子',reason:'林夏留下银钥匙'}
 assert.equal(finish([close]),false)
 assert.equal(m.cursor(k).pos,2)
 assert.ok(finish([{...close,quote:'林夏留下的'}]))
 assert.equal(m.browse(k,'','林夏',0,'closed').length,1)
 assert.equal(m.browse(k,'','',0,'active').length,0)
 assert.equal(db.recall(k,'银钥匙').cards.length,0)
 assert.equal(db.recall(k,'银钥匙').hits.length,0)
 db.sync(k,{rev,start:2,rows:['尚未揭晓']})
 assert.equal(m.browse(k)[0].reason,null)
 const manual=reason=>m.resolve(k,card.id,m.browse(k)[0].version,reason)
 manual('结局')
 manual(null)
 assert.equal(m.browse(k)[0].body,card.body)
})

test('三级摘要只覆盖完整批次，回退撤销上层，连续失败暂停可手动重试',t=>{
 const db=plugin.open(':memory:'),m=db.memory,k='story'
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:5})
 const rows=Array.from({length:290},(_,i)=>'消息'+i)
 rows[260]='长'.repeat(1801)
 const {rev}=db.sync(k,{rev:'',start:0,rows})
 const submit=(source,force=false)=>m.finish(k,m.claim(k,force).token,JSON.stringify([
  {category:'场景记忆',source,weight:4,layer:'摘要',body:'发现线索'+source+'。'}]))
 for(let i=0;i<250;i+=10)assert.ok(submit(i))
 assert.deepEqual(m.overview(k).map(x=>x.n),[25,5,1])
 assert.ok(m.finish(k,m.claim(k).token,'[]'))
 assert.ok(submit(260))
 for(let i=0;i<3;i++)assert.equal(m.finish(k,m.claim(k).token,'invalid'),false)
 assert.equal(m.claim(k),null)
 assert.ok(submit(270,true))
 assert.deepEqual(m.recall(k,'').ranges,[[0,250],[270,280]])
 assert.deepEqual(m.recall('other','').ranges,[])
 db.sync(k,{rev,start:249,rows:['重写']})
 assert.deepEqual(m.overview(k).map(x=>x.n),[24,4])
 assert.deepEqual(m.recall(k,'').ranges,[[0,240]])
})
