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
 assert.match(prompt,/以近期原文为当前现场/)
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
  assert.ok(JSON.parse(opts.body).action==='audit'||(JSON.parse(opts.body).rows?.length||0)<=4)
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
 const {rev}=db.sync(k,{rev:'',start:0,rows:['谁留下了银钥匙','疑问','真相是林夏留下的','4','林夏再次承认','6']})
 const finish=entries=>m.finish(k,m.claim(k).token,JSON.stringify(entries))
 assert.ok(finish([{category:'剧情伏笔',body:'银钥匙主人未知',weight:4,source:0}]))
 const card=m.browse(k)[0]
 const close={close:card.id,source:2,quote:'不存在的句子',reason:'林夏留下银钥匙'}
 assert.equal(finish([close]),true)
 assert.equal(m.cursor(k).pos,4)
 assert.match(m.warning(k),/跳过 1 项/)
 assert.equal(m.browse(k,'','',0,'active').length,1)
 assert.ok(finish([{...close,source:4,quote:'林夏再次承认'}]))
 assert.equal(m.warning(k),'')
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
 assert.deepEqual(m.recall(k,'').ranges,[[0,250],[260,271]])
 assert.deepEqual(m.recall('other','').ranges,[])
 db.sync(k,{rev,start:249,rows:['重写']})
 assert.deepEqual(m.overview(k).map(x=>x.n),[24,4])
 assert.deepEqual(m.recall(k,'').ranges,[[0,240]])
})

test('柏宝书只读映射、角色边界、缺页与断开降级',async()=>{
 let prompt=''
 const c={characters:[{avatar:'a',name:'林夏'}],characterId:0,chatId:'story',chat:[{mes:'你好'}],
  eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt:(_,s)=>prompt=s,getTokenCountAsync:async()=>100}
 const snap={apiVersion:1,chat:{id:'story',length:1},coverage:{complete:true},vars:{
  engine_meta:{version:'2.0',system_name:'Baibaoshu_Memory_Engine_Vars',current_location:'学校'},
  protagonist:{inventory:[{item_name:'铜钥匙',count:1}]},
  characters:{a:{name:'林夏',affection_system:{affection_score:0},cognitive_boundary:{unknown_secrets:['隐藏身份']},
   pending_plans:[{plan_id:'p',content:'明天还书'}]},b:{name:'其他',current_state:'秘密内容'}}}}
 const original=JSON.stringify(snap)
 const result={rev:'v',n:1,bbs:true,bbsInject:true,hits:[{text:'隐藏 身份'},{text:'正常记忆'}]}
 const env={SillyTavern:{getContext:()=>c},STBaiBaiBook:{getSnapshot:()=>snap},TextEncoder,AbortSignal,console,
  fetch:async()=>({ok:true,json:async()=>result})}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 const run=()=>env.stMemoryRecall([],8192)
 await run()
 assert.match(prompt,/林夏 · 好感：0/)
 assert.match(prompt,/明天还书/)
 assert.match(prompt,/铜钥匙/)
 assert.doesNotMatch(prompt,/隐藏|秘密内容/)
 assert.equal(JSON.stringify(snap),original)
 result.bbsActor='未知'
 await run()
 assert.doesNotMatch(prompt,/好感/)
 snap.coverage.complete=false
 await run()
 assert.doesNotMatch(prompt,/学校/)
 snap.chat.id='other'
 snap.coverage.complete=true
 await run()
 assert.doesNotMatch(prompt,/学校/)
 delete env.STBaiBaiBook
 await run()
 assert.match(prompt,/正常记忆/)
})
test('变量增量去重、移除、隔离、分页和输入校验',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const values={'时间':'周五','物品 · 铜钥匙':'1'}
 db.variables('a',values)
 db.variables('a',values)
 assert.equal(db.changes('a').length,2)
 db.variables('a',{'时间':'周五'})
 assert.equal(db.changes('a')[0].value,null)
 assert.equal(db.changes('b').length,0)
 assert.throws(()=>db.variables('a',{unknown_secrets:'不可写'}))
 for(let i=0;i<25;i++)db.variables('a',{'时间':String(i)})
 assert.equal(db.changes('a',20).length,8)
})

test('多人快照区分同名人物，新增角色和文字好感不串入单人上下文',()=>{
 const c={characters:[{avatar:'a',name:'Npc'}],characterId:0,chatId:'x',chat:[],eventSource:{on(){}},eventTypes:{}}
 const characters={a:{name:'林',affection_system:{affection_score:'0'}},template_character:{name:'模板'}}
 const snap={apiVersion:1,chat:{id:'x',length:0},coverage:{complete:true},vars:{characters,
  engine_meta:{version:'2.0',system_name:'Baibaoshu_Memory_Engine_Vars'}}}
 const env={SillyTavern:{getContext:()=>c},STBaiBaiBook:{getSnapshot:()=>snap}}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 assert.equal(env.readBook(c,'林',true).people.length,1)
 characters.b={name:'林',affection_system:{inner_favor:'友好'}}
 const all=env.readBook(c,'a',true)
 assert.equal(all.people.length,2)
 assert.equal(all.people[0].score,0)
 assert.equal(all.people[1].score,undefined)
 assert.equal(all.values['人物 · 林 (b) · 好感'],'友好')
 assert.equal(Object.keys(env.readBook(c,'林').values).length,0)
 assert.deepEqual(Object.keys(env.readBook(c,'a').values),['人物 · 林 (a) · 好感'])
})

