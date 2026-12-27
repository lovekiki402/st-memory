const fs=require('node:fs')
const {join}=require('node:path')
const files={}
for(const [dir,names] of Object.entries({client:['client.js','manifest.json'],server:['index.cjs','native.cjs']})){
 files[dir]=Object.fromEntries(names.map(n=>[n,fs.readFileSync(join(__dirname,dir==='client'?'.':dir,n),'utf8')]))
}
const version=JSON.parse(files.client['manifest.json']).version
const home=require('node:os').homedir()
const {DatabaseSync}=require('node:sqlite')
process.umask(0o077)
const st=process.env.ST_DIR||join(home,'SillyTavern')
const config=join(st,'config.yaml')
const read=p=>fs.readFileSync(p,'utf8')
const exists=fs.existsSync
const original=read(config)
const paths={server:join(st,'plugins/st-memory'),client:join(st,'public/scripts/extensions/third-party/st-memory')}
const mode=process.argv[2]||'install'
const native=join(home,'st-memory','native-ui')
const managed=exists(join(paths.client,'.git'))
if(managed||exists(native))delete paths.client
if(!['install','check','uninstall','native'].includes(mode))throw Error('install | check | uninstall')
const enabled=/^enableServerPlugins:[ \t]*true\b/m
const off=/^enableServerPlugins:[ \t]*false\b/m
const compatible=read(join(st,'src/plugin-loader.js')).includes('index.cjs')&&read(join(st,'public/scripts/extensions.js')).includes('generate_interceptor')
if(mode==='check'){
 console.log('ST Memory 源码版本',version,'接口特征',compatible,'服务端开关',enabled.test(original))
 for(const [part,dest] of Object.entries(paths)){
  for(const [name,body] of Object.entries(files[part])){
   const p=join(dest,name)
   console.log(name,!exists(p)?'缺失':read(p)===body?'一致':'版本不同')
  }
 }
 process.exit()
}
if(mode!=='uninstall'){
 if(!compatible)throw Error('接口变化，请先确认版本兼容')
 if(!enabled.test(original)&&!off.test(original))throw Error('请检查 config.yaml 的 enableServerPlugins')
 const plugins=join(st,'plugins')
 if(off.test(original)&&exists(plugins)){
  const others=fs.readdirSync(plugins).filter(n=>!['st-memory','.gitkeep','.gitignore','README.md'].includes(n))
  if(others.length)throw Error('启用后还会加载其他插件，请先检查并手动开启 enableServerPlugins: '+others.join(', '))
 }
}
const base=join(home,'st-memory')
const backup=join(base,'backups',String(Date.now()))
fs.mkdirSync(backup,{recursive:true})
fs.copyFileSync(config,join(backup,'config.yaml'))
const dbPath=join(base,'data/recall-v1.sqlite')
if(exists(dbPath)){
 const db=new DatabaseSync(dbPath,{readOnly:true})
 try{db.prepare('VACUUM INTO ?').run(join(backup,'memory.sqlite'))}finally{db.close()}
}
const changed=[]
try{
 for(const [part,dest] of Object.entries(paths)){
  const old=join(backup,part)
  if(exists(dest)){
   if(fs.lstatSync(dest).isSymbolicLink()||fs.readdirSync(dest).some(name=>!Object.hasOwn(files[part],name)))throw Error('目录有额外文件，请先检查 '+dest)
   fs.renameSync(dest,old)
  }
  changed.push([dest,old])
  if(mode==='install'||(mode==='native'&&part==='server')){
   fs.mkdirSync(dest,{recursive:true})
   for(const [name,body] of Object.entries(files[part]))fs.writeFileSync(join(dest,name),body)
  }
 }
 if(mode!=='uninstall'&&off.test(original)){
  const tmp=config+'.stm-'+Date.now()
  fs.writeFileSync(tmp,original.replace(off,'enableServerPlugins: true'),{flag:'wx'})
  fs.renameSync(tmp,config)
 }
 if(mode==='native'||managed)fs.writeFileSync(native,'1')
}catch(error){
 for(const [dest,old] of changed.reverse()){
  if(exists(dest))fs.renameSync(dest,old+'-partial')
  if(exists(old))fs.renameSync(old,dest)
 }
 throw error
}
console.log(mode==='native'?'后端安装完成 ST Memory '+version+'，前端交由酒馆管理':mode==='install'?'已安装 ST Memory '+version:'已卸载，保留数据和全局插件开关','备份',backup,'请重启酒馆并刷新页面')
