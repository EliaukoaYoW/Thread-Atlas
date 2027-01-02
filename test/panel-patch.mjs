// npm run test:panel-patch (Playwright + Chromium). Only synthetic data and a mock MCP host.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { inlinePanelIcon } from '../plugins/timeline/icon.mjs';

const {chromium}=createRequire(import.meta.url)('playwright');
const html=inlinePanelIcon(await readFile(process.argv[2] || 'plugins/timeline/panel.html','utf8'));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL || (process.platform==='darwin'?'chrome':undefined)});
try {
  for (const [width,theme] of [[320,'light'],[420,'dark']]) {
    const page=await browser.newPage({viewport:{width,height:900},deviceScaleFactor:theme==='dark'?2:1,colorScheme:theme,reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>route.abort());
    await page.evaluate(({html,theme})=>{
      const frame=document.createElement('iframe');
      frame.style='position:fixed;inset:0;width:100%;height:100%;border:none';
      const send=packet=>frame.contentWindow.postMessage({jsonrpc:'2.0',...packet},'*');
      const link=round=>({round,key:'sample-'+round,time:'2026-01-02T09:15:00Z'});
      const card=n=>({start:n,end:n,question:'报表导出 '+n,action:'增加导出字段。',outcome:'可以下载报表。',
        state:n===240?'进行中':'已处理',time:link(n).time,links:[link(n)]});
      const entries=Array.from({length:240},(_,i)=>card(i+1));
      entries.splice(118,2,{...card(119),end:120,links:[link(119),link(120)],
        history:{119:'增加导出列',120:'修正空字段'},action:'保持选中的报表文字，核对阅读位置。'});
      const sibling=130+2**32;
      entries.splice(129,0,{...card(130),question:'独立问题',cardId:sibling,slots:{130:1},
        links:[{...link(130),key:'independent'}]});
      const data={total:240,revision:'first',entries,missing:5,review:'ready',tasks:[],
        topics:[{name:'下载服务',starts:[119,130,sibling]},{name:'数据源',starts:[1,2,3]}]};
      window.model=data;
      window.routes=[];
      window.poll=()=>frame.contentDocument.dispatchEvent(new Event('visibilitychange'));
      addEventListener('message',e=>{
        if (e.source!==frame.contentWindow) return;
        const {id,method,params}=e.data;
        if (method==='ui/initialize') send({id,result:{hostCapabilities:{},hostContext:{theme}}});
        if (method==='ui/notifications/initialized') send({method:'ui/notifications/tool-result',params:{_meta:{timeline:data}}});
        if (method!=='tools/call') return;
        let timeline={};
        if (params.name==='timeline_refresh') {
          if (params.arguments.task) data.tasks=[{...params.arguments.task,state:'running'}];
          timeline=data;
        }
        if (params.name==='timeline_locate') {
          routes.push(params.arguments);
          timeline={status:routes.length===1?'not-loaded':'revealed'};
        }
        send({id,result:{_meta:{timeline}}});
      });
      frame.srcdoc=html;
      document.body.append(frame);
    },{html,theme});
    const panel=page.frameLocator('iframe');
    const row=n=>panel.locator('.node[data-start="'+n+'"]');
    const anchor=row(119);
    await row(240).waitFor();
    await anchor.locator('.summary').click();
    await anchor.locator('.roundLink').last().click();
    await anchor.locator('.retryJump').waitFor();
    const frame=page.frames()[1];
    await frame.evaluate(()=>{
      window.byKey=k=>document.querySelector('.node[data-start="'+k+'"]');
      window.rows=()=>[...document.querySelectorAll('#entries>.node')];
      window.old=new Map(rows().map(node=>[node.dataset.start,node]));
      window.anchorRow=byKey(119);
      window.receipt=anchorRow.querySelector('.jumpResult');
      window.chunk=anchorRow.querySelector('.copy').firstChild;
      // The previous card is still partially visible when its new summary grows.
      scrollBy(0,anchorRow.getBoundingClientRect().top-document.querySelector('header').offsetHeight-55);
      getSelection().setBaseAndExtent(chunk,8,chunk,2);
      window.selectionText=getSelection().toString();
      window.readingY=()=>getSelection().getRangeAt(0).getBoundingClientRect().top;
      window.initialY=readingY();
      window.mutations=0;
      new MutationObserver(records=>{mutations+=records.length;}).observe(anchorRow,{subtree:true,attributes:true,childList:true,characterData:true});
    });
    await page.evaluate(()=>{
      model.revision='saved-five';
      model.review='saved';
      model.missing=0;
      for(const n of model.entries) if ([14,25,79,118,180].includes(n.start)) {
        n.automatic=true;
        n.outcome='批量提炼完成。'+'这是一段更长的验证结论。'.repeat(4);
      }
      poll();
    });
    await row(180).getByText(/批量提炼完成/).waitFor();
    const verifySelection=()=>frame.evaluate(async()=>{
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const s=getSelection();
      return {same:byKey(119)===anchorRow,expanded:anchorRow.querySelector('.summary').ariaExpanded,
        exact:s.anchorNode===chunk && s.focusNode===chunk && s.anchorOffset===8 && s.focusOffset===2 &&
          s.toString()===selectionText && !!selectionText,receipt:anchorRow.querySelector('.jumpResult')===receipt,
        offset:s.rangeCount?readingY()-initialY:null,mutations};
    });
    const expected={same:true,expanded:'true',exact:true,receipt:true,offset:0,mutations:0};
    assert.deepEqual(await verifySelection(),expected);
    const changed=await frame.evaluate(()=>rows().filter(n=>old.get(n.dataset.start)!==n).map(n=>+n.dataset.start));
    assert.deepEqual(changed,[14,25,79,118,180]);
    assert.equal(await frame.evaluate(()=>rows().length),240);

    // Move the selected card earlier, remove a key and insert another one.
    await page.evaluate(()=>{
      const list=model.entries;
      list.splice(72,0,...list.splice(list.findIndex(n=>n.start===119),1));
      list.splice(list.findIndex(n=>n.start===20),1);
      list.push({...list.at(-1),start:241,end:241,question:'新增问题',links:[]});
      model.total=241;
      model.revision='move';
      poll();
    });
    await row(241).waitFor();
    assert.deepEqual(await verifySelection(),expected);
    assert.deepEqual(await frame.evaluate(()=>rows().map(n=>+n.dataset.start)),
      await page.evaluate(()=>model.entries.map(n=>n.cardId ?? n.start)));
    assert.equal(await frame.evaluate(()=>old.get('20').isConnected),false);
    await frame.evaluate(()=>getSelection().removeAllRanges());
    await anchor.locator('.retryJump').click();
    await page.waitForFunction(()=>routes.length===2);
    assert.deepEqual(await page.evaluate(()=>routes.map(r=>[r.round,r.key])),[[120,'sample-120'],[120,'sample-120']]);

    const search=panel.locator('#find input');
    await search.fill('#120 空字段');
    assert.equal(await anchor.locator('.roundLink.target mark').textContent(),'空字段');
    // Neither a search hit nor a landing highlight is invalidated by an
    // unrelated update. Observe a changed sibling to await each refresh.
    const refreshSibling=async title=>{
      await page.evaluate(title=>{
        model.entries.find(n=>n.start===14).question=title;
        model.revision=title;
        poll();
      },title);
      await row(14).getByText(title).waitFor();
    };
    await frame.evaluate(()=>{window.hit=anchorRow.querySelector('.roundLink.target mark');});
    await page.evaluate(()=>{model.total=242;model.revision='same-hit';poll();});
    await panel.locator('#count').getByText('242 轮').waitFor({state:'attached'});
    assert.equal(await frame.evaluate(()=>anchorRow.getAttribute('aria-current')==='true' &&
      anchorRow.querySelector('.roundLink.target mark')===hit),true);
    await anchor.locator('.locate').click();
    await refreshSibling('保持定位高亮');
    assert.equal(await frame.evaluate(()=>byKey(119)===anchorRow && anchorRow.classList.contains('located')),true);
    await panel.locator('#dismissBack').click();
    await panel.locator('#density').click();
    await refreshSibling('保留紧凑模式');
    assert.equal(await anchor.locator('.summary').getAttribute('aria-expanded'),'false');
    await panel.locator('#density').click();
    assert.equal(await anchor.locator('.summary').getAttribute('aria-expanded'),'true');
    await panel.locator('.topicRow').filter({hasText:'下载服务'}).click();
    assert.equal(await panel.locator('#entries>.node').count(),3);
    await panel.locator('#clearTopic').click();
    assert.equal(await frame.evaluate(()=>byKey(119)===anchorRow),true);
    await anchor.locator('.refine').click();
    await anchor.locator('.refine.working').waitFor();
    await page.evaluate(()=>{
      model.tasks[0].state='saved';
      model.revision='refine';
      model.entries.find(n=>n.cardId).outcome='独立更新';
      poll();
    });
    await row(130+2**32).getByText('独立更新').waitFor();
    await anchor.locator('.refine.success').waitFor();
    assert.equal(await frame.evaluate(()=>byKey(130)===old.get('130') && byKey(119)===anchorRow),true);
    assert.deepEqual(errors,[]);
    console.log(width,theme,'240 cards, 235 reused, 5 replaced, selected text and jump receipt retained, 0px drift');
    await page.close();
  }
} finally {
  await browser.close();
}
