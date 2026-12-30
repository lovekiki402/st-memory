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
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.expose_function('backendRequest',request)
 page.set_content('<main></main>')
 page.evaluate('''()=>{
  window.calls=0;window.handlers={};
  window.c={chat:[{name:'NPC',is_user:false,mes:'图书馆'}],characters:[{avatar:'a',name:'NPC'}],characterId:0,chatId:'x',eventSource:{on:(n,f)=>(handlers[n]??=[]).push(f)},eventTypes:{CHAT_CHANGED:'changed'},getRequestHeaders:()=>({}),setExtensionPrompt(){},generateRaw:async()=>{calls++;return '以下为提取结果：\\n```json\\n'+JSON.stringify([{category:'场景记忆',body:'图书馆',weight:3,layer:'摘要',source:0}])+'\\n```'}};
  window.SillyTavern={getContext:()=>c};
  window.fetch=async(url,options)=>{const result=await backendRequest(JSON.parse(options.body));return {ok:result.status===200,status:result.status,json:async()=>result.data}};
 }''')
 page.add_script_tag(path=str(root/'client.js'))
 page.evaluate("async()=>memoryAction(scope(c),undefined,{rev:'',start:0,rows:c.chat.map(encode),query:''})")
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 page.locator('#stm-api>summary').click()
 page.locator('[name=mode]').select_option('st')
 assert page.locator('[name=auto]').is_checked()
 page.locator('[data-save] button').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 page.wait_for_function('calls===1',timeout=12000)
 page.wait_for_function("document.querySelector('[data-version]').textContent.includes('第 1 条')",timeout=12000)
 assert not errors,errors
 print('auto UI: saving ST mode processed existing backlog and refreshed progress; calls =',page.evaluate('calls'))
 browser.close()
backend.stdin.close();backend.wait(timeout=5)
