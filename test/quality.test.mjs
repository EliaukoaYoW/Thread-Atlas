import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {organize} from '../plugins/timeline/summary.mjs';
import {turnSignature,members} from '../plugins/timeline/turn-data.mjs';
import {checkReviewNote,reviewRows} from '../plugins/timeline/review.mjs';
import {resolveStatus} from '../plugins/timeline/semantics.mjs';
import {topicsFor} from '../plugins/timeline/overview.mjs';
import {priorCatalogue,planDirectory} from '../plugins/timeline/directory.mjs';
import {supportedReason} from '../plugins/timeline/decision.mjs';
import {replayMetrics} from './quality-replay.mjs';

// Synthetic cases only. No transcript, model, machine-specific path or saved
// summary is needed to run these regressions.
const turn=(question,answer)=>({question,answer,aborted:false,pending:false});
const fix={question:'设置面板误关闭修复',kind:'修复',action:'保存时锁定关闭按钮。',outcome:'回归测试通过。',state:'待跟进'};
function replay(rows) {
  const turns=rows.map(n=>turn(n.request || n.question,n.answer || n.action+n.outcome));
  const filled=rows.map(({request,answer,...n},i)=>({...n,round:i+1,signature:turnSignature(turns[i]),
    previous:i ? turnSignature(turns[i-1]) : null}));
  const snapshot=structuredClone(filled);
  const entries=organize(turns,[],[],filled);
  assert.deepEqual(filled,snapshot);
  assert.deepEqual(entries.flatMap(members).sort((a,b)=>a-b),rows.map((_,i)=>i+1));
  return entries;
}

test('historical follow-up requires a blocker, not instructions or a release outside scope',()=>{
  for (const remaining of ['尚未发正式版。','长期效果待观察。','需刷新标签页。','Windows 暂不支持。','后续建议再优化。','']) {
    const [card]=replay([{...fix,remaining}]);
    assert.equal(card.state,'已验证');
    assert.ok(!card.remaining);
    if (remaining) assert.equal(card.caveat,remaining);
  }
  const [answer]=replay([{...fix,kind:'咨询',action:'',question:'定位助手的适用范围',outcome:'当前只支持 macOS。',remaining:'Windows 仍不支持。'}]);
  assert.equal(answer.state,'已答复');
  assert.ok(!answer.remaining);
  assert.equal(resolveStatus({...fix,outcome:'已安装。'}).state,'已处理');
  assert.equal(resolveStatus({...fix,state:'已中断'}).state,'已中断');
});

test('necessary delivery, failed acceptance and optional notes are distinct, including old empty remaining',()=>{
  for (const [question,remaining] of [['请发布新版','尚未发布正式版。'],['请修复客户端','真机仍然闪退。'],
    ['请适配 Windows','Windows 暂不支持。'],['验证生产环境','生产环境尚未验证。']]) {
    const n=resolveStatus({...fix,state:'已验证',remaining:remaining+'请重开标签页。'},{question});
    assert.equal(n.state,'待跟进');
    assert.equal(n.remaining,remaining);
    assert.equal(n.caveat,'请重开标签页。');
  }
  const n=resolveStatus({...fix,outcome:'单测通过。真机仍然闪退。'});
  assert.equal(n.remaining,'真机仍然闪退。');
  assert.equal(n.state,'待跟进');
  assert.equal(resolveStatus({...fix,remaining:'尚未发布新版。'},{question:'删除 #release 和 release()。'}).state,'已验证');
  assert.equal(resolveStatus({...fix,remaining:'尚未发布新版。'},{question:'仅改源码，暂不发布。'}).state,'已验证');
  assert.equal(resolveStatus({...fix,outcome:'已修复构建失败问题。回归测试通过。'}).state,'已验证');
  const mixed=resolveStatus({...fix,remaining:'尚未公开发布，移动端仍报错。'});
  assert.equal(mixed.remaining,'移动端仍报错。');
  assert.match(mixed.caveat,/尚未公开发布/);
  assert.equal(resolveStatus({...fix,state:'已验证'},{answer:'例如测试通过。'}).state,'已处理');
});

