// npm's Playwright and a headed Chrome are needed only for this isolated QA.
// Never run the production helper against a browser.
const {chromium}=require('playwright');
const {randomBytes}=require('node:crypto');
const {spawn}=require('node:child_process');
const {readFileSync,mkdtempSync,rmSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
  const {inlinePanelIcon}=await import('../../plugins/timeline/icon.mjs');
  const {remoteRoute}=await import('../../plugins/timeline/navigator.mjs');
  const {references}=await import('../../plugins/timeline/navigate.mjs');
  const {defaults,schedules}=await import('../../plugins/timeline/preferences.mjs');
  const {identityStore}=await import('../../plugins/timeline/remote-identity.mjs');
  const {createAssistant}=await import('../../plugins/timeline/desktop-assistant.mjs');
  const managed=!!process.env.NAV_MANAGED;
  const html=inlinePanelIcon(readFileSync(join(__dirname,'../../plugins/timeline/panel.html'),'utf8'));
  const pair={secret:randomBytes(32).toString('hex'),expires:Date.now()+150000};
  const turns=Array.from({length:100},(_,i)=>({question:'测试历史索引与查询优化 第 '+(i+1)+' 项',answer:'仅用于模拟验证。'}));
  const links=references('demo',turns,1,turns.length);
  const browser=await chromium.launch({channel:'chrome',headless:false,
    args:['--force-renderer-accessibility','--window-size=1100,760']});
  const logs=[],errors=[];
  let child,manager;
  const dir=mkdtempSync(join(tmpdir(),'atlas-qa-')),identity=identityStore(dir);
  try{
    const page=await browser.newPage({viewport:{width:1050,height:630}});
    if(process.env.NAV_TRACE) {
      page.on('console',m=>{if(m.text().startsWith('fixture:'))console.log(m.text())});
      await page.addInitScript(()=>{
        for(const type of ['blur','focus','click']) document.addEventListener(type,e=>{
          if(e.target.closest?.('[class^="atlas-receipts-"]'))console.log('fixture:',type,e.target.textContent,e.isTrusted,e.detail);
        },true);
      });
    }
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Atlas Navigator Test</title><body></body>'}));
    await page.goto('https://test.invalid/atlas');
    let tamper=false;
    await page.exposeFunction('assistant',async args=>args.settings ?
      {values:defaults,schedules,enabled:false,titleAccess:false,release:{platform:'linux'},assistant:await identity.status()}
      :identity.action(args.assistant));
    await page.exposeFunction('locate',async args=>{
      assert.equal(args.navigator,true);
      const packet=remoteRoute('demo',turns,args,managed?await identity.signer(true):pair);
      if(tamper) packet.signature='0'.repeat(packet.signature.length);
      return packet;
    });
    await page.evaluate(({html,turns,links})=>{
      document.body.style.margin='0';
      const main=document.createElement('main');
      const area=document.createElement('div');
      area.className='thread-scroll-container';
      area.style='width:610px;height:560px;overflow:auto;overflow-anchor:none';
      main.append(area);document.body.append(main);
      const before=document.createElement('div'), after=document.createElement('div');
      let last='';
      const draw=()=>{
        const y=area.scrollTop;
        const a=Math.max(0,Math.floor(y/320)-2),b=Math.min(turns.length,Math.ceil((y+560)/320)+2);
        if(last===a+'-'+b) return;
        last=a+'-'+b;
        before.style.height=a*320+'px';after.style.height=(turns.length-b)*320+'px';
        const rows=[before];
        for(let i=a;i<b;i++){
          const q=document.createElement('div');
          q.className='bg-user-message';
          q.setAttribute('role','group');
          q.dataset.n=i+1;
          q.style='box-sizing:border-box;background:#def;height:48px;padding:10px';
          q.textContent=turns[i].question;
          const reply=document.createElement('div');
          reply.style.height='272px';
          reply.textContent=turns[i].answer;
          rows.push(q,reply);
        }
        area.replaceChildren(...rows,after);area.scrollTop=y;
      };
      draw();area.scrollTop=area.scrollHeight;draw();area.onscroll=draw;
      window.presses=[];
      window.showRail=()=>{
        const rail=document.createElement('nav');
        rail.setAttribute('aria-label','User messages');
        rail.style='position:fixed;top:4px;left:612px;width:14px';
        links.forEach(({round})=>{
          const b=document.createElement('button');
          b.style='display:block;width:8px;height:5px;padding:0';
          b.setAttribute('aria-label','Jump to user message '+round);
          b.onclick=()=>{window.presses.push(round);area.scrollTop=(round-1)*320;draw()};
          rail.append(b);
        });
        main.append(rail);
      };
      const w=document.createElement('iframe');
      w.style='width:395px;height:590px;position:fixed;top:10px;right:0';
      w.srcdoc=html;
      const send=obj=>w.contentWindow.postMessage({jsonrpc:'2.0',...obj},'*');
      const data={revision:'abc',entries:links.map(link=>({question:'问题 '+link.round,outcome:'测试完成。',state:'已验证',start:link.round,end:link.round,time:new Date().toISOString(),links:[link]})),total:links.length,navigation:'navigator',missing:0};
      addEventListener('message',async({source,data:m})=>{
        if(source!==w.contentWindow)return;
        const {id,method,params}=m;
        if(method==='ui/initialize')send({id,result:{hostCapabilities:{},hostContext:{displayMode:'fullscreen'}}});
        if(method==='ui/notifications/initialized')send({method:'ui/notifications/tool-result',params:{_meta:{timeline:data}}});
        if(method==='tools/call'){
          const value=params.name==='timeline_locate'?await window.locate(params.arguments):
            params.arguments.settings || params.arguments.assistant ?await window.assistant(params.arguments):{unchanged:true};
          send({id,result:{_meta:{timeline:value}}});
        }
      });
      document.body.append(w);
    },{html,turns,links});
    const frame=page.frameLocator('iframe');
    const button=n=>frame.locator('.rounds.direct').nth(n-1);
    await button(1).waitFor({timeout:3500});
    await page.bringToFront();
    const binary=join(__dirname,'../build/atlas-fixture');
    function start(file,args,options) {
      child=spawn(file,args,{...options,stdio:['pipe','pipe','inherit']});
      child.stdout.on('data',b=>{logs.push(String(b));process.stdout.write(b)});
      return child;
    }
    if(managed) {
      manager=createAssistant(dir,{bundled:true,prepare:async()=>binary,launch:start});
      await manager.sync();
    } else start(binary,[],{}).stdin.end(JSON.stringify(pair)+'\n');
    for(let i=0;i<50&&!logs.join('').includes('ready');i++) await page.waitForTimeout(80);
    if(!logs.length) console.log('startup',child?.exitCode,child?.signalCode,await manager?.status());
    await page.waitForTimeout(200);
    assert.match(logs.join(''),/ready/);
    if(managed) {
      await button(95).evaluate(b=>b.click());
      await page.waitForTimeout(140);
      assert.equal(await identity.signer(),null);
      await button(1).click();
      await page.waitForTimeout(130);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(330);
      assert.deepEqual((await manager.status()).trusted,[]);
      await jump(95);
      assert.deepEqual((await manager.status()).trusted,[(await identity.status()).code]);
      assert.ok(!logs.join('').includes('connected'));
      const previous=child;
      previous.kill('SIGKILL');
      await page.waitForTimeout(1300);
      assert.notEqual(child,previous);
      assert.equal((await manager.status()).state,'ready');
      console.log('PASS script clicks ignored, cancellation leaves no trust, first verified jump auto-pins, crash recovery');
    }
    async function jump(n) {
      await button(n).click({timeout:3000});
      try {
        await frame.locator('.rounds.direct.sent, .jumpResult:not(:empty)').first().waitFor({timeout:16500});
        assert.ok((await button(n).getAttribute('class')).split(' ').includes('sent'));
        const verified=await page.evaluate(n=>{
          const r=document.querySelector('[data-n="'+n+'"]')?.getBoundingClientRect();
          return r && r.bottom>0 && r.top<560;
        },n);
        assert.ok(verified);
        console.log('verified',n);
      }catch(e){
        console.log('feedback',await frame.locator('#actionStatus').textContent(),await frame.locator('.jumpResult').allTextContents(),errors);
        throw e;
      }
    }
    await jump(95);
    await jump(99);
    await button(1).click();
    await page.waitForTimeout(150);
    await jump(94);
    await button(1).click();
    await page.waitForTimeout(150);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(280);
    const y=()=>page.locator('main > div').evaluate(n=>n.scrollTop);
    const paused=await y();await page.waitForTimeout(440);assert.equal(await y(),paused);
    await jump(77);
    if(process.env.NAV_LONG) {
      await jump(1);
      await jump(100);
      await jump(77);
    }
    await page.evaluate(()=>window.showRail());
    const sequence=[1,30,77,33,80,1,100];
    if(process.env.NAV_STRESS) {
      for(let i=0;i<100;i++) sequence.push(i%2 ? 100 : 1);
    }
    for (const n of sequence) await jump(n);
    assert.deepEqual(await page.evaluate(()=>window.presses),sequence);
    const stop=await y();
    tamper=true;
    await button(30).click();
    await frame.locator('.jumpResult .retryJump').first().waitFor({timeout:4000});
    assert.equal(await y(),stop);
    assert.ok(logs.join('').includes('invalid-signature'));
    assert.deepEqual(await page.evaluate(()=>window.presses),sequence);
    tamper=false;
    await jump(30);
    if (managed) {
      const original=(await identity.status()).code;
      const before=await y();
      rmSync(join(dir,'navigator-key.json'));
      await button(77).click();
      await frame.getByText(/服务器身份已变化/).first().waitFor({timeout:4000});
      assert.equal(await y(),before);
      assert.deepEqual((await manager.status()).trusted,[original]);
      await frame.locator('#reviewSettings').click({timeout:3000});
      await frame.locator('#titleAccess').waitFor({state:'visible',timeout:3000});
      assert.ok(await frame.locator('#titleAccess').isDisabled());
      assert.ok(await frame.locator('#assistantInfo').isHidden());
      await frame.locator('#modelEnabled').check();
      assert.ok(await frame.locator('#titleAccess').isEnabled());
      assert.ok(!await frame.locator('#titleAccess').isChecked());
      await frame.locator('#closeSettings').click();
      await frame.locator('.jumpResult .retryJump').filter({hasText:'核对身份'}).first().click({timeout:3000});
      await frame.locator('#assistantBody').getByText('核对身份',{exact:true}).click({timeout:3000});
      await frame.getByText('已取消连接。',{exact:true}).waitFor({timeout:5000});
      await frame.locator('#closeSettings').click();
      assert.deepEqual((await manager.status()).trusted,[original]);
      await manager.action({action:'forget',code:original});
      await button(77).click();
      await frame.getByText(/已在 Mac 上撤销/).first().waitFor({timeout:4000});
      assert.equal(await y(),before);
      assert.deepEqual((await manager.status()).trusted,[]);
      console.log('PASS changed key blocked, cancelled confirmation preserves pin, revoked server cannot auto-enroll');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS narrow, cancellation, reentry, native rail, verified receipts, tamper rejection and recovery');
  } finally {
    manager?.dispose();
    if(child && child.exitCode===null)child.kill('SIGTERM');
    await browser.close();
    rmSync(dir,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e);process.exitCode=1});
