const assert=require('node:assert/strict'),fs=require('fs'),os=require('os')
const home=fs.mkdtempSync('/tmp/st-test-')
os.homedir=()=>home
const app=require('./server/index.cjs')
require('node:test')('panel and upgrade',async t=>{
 let route
 await app.init({post:(path,fn)=>route=fn})
 t.after(()=>app.exit())
 const call=async(action,extra={})=>{
  let result
  await route({user:{profile:{admin:true,handle:'me'}},body:{chat:'x',action,...extra}},
   {json:r=>result=r,sendStatus:n=>result=n})
  return result
 }
 const {rev}=await call(undefined,{rows:['铜钥匙','1','2','3','4'],start:0,rev:'',query:'铜钥匙'})
 assert.equal((await call('edit',{rev,i:0,text:'黄铜钥匙'})).n,5)
 assert.equal(await call('edit',{rev,i:0,text:'过期'}),409)
 const opts={mode:'api',key:'secret',url:'https://example.org/v1',model:'mock',record:true,recall:false,auto:false}
 assert.equal((await call('save',opts)).options.key,undefined)
 assert.equal((await call('rebuild')).items.at(-1).note,'黄铜钥匙')
 global.fetch=async()=>({ok:true,json:async()=>({choices:[{message:{content:JSON.stringify([{category:'物品记忆',body:'测试摘要',source:0,weight:4}])}}]})})
 assert.equal((await call('run')).processed,5)
 assert.equal((await call('cards')).items[0].body,'测试摘要')
 assert.equal((await call('panel')).categories.length,12)
 const sync={rows:[],start:5,rev:(await call('panel')).rev,query:''}
 assert.equal((await call(undefined,sync)).trim,false)
 assert.equal((await call('save',{...opts,mode:'st',auto:true})).options.mode,'st')
 assert.equal((await call('export')).length,5)
 assert.ok((await call('backup')).name)
 const vars={engine_meta:{current_location:'library'},global_rules:{},protagonist:{},characters:{}}
 const native=await call('nativeRead')
 const nativeArgs={rev:native.rev,version:native.version,values:vars,origin:'manual',rows:(await call('export')).reverse().map(x=>x.raw)}
 assert.equal(await call('nativeSave',{...nativeArgs,rows:['wrong']}),409)
 const nativeSaved=await call('nativeSave',nativeArgs)
 assert.equal(nativeSaved.current.values.engine_meta.current_location,'library')
 assert.equal(await call('nativeSave',nativeArgs),409)
 assert.equal((await call('nativeRead',{chat:'another'})).current,null)
 assert.equal(await call('nativeVersion',{chat:'another',id:nativeSaved.current.id}),404)
 assert.equal((await call('nativeVersion',{id:nativeSaved.current.id})).values.engine_meta.current_location,'library')
 assert.equal((await call('panel')).backendVersion,'0.9.18')
 assert.equal((await call('autoStatus')).mode,'st')
 await call('prompt',{prompt:'保留我的自定义摘要'})
 await call('save',{...opts,mode:'st',auto:true})
 assert.equal((await call('panel',{chat:'new-card'})).options.prompt,'保留我的自定义摘要')
 const before=await call('audit',{rows:['changed']})
 assert.equal(before.kind,'重写')
 assert.equal(await call('repair',{rev:'stale',rows:['changed']}),409)
 const repaired=await call('repair',{rev:before.rev,rows:['changed']})
 assert.ok(fs.existsSync(home+'/st-memory/backups/'+repaired.backup))
 assert.equal(repaired.n,1)
 assert.equal((await call('nativeRead')).current,null)
 assert.equal((await call('nativeRead')).history[0].active,0)
 assert.equal((await call('catalog')).items.length,1)
 const st=home+'/SillyTavern'
 for(const dir of ['/src','/public/scripts'])fs.mkdirSync(st+dir,{recursive:true})
 fs.writeFileSync(st+'/config.yaml','enableServerPlugins: false # keep')
 fs.writeFileSync(st+'/src/plugin-loader.js','index.cjs')
 fs.writeFileSync(st+'/public/scripts/extensions.js','generate_interceptor')
 for(const mode of ['install','install','native','install','check','uninstall']){
  console.log(require('child_process').execFileSync(process.execPath,[require.resolve('./install.cjs'),mode],{env:{...process.env,HOME:home,ST_DIR:st}}).toString())
  if(fs.existsSync(home+'/st-memory/native-ui'))assert.equal(fs.existsSync(st+'/public/scripts/extensions/third-party/st-memory'),false)
  assert.equal(fs.existsSync(st+'/plugins/st-memory/index.cjs'),mode!=='uninstall')
  assert.equal(fs.existsSync(st+'/plugins/st-memory/native.cjs'),mode!=='uninstall')
  if(mode==='install'){const installed=require(st+'/plugins/st-memory/index.cjs').open(':memory:');assert.equal(installed.native.read('test').current,null);installed.close()}
 }
 assert.equal((await call('panel')).items.at(-1).raw,'changed')
})
