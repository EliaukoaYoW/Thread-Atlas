import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate as tick} from 'node:timers/promises';

const root=await mkdtemp(join(tmpdir(),'atlas-projection-'));
process.env.CODEX_HOME=process.env.PLUGIN_DATA=root;
after(()=>rm(root,{recursive:true,force:true}));
const {coverage,sources,titleAccess,accessPath,directoryPath}=await import('../plugins/timeline/backfill.mjs');
const {entriesFor}=await import('../plugins/timeline/summary.mjs');
const {turnSignature,members}=await import('../plugins/timeline/turn-data.mjs');
const {resolveStatus}=await import('../plugins/timeline/semantics.mjs');
const {topicsFor,canonicalTopic}=await import('../plugins/timeline/overview.mjs');
const {planDirectory,bindDirectory,priorCatalogue}=await import('../plugins/timeline/directory.mjs');
const {checkReviewNote}=await import('../plugins/timeline/review.mjs');
const {createScheduler}=await import('../plugins/timeline/scheduler.mjs');

function fixture(rows) {
  const turns=rows.map(([question,answer],i)=>({turnId:'t'+i,question,answer,pending:false,aborted:false}));
  const filled=rows.flatMap(([,answer,action,extra],i)=>action===null ? [] : [{
    signature:turnSignature(turns[i]),question:'表格列宽适配',kind:'开发',action,outcome:answer,state:'已处理',
    round:i+1,relation:i?'revise':'new',previous:i?turnSignature(turns[i-1]):null,reviewLink:true,...extra
  }]);
  return {turns,source:{saved:[],automatic:[],filled}};
}
function render({turns,source},mode='standard') {
  const copy=structuredClone(source);
  const cards=entriesFor(turns,coverage(turns,source),mode);
  assert.deepEqual(source,copy);
  assert.deepEqual(cards.flatMap(members).sort((a,b)=>a-b),turns.map((_,i)=>i+1));
  return cards;
}
test('delivery scope distinguishes a development build, future release, actual request and independent failure',()=>{
  const note={state:'待跟进',outcome:'回归测试通过。',remaining:'未发布新版，未改动 Linux。'};
  for (const question of ['只热更新本机开发版','热更新到日常开发版',
    '不发新版，等后面再优化一起发版','暂不发布','无需正式发版']) {
    const n=resolveStatus(note,{question});
    assert.equal(n.state,'已验证',question);
    assert.ok(!n.remaining);
  }
  for(const question of ['请发新版','同步开发版，再正式发布','不用部署到服务器，但需要发正式版'])
    assert.equal(resolveStatus(note,{question}).state,'待跟进',question);
  assert.equal(resolveStatus({...note,remaining:'未发布新版本，保存仍报错。'},{question:'热更新开发版'}).remaining,'保存仍报错。');
  const sample={...note,remaining:'仅经隔离模拟验证，尚缺真实模型效果抽测。'};
  assert.equal(resolveStatus(sample,{question:'按推荐架构实施'}).state,'已验证');
  assert.equal(resolveStatus(sample,{question:'完成真实模型效果抽测'}).state,'待跟进');
  const pending={...note,remaining:'Linux 服务器尚未更新，实际定位效果及真实窗口连续滚动仍待验证。'};
  assert.equal(resolveStatus(pending,{question:'修复远端跳转并验证'}).state,'待跟进');
  assert.equal(resolveStatus({...note,outcome:'已处理。'},{answer:'验证结果\n| 单元测试 | 12/11 |'}).state,'已处理');
});

test('long sync and release receipts keep the original mechanism, but a functional change wins',()=>{
  const core='按用户标识合并重复请求。';
  const initial=['实现请求去重','实现完成。',core,{question:'请求去重'}];
  for(const [q,a] of [['热更新吧，并发布到 GitHub 上吧','将请求处理、幂等判断以及并发保护等所有改动热更新到开发版并发布 GitHub Release。'],
    ['发布新版','将修复打包发布至 GitHub。'],['同步开发版','将请求去重功能热更新到开发版。']]) {
    const [c]=render(fixture([initial,[q,'新版已发布。',a,{relation:'adopt'}]]));
    assert.equal(c.action,core);
    assert.match(c.outcome,/发布/);
  }
  const [c]=render(fixture([initial,['改用订单号再发布','已按订单号去重。','改用订单号去重。']]));
  assert.doesNotMatch(c.action,/用户标识/);
});

