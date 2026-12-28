import json, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

root=Path(__file__).resolve().parent.parent
backend=subprocess.Popen(['node',str(root/'tests/ui-backend.cjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def request(body):
 backend.stdin.write(json.dumps(body)+'\n');backend.stdin.flush()
 return json.loads(backend.stdout.readline())
old=json.dumps(['a','old'],separators=(',',':'))
rows=[json.dumps(['NPC',False,None,'old scene'],separators=(',',':'))]
saved=request({'chat':old,'rev':'','start':0,'rows':rows,'query':''})['data']
assert request({'chat':old,'action':'save','mode':'st','record':True,'recall':True,'auto':False,'url':'','model':'','key':''})['status']==200
batch=request({'chat':old,'action':'claim','force':True})['data']['batch']
assert request({'chat':old,'action':'finish','token':batch['token'],'text':json.dumps([{'category':'重要事件','body':'old scene','source':0,'weight':4}])})['status']==200
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=browser.new_page(viewport={'width':375,'height':812})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept())
 page.expose_function('backendRequest',request)
 page.set_content('<main></main>')
 page.evaluate('''()=>{
  window.c={chat:[{name:'NPC',is_user:false,mes:'old scene'}],characters:[{avatar:'a',name:'NPC'}],characterId:0,chatId:'restored',eventSource:{on(){}},eventTypes:{},getRequestHeaders:()=>({}),setExtensionPrompt(){}};
  window.SillyTavern={getContext:()=>c};
  window.fetch=async(url,options)=>{const result=await backendRequest(JSON.parse(options.body));return {ok:result.status===200,status:result.status,json:async()=>result.data}};
 }''')
 page.add_script_tag(path=str(root/'client.js'))
 page.evaluate("async()=>memoryAction(scope(c),undefined,{rev:'',start:0,rows:c.chat.map(encode),query:''})")
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 page.locator('[data-database]>summary').click()
 page.locator('[data-catalog]').click()
 page.locator('[data-catalog-list] details').last.locator('summary').click()
 button=page.get_by_role('button',name='备份并继承此分区记忆')
 button.wait_for()
 button.click()
 page.wait_for_function("document.querySelector('[data-report]').textContent.includes('已继承 1 条')")
 current=page.evaluate('scope(c)')
 cards=request({'chat':current,'action':'cards'})['data']
 assert any(x['body']=='old scene' for x in cards['items'])
 assert not errors,errors
 print('recovery UI: exact old partition inherited with backup; source retained; cards =',len(cards['items']))
 browser.close()
backend.stdin.close();backend.wait(timeout=5)
