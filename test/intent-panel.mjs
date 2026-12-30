// Exercise the actual panel in an isolated host. The only data here is fictional.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=resolve(process.argv[2] || 'plugins/timeline');
const api=name=>import(pathToFileURL(join(root,name+'.mjs')));
const {Transcript}=await api('transcript');
const {organize}=await api('summary');
const {references}=await api('navigate');
const {inlinePanelIcon}=await api('icon');
const id='synthetic';
const log=new Transcript(id);
log.verified=true;
for (const payload of [
  {type:'task_started',turn_id:'execution'},
  {type:'user_message',message:'修复登录接口超时'},
  {type:'agent_message',phase:'commentary',message:'已修复登录接口超时。'},
  {type:'user_message',message:'补充一下，测试也要覆盖弱网环境'},
  {type:'user_message',message:'另外帮我设计首页图标'},
  {type:'user_message',message:'图标改为深蓝色'},
  {type:'task_complete',last_agent_message:'登录接口的弱网测试通过。首页图标已改为深蓝色。'}
]) log.ingest({type:'event_msg',timestamp:'2026-12-30T10:30:00Z',payload});
const entries=organize(log.turns);
assert.equal(entries.length,2);
for(const n of entries) n.links=references(id,log.turns,n.start,n.end,n.rounds,n.slots);
const timeline={entries,total:1,missing:0,revision:'local-only',review:'ready'};
const html=inlinePanelIcon(await readFile(join(root,'panel.html'),'utf8'));
const browser=await chromium.launch({headless:true,channel:process.env.CHROME_CHANNEL || (process.platform==='darwin'?'chrome':undefined)});
try {
  for(const [width,theme] of [[320,'light'],[410,'dark']]) {
    const page=await browser.newPage({viewport:{width,height:880},deviceScaleFactor:2,colorScheme:theme,locale:'zh-CN'});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(3500);
    await page.route('**/*',route=>route.abort());
    await page.evaluate(({html,timeline,theme})=>{
      const widget=document.createElement('iframe');
      widget.style='position:fixed;inset:0;width:100%;height:100%;border:0';
      window.calls=[];
      let tasks=[];
      const send=packet=>widget.contentWindow.postMessage({jsonrpc:'2.0',...packet},'*');
      addEventListener('message',e=>{
        if(e.source!==widget.contentWindow) return;
        const {id,method,params}=e.data;
        if(method==='ui/initialize') send({id,result:{hostCapabilities:{},hostContext:{theme,displayMode:'fullscreen'}}});
        if(method==='ui/notifications/initialized') send({method:'ui/notifications/tool-result',params:{_meta:{timeline}}});
        if(method==='tools/call') {
          window.calls.push(params);
          if (params.arguments.task) tasks=[{...params.arguments.task,state:'running'}];
          const value=params.name==='timeline_refresh'?{...timeline,tasks}:{status:'revealed'};
          send({id,result:{_meta:{timeline:value}}});
        }
      });
      widget.srcdoc=html;
      document.body.append(widget);
    },{html,timeline,theme});
    const panel=page.frameLocator('iframe');
    const cards=panel.locator('#entries .node');
    await cards.nth(1).waitFor();
    assert.equal(await cards.count(),2);
    const search=panel.getByRole('searchbox');
    await search.fill('#1');
    await panel.locator('.rounds.specified').first().waitFor();
    assert.equal(await cards.count(),2);
    await search.fill('深蓝色');
    await panel.locator('.node').nth(1).waitFor({state:'detached'});
    assert.equal(await cards.first().getAttribute('data-start'),String(entries[1].cardId));
    await search.fill('');
    await cards.nth(1).waitFor();
    const summaries=cards.locator('.summary');
    async function checkLabel(selector,body,compare) {
      const box=await cards.first().locator(selector).evaluate((row,{body,compare})=>{
        const read=node=>node.getBoundingClientRect();
        const label=row.querySelector('.stackedLabel');
        const [top,bottom]=Array.from(label.children,read);
        const a=read(label), b=read(row.querySelector(body));
        const peer=read(row.parentElement.querySelector(compare));
        return {words:[...label.children].map(n=>n.textContent),
          stacked:top.bottom<=bottom.top+.5 && Math.abs(top.x-bottom.x)<.5,
          centered:Math.abs((a.top+a.bottom-b.top-b.bottom)/2),
          offset:Math.abs(b.left-peer.left)};
      },{body,compare});
      assert.deepEqual(box.words,['阶段','成果']);
      assert.ok(box.stacked && box.centered<.6 && box.offset<.6,JSON.stringify(box));
    }
    await checkLabel('.line.milestone','.copy','.line:not(.milestone) .copy');
    if(process.env.PANEL_SHOTS) await page.screenshot({path:join(process.env.PANEL_SHOTS,'milestone-'+theme+'.png'),animations:'disabled',scale:'device'});
    await summaries.nth(1).click();
    assert.equal(await summaries.first().getAttribute('aria-expanded'),'false');
    assert.equal(await summaries.nth(1).getAttribute('aria-controls'),'q'+entries[1].cardId);
    await summaries.first().click();
    assert.equal(await panel.locator('.executionLog').count(),2);
    assert.equal(await panel.locator('.source').evaluateAll(nodes=>new Set(nodes.map(n=>n.id)).size),2);
    assert.match(await cards.first().textContent(),/阶段成果/);
    await checkLabel('.event[data-role="阶段成果"]','.message','.event[data-role="补充"] .message');
    assert.equal(await cards.first().locator('.line.milestone').isVisible(),false);
    assert.match(await cards.nth(1).innerText(),/修改/);
    assert.doesNotMatch(await panel.locator('main').innerText(),/429496/);
    assert.equal(await panel.locator('html').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    if(process.env.PANEL_SHOTS) await page.screenshot({path:join(process.env.PANEL_SHOTS,'intents-'+theme+'.png'),animations:'disabled',scale:'css'});
    await page.frameLocator('iframe').locator('body').evaluate(el=>{
      const w=el.ownerDocument.defaultView;
      Object.defineProperty(w.navigator,'clipboard',{value:{writeText:async v=>{w.copied=v;}}});
    });
    await cards.first().getByRole('button',{name:'复制摘要'}).click();
    const copied=await panel.locator('body').evaluate(el=>el.ownerDocument.defaultView.copied);
    assert.match(copied,/阶段成果\s+已修复登录接口超时/);
    assert.doesNotMatch(copied,/milestone/);
    await cards.nth(1).locator('.rounds').click();
    await page.waitForFunction(()=>window.calls.some(c=>c.name==='timeline_locate'));
    const route=await page.evaluate(()=>window.calls.find(c=>c.name==='timeline_locate').arguments);
    assert.equal(route.key,entries[1].links[0].key);
    assert.equal(route.round,1);
    await cards.nth(1).locator('button.refine').click();
    await page.waitForFunction(()=>window.calls.some(c=>c.arguments.task));
    assert.equal(await page.evaluate(()=>window.calls.find(c=>c.arguments.task).arguments.task.start),entries[1].cardId);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width,theme,'one execution, two goals, independent expansion, search, navigation and refinement OK');
  }
} finally {await browser.close();}