test('historical retest evidence survives an abbreviated preview but never overrides an explicit failure',()=>{
  for (const outcome of ['没有测试通过。','尚未开始修复。']) {
    const [entry]=replay([{...fix,action:'',outcome}]);
    assert.equal(entry.remaining,outcome);
    assert.equal(entry.state,'待跟进');
  }
  const record={...fix,state:'已验证',outcome:'十组表格回归测试通过。'};
  assert.equal(replay([{...record,answer:'见完整记录。'}])[0].state,'已验证');
  assert.notEqual(replay([{...record,answer:'尚未测试。'}])[0].state,'已验证');
  assert.notEqual(resolveStatus(record,{answer:'见完整记录。'}).state,'已验证');
});

test('worker and history agree on a verified fix with refresh instructions',()=>{
  const r={round:1,question:'修复弹窗',answer:'保存时锁定关闭按钮。回归测试通过。重开标签页生效。'};
  const n=checkReviewNote(r,{...fix,round:1,evidence:fix.outcome,remaining:'需要重开标签页。'});
  assert.equal(n.state,'已验证');
  assert.equal(replay([{...n,answer:r.answer}])[0].state,n.state);
  assert.equal(checkReviewNote({...r,answer:'已修改。测试通过，真机仍崩溃。'},
    {...fix,round:1,state:'已验证',evidence:'真机仍崩溃'}).state,'待跟进');
});

const group=rows=>topicsFor(rows.map(([question,topic],i)=>({question,topic,start:i+1,end:i+1,state:'已答复',outcome:'已说明。'})));
test('batch topic aliases converge without projecting a remote hint onto local navigation',()=>{
  const groups=group([['主对话定位延迟'],['Mac 本机跳转主对话','远程会话定位'],['定位交互','定位界面优化'],
    ['远程会话定位延迟','远程定位升级'],['远端消息跳转','远程消息定位'],['调整账单导出','导出账单优化'],
    ['账单导出速度','账单导出增强'],['登录接口性能优化'],['搜索接口性能优化']]);
  assert.deepEqual(groups.find(g=>g.name==='主对话定位').starts,[1,2,3]);
  assert.deepEqual(groups.find(g=>g.name==='远程会话定位').starts,[4,5]);
  assert.deepEqual(groups.find(g=>g.name==='账单导出').starts,[6,7]);
  assert.equal(groups.length,5);
  const aliases=group([['订单导出延迟','订单导出'],['订单导出超时','订单导出性能'],['图片导出异常','图片导出']]);
  assert.deepEqual(aliases.find(g=>g.name==='订单导出').starts,[1,2]);
  assert.deepEqual(priorCatalogue([],{},4),[]);
  assert.equal(planDirectory([],{titleAccess:false},0),undefined);
});

const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
const panelFunction=(name,next)=>runInNewContext(html.slice(html.indexOf('function '+name+'('),html.indexOf('function '+next+'('))+';'+name);
test('floating progress keeps the full announcement, fits on resize and cancels the route once',()=>{
  const source=html.slice(html.indexOf('const announce='),html.indexOf('function remoteJump('));
  const progress={hidden:true},message={clientWidth:200,scrollWidth:240},status={},cancel={};
  const nodes={'#jumpProgress':progress,'#jumpMessage':message,'#actionStatus':status,'#cancelJump':cancel};
  let aborted=0,prevented=false;
  const job={trigger:{removeAttribute(name){assert.equal(name,'aria-busy');}},abortRoute(){aborted++;}};
  const {setJumpStatus,renderJumpMessage}=runInNewContext(source+'\n({setJumpStatus,renderJumpMessage})',{
    $:selector=>nodes[selector],activeJump:job,clearTimeout,main:{classList:{remove(){}}}
  });
  const full='正在前往第 123456 轮（已到第 987654 轮附近）',short='第 987654 轮附近 → 第 123456 轮';
  setJumpStatus(full,short);
  assert.equal(status.textContent,full);
  assert.equal(progress.hidden,true);
  progress.hidden=false;
  renderJumpMessage();
  assert.equal(message.textContent,short);
  assert.equal(status.textContent,full);
  message.clientWidth=300;
  renderJumpMessage();
  assert.equal(message.textContent,full);
  cancel.onpointerdown({preventDefault(){prevented=true;}});
  assert.ok(prevented);
  assert.equal(aborted,0);
  cancel.onclick();
  cancel.onclick();
  assert.equal(aborted,1);
  assert.ok(progress.hidden);
  assert.equal(status.textContent,'');
  assert.equal(message.textContent,'');
});