test('剧情日期、缺页提示、变化分类和闭合取消提醒',t=>{
 const c={characters:[{}],characterId:0,chatId:'x',chat:[{}],eventSource:{on(){}},eventTypes:{}}
 const env={SillyTavern:{getContext:()=>c},STBaiBaiBook:{getSnapshot(){}}}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 assert.equal(env.storyDate('2024/10/2 12:00'),'2024-10-02')
 assert.equal(env.storyDate('2024年2月30日'),'')
 const snap={apiVersion:1,chat:{id:'x',length:1},coverage:{complete:false,missingAiFloors:[0]},vars:{engine_meta:{system_name:'Baibaoshu_Memory_Engine_Vars',version:'2.0'}}}
 assert.match(env.readBook(c,'',true,snap).warning,/缺少第 1 楼/)
 const db=plugin.open(':memory:'),m=db.memory
 t.after(()=>db.close())
 db.variables('x',{'时间':'2024/10/2','人物 · 甲 · 好感':'55','物品 · 伞':'1','人物 · 甲 · 状态':'休息'})
 for(const group of ['时间地点','关系变化','物品流转','人物状态'])assert.equal(db.changes('x',0,group).length,1)
 m.put('x',{category:'剧情伏笔',body:'约定揭晓',weight:4})
 const {id,version}=m.browse('x')[0]
 m.deadline('x',id,version,'2024-10-02')
 assert.equal(m.upcoming('x').length,1)
 m.resolve('x',id,m.browse('x')[0].version,'完成')
 assert.equal(m.upcoming('x').length,0)
})

test('重复合并可恢复，锁定与版本冲突受保护，动态变化只提示',t=>{
 const db=plugin.open(':memory:'),m=db.memory
 t.after(()=>db.close())
 const item={category:'人物档案',body:'爱喝茶',weight:3}
 m.put('x',item)
 m.put('x',{...item,locked:true})
 for(const body of ['正常','受伤'])m.put('x',{...item,body,layer:'动态',slot:'健康'})
 const pairs=m.review('x')
 assert.equal(pairs.length,2)
 const dup=pairs.find(x=>x.kind==='重复')
 assert.equal(dup.canMerge,1)
 assert.throws(()=>m.merge('x',pairs.find(x=>x.kind==='疑似冲突')))
 assert.throws(()=>m.merge('x',{...dup,id:dup.other,version:dup.otherVersion,other:dup.id,otherVersion:dup.version}))
 assert.throws(()=>m.merge('y',dup))
 m.merge('x',dup)
 assert.throws(()=>m.merge('x',dup))
 assert.equal(m.review('x').length,1)
 const archived=m.browse('x','','',0,'closed')[0]
 m.resolve('x',archived.id,archived.version,null)
 assert.equal(m.review('x').length,2)
})
test('定向补提限定来源并保留原进度、动态状态和旧卡',t=>{
 const db=plugin.open(':memory:'),m=db.memory
 t.after(()=>db.close())
 db.save('x',{mode:'st',interval:1,auto:true,prompt:'保留日期'})
 db.sync('x',{rev:'',start:0,rows:['甲','乙','丙']})
 const state={category:'身体状态',weight:4,layer:'动态',slot:'健康',source:1,body:'已恢复'}
 assert.ok(m.finish('x',m.claim('x').token,JSON.stringify([state])))
 assert.equal(m.claim('x',true,[0,21]),null)
 const job=m.claim('x',true,[0,1])
 assert.match(job.prompt,/保留日期/)
 assert.deepEqual(job.rows,[{i:0,raw:'甲'}])
 assert.equal(m.finish('x',job.token,JSON.stringify([state])),false)
 assert.equal(m.cursor('x').fail,0)
 assert.ok(m.finish('x',m.claim('x',true,[0,1]).token,JSON.stringify([{...state,body:'曾受伤',source:0}])))
 assert.equal(m.cursor('x').pos,2)
 assert.equal(m.browse('x').length,2)
 assert.equal(m.recall('x','').cards.find(x=>x.layer==='动态').body,'已恢复')
})

