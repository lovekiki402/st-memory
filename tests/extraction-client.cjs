const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm')
const source=fs.readFileSync(require('node:path').join(__dirname,'../client.js'),'utf8')
const sandbox={}
vm.createContext(sandbox)
vm.runInContext(source.slice(source.indexOf('function normalizeBatch('),source.indexOf('async function follow(')),sandbox)
const normalize=sandbox.normalizeBatch
const card='[{"body":"图书馆","source":"108","weight":"3","layer":"摘要"}]'
test('complete wrapped JSON accepted; ambiguous or truncated output untouched',()=>{
 const expected=JSON.stringify([{body:'图书馆',source:108,weight:3,layer:'摘要'}])
 for(const raw of [card,'```json\n'+card+'\n```','以下为结果：\n```json\n'+card+'\n```','<think>检查格式</think>\n'+card])assert.equal(normalize(raw),expected)
 for(const raw of [card.slice(0,-1),'```json\n'+card.slice(0,-1),'```json\n[]\n```\n```json\n'+card+'\n```','<think>未结束'+card])assert.equal(normalize(raw),raw)
 assert.equal(normalize('[{"layer":"不存在"}]'),'[{"layer":"不存在"}]')
})
test('model failures retain actionable cause and redact credentials',async()=>{
 assert.match(sandbox.modelFailure(new Error('No message generated')),/未返回可用正文/)
 assert.match(sandbox.modelFailure({name:'AbortError',message:'aborted'}),/取消或中断/)
 sandbox.context=()=>({generateRaw:async()=>{throw Error('429 rate limit Bearer secret sk-secret https://host/key')}})
 await assert.rejects(sandbox.generateMemory('p',[],2000),e=>e.message.includes('429 rate limit')&&!/Bearer secret|sk-secret|https:/.test(e.message))
 let args
 sandbox.context=()=>({generateRaw:async x=>{args=x;return '[]'}})
 assert.equal(await sandbox.generateMemory('p',[],2000),'[]')
 assert.equal(args.responseLength,2000)
 assert.equal(args.trimNames,false)
})
