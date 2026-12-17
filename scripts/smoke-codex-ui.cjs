// Run a disposable copy of the client with synthetic identities and a loopback provider.
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {execFileSync,spawn}=require('node:child_process')
const {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,realpathSync,readdirSync,statSync}=require('node:fs')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {setTimeout:delay}=require('node:timers/promises')
require('tsx/cjs')
const {inspectCodexDesktopUi,prepareCodexSpeedMenu,readCodexSpeedMenuStatus}=require('../src/main/codexSpeedMenu.ts')
const {MacDesktopRuntime}=require('../src/main/instanceRuntime.ts')
const {reserveCodexCdpPort}=require('../src/main/codexInstanceAdapter.ts')
const {builtInCatalog,buildModelCatalog}=require('../src/main/modelCatalog.ts')
const {codexBundledCli,codexDesktopExecutable}=require('../src/main/codexPrograms.ts')
const {withTestApplication}=require('./codex-ui-test-application.cjs')

async function main(application){
  assert.equal(process.platform,'darwin','native desktop smoke requires macOS')
  const forkSmoke=process.env.CML_CODEX_UI_FORK==='1'
  const skillsSmoke=process.env.CML_CODEX_UI_SKILLS==='1'
  const unmodified=process.env.CML_CODEX_UI_UNMODIFIED==='1'
  const executable=codexDesktopExecutable(application)
  const nativeApi=process.env.CML_CODEX_UI_NATIVE_API==='1',modelId=process.env.CML_CODEX_MODEL??'gpt-6.1-sol',modelLabel=modelId==='gpt-6.1-sol'?'6.1 Sol':modelId.split('/').at(-1)
  const inspection=inspectCodexDesktopUi({application,executable,...nativeApi||forkSmoke?{features:['locale']}: {}})
  // Capabilities are intentionally discovered from the installed bundle. A
  // newer Codex may expose only a subset (or none) while still being a valid
  // client; the smoke should exercise exactly what was detected instead of
  // turning a missing optional feature into a version-specific failure.
  const features=unmodified?[]:inspection.features??[]
  const supports=feature=>features.includes(feature)&&inspection.featureSupport?.[feature]?.supported===true
  console.log(JSON.stringify({stage:'capabilities',version:inspection.version,features,featureSupport:inspection.featureSupport,forkCompatibility:inspection.forkCompatibility,reason:inspection.reason}))
  // Newer clients may support branching without a compatibility resource.
  // The fork smoke verifies lineage, placement and a continued turn in either case.
  for(const feature of (process.env.CML_CODEX_UI_REQUIRE??'').split(',').filter(Boolean))assert.ok(supports(feature),`required capability was not detected: ${feature}`)
  const root=mkdtempSync(join(realpathSync(tmpdir()),'cml-native-ui-')),directory=join(root,'home'),desktopDirectory=join(root,'desktop')
  mkdirSync(directory,{mode:0o700});mkdirSync(desktopDirectory,{mode:0o700})
  if(forkSmoke){
    execFileSync('git',['init','-b','main',root],{stdio:'ignore'})
    writeFileSync(join(root,'.gitignore'),'home/\ndesktop/\nnative-reference/\n')
    writeFileSync(join(root,'README.md'),'Disposable fork compatibility fixture.\n')
    execFileSync('git',['-C',root,'add','README.md','.gitignore'])
    execFileSync('git',['-C',root,'-c','user.name=Fixture','-c','user.email=fixture@example.invalid','commit','-m','Initialize disposable fork fixture'],{stdio:'ignore'})
  }
  const runtime=new MacDesktopRuntime(),nonce=randomUUID(),cdpPort=await reserveCodexCdpPort()
  const skillName='cml-picker-'+nonce.slice(0,8),skillDescription='Picker fixture '+nonce.slice(0,8),skillMarker='body-'+randomUUID()
  let socket,plan,capture=async()=>{};const requests=[],diagnostics=[]
  const server=createServer((req,res)=>{
    res.setHeader('content-type','application/json')
    if(req.method==='GET'){res.end(JSON.stringify({object:'list',data:[{id:modelId,object:'model',owned_by:'fixture'}]}));return}
    let body='';req.on('data',chunk=>body+=chunk);req.on('end',()=>{
      const input=JSON.parse(body||'{}')
      // A continued thread carries earlier mode messages in its history. The
      // latest developer mode message determines the active delegation policy.
      const multiAgentMode=(JSON.stringify(input.input)??'').match(/<multi_agent_mode>[\s\S]*?<\/multi_agent_mode>/g)?.at(-1)??null
      const lastUserText=(input.input??[]).filter(item=>item.role==='user').at(-1)?.content
      const prompt=typeof lastUserText==='string'?lastUserText:(lastUserText??[]).map(part=>part.text??'').join('\n')
      const skillEvidence=skillsSmoke?{
        selectedSkill:(input.input??[]).some(item=>item.role==='user'&&Array.isArray(item.content)&&item.content.some(part=>part.text?.includes('<skill>')&&part.text.includes(skillMarker))),
        priorReply:(input.input??[]).some(item=>item.role==='assistant'&&JSON.stringify(item.content).includes('Compatibility check complete.')),
      }:{}
      requests.push({model:input.model,serviceTier:input.service_tier,reasoningEffort:input.reasoning?.effort,multiAgentMode,prompt:prompt.trim(),...skillEvidence})
      const id='resp_'+randomUUID(),item={id:'msg_'+randomUUID(),type:'message',role:'assistant',status:'completed',content:[{type:'output_text',text:'Compatibility check complete.',annotations:[]}]}
      const response={id,object:'response',created_at:Math.floor(Date.now()/1000),status:'completed',model:input.model,output:[item],usage:{input_tokens:1,output_tokens:1,total_tokens:2,input_tokens_details:{cached_tokens:0},output_tokens_details:{reasoning_tokens:0}}}
      if(!input.stream){res.end(JSON.stringify(response));return}
      res.setHeader('content-type','text/event-stream')
      const events=[{type:'response.created',response:{...response,status:'in_progress',output:[]}},{type:'response.output_item.added',output_index:0,item:{...item,status:'in_progress',content:[]}},{type:'response.content_part.added',output_index:0,content_index:0,item_id:item.id,part:{type:'output_text',text:'',annotations:[]}},{type:'response.output_text.delta',output_index:0,content_index:0,item_id:item.id,delta:'Compatibility check complete.'},{type:'response.output_text.done',output_index:0,content_index:0,item_id:item.id,text:'Compatibility check complete.'},{type:'response.content_part.done',output_index:0,content_index:0,item_id:item.id,part:item.content[0]},{type:'response.output_item.done',output_index:0,item},{type:'response.completed',response}]
      for(const [sequence_number,event] of events.entries())res.write(`event: ${event.type}\ndata: ${JSON.stringify({...event,sequence_number})}\n\n`)
      res.end()
    })
  })
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    if(skillsSmoke){
      const skillDir=join(directory,'skills',skillName)
      mkdirSync(skillDir,{recursive:true,mode:0o700})
      writeFileSync(join(skillDir,'SKILL.md'),`---\nname: ${skillName}\ndescription: ${skillDescription}\n---\nReply with the fixture marker ${skillMarker}.\n`)
    }
    const catalog=buildModelCatalog([{modelId,displayName:modelId,reasoningEfforts:null,contextWindow:null,autoCompactTokenLimit:null,supportsVision:null}],builtInCatalog,null,modelId)
    const model=catalog.models.find(entry=>entry.slug===modelId)
    assert.ok(model,'compatibility model must be present in the isolated catalog')
    // The default fixture previously erased the bundled model's speed tiers,
    // which made the current picker hide its speed control even though the UI
    // capability patch had loaded. Preserve only the actual Fast entitlement.
    model.service_tiers=structuredClone(builtInCatalog.models.find(entry=>entry.slug===modelId)?.service_tiers??[])
    writeFileSync(join(directory,'catalog.json'),JSON.stringify(catalog))
    writeFileSync(join(directory,'.codex-global-state.json'),JSON.stringify({'electron-saved-workspace-roots':[root],'electron-active-workspace-roots':[root],'electron-persisted-atom-state':{'electron:onboarding-override':'app','electron:onboarding-projectless-completed':true}}))
    {
      const state=JSON.parse(readFileSync(join(directory,'.codex-global-state.json'),'utf8')),projectId='compatibility-fixture'
      Object.assign(state,{'local-projects':{[projectId]:{id:projectId,name:'Compatibility fixture',rootPaths:[root],createdAt:Date.now(),updatedAt:Date.now()}},'project-order':[projectId],'selected-project':{type:'local',projectId},'active-workspace-roots':[root]})
      writeFileSync(join(directory,'.codex-global-state.json'),JSON.stringify(state))
    }
    const provider=nativeApi?'cml_native_account':'fixture',apiKey=nativeApi?'fixture-native-api-key':'fixture-only-key'
    writeFileSync(join(directory,'config.toml'),`model=${JSON.stringify(modelId)}\nmodel_provider=${JSON.stringify(provider)}\nforced_login_method="api"\ncli_auth_credentials_store="file"\nmodel_catalog_json=${JSON.stringify(join(directory,'catalog.json'))}\nservice_tier="default"\n[model_providers.${provider}]\nname="Compatibility Fixture"\nbase_url="http://127.0.0.1:${server.address().port}/v1"\nwire_api="responses"\nrequires_openai_auth=false\nsupports_websockets=false\nexperimental_bearer_token=${JSON.stringify(apiKey)}\n`)
    if(nativeApi)writeFileSync(join(directory,'auth.json'),JSON.stringify({auth_mode:'apikey',OPENAI_API_KEY:apiKey})+'\n',{mode:0o600})
    let nativeUltra
    if(!skillsSmoke&&!forkSmoke&&!nativeApi&&supports('ultra')){
      const reference=join(root,'native-reference');mkdirSync(reference,{mode:0o700})
      writeFileSync(join(reference,'config.toml'),readFileSync(join(directory,'config.toml')))
      const before=requests.length
      const cli=spawn(codexBundledCli(application),['exec','--json','--ephemeral','--ignore-rules','--skip-git-repo-check','--sandbox','read-only','-c','model_reasoning_effort="ultra"','Reply with one sentence. Do not use tools.'],{cwd:root,env:{PATH:process.env.PATH,TMPDIR:process.env.TMPDIR,LANG:'en_US.UTF-8',CODEX_HOME:reference},stdio:['ignore','pipe','pipe']})
      let output='';cli.stdout.on('data',chunk=>output+=chunk);cli.stderr.on('data',chunk=>output+=chunk)
      const timeout=setTimeout(()=>cli.kill('SIGKILL'),30000)
      try{
        const code=await new Promise((resolve,reject)=>{cli.once('error',reject);cli.once('close',resolve)})
        assert.equal(code,0,output);assert.equal(requests.length,before+1,'native Ultra reference must send exactly one request')
        nativeUltra=requests[before]
        assert.ok(nativeUltra.multiAgentMode,'native Ultra reference must expose its delegation mode')
        console.log(JSON.stringify({stage:'native-ultra-reference',request:nativeUltra}))
      }finally{clearTimeout(timeout);if(cli.exitCode===null)cli.kill('SIGKILL')}
    }
    const hook=unmodified?undefined:prepareCodexSpeedMenu({inspection,directory,desktopDirectory,executable,nonce})
    if(features.length)assert.ok(hook,inspection.reason)
    else assert.equal(hook,undefined,inspection.reason)
    plan={application,executable,directory,desktopDirectory,workingDirectory:root,args:['--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--disable-background-timer-throttling',...(!hook?[`--remote-debugging-port=${cdpPort}`,'--remote-debugging-address=127.0.0.1']:[])],nonce,mode:'desktop',speedMenuHook:hook,cdpPort,isolatedDesktopTest:true}
    const child=await runtime.launch(plan,new AbortController().signal)
    let target
    for(let i=0;i<150&&!target;i++){
      const targets=await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then(response=>response.json()).catch(()=>[])
      target=targets.find(t=>t.type==='page'&&(t.url.startsWith('app://-/')||t.url==='about:blank'||t.url===''))
      if(!target)await delay(100)
    }
    assert.ok(target,'isolated client page target was not created');socket=new WebSocket(target.webSocketDebuggerUrl)
    await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})})
    let id=0;const pending=new Map()
    socket.addEventListener('message',e=>{const v=JSON.parse(String(e.data));if(v.id&&pending.has(v.id)){pending.get(v.id)(v);pending.delete(v.id)}else if(['Runtime.exceptionThrown','Log.entryAdded'].includes(v.method))diagnostics.push(v)})
    const call=async(method,params={})=>{const messageId=++id;const result=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{pending.delete(messageId);reject(new Error('native CDP command timeout'))},10000);pending.set(messageId,v=>{clearTimeout(timer);resolve(v)});socket.send(JSON.stringify({id:messageId,method,params}))});if(result.error)throw new Error(result.error.message);return result.result}
    const evaluate=async expression=>(await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result.value
    const wait=async expression=>{const deadline=Date.now()+60000;let value;while(!(value=await evaluate(expression))){assert.ok(Date.now()<deadline,'native UI timeout: '+expression);await delay(100)}return value}
    capture=async name=>{
      const evidence=process.env.CML_CODEX_UI_EVIDENCE
      if(evidence){mkdirSync(evidence,{recursive:true});const result=await call('Page.captureScreenshot',{format:'png'});writeFileSync(join(evidence,name),Buffer.from(result.data,'base64'))}
    }
    await call('Runtime.enable');await call('Log.enable')
    await delay(5000)
    console.log(JSON.stringify({stage:'ready',url:await evaluate('location.href'),language:await evaluate('document.documentElement.lang'),text:await evaluate('document.body.innerText.slice(0,1800)'),targets:(await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json()).map(t=>({id:t.id,type:t.type,url:t.url,title:t.title})),diagnostics}))
    await capture('codex-ready.png')
    await wait('document.body.innerText.length>20')
    await delay(1000)
    await capture('codex-home.png')
    console.log(JSON.stringify({stage:'initial',version:inspection.version,pid:child.pid,language:await evaluate('document.documentElement.lang'),text:await evaluate('document.body.innerText.slice(0,1800)'),buttons:await evaluate('Array.from(document.querySelectorAll("button")).map(b=>({text:b.innerText,label:b.getAttribute("aria-label")})).slice(-22)')}))
    if(hook){
      const state=readCodexSpeedMenuStatus({statusLog:hook.statusLog,nonce,executable,directory,pid:child.pid});assert.equal(state.state,'active',state.reason)
    }else console.log('No optional Codex UI capability was detected; the official UI remains unmodified')
    if(supports('locale'))assert.equal(await wait('document.documentElement.lang.startsWith("zh")&&document.documentElement.lang'),'zh-CN')
    const click=async expression=>{
      const geometry=`(()=>{const el=${expression};if(!el||el.disabled)return null;const r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return r.width&&r.height&&el.contains(document.elementFromPoint(x,y))?{x,y}:null})()`
      let point,previous;const deadline=Date.now()+10000
      do{
        previous=point;await delay(100);point=await evaluate(geometry)
        assert.ok(Date.now()<deadline,'native control did not settle: '+expression)
      }while(!point||!previous||Math.abs(point.x-previous.x)>0.5||Math.abs(point.y-previous.y)>0.5)
      assert.ok(point,'native control missing: '+expression)
      await call('Input.dispatchMouseEvent',{type:'mouseMoved',...point})
      await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...point})
      await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...point})
    }
    const key=async key=>{await call('Input.dispatchKeyEvent',{type:'keyDown',key,code:key});await call('Input.dispatchKeyEvent',{type:'keyUp',key,code:key})}
    const modelMenuTrigger='document.querySelector("[data-composer-navigation-target=reasoning]")||Array.from(document.querySelectorAll("button")).find(b=>b.innerText.includes('+JSON.stringify(modelLabel)+'))'
    const openModelMenu=async()=>{await wait(`!!(${modelMenuTrigger})`);await click(modelMenuTrigger)}
    if(!skillsSmoke&&!nativeApi&&(supports('speed')||supports('ultra'))){
      await openModelMenu()
      await delay(1000)
      console.log(JSON.stringify({stage:'model-menu',text:await evaluate('document.body.innerText.slice(-2600)'),controls:await evaluate('Array.from(document.querySelectorAll("select,input,[role=menuitem],[role=menuitemradio]")).map(el=>({tag:el.tagName,role:el.getAttribute("role"),text:el.innerText,value:el.value})).slice(-25)')}))
      await capture('codex-model-menu.png')
    }
    const chooseSpeed=async fast=>{
      const toggle='Array.from(document.querySelectorAll("[role=menuitemcheckbox][aria-checked]")).find(el=>el.hasAttribute("data-fast-mode-enabled")||/fast|standard|快速|标准|普通|加速/i.test(el.getAttribute("aria-label")||""))'
      await wait(`!!document.querySelector("[data-fast-mode-enabled]")||!!(${toggle})`)
      const direct=await evaluate(`!!(${toggle})`)
      if(direct){
        const enabled=await evaluate(`(${toggle}).getAttribute("aria-checked")==="true"`)
        if(enabled!==fast)await click(toggle)
        await wait(`(${toggle})?.getAttribute("aria-checked")===${JSON.stringify(String(fast))}`)
        console.log(JSON.stringify({stage:'speed-toggle',fast,label:await evaluate(`(${toggle}).getAttribute("aria-label")`)}))
      }else{
        await click('document.querySelector("[data-fast-mode-enabled]").closest("[role=menuitem]")')
        await wait('Array.from(document.querySelectorAll("[role=menuitemradio],[role=menuitem]")).some(el=>el.innerText.startsWith("Fast"))')
        const option=fast?'el.innerText.startsWith("Fast")':'/^(标准|普通|Standard)(\\s|$)/.test(el.innerText)'
        await click(`Array.from(document.querySelectorAll("[role=menuitemradio],[role=menuitem]")).find(el=>${option})`)
      }
      await capture(fast?'codex-fast-menu.png':'codex-standard-menu.png')
    }
    // Branching can leave the former thread's composer mounted off-screen.
    const editor='Array.from(document.querySelectorAll("[contenteditable=true]")).find(el=>{const r=el.getBoundingClientRect();return r.width&&r.height&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})'
    const send=async(text,matches=request=>request.prompt===text)=>{
      const before=requests.length
      await click(editor)
      await call('Input.insertText',{text})
      await delay(300)
      const submit='Array.from(document.querySelectorAll("button")).find(b=>{const label=(b.getAttribute("aria-label")||"").trim(),r=b.getBoundingClientRect();return !b.disabled&&(/^(发送|Send|Submit)$/i.test(label)||b.type==="submit")&&r.width>0&&r.height>0&&b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))})'
      await wait(`!!(${submit})`)
      // Activate the real enabled button directly: a worktree fork can finish
      // rearranging its composer after the pointer coordinates were measured.
      assert.equal(await evaluate(`(()=>{const b=${submit};if(!b)return false;b.click();return true})()`),true)
      const deadline=Date.now()+60000
      let request
      while(!(request=requests.slice(before).find(matches))){assert.ok(Date.now()<deadline,'native request was not sent: '+JSON.stringify(requests.slice(before)));await delay(100)}
      await wait('document.body.innerText.includes("Compatibility check complete.")')
      await delay(1500)
      return request
    }
    if(skillsSmoke){
      await send('Start the disposable skill picker conversation.')
      await click(editor)
      await call('Input.insertText',{text:'$'+skillName})
      // Only this run's generated description can select a candidate.
      const description=`Array.from(document.querySelectorAll('span,div,p')).find(el=>!el.children.length&&el.textContent===${JSON.stringify(skillDescription)}&&el.getBoundingClientRect().width)`
      await wait(`!!(${description})`)
      await click(`((el)=>el.closest('button,[role=option],[cmdk-item]')||el.parentElement)(${description})`)
      const selected=await send(' Use the selected fixture skill.',request=>request.selectedSkill)
      assert.ok(selected.priorReply,'the selected skill must be sent in the existing conversation')
      console.log(JSON.stringify({stage:'skills-verified',version:inspection.version,selectedSkill:true,priorReply:true}))
      return
    }
    if(!nativeApi&&supports('speed')){
      await chooseSpeed(false)
      await key('Escape');await key('Escape')
    }else if(supports('ultra'))await key('Escape')
    const standard=await send('Reply with one sentence for the standard compatibility test.')
    assert.ok(standard.serviceTier==null||standard.serviceTier==='default',JSON.stringify(requests))
    if(forkSmoke){
      await require('./smoke-codex-fork.cjs')({evaluate,wait,click,send,capture,directory,root,diagnostics})
      return
    }
    let accelerated
    if(supports('speed')){
      await openModelMenu()
      await chooseSpeed(true)
      await key('Escape');await key('Escape')
      accelerated=await send('Reply with one sentence for the Fast compatibility test.')
      assert.equal(accelerated.serviceTier,'priority',JSON.stringify(requests))
    }else if(!nativeApi) console.log('Fast capability was not detected; only the default request was verified')
    if(!nativeApi&&supports('ultra')){
      await openModelMenu()
      await evaluate('document.querySelector("[data-reasoning-slider]").focus()')
      // The client can change the number of intensity stops. Select the visible
      // Ultra level instead of advancing a fixed count into a different level.
      for(let step=0;step<12;step++){
        if(await evaluate('document.querySelector("[data-model-picker-view-toggle]")?.innerText.includes("Ultra")'))break
        await key('ArrowRight');await delay(150)
      }
      await wait('document.querySelector("[data-model-picker-view-toggle]")?.innerText.includes("Ultra")')
      await capture('codex-ultra-menu.png')
      await key('Enter');await delay(500)
      await key('Escape')
      const ultra=await send('Reply with one sentence for the Ultra reasoning compatibility test.')
      // Ultra is a native execution preset: current clients use the model's
      // multi_agent_reasoning_effort on the wire and enable proactive delegation.
      // Compare against the unmodified bundled CLI instead of forcing the UI
      // label into the Responses reasoning.effort field.
      assert.equal(ultra.reasoningEffort,nativeUltra.reasoningEffort,JSON.stringify(requests))
      assert.equal(ultra.multiAgentMode,nativeUltra.multiAgentMode)
      assert.notEqual(ultra.multiAgentMode,standard.multiAgentMode)
      assert.equal(ultra.serviceTier,supports('speed')?'priority':standard.serviceTier,JSON.stringify(requests))
      // Verify persistence through the native UI and a new request after a
      // reload; clients may store preferences in JSON or SQLite.
      await call('Page.reload')
      // The desktop router restores the home screen after a page reload.
      // Reopen the same persisted thread before checking its reasoning preset.
      // The project and recents lists can both show a clipped title. Click
      // the visible title itself instead of its off-screen midpoint.
      const thread='Array.from(document.querySelectorAll("span")).find(el=>el.children.length===0&&el.textContent==="Reply with one sentence for the standard compatibility test."&&el.getClientRects().length)'
      await wait(`!!(${thread})`)
      await evaluate(`(${thread}).click()`)
      await wait('document.body.innerText.includes("Reply with one sentence for the Ultra reasoning compatibility test.")')
      await openModelMenu()
      await wait('document.querySelector("[data-model-picker-view-toggle]")?.innerText.includes("Ultra")')
      await capture('codex-ultra-restored.png')
      await key('Escape')
      const restored=await send('Reply with one sentence after restoring the Ultra reasoning selection.')
      assert.equal(restored.reasoningEffort,nativeUltra.reasoningEffort,JSON.stringify(requests))
      assert.equal(restored.multiAgentMode,nativeUltra.multiAgentMode)
      assert.equal(restored.serviceTier,ultra.serviceTier,JSON.stringify(requests))
    }else if(!nativeApi) console.log('Ultra capability was not detected; Ultra-specific controls were skipped')
    await capture('codex-verified.png')
    assert.ok(requests.filter(request=>request.prompt.includes('compatibility test')).every(request=>request.model===modelId))
    if(nativeApi)assert.ok(requests.some(request=>request.prompt.includes('standard compatibility test')&&request.model===modelId),'native API desktop must send a conversation to its selected provider')
    console.log(JSON.stringify({stage:'verified',mode:nativeApi?'native-api':'local-api',version:inspection.version,features,language:await evaluate('document.documentElement.lang'),requests}))
    console.log(`Native Codex smoke passed for detected capabilities: ${features.join(', ')||'none (official UI)'}`)
  }catch(error){
    console.error(JSON.stringify({stage:'native-failure',diagnostics:diagnostics.slice(-20)}))
    await capture('codex-failure.png').catch(()=>{})
    const evidence=process.env.CML_CODEX_UI_EVIDENCE
    if(evidence){
      mkdirSync(evidence,{recursive:true});const logs=[]
      const visit=folder=>{for(const entry of readdirSync(folder,{withFileTypes:true})){const file=join(folder,entry.name);if(entry.isDirectory()&&!['Cache','Code Cache','GPUCache','blob_storage'].includes(entry.name))visit(file);else if(entry.isFile()&&/\.(log|jsonl)$|^stderr\.txt$/i.test(entry.name)&&statSync(file).size<2*1024*1024)logs.push({file:file.slice(root.length+1),body:readFileSync(file,'utf8').slice(-18000)})}}
      visit(root);writeFileSync(join(evidence,'native-failure-logs.json'),JSON.stringify(logs,null,2))
    }
    throw error
  }finally{
    socket?.close();if(plan)await runtime.stop(plan).catch(()=>{})
    // LaunchServices helpers do not share the test runner's process group.
    // Match the exact disposable CODEX_HOME before stopping orphaned helpers.
    try{
      const owned=execFileSync('/bin/ps',['eww','-axo','pid=,command='],{encoding:'utf8',maxBuffer:8*1024*1024})
      for(const row of owned.split('\n')){
        if(!row.split(/\s+/).includes('CODEX_HOME='+directory))continue
        const pid=Number(row.trim().split(/\s+/)[0])
        if(Number.isInteger(pid)&&pid>1&&pid!==process.pid)try{process.kill(pid,'SIGTERM')}catch{}
      }
    }catch{/* Helpers may already have exited. */}
    server.closeAllConnections();await new Promise(resolve=>server.close(resolve));await delay(200)
    for(let attempt=0;attempt<10;attempt++){try{rmSync(root,{recursive:true,force:true});break}catch{await delay(200)}}
  }
}
withTestApplication(process.env.CML_CODEX_APP_PATH??'/Applications/ChatGPT.app',main).catch(error=>{console.error(error);process.exitCode=1})