test('叙事长度与模型章节校验，过期结果不会覆盖',t=>{
 const db=plugin.open(':memory:'),m=db.memory
 t.after(()=>db.close())
 db.save('x',{mode:'st',auto:true,interval:1,style:'mixed',summaryLength:300,chapterLength:800,stageLength:1200,dialogue:true})
 db.sync('x',{rev:'',start:0,rows:Array.from({length:10},(_,i)=>'原文'+i)})
 for(let i=0;i<10;i+=2){
  const job=m.claim('x')
  assert.match(job.prompt,/300字以内/)
  assert.match(job.prompt,/重要对白/)
  assert.ok(m.finish('x',job.token,JSON.stringify([{category:'场景记忆',layer:'摘要',body:'发现新线索'+i+'。',source:i,weight:4}])))
 }
 const job=m.chapter('x',2)
 assert.equal(job.rows.length,5)
 assert.equal(job.limit,800)
 assert.throws(()=>m.chapterFinish('x',job,JSON.stringify({body:'字'.repeat(801)})))
 m.chapterFinish('x',job,JSON.stringify({body:'整理后的章节。'}))
 assert.equal(m.recall('x','').cards.find(x=>x.layer==='章节').body,'整理后的章节。')
 assert.throws(()=>m.chapterFinish('x',job,JSON.stringify({body:'过期覆盖'})))
 assert.equal(m.chapter('other',2),null)
})

test('聊天核对区分新建、继续、回退与重写，目录按账号隔离',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const k=JSON.stringify(['甲',JSON.stringify(['角色A','存档1'])]),other=JSON.stringify(['乙','另一聊天'])
 assert.equal(db.audit(k,['a']).kind,'新存档')
 db.sync(k,{rev:'',start:0,rows:['a','b','c']})
 assert.equal(db.audit(k,['a','b','c']).kind,'重新打开旧聊天')
 assert.equal(db.audit(k,['a','b','c','d']).kind,'继续聊天')
 assert.equal(db.audit(k,['a']).kind,'回退')
 assert.equal(db.audit(k,['a','新回复','c']).kind,'重写')
 assert.equal(db.audit(k,['a','新回复','c']).first,1)
 db.sync(other,{rev:'',start:0,rows:['隐私']})
 assert.equal(db.catalog('甲').length,1)
 assert.equal(db.catalog('乙').length,1)
 assert.equal(db.catalog('丙').length,0)
 db.sync(k,{rev:db.state(k).rev,start:0,rows:['a','新回复']})
 assert.equal(db.change(k).kind,'重写')
})

test('诊断关闭零记录、容量有界、停用丢弃在途测量且不导出正文',async()=>{
 const vm=require('vm'),c={eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({})}
 let now=0
 const env={SillyTavern:{getContext:()=>c},performance:{now:()=>++now},AbortSignal,
  fetch:async()=>({ok:true,json:async()=>({secret:'private body'})})}
 vm.runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 const d=vm.runInNewContext('diagnostics',env)
 await env.memoryAction('private chat','audit',{rows:['private body']})
 assert.equal(d.read().length,0)
 d.toggle(true)
 for(let i=0;i<85;i++)await env.memoryAction('private chat','audit',{rows:['private body']})
 assert.equal(d.read().length,80)
 assert.ok(d.read().every(x=>x.ms>0))
 assert.doesNotMatch(JSON.stringify(d.read()),/private|secret/)
 const started=d.begin()
 d.toggle(false)
 d.end('late',started)
 assert.equal(d.read().length,80)
 d.clear()
 assert.equal(d.read().length,0)
})

test('长楼层完整提取与批次输入预算，超限补提不领取任务',t=>{
 const db=plugin.open(':memory:'),m=db.memory,k='long'
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:5})
 const rows=Array.from({length:10},(_,i)=>'段'.repeat(12000)+'关键结局'+i)
 db.sync(k,{rev:'',start:0,rows})
 let batch=m.claim(k,true)
 assert.equal(batch.rows[0].raw.length,rows[0].length)
 assert.ok(batch.rows[0].raw.endsWith('关键结局0'))
 assert.ok(batch.rows.reduce((n,r)=>n+r.raw.length,0)<=24000)
 assert.ok(m.finish(k,batch.token,JSON.stringify([{category:'场景记忆',layer:'摘要',body:'关键结局0',weight:4,source:0}])))
 assert.deepEqual(m.recall(k,'').ranges,[[0,batch.rows.length]])
 assert.throws(()=>m.claim(k,true,[0,10]),/range too large/)
 batch=m.claim(k,true)
 assert.ok(batch)
 assert.equal(batch.rows[0].i,1)
})

