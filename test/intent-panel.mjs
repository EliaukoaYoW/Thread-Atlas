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
const grouped={
  start:153,end:154,time:'2026-12-30T12:00:00Z',state:'已验证',kind:'修复',
  question:'后台摘要启动失败时切换可用版本',
  action:'当前版本无法启动时，自动尝试其他可用版本。',
  outcome:'测试环境已恢复后台摘要，新版已发布。',
  history:{153:'修复启动失败后的回退逻辑，重新安装后验证了后台摘要。历史记录和设置均保留。',
    154:'已发布到 GitHub。完整安装包和精简更新包均通过校验。'},
  trace:[{round:153,prompt:0,role:'原请求',text:'请根据这份复查报告检查回退逻辑，并核实所有边界条件。'},
    {round:153,prompt:1,role:'确认',text:'验证通过后重装测试环境，保留原有设置。'}],
  links:[{round:153,time:'2026-12-30T11:30:00Z',key:'turn-153'},
    {round:154,time:'2026-12-30T12:00:00Z',key:'turn-154'}]
};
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
      window.replaceTimeline=next=>{timeline=next; tasks=[];};
      const send=packet=>widget.contentWindow.postMessage({jsonrpc:'2.0',...packet},'*');
      addEventListener('message',e=>{
        if(e.source!==widget.contentWindow) return;
        const {id,method,params}=e.data;
        if(method==='ui/initialize') send({id,result:{hostCapabilities:{},hostContext:{theme,displayMode:'fullscreen'}}});
        if(method==='ui/notifications/initialized') send({method:'ui/notifications/tool-result',params:{_meta:{timeline}}});
        if(method==='tools/call') {
          window.calls.push(params);
          if (params.arguments.task) tasks=[{...params.arguments.task,state:'running'}];
          const value=params.name==='timeline_refresh'?{...timeline,tasks}:
            {status:'revealed',...(params.arguments.round===1 && {matchedRole:'修改'})};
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
    const hint=panel.locator('#actionStatus.searchHint');
    await hint.waitFor();
    assert.equal(await hint.innerText(),'已定位到第 1 轮的修改。');
    assert.equal(await hint.evaluate(node=>node.scrollWidth<=node.clientWidth),true);
    await cards.nth(1).locator('button.refine').click();
    await page.waitForFunction(()=>window.calls.some(c=>c.arguments.task));
    assert.equal(await page.evaluate(()=>window.calls.find(c=>c.arguments.task).arguments.task.start),entries[1].cardId);
    async function display(note,revision) {
      await page.evaluate(next=>window.replaceTimeline(next),{...timeline,revision,total:154,entries:[note]});
      await panel.locator('#refresh').click();
      await panel.locator('[data-start="153"]').waitFor();
      if (await summaries.first().getAttribute('aria-expanded')==='false') await summaries.first().click();
    }
    await display({...grouped,localHistorySource:{153:'answer',154:'question'}},'local-history');
    const labels=panel.locator('.roundLink .localSource');
    await labels.first().waitFor();
    assert.deepEqual(await labels.allTextContents(),['本地摘录','原提问']);
    assert.equal(await panel.locator('html').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    await display(grouped,'merged-turns');
    await labels.first().waitFor({state:'detached'});
    const detail=panel.locator('.source');
    const groups=detail.locator('.roundGroup');
    await groups.nth(1).waitFor();
    assert.equal(await detail.locator('.historyLabel').count(),1);
    assert.equal(await detail.locator('.historyLabel').innerText(),'逐轮记录');
    assert.deepEqual(await groups.locator('.roundNumber').allTextContents(),['第 153 轮','第 154 轮']);
    assert.match(await groups.first().innerText(),/确认/);
    assert.doesNotMatch(await groups.nth(1).innerText(),/确认|阶段成果/);
    assert.doesNotMatch(await detail.innerText(),/原请求|复查报告|轮内记录/);
    assert.equal(await panel.locator('html').evaluate(n=>n.scrollWidth<=n.clientWidth),true);
    if (process.env.PANEL_SHOTS) {
      const {y,height}=await cards.first().boundingBox();
      await page.screenshot({path:join(process.env.PANEL_SHOTS,'rounds-'+theme+'.png'),animations:'disabled',
        clip:{x:0,y,width,height}});
    }
    await search.fill('#153 复查报告');
    await detail.locator('[data-role="原请求"] mark').waitFor();
    await search.fill('原请求');
    await detail.locator('[data-role="原请求"] .eventRole mark').waitFor();
    await search.fill('#154 复查报告');
    assert.equal(await cards.count(),0);
    await search.fill('#154');
    await detail.locator('.roundLink.target[data-round="154"]').waitFor();
    await detail.locator('.roundLink.target').click();
    await page.waitForFunction(()=>window.calls.some(c=>c.name==='timeline_locate' && c.arguments.key==='turn-154'));
    assert.doesNotMatch(await detail.innerText(),/复查报告/);
    await search.fill('');
    await display({...grouped,history:undefined},'trace-only');
    await detail.locator('[data-role="原请求"]').waitFor();
    assert.equal(await detail.locator('.roundLink').count(),2);
    assert.match(await groups.first().innerText(),/复查报告/);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log(width,theme,'one execution, two goals, independent expansion, search, navigation and refinement OK');
  }
} finally {await browser.close();}