test('the overview limits the main list and retains every isolated issue in other discussions',()=>{
  const layout=panelFunction('topicLayout','drawTopics');
  const groups=Array.from({length:35},(_,i)=>({name:'主题'+i,notes:Array(i<25?1:2)}));
  const {primary,other}=layout(groups);
  assert.equal(primary.length,10);
  assert.equal(other.length,25);
  assert.ok(other.every(g=>g.notes.length===1));
  assert.equal(new Set([...primary,...other]).size,35);
  assert.ok(layout(groups.slice(0,20)).primary.length>0);
  assert.equal(layout(groups.slice(0,1)).other.length,0);
});

test('overview defaults use only primary topics and respect saved choices',()=>{
  const topicLayout=panelFunction('topicLayout','drawTopics');
  const draw=html.slice(html.indexOf('function drawBrief('),html.indexOf('function indexBrief('));
  function collapsed(count,choice=null) {
    const topics=Array.from({length:count+5},(_,i)=>({notes:Array(i<count?2:1).fill({})}));
    const briefBody={};
    runInNewContext(draw+';drawBrief()', {topics,topicLayout,collapseChoice:choice,briefBody,
      brief:{},briefToggle:{setAttribute(){}},pendingNote:()=>false,$:()=>({}),drawTopics(){}});
    return briefBody.hidden;
  }
  assert.equal(collapsed(4),false);
  assert.equal(collapsed(8),false);
  assert.equal(collapsed(9),true);
  assert.equal(collapsed(4,true),true);
  assert.equal(collapsed(9,false),false);
});

test('a reason can refer to the previous action but not a different method, guess, inverted fact or benchmark',()=>{
  const action='采用幂等键。',reason='避免重复扣款';
  assert.equal(supportedReason(action,reason,'已采用幂等键。这样可以避免重复扣款。'),true);
  assert.equal(supportedReason(action,reason,'已采用幂等键，以便避免重复扣款造成的损失。'),true);
  for (const answer of ['已采用订单锁。这样可以避免重复扣款。','已采用幂等键，无法避免重复扣款。','建议采用幂等键，以便避免重复扣款。',
    '例如：已采用幂等键。这样可以避免重复扣款。','已采用幂等键。测试通过。这样可以避免重复扣款。','已采用幂等键。P95 降到 10 ms。'])
    assert.equal(supportedReason(action,reason,answer),false,answer);
  assert.equal(supportedReason(action,'减少 20 次重试','采用幂等键。这样可以减少 10 次重试。'),false);
  assert.equal(supportedReason('采用查询缓存。','查询结果有延迟','已撤掉查询缓存。因为查询结果有延迟。'),false);
});

test('completed withdrawal and its motivation survive review and projection, old intent stays historical',()=>{
  const why='要求用户重新归类，违背降低回顾成本的初衷';
  const r={round:1,question:'撤掉手动分类',answer:'已撤掉手动分类。之前加入手动分类，是为了纠正误判。但'+why+'。回归测试通过。'};
  const raw={...fix,question:'移除手动分类',action:'移除手动分类入口，保留自动整理。',evidence:fix.outcome,round:1,
    rationale:why,evolution:'手动分类要求用户重新归类，已撤掉。',changeEvidence:why};
  const checked=checkReviewNote(r,raw);
  assert.equal(checked.rationale,why);
  assert.equal(checked.evolution,raw.evolution);
  assert.ok(!('changeEvidence' in checked));
  const [entry]=replay([{...fix,question:raw.question,answer:r.answer,action:raw.action}]);
  assert.match(entry.rationale,/违背/);
  assert.match(entry.evolution,/撤掉/);
  for (const evolution of ['手动分类消耗 85% 的额度，已撤掉。','手动分类耗电，已撤掉。','搜索缓存要求用户重新归类，已撤掉。'])
    assert.equal(checkReviewNote(r,{...raw,evolution}).evolution,undefined);
  assert.equal(checkReviewNote({...r,answer:'建议撤掉手动分类。'+why+'。回归测试通过。'},raw).evolution,undefined);
  const withPlan=checkReviewNote({...r,prior:{remaining:'分类风险待检验。'},answer:r.answer+'建议改用在线分类器。'},
    {...raw,evolution:raw.evolution.slice(0,-1)+'，改用在线分类器。',outcome:'回归测试通过。此前分类风险未获验证。'});
  assert.equal(withPlan.evolution,raw.evolution);
  assert.equal(withPlan.outcome,'回归测试通过。');
});