const nativeValue=()=>({engine_meta:{current_location:'旧图书馆'},global_rules:{affection_score_range:[0,100],max_increase_per_turn:0.3},protagonist:{inventory:[]},characters:{lin:{affection_system:{affection_score:20}}}})
test('原生变量按聊天隔离、版本校验、重复保存与重写回退保留历史',t=>{
 const db=plugin.open(':memory:'),v=db.native,k='native'
 t.after(()=>db.close())
 let chat=db.sync(k,{rev:'',start:0,rows:['一']})
 let a=v.save(k,{rev:chat.rev,version:'',values:nativeValue(),origin:'manual'})
 assert.equal(v.read('other').current,null)
 assert.equal(v.version('other',a.current.id),null)
 assert.throws(()=>v.save(k,{rev:chat.rev,version:'',values:nativeValue(),origin:'manual'}),/conflict/)
 assert.equal(v.save(k,{rev:chat.rev,version:a.version,values:nativeValue(),origin:'manual'}).version,a.version)
 assert.equal(v.history(k).length,1)
 chat=db.sync(k,{rev:chat.rev,start:1,rows:['二']})
 const values=nativeValue();values.engine_meta.current_location='车站'
 const b=v.save(k,{rev:chat.rev,version:a.version,values,origin:'baibai'})
 const oldRev=chat.rev
 chat=db.sync(k,{rev:chat.rev,start:1,rows:['改写二']})
 assert.equal(v.read(k).current.id,a.current.id)
 assert.equal(v.history(k)[0].active,0)
 assert.equal(v.version(k,b.current.id).values.engine_meta.current_location,'车站')
 assert.throws(()=>v.save(k,{rev:oldRev,version:b.version,values,origin:'manual'}),/conflict/)
 db.sync(k,{rev:chat.rev,start:0,rows:[]})
 assert.equal(v.read(k).current,null)
 assert.equal(v.history(k).length,2)
})
test('原生变量拒绝危险键、错误数值、过大对象，失败保留当前版本',t=>{
 const db=plugin.open(':memory:'),k='validation'
 t.after(()=>db.close())
 const {rev}=db.sync(k,{rev:'',start:0,rows:['一']})
 const good=db.native.save(k,{rev,version:'',values:nativeValue(),origin:'manual'})
 const bad=[null,[],{},JSON.parse('{"engine_meta":{},"global_rules":{},"protagonist":{},"characters":{},"__proto__":{}}')]
 for(const patch of [v=>v.characters.lin.affection_system.affection_score=101,v=>v.protagonist.inventory=[{count:-1}],v=>v.engine_meta.note='x'.repeat(8001),v=>v.global_rules.affection_score_range=[100,0]]){
  const value=nativeValue();patch(value);bad.push(value)
 }
 for(const values of bad)assert.throws(()=>db.native.save(k,{rev,version:good.version,values,origin:'manual'}),/invalid native variables/)
 assert.equal(db.native.read(k).version,good.version)
 assert.equal(db.native.history(k).length,1)
})
test('原生变量重启恢复与历史分页',t=>{
 const file=require('node:os').tmpdir()+'/'+require('node:crypto').randomUUID()+'.sqlite'
 let db=plugin.open(file)
 t.after(()=>{db.close();require('fs').unlinkSync(file)})
 const {rev}=db.sync('n',{rev:'',start:0,rows:['原文']})
 let version=''
 for(let i=0;i<23;i++){
  const values=nativeValue();values.engine_meta.current_location=String(i)
  version=db.native.save('n',{rev,version,values,origin:'manual'}).version
 }
 db.close();db=plugin.open(file)
 assert.equal(db.native.read('n').current.values.engine_meta.current_location,'22')
 assert.equal(db.native.history('n').length,21)
 assert.equal(db.native.history('n',20).length,3)
})

test('重启拒绝旧版在途提取结果，单楼超预算仍完整读取',t=>{
 const file=require('node:os').tmpdir()+'/'+require('node:crypto').randomUUID()+'.sqlite'
 let db=plugin.open(file)
 t.after(()=>{db.close();require('fs').unlinkSync(file)})
 db.save('x',{mode:'st',auto:true,interval:1})
 db.sync('x',{rev:'',start:0,rows:['文'.repeat(65530)+'结局','后续']})
 const old=db.memory.claim('x')
 assert.equal(old.rows.length,1)
 assert.equal(old.rows[0].raw.length,65532)
 db.close();db=plugin.open(file)
 assert.equal(db.memory.finish('x',old.token,'[]'),false)
 assert.equal(db.memory.cursor('x').pos,0)
 assert.ok(db.memory.claim('x'))
})

test('长聊天翻页再 roll 会自动同步末尾，旧楼层改写仍暂停',async t=>{
 const db=plugin.open(':memory:'),key=JSON.stringify(['me','["a","x"]'])
 t.after(()=>db.close())
 const chat=Array.from({length:61},(_,i)=>({name:'NPC',is_user:false,mes:'原文'+i}))
 let saved=db.sync(key,{rev:'',start:0,rows:chat.map(m=>JSON.stringify([m.name,m.is_user,m.swipe_id,m.mes]))})
 let handler,requests=[]
 const c={chat,characters:[{avatar:'a'}],characterId:0,chatId:'x',eventSource:{on:(name,fn)=>{if(name==='swipe')handler=fn}},eventTypes:{MESSAGE_SWIPED:'swipe'},getRequestHeaders:()=>({}),setExtensionPrompt(){},getTokenCountAsync:async()=>20}
 const env={SillyTavern:{getContext:()=>c},AbortSignal,TextEncoder,console,fetch:async(_url,opts)=>{
  const body=JSON.parse(opts.body);requests.push(body)
  const data=body.action==='audit'?db.audit(key,body.rows):body.rows===undefined?db.state(key):db.sync(key,body)
  return {ok:!!data,status:data?200:409,json:async()=>({...data,hits:[]})}
 }}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 chat[60].mes='roll 新结果'
 handler()
 await env.stMemoryRecall([],8192)
 assert.equal(db.list(key,0,1)[0].raw.includes('roll 新结果'),true)
 assert.ok(requests.some(x=>x.action==='audit'))
 assert.ok(requests.some(x=>x.rows?.length>=1&&x.start<=60&&x.start+x.rows.length===61))
 assert.equal(db.state(key).n,61)
 chat[57].mes='尾部另一次改写'
 handler(60)
 await env.stMemoryRecall([],8192)
 assert.ok(db.list(key,3,1)[0].raw.includes('尾部另一次改写'))
 chat[4].mes='旧历史被改'
 handler(4)
 const count=requests.length
 await env.stMemoryRecall([],8192)
 assert.equal(requests.slice(count).filter(x=>x.rows&&x.action!=='audit').length,0)
 assert.equal(db.list(key,56,1)[0].raw.includes('原文4'),true)
})

