const {randomUUID}=require('node:crypto')
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
function validate(value){
 if(!object(value)||!['engine_meta','global_rules','protagonist','characters'].every(k=>object(value[k])))throw Error('invalid native variables')
 let count=0
 function visit(node,depth){
  if(++count>4000||depth>12)throw Error('invalid native variables')
  if(node===null||typeof node==='boolean')return
  if(typeof node==='number'){if(!Number.isFinite(node))throw Error('invalid native variables');return}
  if(typeof node==='string'){if(node.length>8000)throw Error('invalid native variables');return}
  if(typeof node!=='object'||Array.isArray(node)&&node.length>300)throw Error('invalid native variables')
  for(const [key,child] of Object.entries(node)){
   if(['__proto__','prototype','constructor'].includes(key)||key.length>200)throw Error('invalid native variables')
   visit(child,depth+1)
  }
 }
 visit(value,0)
 const range=value.global_rules.affection_score_range
 if(range!==undefined&&(!Array.isArray(range)||range.length!==2||!range.every(Number.isFinite)||range[0]>=range[1]))throw Error('invalid native variables')
 const increase=value.global_rules.max_increase_per_turn
 if(increase!==undefined&&(!Number.isFinite(increase)||increase<0))throw Error('invalid native variables')
 for(const person of Object.values(value.characters)){
  if(!object(person))throw Error('invalid native variables')
  const score=person.affection_system?.affection_score
  if(score!==undefined&&(!Number.isFinite(score)||range&&(score<range[0]||score>range[1])))throw Error('invalid native variables')
 }
 const inventory=value.protagonist.inventory
 if(inventory!==undefined&&(!Array.isArray(inventory)||inventory.some(x=>!object(x)||!Number.isSafeInteger(x.count)||x.count<0)))throw Error('invalid native variables')
 const json=JSON.stringify(value)
 if(Buffer.byteLength(json)>262144)throw Error('invalid native variables')
 return json
}
exports.validate=validate
exports.open=(db,sql,transaction,state)=>{
 db.exec(`CREATE TABLE IF NOT EXISTS native_versions(
 id INTEGER PRIMARY KEY,k TEXT,version TEXT,floor INTEGER,stamp INTEGER,origin TEXT,json TEXT,active INTEGER);
 CREATE INDEX IF NOT EXISTS native_chat ON native_versions(k,id);
 CREATE INDEX IF NOT EXISTS native_active ON native_versions(k,active,id);`)
 function read(k){
  const row=sql('SELECT id,version,floor,stamp,origin,json FROM native_versions WHERE k=? AND active=1 ORDER BY id DESC LIMIT 1').get(k)
  const version=sql('SELECT version FROM native_versions WHERE k=? ORDER BY id DESC LIMIT 1').get(k)?.version||''
  return {version,current:row?{...row,json:undefined,values:JSON.parse(row.json)}:null}
 }
 function save(k,{rev,version,values,origin}){
  const json=validate(values)
  if(!['manual','baibai'].includes(origin))throw Error('invalid native variables')
  return transaction(()=>{
   const chat=state(k),before=read(k)
   if(!chat.n||rev!==chat.rev||version!==before.version)throw Error('conflict')
   if(before.current?.floor===chat.n-1&&JSON.stringify(before.current.values)===json)return before
   sql('INSERT INTO native_versions(k,version,floor,stamp,origin,json,active) VALUES(?,?,?,?,?,?,1)')
    .run(k,randomUUID(),chat.n-1,Date.now(),origin,json)
   return read(k)
  })
 }
 function addCandidates(k,candidates,floor){
  if(!candidates.length)return
  const before=read(k).current
  if(before&&before.floor>floor)return
  const values=before?.values||{engine_meta:{system_name:'ST_Memory_Native',version:'1.0'},global_rules:{},protagonist:{},characters:{}}
  const known=new Set(Object.values(values.characters).map(x=>x?.name))
  let changed=false
  for(const name of candidates){
   if(known.has(name))continue
   const id='npc_'+Array.from(name).map(c=>c.codePointAt(0).toString(16)).join('_')
   if(values.characters[id])continue
   values.characters[id]={name,identity:'',current_location:'',current_state:'',affection_system:{},cognitive_boundary:{known_facts:[],unknown_secrets:[],held_secrets:[]},pending_plans:[]}
   known.add(name);changed=true
  }
  if(!changed)return
  const json=validate(values)
  sql('INSERT INTO native_versions(k,version,floor,stamp,origin,json,active) VALUES(?,?,?,?,?,?,1)')
   .run(k,randomUUID(),floor,Date.now(),'auto-npc',json)
 }
 return {read,save,addCandidates,
  version:(k,id)=>{
   const row=sql('SELECT json,floor,active FROM native_versions WHERE k=? AND id=?').get(k,id)
   return row?{values:JSON.parse(row.json),floor:row.floor,active:row.active}:null
  },
  rewind:(k,first)=>sql('UPDATE native_versions SET active=0 WHERE k=? AND floor>=? AND active=1').run(k,first),
  history:(k,offset=0)=>sql('SELECT id,floor,stamp,origin,active FROM native_versions WHERE k=? ORDER BY id DESC LIMIT 21 OFFSET ?').all(k,offset)}
}