test('a faster default does not imply a complete withdrawal of the fallback',()=>{
  const before='之前逐段滚动，因此响应很慢。';
  const r={round:1,question:'加快消息跳转',answer:before+'现在优先复用消息导航。测试通过。'};
  const raw={...fix,round:1,action:'优先复用消息导航。',outcome:'测试通过。',evidence:'测试通过。',
    evolution:'彻底撤掉逐段滚动。',changeEvidence:before};
  assert.equal(checkReviewNote(r,raw).evolution,before+'现在优先复用消息导航。');
  assert.equal(checkReviewNote({...r,answer:before+'建议优先复用消息导航。测试通过。'},raw).evolution,undefined);
});

test('review input keeps short code and bounded log evidence while stripping paths and credentials',()=>{
  const fence=String.fromCharCode(96).repeat(3);
  const answer=[fence+'js','return cache.get(key)',fence,fence+'text','noise '.repeat(80),
    'PASS /srv/private/job.js 41 ms','ERROR C:\\dev\\local.txt','FAIL ./temp/result.txt',fence,
    fence,'secret=do-not-copy',fence].join('\n');
  const [row]=reviewRows([turn('检查构建结果',answer)],{missing:[1]},[1]);
  assert.match(row.answer,/cache.get/);
  assert.match(row.answer,/PASS.*41 ms/);
  assert.match(row.answer,/ERROR/);
  assert.match(row.answer,/FAIL/);
  assert.doesNotMatch(row.answer,/noise|secret|do-not-copy|private|local.txt|temp|result.txt/);
});

test('a release followed by a new investigation splits despite a stale continuation flag',()=>{
  const cards=replay([{...fix,outcome:'正式版已发布。'}, {...fix,kind:'咨询',question:'服务器授权是否需要重复确认',action:'',outcome:'首次授权后无需重复确认。'}]);
  assert.equal(cards.length,2);
  assert.equal(cards[1].state,'已答复');
});

test('soft boundaries preserve ten homogeneous revisions, but split on a change of phase',()=>{
  const work=Array.from({length:10},(_,i)=>({...fix,request:'继续改进设置面板第'+(i+1)+'处交互',outcome:'第'+(i+1)+'处交互验证通过。'}));
  assert.equal(replay(work).length,1);
  const cards=replay([...work.slice(0,5),{...fix,kind:'排查',question:'核实消息跳转开放接口',action:'核对消息接口文档。',outcome:'没有公开接口。'}]);
  assert.equal(cards.length,2);
  assert.match(cards[0].history[3],/第3处交互验证通过/);
});

test('real delivery overtakes a platform inquiry and punctuation is preserved in merged steps',()=>{
  const cards=replay([{...fix,question:'定位支持视窗平台吗',kind:'咨询',action:'',outcome:'视窗平台暂未适配。'},
    {...fix,kind:'开发',question:'开发跨平台定位核心',action:'复用原生导航；按消息索引跳转',outcome:'真机验证通过。'},
    {...fix,kind:'开发',question:'优化跳转',action:'新增目标校验，保留原有索引',outcome:'测试通过。'}]);
  assert.equal(cards.length,1);
  assert.match(cards[0].question,/跨平台定位核心/);
  assert.match(cards[0].history[1],/Windows/);
  assert.match(cards[0].action,/导航。按消息/);
  assert.doesNotMatch(cards[0].action,/\p{Script=Han} +\p{Script=Han}/u);
});

test('compact outcomes keep actual latency and retain deployment receipts in details',()=>{
  const presentation=panelFunction('presentation','fields');
  const n={...fix,outcome:'v1.2.3 已安装。88 项自动化测试通过。热更新位置偏移 0 像素。P95 降到 420 ms。'};
  const view=presentation(n);
  assert.equal(view.outcome,'P95 降到 420 ms。');
  assert.match(view.details,/88 项/);
  assert.match(presentation({...n,question:'检查位置偏移'}).outcome,/偏移/);
});

test('a replay leaves input intact and can simulate the state before the last model fill',()=>{
  const turns=[turn(fix.question,fix.action+fix.outcome)];
  const source={saved:[],automatic:[],filled:[{...fix,round:1,signature:turnSignature(turns[0])}]};
  const before=structuredClone(source);
  assert.equal(replayMetrics(turns,source,'standard').missing,0);
  assert.equal(replayMetrics(turns,source,'standard',1).missing,1);
  assert.deepEqual(before,source);
});