test('模型从正文识别 NPC 候选，拒绝猜名并在改写后撤销',t=>{
 const db=plugin.open(':memory:'),k='npc',m=db.memory
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:1})
 let chat=db.sync(k,{rev:'',start:0,rows:['["旁白",false,0,"沈清禾走进书房"]','["NPC",false,0,"她停下"]']})
 let batch=m.claim(k)
 assert.match(batch.prompt,/角色卡名不是 NPC 名/)
 const item={category:'人物档案',body:'沈清禾进入书房',weight:4,source:0,npcName:'沈清禾'}
 assert.equal(m.finish(k,batch.token,JSON.stringify([item])),true)
 assert.deepEqual(db.npcCandidates(k).map(x=>x.name),['沈清禾'])
 assert.equal(db.native.read(k).current.values.characters.npc_6c88_6e05_79be.name,'沈清禾')
 assert.equal(db.native.read(k).current.origin,'auto-npc')
 assert.deepEqual(db.native.read(k).current.values.characters.npc_6c88_6e05_79be.observed_facts.map(x=>x.source),[0])
 chat=db.sync(k,{rev:chat.rev,start:0,rows:['["旁白",false,0,"新场景"]','["NPC",false,0,"她停下"]']})
 assert.deepEqual(db.npcCandidates(k),[])
 assert.equal(db.native.read(k).current,null)
 batch=m.claim(k,true)
 assert.equal(m.finish(k,batch.token,JSON.stringify([{...item,npcName:'虚构人'}])),false)
 assert.match(m.failure(k),/人物姓名未见于来源楼层原文/)
 assert.deepEqual(db.npcCandidates(k),[])
})

test('当前聊天纯文本和 Obsidian 导出不含原文 JSON 或其他聊天',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const k='a',b='b'
 db.sync(k,{rev:'',start:0,rows:[JSON.stringify(['NPC',false,0,'原文私密标记'])]})
 db.sync(b,{rev:'',start:0,rows:['别的聊天']})
 db.memory.put(k,{category:'重要事件',body:'<details><summary>相遇</summary>林夏**答应**赴约</details>',weight:4})
 db.memory.put(b,{category:'重要事件',body:'跨聊天秘密',weight:4})
 const plain=db.textExport(k),md=db.textExport(k,true)
 assert.match(plain,/相遇[\s\S]*林夏答应赴约/)
 assert.doesNotMatch(plain,/原文私密标记|跨聊天秘密|<details>|\*\*/)
 assert.match(md,/^# ST Memory 当前聊天记忆/m)
 assert.match(md,/^## 重要事件/m)
 assert.equal(db.memory.browse(k)[0].body.includes('<details>'),true)
})

test('柏宝书数值零与积极评价矛盾时不注入误导数值',()=>{
 const c={characters:[{avatar:'npc.png',name:'Npc'}],characterId:0,chatId:'x',chat:[],eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt(){}}
 const snap={apiVersion:1,chat:{id:'x',length:0},coverage:{complete:true},vars:{engine_meta:{system_name:'Baibaoshu_Memory_Engine_Vars',version:'2.0'},characters:{zhou:{name:'周景行',affection_system:{affection_score:0,inner_favor:'有好感',outer_attitude:'友善亲近'}}}}}
 const env={SillyTavern:{getContext:()=>c},STBaiBaiBook:{getSnapshot:()=>snap}}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 let data=env.readBook(c,'zhou',true)
 assert.match(data.people[0].conflict,/数值为 0/)
 assert.equal(data.people[0].score,undefined)
 assert.equal(data.values['人物 · 周景行 · 好感'],undefined)
 snap.vars.characters.zhou.affection_system.affection_score=50
 data=env.readBook(c,'zhou',true)
 assert.equal(data.people[0].score,50)
 assert.match(data.values['人物 · 周景行 · 好感'],/^50/)
})

test('自动提取单楼即领取，末尾 roll 撤销后重新领取',t=>{
 const db=plugin.open(':memory:'),k='single',m=db.memory
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:5})
 let s=db.sync(k,{rev:'',start:0,rows:['沈清禾到场']})
 let batch=m.claim(k)
 assert.equal(batch.rows.length,1)
 assert.equal(m.finish(k,batch.token,JSON.stringify([{category:'场景记忆',layer:'摘要',body:'沈清禾到场',weight:3,source:0}])) ,true)
 assert.equal(m.cursor(k).pos,1)
 s=db.sync(k,{rev:s.rev,start:0,rows:['沈清禾离场']})
 assert.equal(m.cursor(k).pos,0)
 batch=m.claim(k)
 assert.equal(batch.rows[0].raw,'沈清禾离场')
 assert.equal(m.finish(k,batch.token,'[]'),true)
})

