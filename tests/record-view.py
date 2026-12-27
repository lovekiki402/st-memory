import json,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parent.parent
backend=subprocess.Popen(['node',str(root/'tests/ui-backend.cjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def request(body):
 backend.stdin.write(json.dumps(body)+'\n');backend.stdin.flush();return json.loads(backend.stdout.readline())
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':375,'height':812})
 page.expose_function('backendRequest',request)
 page.set_content('<main></main>')
 page.evaluate('''()=>{
 window.c={chat:[{name:'NPC',is_user:false,mes:'开端'+('长原文'.repeat(450))+'终点'}],characters:[{avatar:'a'}],characterId:0,chatId:'long',eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt(){}};
 window.SillyTavern={getContext:()=>c};
 window.fetch=async(url,options)=>{const result=await backendRequest(JSON.parse(options.body));return {ok:result.status===200,status:result.status,json:async()=>result.data}};
 }''')
 page.add_script_tag(path=str(root/'client.js'))
 page.evaluate("async()=>memoryAction(scope(c),undefined,{rev:'',start:0,rows:c.chat.map(encode),query:''})")
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 page.locator('[data-records]>summary').click()
 page.locator('[data-list] details>summary').click()
 assert page.locator('[data-list] details p').text_content().endswith('终点')
 assert page.locator('[data-list] textarea').input_value()==''
 page.locator('[data-list] button').first.click()
 assert page.locator('[data-list] details p').evaluate('(e)=>e.style.maxHeight')=='none'
 assert page.locator('[data-list] details p').text_content().endswith('终点')
 assert page.locator('[data-list] button').last.is_disabled()
 print('long source ending retained; full text expandable; summary editor empty and separately limited')
 browser.close()
backend.stdin.close();backend.wait(timeout=5)
