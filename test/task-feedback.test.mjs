import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {organize} from '../plugins/timeline/summary.mjs';
import {turnSignature} from '../plugins/timeline/turn-data.mjs';
import {checkReviewNote} from '../plugins/timeline/review.mjs';
import {classify} from '../plugins/timeline/semantics.mjs';

const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
const part=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)));
const fields=new Script(part('function fields(','function formatNote(')+'\nfields').runInNewContext();
const labels=note=>Array.from(fields(note),row=>row[0]);
const clockScript=new Script(part('const tasks=new Map()','async function requestTask(')+
  '\n({tasks,acceptTasks,paintTasks,taskLabel,countdown})');
function clock() {
  let now=1000,id=0;
  const timers=new Map(),fillStatus={},label={},document={hidden:false};
  const api=clockScript.runInNewContext({
    setTimeout(fn,ms){ timers.set(++id,{at:now+ms,fn}); return id; },
    clearTimeout(key){ timers.delete(key); },
    Date:{now:()=>now},document,signal:{aborted:false},suspended:false,
    fillStatus,snapshot:true,updateHint(){fillStatus.textContent=api.taskLabel(api.tasks.get('fill') || {});},
    list:{querySelectorAll:()=>[],querySelector:()=>label}
  });
  function advance(ms) {
    const end=now+ms;
    while (timers.size) {
      assert.equal(timers.size,1);
      const [key,{at,fn}]=timers.entries().next().value;
      if (at>end) break;
      assert.ok(at>now);
      now=at;
      timers.delete(key);
      fn();
    }
    now=end;
  }
  const intent={action:'fill',key:'f'};
  api.tasks.set('fill',{...intent,state:'queued'});
  return {...api,timers,document,label,advance,fillStatus,receive:(wait,state='limited')=>api.acceptTasks([{...intent,wait,state}])};
}

test('manual pacing, peer activity and actual provider limits have distinct feedback',()=>{
  const c=clock();
  c.receive(15000);
  assert.equal(c.fillStatus.textContent,'约 15 秒后继续');
  c.advance(1000);
  assert.equal(c.fillStatus.textContent,'约 14 秒后继续');
  for (const [reason,text] of [['active','等待上一批完成'],['rate','服务限流，约 5 分钟后继续']]) {
    c.acceptTasks([{action:'fill',key:'f',state:'limited',reason,wait:300000}]);
    assert.equal(c.fillStatus.textContent,text);
  }
});