test('后台 API 单条积压即可进入自动队列',t=>{
 const db=plugin.open(':memory:'),k='auto-api'
 t.after(()=>db.close())
 db.save(k,{mode:'api',auto:true,interval:5})
 db.sync(k,{rev:'',start:0,rows:['一条新消息']})
 assert.equal(db.next(),k)
})
test('自动层级兼容明确别名，固定降为长期，未知层级不推进',t=>{
 const db=plugin.open(':memory:'),k='layer-alias',m=db.memory
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:1})
 db.sync(k,{rev:'',start:0,rows:['人物事实','另一条']})
 let batch=m.claim(k)
 assert.equal(m.finish(k,batch.token,JSON.stringify([{category:'人物档案',body:'人物事实',weight:4,source:0,layer:'章节'}])),false)
 assert.match(m.failure(k),/章节/)
 assert.equal(m.cursor(k).pos,0)
 batch=m.claim(k,true)
 assert.match(batch.prompt,/layer 只能是/)
 assert.ok(m.finish(k,batch.token,JSON.stringify([{category:'人物档案',body:'人物事实',weight:4,source:0,layer:' fixed '}])) )
 const card=m.browse(k)[0]
 assert.equal(card.layer,'长期')
 assert.equal(card.locked,0)
})
test('备份恢复后的新聊天分区可继承原文一致的旧记忆，旧分区保留',t=>{
 const db=plugin.open(':memory:')
 t.after(()=>db.close())
 const source=JSON.stringify(['me',JSON.stringify(['npc.png','old'])])
 const target=JSON.stringify(['me',JSON.stringify(['npc.png','restored'])])
 const rows=['旧楼一','旧楼二','旧楼三']
 db.save(source,{mode:'st',auto:true,interval:2})
 db.sync(source,{rev:'',start:0,rows})
 const task=db.memory.claim(source)
 assert.ok(db.memory.finish(source,task.token,JSON.stringify([{category:'重要事件',body:'旧楼一的事件',weight:4,source:0},{category:'场景记忆',layer:'摘要',body:'旧楼一至三的概括',weight:3,source:1}])))
 db.sync(target,{rev:'',start:0,rows:[...rows,'新楼四']})
 assert.equal(db.canInherit(target,source),true)
 const inherited=db.inherit(target,source)
 assert.equal(inherited.copied,2)
 assert.equal(inherited.processed,3)
 assert.equal(db.memory.browse(target,'','',0,'all').length,2)
 assert.equal(db.memory.overview(target)[0].n,1)
 assert.equal(db.memory.browse(source,'','',0,'all').length,2)
 assert.equal(db.inherit(target,source).copied,0)
 const wrong=JSON.stringify(['me',JSON.stringify(['npc.png','changed'])])
 db.sync(wrong,{rev:'',start:0,rows:['另一段历史',...rows]})
 assert.equal(db.canInherit(wrong,source),false)
})
test('模型无效输出说明原因，合法空结果推进原文游标',t=>{
 const db=plugin.open(':memory:'),k='failure-detail'
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:1})
 db.sync(k,{rev:'',start:0,rows:['一条正文']})
 let batch=db.memory.claim(k)
 assert.equal(db.memory.finish(k,batch.token,'not json'),false)
 assert.equal(db.memory.failure(k),'模型输出不是合法 JSON')
 batch=db.memory.claim(k,true)
 assert.equal(db.memory.finish(k,batch.token,JSON.stringify([{category:'重要事件',body:'测试',weight:4,source:99}])),false)
 assert.match(db.memory.failure(k),/来源编号无效/)
 batch=db.memory.claim(k,true)
 assert.equal(db.memory.finish(k,batch.token,'[]'),true)
 assert.equal(db.memory.cursor(k).pos,1)
 assert.equal(db.memory.failure(k),'')
})
test('无效伏笔引文不闭合旧卡，也不阻断同批其他记忆',t=>{
 const db=plugin.open(':memory:'),k='bad-close',m=db.memory
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:1})
 db.sync(k,{rev:'',start:0,rows:['钥匙主人未知','等待','林夏到了','新事件']})
 let batch=m.claim(k)
 assert.ok(m.finish(k,batch.token,JSON.stringify([{category:'剧情伏笔',body:'钥匙主人未知',source:0,weight:4}])))
 const card=m.browse(k)[0]
 batch=m.claim(k)
 assert.ok(m.finish(k,batch.token,JSON.stringify([{close:card.id,source:2,quote:'模型编造的引文',reason:'已揭晓'},{category:'重要事件',body:'林夏到了',source:2,weight:3}])))
 assert.equal(m.cursor(k).pos,4)
 assert.equal(m.browse(k,'','',0,'active').length,2)
 assert.match(m.warning(k),/跳过 1 项/)
})
test('新聊天默认每批最多十轮且保留字符预算',t=>{
 const db=plugin.open(':memory:'),k='larger-batch'
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true})
 const rows=Array.from({length:22},(_,i)=>'第 '+i+' 条')
 db.sync(k,{rev:'',start:0,rows})
 assert.equal(db.memory.claim(k).rows.length,20)
})
test('生成结束自动记录最新楼层并重新排队',async t=>{
 const db=plugin.open(':memory:'),k=JSON.stringify(['me','["a","x"]'])
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:5})
 const handlers={}
 const c={characters:[{avatar:'a'}],characterId:0,chatId:'x',chat:[{name:'NPC',is_user:false,mes:'旧楼'}],eventSource:{on:(name,fn)=>(handlers[name]??=[]).push(fn)},eventTypes:{GENERATION_ENDED:'ended'},getRequestHeaders:()=>({}),setExtensionPrompt(){},getTokenCountAsync:async()=>1}
 db.sync(k,{rev:'',start:0,rows:[JSON.stringify(['NPC',false,undefined,'旧楼'])]})
 const env={SillyTavern:{getContext:()=>c},AbortSignal,TextEncoder,console,setTimeout:(fn,ms)=>ms===250?setTimeout(fn,ms):0,clearTimeout,fetch:async(_url,opts)=>{
  const body=JSON.parse(opts.body)
  const data=body.action==='autoStatus'?{...db.state(k),auto:true,mode:'st',processed:0}:body.action==='audit'?db.audit(k,body.rows):body.rows?db.sync(k,body):db.state(k)
  return {ok:!!data,status:data?200:409,json:async()=>data}
 }}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 c.chat.push({name:'NPC',is_user:false,mes:'生成的新楼'})
 handlers.ended[0]()
 await new Promise(resolve=>setTimeout(resolve,350))
 assert.equal(db.state(k).n,2)
 assert.match(db.list(k,0,1)[0].raw,/生成的新楼/)
})

