const {DatabaseSync}=require('node:sqlite')
const dir=require('node:path').join(require('node:os').homedir(),'st-memory')
const fs=require('node:fs')
async function main(){
 if(!fs.existsSync(dir+'/data/recall-v1.sqlite'))throw Error('Database missing')
 const db=new DatabaseSync(dir+'/data/recall-v1.sqlite')
 const file=dir+'/backups/'+Date.now()+'.sqlite'
 fs.mkdirSync(dir+'/backups',{recursive:true,mode:0o700})
 try{db.prepare('VACUUM INTO ?').run(file)}finally{db.close()}
 const copy=new DatabaseSync(file,{readOnly:true})
 try{require('node:assert/strict').equal(copy.prepare('PRAGMA integrity_check').get().integrity_check,'ok')}finally{copy.close()}
 console.log(file)
}
main().catch(e=>{console.error(e);process.exitCode=1})