test('local countdown ticks without polling, uses one timer and stops at zero',()=>{
  const c=clock();
  c.receive(32000);
  assert.equal(c.fillStatus.textContent,'约 32 秒后继续');
  c.advance(1000);
  assert.equal(c.fillStatus.textContent,'约 31 秒后继续');
  c.advance(30500);
  assert.equal(c.fillStatus.textContent,'约 1 秒后继续');
  c.advance(500);
  assert.equal(c.fillStatus.textContent,'即将继续…');
  assert.equal(c.timers.size,0);
  assert.equal(c.countdown(120000),'约 120 秒后继续');
  assert.equal(c.countdown(900000),'约 15 分钟后继续');
  assert.equal(c.countdown(4800000),'约 1 小时 20 分钟后继续');
  assert.equal(c.countdown(7173000),'约 2 小时后继续');
  assert.doesNotMatch(html,/seconds\(rate.idle\)\+' 后开始/);
});

test('long waits slow down, switch to seconds at two minutes and share one timer with refine',()=>{
  const c=clock();
  c.receive(7173000);
  assert.equal(c.timers.values().next().value.at,16000);
  c.advance(7053000);
  assert.equal(c.fillStatus.textContent,'约 120 秒后继续');
  const item={action:'refine',start:3,key:'r',state:'limited',wait:8000};
  c.tasks.set('refine',item);
  c.acceptTasks([item,{action:'fill',key:'f',state:'limited',wait:120000}]);
  c.advance(1000);
  assert.equal(c.label.textContent,'约 7 秒后继续  取消');
  assert.equal(c.fillStatus.textContent,'约 119 秒后继续');
  assert.equal(c.timers.size,1);
  c.document.hidden=true;
  c.paintTasks();
  assert.equal(c.timers.size,0);
  for (const state of ['cancelling','cancelled','failed','running']) {
    const other=clock();
    other.receive(900000);
    other.receive(0,state);
    assert.equal(other.timers.size,0);
  }
});

const report='汇总最近 10 个已合并 PR 做了什么';
const history='最近 10 个 PR 优化了检索。新增了过滤与去重，支持条件查询。';
const analysis='分析 PR #249 的效果与局限';
const table='| 修改前 | 修改后 |\n|---|---|\n| 没有机会抽取（若被过滤） | 仍可能不知道「后者」指奶茶 |';
const limitation='过滤后仍有指代歧义。';
const raw={round:1,kind:'开发',state:'已处理',question:'历史提取能力变化',action:'已合并过滤逻辑。',continues:false};
test('reports do not turn work in historical PRs into actions in this turn',()=>{
  for (const [question,answer,kind,expected] of [
    [report,history,'咨询',/过滤与去重/],['最近 10 条 PR 合并汇总',history,'咨询',/检索/],
    [analysis,table+'\n结论：'+limitation,'排查',/指代歧义/],
    ['249 效果说明','提取准确率提高。没有机会抽取（若被过滤）|仍可能不知道「后者」指奶茶|','排查',/准确率提高/],
    ['调研分析短句抽取的效果','场景 | 结果\n:--- | ---:\n短句 | 支持过滤','排查',/短句.*支持过滤/]
  ]) {
    const [n]=organize([{question,answer}]);
    assert.equal(n.kind,kind);
    assert.equal(n.state,'已答复');
    assert.equal(n.action,'');
    assert.match(n.outcome,expected);
    assert.doesNotMatch(JSON.stringify(n),/\||做了什说明|说明方案/);
    assert.deepEqual(labels(n),[kind==='咨询'?'回答':'结论']);
  }
  for (const q of ['总结已合并的修复','进展梳理','PR 做了什么','这个 PR 优化了哪些，效果说明']) {
    assert.ok(['咨询','排查'].includes(classify(q,'已合并过滤功能。')));
  }
});

test('worker and stored projections apply the same read-only meaning and retain real fixes',()=>{
  for (const [question,answer,outcome] of [[report,history,history],[analysis,table+'\n'+limitation,limitation]]) {
    const t={question,answer};
    const note={...raw,action:'没有机会抽取（若被过滤）|仍可能不知道「后者」指奶茶|',outcome};
    const saved={...note,signature:turnSignature(t)};
    const checked=checkReviewNote({...t,round:1},{...note,evidence:outcome});
    const [projected]=organize([t],[],[],[saved]);
    for (const n of [checked,projected]) {
      assert.equal(n.state,'已答复');
      assert.equal(n.action,'');
      assert.equal(n.outcome,outcome);
      assert.doesNotMatch(JSON.stringify(fields(n)),/方案|\|/);
    }
    assert.equal(saved.action,note.action);
  }
  const [fix]=organize([{question:'汇总历史 PR，并修复过滤错误。',answer:'已将过滤改为按用户 ID 去重。回归测试通过。'}]);
  assert.equal(fix.kind,'修复');
  assert.equal(fix.state,'已验证');
  assert.match(fix.action,/去重/);
  assert.ok(labels(fix).includes('方案'));
  assert.equal(classify('请合并这 10 个 PR'),'开发');
  const [resolved]=organize([{question:'为什么导出文档失败？',answer:'已改为在导出前检查目录权限。回归测试通过。'}]);
  assert.equal(resolved.state,'已验证');
  assert.equal(resolved.kind,'修复');
  assert.match(resolved.action,/目录权限/);
  const base={cause:'背景。',action:'选用索引。',rationale:'节省成本。',state:'已处理',outcome:'降低延迟。'};
  assert.deepEqual(labels({...base,kind:'选型'}),['背景','选择','理由','结论']);
  assert.deepEqual(labels({...base,kind:'开发'}),['原因','最终方案','选择理由','结果']);
  assert.deepEqual(labels({...base,kind:'排查',rationale:''}),['原因','方法','结论']);
  assert.deepEqual(labels({...base,kind:'其他',state:'已答复',rationale:''}),['背景','要点','回答']);
});