test('同一 NPC 每批新增有来源的观察事实，roll 回退旧版本',t=>{
 const db=plugin.open(':memory:'),k='facts',m=db.memory
 t.after(()=>db.close())
 db.save(k,{mode:'st',auto:true,interval:1})
 let chat=db.sync(k,{rev:'',start:0,rows:['沈清禾在书房']})
 const item=(source,body)=>({category:'人物档案',body,npcName:'沈清禾',source,weight:4})
 let batch=m.claim(k)
 assert.equal(m.finish(k,batch.token,JSON.stringify([item(0,'沈清禾在书房')])),true)
 chat=db.sync(k,{rev:chat.rev,start:1,rows:['沈清禾去了车站']})
 batch=m.claim(k)
 assert.equal(m.finish(k,batch.token,JSON.stringify([item(1,'沈清禾去了车站')])),true)
 let facts=db.native.read(k).current.values.characters.npc_6c88_6e05_79be.observed_facts
 assert.deepEqual(facts.map(x=>x.source),[0,1])
 chat=db.sync(k,{rev:chat.rev,start:1,rows:['沈清禾留在书房']})
 facts=db.native.read(k).current.values.characters.npc_6c88_6e05_79be.observed_facts
 assert.deepEqual(facts.map(x=>x.source),[0])
 batch=m.claim(k)
 assert.equal(m.finish(k,batch.token,JSON.stringify([item(1,'沈清禾留在书房')])),true)
 facts=db.native.read(k).current.values.characters.npc_6c88_6e05_79be.observed_facts
 assert.deepEqual(facts.map(x=>x.text),['沈清禾在书房','沈清禾留在书房'])
})

test('关系演化按人物读取明确分数，拒绝跳分并随 roll 回退',t=>{
 const db=plugin.open(':memory:'),k='bond'
 t.after(()=>db.close())
 const bond=(score,delta)=>JSON.stringify(['Npc',false,0,`正文\n<details class="bond">\n🔸情意值\n**周景行** 当前：\`${score}\`｜本次：\`${delta}\`\n> 因果：本轮明确互动\n</details>`])
 let s=db.sync(k,{rev:'',start:0,rows:[bond('35.00','+0.00')]})
 assert.equal(db.native.read(k).current.values.characters.npc_5468_666f_884c.affection_system.affection_score,35)
 s=db.sync(k,{rev:s.rev,start:1,rows:[bond('35.20','+0.20')]})
 assert.equal(db.native.read(k).current.values.characters.npc_5468_666f_884c.affection_system.affection_score,35.2)
 s=db.sync(k,{rev:s.rev,start:2,rows:[bond('70.00','+0.20')]})
 assert.equal(db.native.read(k).current.values.characters.npc_5468_666f_884c.affection_system.affection_score,35.2)
 s=db.sync(k,{rev:s.rev,start:1,rows:[bond('35.10','+0.10'),bond('70.00','+0.20')]})
 assert.equal(db.native.read(k).current.values.characters.npc_5468_666f_884c.affection_system.affection_score,35.1)
})

