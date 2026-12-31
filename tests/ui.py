import json, subprocess
from pathlib import Path
root=Path(__file__).resolve().parent.parent
from playwright.sync_api import sync_playwright
backend=subprocess.Popen(['node',str(root/'tests/ui-backend.cjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def request(body):
 backend.stdin.write(json.dumps(body)+'\n'); backend.stdin.flush()
 return json.loads(backend.stdout.readline())
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 page=b.new_page(viewport={'width':375,'height':812})
 errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('dialog',lambda d:d.accept())
 page.expose_function('backendRequest',request)
 page.set_content('<style>body{transform:translateZ(0)}body>button{display:none!important;visibility:hidden!important}</style><main></main>')
 page.evaluate('''()=>{
 window.handlers={};
 window.c={chat:[{name:'测试',is_user:false,mes:'图书馆'}],characters:[{avatar:'a',name:'林夏'}],characterId:0,chatId:'x',eventSource:{on:(n,f)=>(handlers[n]??=[]).push(f)},eventTypes:{CHAT_CHANGED:'changed'},getRequestHeaders:()=>({}),setExtensionPrompt(){}};
 window.SillyTavern={getContext:()=>c};
 window.fetch=async(url,options)=>{const result=await backendRequest(JSON.parse(options.body));return {ok:result.status===200,status:result.status,json:async()=>result.data}};
 window.snap={apiVersion:1,chat:{id:'x',length:1},coverage:{complete:true},vars:{engine_meta:{system_name:'Baibaoshu_Memory_Engine_Vars',version:'2.0',current_location:'图书馆'},global_rules:{affection_score_range:[0,100]},protagonist:{inventory:[]},characters:{lin:{name:'林夏',current_location:'图书馆',affection_system:{affection_score:20}}}}};
 window.STBaiBaiBook={getSnapshot:()=>structuredClone(snap)};
 }''')
 page.add_script_tag(path=str(root/'client.js'))
 page.evaluate("async()=>memoryAction(scope(c),undefined,{rev:'',start:0,rows:c.chat.map(encode),query:''})")
 ball=page.locator('#stm-launch')
 assert ball.is_visible()
 page.add_style_tag(content='html{transform:translateZ(0)} #theme-cover{position:fixed;inset:0;background:white;z-index:2147483647}')
 page.evaluate('''()=>{const cover=document.createElement('div');cover.id='theme-cover';document.body.append(cover)}''')
 assert page.evaluate("document.querySelector('#stm-launch-host').matches(':popover-open')")
 point=ball.bounding_box()
 assert page.evaluate("([x,y])=>document.elementFromPoint(x,y)?.id==='stm-launch-host'",[point['x']+30,point['y']+30])
 page.evaluate("document.querySelector('#theme-cover').remove()")
 before=ball.bounding_box()
 assert before['x']<30
 page.mouse.move(before['x']+20,before['y']+20)
 page.mouse.down()
 page.mouse.move(before['x']-35,before['y']-35,steps=5)
 page.mouse.up()
 after=ball.bounding_box()
 assert after['x']<before['x'] and after['y']<before['y']
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 assert page.locator('#stm-injection').text_content()=='本页尚未生成'
 page.locator('[data-reset-ball]').click()
 assert abs(ball.bounding_box()['x']-8)<2
 assert '请更新后端' not in page.locator('[data-version]').text_content()
 head=page.locator('.stm-head')
 top=head.bounding_box()['y']
 page.locator('#stm-dialog').evaluate('(e)=>e.scrollTop=e.scrollHeight')
 assert abs(head.bounding_box()['y']-top)<3
 page.locator('#stm-dialog').evaluate('(e)=>e.scrollTop=0')
 page.locator('[data-native]>summary').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.includes('当前无有效变量')")
 page.locator('[data-native-template]').click()
 page.locator('[data-native-save]').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.startsWith('已保存')")
 page.locator('[data-native-import]').click()
 assert json.loads(page.locator('[data-native-json]').input_value())['engine_meta']['current_location']=='图书馆'
 page.locator('[data-native-save]').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.startsWith('已保存')")
 page.locator('[data-native-read]').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.startsWith('已保存')")
 assert json.loads(page.locator('[data-native-json]').input_value())['characters']['lin']['affection_system']['affection_score']==20
 with page.expect_download() as d: page.locator('[data-native-export]').click()
 assert d.value.suggested_filename=='st-memory-variables.json'
 page.locator('[data-native-history]>summary').click()
 assert page.locator('[data-native-list] p').count()==2
 page.locator('[data-native-list] button').last.click()
 assert json.loads(page.locator('[data-native-json]').input_value())['engine_meta']['system_name']=='ST_Memory_Native'
 page.locator('[data-native-read]').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.startsWith('已保存')")
 page.locator('[data-native]>summary').click()
 # Collapsed and closed panels must perform zero variable DOM mutations.
 page.evaluate("()=>{window.mutations=0;window.mo=new MutationObserver(ms=>mutations+=ms.length);mo.observe(document.querySelector('[data-book-values]'),{subtree:true,childList:true,characterData:true})}")
 page.evaluate("()=>scheduleBook({bbs:true,bbsAll:false,bbsActor:'',record:true})")
 page.wait_for_timeout(650)
 assert page.evaluate('mutations')==0
 page.locator('[data-book]>summary').click()
 page.wait_for_function("document.querySelector('[data-book-values]').textContent.includes('图书馆')")
 page.evaluate('mutations=0')
 page.evaluate("()=>scheduleBook({bbs:true,bbsAll:false,bbsActor:'',record:true})")
 page.wait_for_timeout(650)
 assert page.evaluate('mutations')==0
 page.locator('.stm-close').click()
 page.evaluate("()=>{snap.vars.engine_meta.current_location='车站';scheduleBook({bbs:true,bbsAll:false,bbsActor:'',record:true})}")
 page.wait_for_timeout(650)
 assert page.evaluate('mutations')==0
 page.locator('#stm-launch').click()
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 assert '请更新后端' not in page.locator('[data-version]').text_content()
 head=page.locator('.stm-head')
 top=head.bounding_box()['y']
 page.locator('#stm-dialog').evaluate('(e)=>e.scrollTop=e.scrollHeight')
 assert abs(head.bounding_box()['y']-top)<3
 page.locator('#stm-dialog').evaluate('(e)=>e.scrollTop=0')
 page.locator('[data-book]>summary').click()
 page.wait_for_function("document.querySelector('[data-book-values]').textContent.includes('车站')")
 # Switch while native state is loaded: no data from previous chat remains.
 page.evaluate("()=>{c.chatId='y';for(const f of handlers.changed)f()}")
 page.wait_for_function("!document.querySelector('fieldset').disabled")
 assert page.locator('[data-native-json]').input_value()==''
 page.locator('[data-native]>summary').click()
 page.wait_for_function("document.querySelector('[data-native-status]').textContent.includes('当前无有效变量')")
 assert not errors,errors
 assert page.evaluate("document.querySelector('#stm-dialog').scrollWidth <= document.querySelector('#stm-dialog').clientWidth")
 print('375px UI: native save/import/export/history/chat isolation PASS; collapsed/closed/unchanged variable DOM mutations = 0; reopen freshness PASS; page errors = 0')
 b.close()
backend.stdin.close();backend.wait(timeout=5)