test('local refinements preserve prior mechanisms and separate their sentences',()=>{
  for (const [core,change] of [
    ['按钮合并为单行底栏','修正浅色下的背景覆盖。'],
    ['改为底部浮条，支持取消。返回按钮改为胶囊，去掉中点。','进度条内移。替换箭头图标。']]) {
    const [c]=render(fixture([['优化布局，暂不发版','已更新。',core],['局部微调','已完成。',change]]));
    assert.equal(c.action,core.replace(/。?$/,'。')+change);
  }
});

test('control feedback crosses one missing summary without reviving a withdrawn control',()=>{
  const f=fixture([
    ['调整导出提示','提示区的用法和关闭按钮改为细线图标。','采用无框胶囊行区分各状态。',{question:'导出提示交互'}],
    ['点？但是“帮助”这块没有内容','已修复。现在点击「？」，会自动打开帮助，介绍操作。测试通过。',null],
    ['看了看还是去掉这个？吧','已移除「？」按钮和使用说明。测试通过。','移除问号按钮及使用说明，保留关闭按钮。']]);
  const interim=render({turns:f.turns.slice(0,2),source:f.source});
  assert.equal(interim.length,1);
  assert.match(interim[0].action,/点击「？」/);
  const [c]=render(f);
  assert.deepEqual(members(c),[1,2,3]);
  assert.match(c.action,/胶囊.*移除问号/);
  assert.doesNotMatch(c.action,/点击|打开帮助|^」/);
  assert.match(c.evolution,/移除问号/);
  assert.equal(render(f,'strict').length,2);
  f.turns[1].question='点击另一个账户没有数据';
  // Changing the middle message also invalidates the stored forward link.
  assert.equal(render(f).length,3);
});
test('inspection titles follow the lead question and do not promote suggestions to fixes',()=>{
  for(const [q,title] of [
    ['扫描下目前的这些对话归类，以及摘要，问题的对话追加，是否正确？只优化过一次分类。','对话归类、摘要与追加效果排查'],
    ['检查一下订单校验、计费、订单退款是否合理？只更新过一次文案。','订单校验、计费与退款效果排查']]) {
    const [c]=render(fixture([[q,'已进行只读回放。我的判断是，跨批次归类仍有问题。建议增加检查。未改动代码。',null]]));
    assert.equal(c.question,title);
    assert.equal(c.action,'');
    assert.match(c.outcome,/仍有问题/);
  }
});

test('direct change facts survive absent or embellished model fields, without invented reasons',()=>{
  for (const [question,answer,action,expected,reason] of [
    ['保持卡片原宽度，改为拉长搜索框（保持宽敞的卡片阅读区）','已恢复卡片原有宽度。','恢复卡片原宽度，向右延展搜索框。','已恢复卡片原有宽度。','保持宽敞的卡片阅读区'],
    ['开始实施','整理操作不再向主对话发送消息。单任务串行执行，避免并发消耗额度。','采用后台队列串行调度，主对话忙时让出资源。','整理操作不再向主对话发送消息。','避免并发消耗额度'],
    ['去掉按钮','已移除「？」按钮和使用说明。','移除「？」按钮和说明。','已移除问号按钮和使用说明。',undefined],
    ['按建议优化顶栏','吸顶顶栏：半透明毛玻璃和细线，移除原有阴影。','顶栏采用半透明毛玻璃和细线。','已移除原有阴影。',undefined]
  ]) {
    const checked=checkReviewNote({round:1,question,answer:answer+'测试通过。'},
      {round:1,action,state:'已验证',relation:'revise',kind:'开发',outcome:'测试通过。',evidence:'测试通过。',
       evolution:'因安全风险放弃旧做法。',changeEvidence:'安全风险'});
    assert.equal(checked.evolution,expected);
    assert.equal(checked.rationale,reason);
    assert.ok(!('changeEvidence' in checked));
  }
  for(const a of ['建议移除导出入口。','已移除导出入口失败。','无需移除导出入口。','没有移除导出入口。','例如移除导出入口。','已移除支付入口。']) {
    const c=checkReviewNote({round:1,question:'移除导出入口',answer:a+'测试通过。'},
      {round:1,action:'移除导出入口。',relation:'revise',kind:'开发',outcome:'测试通过。',evidence:'测试通过。'});
    assert.ok(!c.evolution,a);
  }
});