test('柏宝书零分与积极评价矛盾时用明确关系演化数值校准',t=>{
 const db=plugin.open(':memory:'),k='calibrate'
 t.after(()=>db.close())
 const start=db.sync(k,{rev:'',start:0,rows:['起点']})
 const values={engine_meta:{system_name:'Baibaoshu_Memory_Engine_Vars',version:'2.0'},global_rules:{affection_score_range:[0,100],max_increase_per_turn:0.3},protagonist:{},characters:{'周景行':{name:'周景行',affection_system:{affection_score:0,inner_favor:'有好感'}}}}
 db.native.save(k,{rev:start.rev,version:'',values,origin:'baibai'})
 const raw=JSON.stringify(['Npc',false,0,'<details class="bond">\n**周景行** 当前：`35.20`｜本次：`+0.20`\n> 因果：明确对话\n</details>'])
 db.sync(k,{rev:start.rev,start:1,rows:[raw]})
 const role=db.native.read(k).current.values.characters['周景行']
 assert.equal(role.affection_system.affection_score,35.2)
 assert.match(role.affection_system.recent_causal_scale[0].change,/未校准/)
})
test('账号默认设置跨卡持久化，保留旧配置并隔离账号',()=>{
 const fs=require('fs'),file=require('os').tmpdir()+'/'+require('crypto').randomUUID()+'.sqlite'
 let db=plugin.open(file)
 const a=JSON.stringify(['alice','card-a']),b=JSON.stringify(['alice','card-b']),other=JSON.stringify(['bob','card-a'])
 try{
  db.save(b,{prompt:'旧提示词',bbsActor:'乙'})
  db.save(a,{prompt:'自定义提示词',mode:'st',auto:true,output:3000,bbsActor:'甲'})
  assert.equal(db.prefs(b).prompt,'自定义提示词')
  assert.equal(db.prefs(b).bbsActor,'乙')
  assert.equal(db.prefs(other).prompt,undefined)
  db.close();db=plugin.open(file)
  assert.equal(db.prefs(b).output,3000)
  assert.equal(db.prefs(b).prompt,'自定义提示词')
 }finally{db.close();fs.unlinkSync(file)}
})
test('关系变量支持格式变体，删除和改写撤回原数值',()=>{
 const db=plugin.open(':memory:')
 const row=(score,delta)=>JSON.stringify(['Npc',false,0,`<details open class="extra bond"><summary>关系</summary>\n**林夏** 当前: ${score} | 本次: ${delta}\n> 因果:明确互动\n</details>`])
 try{
  let s=db.sync('x',{rev:'',start:0,rows:[row(20,'+0.00'),row(20.2,'+0.20')]})
  const score=()=>Object.values(db.native.read('x').current.values.characters)[0].affection_system.affection_score
  assert.equal(score(),20.2)
  s=db.sync('x',{rev:s.rev,start:0,rows:[row(20,'+0.00')]})
  assert.equal(score(),20)
  s=db.sync('x',{rev:s.rev,start:1,rows:[row(20.1,'+0.10')]})
  assert.equal(score(),20.1)
  db.sync('x',{rev:s.rev,start:0,rows:[]})
  assert.equal(db.native.read('x').current,null)
 }finally{db.close()}
})
test('原生变量注入遵守开关、柏宝书优先、秘密排除和回滚',()=>{
 const db=plugin.open(':memory:')
 try{
  const s=db.sync('x',{rev:'',start:0,rows:['正文']})
  db.native.save('x',{rev:s.rev,version:'',origin:'manual',values:{engine_meta:{current_location:'图书馆'},global_rules:{},protagonist:{},characters:{a:{name:'林夏',affection_system:{affection_score:20,last_change_reason:'秘密原因'},cognitive_boundary:{held_secrets:['秘密内容']}}}}})
  assert.match(JSON.stringify(db.recall('x','').nativeVariables),/林夏 · 好感：20/)
  assert.doesNotMatch(JSON.stringify(db.recall('x','').nativeVariables),/秘密/)
  assert.deepEqual(db.recall('other','').nativeVariables,[])
  db.save('x',{nativeInject:false});assert.deepEqual(db.recall('x','').nativeVariables,[])
  db.save('x',{nativeInject:true,bbs:true,bbsInject:true});assert.deepEqual(db.recall('x','').nativeVariables,[])
  db.save('x',{nativeInject:true})
  db.sync('x',{rev:s.rev,start:0,rows:[]});assert.deepEqual(db.recall('x','').nativeVariables,[])
 }finally{db.close()}
})
test('原生变量进入实际扩展提示词',async()=>{
 let prompt=''
 const c={characters:[{avatar:'a'}],characterId:0,chatId:'x',chat:rows.map(mes=>({mes})),eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt:(_,s)=>prompt=s,getTokenCountAsync:async()=>50}
 const env={SillyTavern:{getContext:()=>c},AbortSignal,TextEncoder,console,fetch:async()=>({ok:true,json:async()=>({rev:'',n:5,hits:[],nativeVariables:[{layer:'原生变量',body:'林夏 · 好感：20'}]})})}
 require('vm').runInNewContext(require('fs').readFileSync('client.js','utf8'),env)
 await env.stMemoryRecall([],8192)
 assert.match(prompt,/【原生变量】.*林夏 · 好感：20/)
})
