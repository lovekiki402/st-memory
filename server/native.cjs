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
  const byName=new Map()
  for(const [id,person] of Object.entries(values.characters))if(person?.name){
   if(byName.has(person.name))byName.set(person.name,null)
   else byName.set(person.name,id)
  }
  let changed=false
  for(const {name,body,source} of candidates){
   let id=byName.get(name)
   if(id===null)continue
   if(!id){
    id='npc_'+Array.from(name).map(c=>c.codePointAt(0).toString(16)).join('_')
    if(values.characters[id])continue
    values.characters[id]={name,identity:'',current_location:'',current_state:'',affection_system:{},cognitive_boundary:{known_facts:[],unknown_secrets:[],held_secrets:[]},pending_plans:[]}
    byName.set(name,id);changed=true
   }
   const person=values.characters[id]
   const facts=Array.isArray(person.observed_facts)?person.observed_facts:[]
   if(!facts.some(x=>x.source===source&&x.text===body)){
    person.observed_facts=[...facts,{source,text:body}].slice(-20)
    changed=true
   }
  }
  if(!changed)return
  let json
  try{json=validate(values)}catch{return}
  sql('INSERT INTO native_versions(k,version,floor,stamp,origin,json,active) VALUES(?,?,?,?,?,?,1)')
   .run(k,randomUUID(),floor,Date.now(),'auto-npc',json)
 }
 function applyBond(k,raw,floor){
  if(!raw.includes('bond'))return
  let message
  try{const row=JSON.parse(raw);if(!Array.isArray(row)||row[1]!==false||typeof row[3]!=='string')return;message=row[3]}catch{return}
  const block=message.match(/<details\b[^>]*class=["'][^"']*\bbond\b[^"']*["'][^>]*>([\s\S]*?)<\/details>/i)?.[1]
  if(!block)return
  const pattern=/\*\*([^*\n]{1,80})\*\*\s*当前[：:]\s*`?(\d{1,3}(?:\.\d{1,2})?)`?\s*[｜|]\s*本次[：:]\s*`?([+\-±]\d{1,3}(?:\.\d{1,2})?)`?\s*\n>\s*因果[：:]([^\n]{1,600})/gu
  const before=read(k).current
  const values=before?.values||{engine_meta:{system_name:'ST_Memory_Native',version:'1.0'},global_rules:{affection_score_range:[0,100],max_increase_per_turn:0.3},protagonist:{},characters:{}}
  if(before&&before.floor>floor)return
  let changed=false
  for(const match of block.matchAll(pattern)){
   const name=match[1].trim(),score=Number(match[2]),delta=Number(match[3].replace('±','')),reason=match[4].trim()
   if(!name||score<0||score>100||!Number.isFinite(score)||!Number.isFinite(delta)||delta>0.3||!reason)continue
   const entries=Object.entries(values.characters).filter(([,p])=>p?.name===name)
   if(entries.length>1)continue
   const id=entries[0]?.[0]||'npc_'+Array.from(name).map(c=>c.codePointAt(0).toString(16)).join('_')
   if(!entries.length&&values.characters[id])continue
   const person=entries[0]?.[1]||{name,identity:'',current_location:'',current_state:'',affection_system:{},cognitive_boundary:{known_facts:[],unknown_secrets:[],held_secrets:[]},pending_plans:[]}
   const prior=person.affection_system?.affection_score
   const staleZero=prior===0&&['有好感','深爱/迷恋'].includes(person.affection_system?.inner_favor)
   if(Number.isFinite(prior)&&!staleZero&&Math.abs(prior+delta-score)>0.011)continue
   if(!Number.isFinite(prior)&&delta>0.3)continue
   if(prior===score)continue
   person.affection_system={...person.affection_system,affection_score:score,last_delta:match[3],last_change_reason:reason,
    recent_causal_scale:[...(person.affection_system?.recent_causal_scale||[]),{time:values.engine_meta.current_anchor_time||'',change:(staleZero?'未校准':prior??'未知')+' -> '+score,reason}].slice(-3)}
   values.characters[id]=person;changed=true
  }
  if(!changed)return
  let json
  try{json=validate(values)}catch{return}
  sql('INSERT INTO native_versions(k,version,floor,stamp,origin,json,active) VALUES(?,?,?,?,?,?,1)')
   .run(k,randomUUID(),floor,Date.now(),'relationship',json)
 }
 function injection(k){
  const current=read(k).current
  if(!current)return []
  const values=current.values,rows=[]
  const add=(field,value)=>{
   if(value===undefined||value===null||value==='')return
   if(typeof value!=='string'&&typeof value!=='number')return
   rows.push({layer:'原生变量',body:field+'：'+String(value).slice(0,160)+'（来源版本楼层 '+(current.floor+1)+'）'})
  }
  add('故事时间',values.engine_meta.current_anchor_time)
  add('地点',values.engine_meta.current_location)
  for(const person of Object.values(values.characters).slice(0,20)){
   if(!person.name)continue
   add(person.name+' · 好感',person.affection_system?.affection_score)
   add(person.name+' · 外在态度',person.affection_system?.outer_attitude)
   add(person.name+' · 位置',person.current_location)
  }
  return rows
 }
 return {read,save,addCandidates,applyBond,injection,
  version:(k,id)=>{
   const row=sql('SELECT json,floor,active FROM native_versions WHERE k=? AND id=?').get(k,id)
   return row?{values:JSON.parse(row.json),floor:row.floor,active:row.active}:null
  },
  rewind:(k,first)=>sql('UPDATE native_versions SET active=0 WHERE k=? AND floor>=? AND active=1').run(k,first),
  history:(k,offset=0)=>sql('SELECT id,floor,stamp,origin,active FROM native_versions WHERE k=? ORDER BY id DESC LIMIT 21 OFFSET ?').all(k,offset)}
}