test('a tail of one-off labels cannot evict established topics from the catalogue',()=>{
  const established=['结算核对','发票提交','账户验证','售后查询'];
  const labels=established.flatMap(x=>[x,x]).concat(Array.from({length:14},(_,i)=>'独立事务'+i));
  const {turns,source}=fixture(labels.map((topic,i)=>['需求'+i,'已处理。','采用单项操作。',{
    topic,question:'业务目标'+i,previous:null,relation:'new'}]));
  const index=coverage(turns,{...source,titleAccess:true,autoTopics:true});
  assert.deepEqual(new Set(priorCatalogue(turns,index,turns.length+1).map(g=>g.name)),new Set(established));
});

function portfolio() {
  const labels=['报表下载','报表下载','账单详情','库存水位','数据归档','头像裁切','会话授权','渠道统计','退款通知','购物清单'];
  return fixture(labels.map((topic,i)=>['隐私问题'+i,'私密结论。','使用本地归档。',{
    topic,question:'公开标题'+i,previous:null,relation:'new'}]));
}
test('automatic title policy distinguishes no setting from refusal, excludes sensitive and local-only rows',async()=>{
  const {turns,source}=portfolio();
  const id='privacy';
  assert.equal(await titleAccess(id),true);
  const input={...await sources(id),...source};
  turns[2].index={sensitive:true,signature:source.filled[2].signature};
  source.filled.pop();
  const index=coverage(turns,input);
  const plan=planDirectory(turns,index,Date.now());
  assert.ok(plan);
  assert.ok(plan.payload.issues.every(t=>![3,10].includes(t.issueId)));
  assert.doesNotMatch(JSON.stringify(plan.payload),/私密|隐私|本地归档|公开标题2|signature|turnId/);
  assert.ok(plan.payload.catalogue.some(g=>g.name==='报表下载'));
  assert.equal(canonicalTopic('状态判断和主题归并质量','摘要质量优化'),'摘要质量');
  for (const setting of ['{"allowed":false}','bad data','{}']) {
    await writeFile(accessPath(id),setting);
    const denied=coverage(turns,{...await sources(id),...source});
    assert.equal(planDirectory(turns,denied,Date.now()),undefined);
    assert.deepEqual(priorCatalogue(turns,denied,10),[]);
  }
});

test('automatic directory runs when fragmented, never on idle healthy lists or after opt-out',async t=>{
  const {turns,source}=portfolio();
  await writeFile(join(root,'directory.backfill.json'),JSON.stringify(source.filled));
  const input=await sources('directory');
  const healthy=structuredClone(input);
  for (const e of healthy.filled) e.topic='文档校验';
  assert.equal(planDirectory(turns,coverage(turns,healthy),Date.now()),undefined);
  assert.deepEqual(priorCatalogue(turns,coverage(turns,healthy),20),[]);
  const now=Date.now();
  const index=coverage(turns,input), plan=planDirectory(turns,index,now);
  const group=[{topic:'报表分组',issues:plan.payload.issues.map(t=>t.issueId)}];
  const directory=bindDirectory(plan,group,now);
  const reviewed={...input,directory};
  assert.equal(planDirectory(turns,coverage(turns,reviewed),now+3600000),undefined);
  assert.equal(topicsFor(render({turns,source:reviewed})).length,1);
  let clock=now,calls=0;
  const scheduler=createScheduler({dir:root,clock:()=>clock,run:async payload=>{
    calls++;
    assert.deepEqual(payload,plan.payload);
    return group;
  }});
  t.after(scheduler.stop);
  const pulse=()=>scheduler.pulse({id:'directory',revision:'v',turns,source:input});
  assert.equal(await pulse(),'waiting');
  clock+=16000;
  assert.equal(await pulse(),'running');
  await tick();
  input.titleAccess=false;
  assert.equal(await pulse(),'fallback');
  assert.equal(calls,1);
  await assert.rejects(readFile(directoryPath('directory')),{code:'ENOENT'});
});
