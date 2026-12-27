const fs=require('fs'),os=require('os')
const dir=fs.mkdtempSync('/tmp/st-ui-')
os.homedir=()=>dir
const app=require('../server/index.cjs')
;(async()=>{
 let route
 await app.init({post:(_,f)=>route=f})
 const input=require('readline').createInterface({input:process.stdin})
 for await(const line of input){
  const body=JSON.parse(line)
  await route({body,user:{profile:{handle:'ui',admin:true}}},{json:data=>process.stdout.write(JSON.stringify({status:200,data})+'\n'),sendStatus:status=>process.stdout.write(JSON.stringify({status})+'\n')})
 }
 await app.exit()
 fs.rmSync(dir,{recursive:true,force:true})
})()
