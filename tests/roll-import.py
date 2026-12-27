import json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
backend=subprocess.Popen(['node',str(root/'tests/ui-backend.cjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def request(body):
 backend.stdin.write(json.dumps(body)+'\n');backend.stdin.flush()
 return json.loads(backend.stdout.readline())
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':375,'height':812})
 page.on('dialog',lambda d:d.accept())
 page.expose_function('backendRequest',request)
 page.set_content('<main></main>')
 page.evaluate('''()=>{
 window.handlers={};window.c={chat:Array.from({length:32},(_,i)=>({name:'NPC',is_user:false,mes:'原文'+i})),characters:[{avatar:'npc.png',name:'NPC'}],characterId:0,chatId:'roll-test',eventSource:{on:(n,f)=>(handlers[n]??=[]).push(f)},eventTypes:{CHAT_CHANGED:'changed',MESSAGE_SWIPED:'swipe'},getRequestHeaders:()=>({}),setExtensionPrompt(){}};
 window.SillyTavern={getContext:()=>c};
 window.fetch=async(url,options)=>{const body=JSON.parse(options.body);const result=await backendRequest(body);if(body.action==='repair')window.repairResult=result.data;return {ok:result.status===200,status:result.status,json:async()=>result.data}};
 }''')
 page.add_script_tag(path=str(root/'client.js'))
 page.evaluate("async()=>memoryAction(scope(c),undefined,{rev:'',start:0,rows:c.chat.map(encode),query:''})")
 page.evaluate("()=>{c.chat[30].mes='roll 后的新结局';for(let i=32;i<35;i++)c.chat.push({name:'NPC',is_user:false,mes:'新原文'+i});for(const fn of handlers.swipe)fn()}")
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 page.locator('#stm-history').evaluate('(e)=>e.open=true') if page.locator('#stm-history').count() else None
 page.locator('[data-import]').click()
 page.wait_for_function("document.querySelector('[data-progress]').textContent.includes('35 / 35')",timeout=30000)
 assert '历史内容有变化' not in page.locator('[data-message]').text_content()
 assert '备份' in page.locator('[data-message]').text_content()
 assert page.evaluate('repairResult.backup.endsWith(".sqlite")')
 assert request({'chat':'["npc.png","roll-test"]','action':'panel'})['data']['n']==35
 page.evaluate("()=>{c.chat[2].mes='更早历史被改';for(const fn of handlers.swipe)fn(2)}")
 page.locator('[data-import]').click()
 page.wait_for_function("document.querySelector('[data-message]').textContent.includes('历史内容有变化')")
 assert request({'chat':'[\"npc.png\",\"roll-test\"]','action':'panel'})['data']['n']==35
 print('32/35 tail roll repaired with backup; early history rewrite stayed blocked')
 browser.close()
backend.stdin.close();backend.wait(timeout=5)
