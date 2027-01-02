import { test,after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm, appendFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';

const root=await mkdtemp(join(tmpdir(),'atlas-intents-'));
process.env.PLUGIN_DATA=process.env.CODEX_HOME=root;
after(()=>rm(root,{recursive:true,force:true}));
const dir='../plugins/timeline/';
const {Transcript,createReader}=await import(dir+'transcript.mjs');
const {fullTurn,members,turnSignature,cardKey,fingerprint}=await import(dir+'turn-data.mjs');
const {segments}=await import(dir+'intents.mjs');
const {organize,entriesFor}=await import(dir+'summary.mjs');
const {coverage,sources}=await import(dir+'backfill.mjs');
const {topicsFor,bindingKey}=await import(dir+'overview.mjs');
const {references,locateRound}=await import(dir+'navigate.mjs');
const {reviewRows,jobKeys,commitReview,refinementPlan,commitRefinement}=await import(dir+'review.mjs');
const {session}=await import(dir+'review-worker.mjs');

const time='2026-12-30T11:22:33.000Z';
const id='01a2b04f-f600-7000-a000-000000000001';
const start=turn_id=>({type:'task_started',turn_id});
const user=message=>({type:'user_message',message});
const done=last_agent_message=>({type:'task_complete',last_agent_message});
const agent=(message,phase='commentary')=>({type:'agent_message',message,phase});
const choice=answer=>user('<send_user_message_question_reply>\n'+JSON.stringify(
  [{answer,question:'模型提供的选项',questionItemId:'opaque'}])+'\n</send_user_message_question_reply>');
const item=(type,text,phase)=>({type:'item_completed',item:{type,phase,content:[{type:'text',text}]}});
const event=payload=>({type:'event_msg',timestamp:time,payload});
const meta={type:'session_meta',payload:{id}};
function conversation(...rows) {
  const log=new Transcript(id);
  log.ingest(meta);
  for (const p of rows) log.ingest(event(p));
  return log.turns;
}
const q1='修复登录接口超时',q2='另外帮我设计首页图标';
const a1='登录接口超时已修复，回归测试通过。',a2='首页图标已生成。';
const both=()=>conversation(start('a'),user(q1),user(q2),done(a1+a2));
const roles=c=>c.trace?.map(e=>e.role);

test('a pushed ref and a running job are not two achievements after a completed release',()=>{
  const t=conversation(start('a'),user('修复启动时的回退'),choice('验证通过后重装测试环境'),
    done('已修复启动回退并重装测试环境。'),
    start('b'),user('提交并推送，发布到 GitHub 上去'),
    agent('main 和 v1.2.0 标签都已推送到提交 abc1234。'),
    agent('GitHub 的 main 检查已通过，标签对应的发布任务也已开始运行。'),
    done('已提交、推送并发布至 GitHub。发布验证通过。'));
  const notes=t.map((turn,i)=>({round:i+1,signature:turnSignature(turn),kind:'修复',
    question:'启动回退修复',action:'',outcome:turn.answer,state:'已处理',previous:i?turnSignature(t[0]):undefined}));
  const [n]=organize(t,[],[],notes);
  assert.deepEqual(members(n),[1,2]);
  assert.deepEqual(roles(n),['原请求','确认']);
  assert.equal(n.milestone,undefined);
  assert.match(n.history[2],/推送并发布/);
  assert.equal(t[1].trace[0].reports.length,2,'keep the original evidence and signatures intact');
});

test('a status check followed by a running job is not a completed delivery, even before steering',()=>{
  const t=conversation(start('a'),user('请发布预览版本'),
    agent('代码检查已通过，发布任务已开始运行。'),user('补充一下，需要发布地址'),
    done('发布尚未结束。'));
  const [n]=organize(t);
  assert.deepEqual(roles(n),['原请求','补充']);
  assert.equal(n.milestone,undefined);
});

test('one round keeps both missing outputs under a single milestone and preserves a later correction',()=>{
  const turns=conversation(start('a'),user('导出月报和明细'),
    agent('已导出月报 PDF。'),agent('已导出月报 PDF。'),agent('已导出明细 CSV。'),
    user('补充一下，核对一下数据'),done('数据核对通过。'));
  const [n]=organize(turns);
  assert.deepEqual(roles(n),['原请求','阶段成果','补充']);
  assert.equal(n.trace[1].text,'已导出月报 PDF。已导出明细 CSV。');
  assert.equal(n.milestone,n.trace[1].text);
  assert.deepEqual(organize(turns),[n],'projection must not mutate cached events');
  const [edited]=organize(conversation(start('a'),user('导出月报'),
    agent('已导出月报 PDF。'),user('改为 XLSX'),agent('月报已导出为 XLSX。'),
    user('补充一下，检查数据'),done('数据核对通过。')));
  assert.deepEqual(roles(edited),['原请求','此前汇报','修改','阶段成果','补充']);
  assert.equal(edited.milestone,'月报已导出为 XLSX。');
});

test('a push not covered by the final reply and a separate delivery stay visible',()=>{
  const [n]=organize(conversation(start('a'),user('推送修复后备份数据'),
    agent('修复分支已推送到提交 abc1234。'),agent('已备份客户数据。'),
    user('补充，检查压缩包'),done('已检查压缩包。')));
  assert.match(n.milestone,/已推送.*已备份/);
  assert.equal(roles(n).filter(role=>role==='阶段成果').length,1);
});

test('additional confirmations keep the active results together without mixing in withdrawn output',()=>{
  const t=conversation(start('report'),user('请生成财务报表'),agent('已生成财务报表 PDF。'),
    user('改成电子表格'),agent('已导出财务报表 XLSX。'),choice('同时备份到归档目录'),
    agent('财务报表已备份。'),user('再核对总金额'),done('总金额核对完成。'));
  const [card]=organize(t);
  assert.deepEqual(roles(card),['原请求','此前汇报','修改','确认','阶段成果','补充']);
  assert.match(card.trace[1].text,/PDF/);
  assert.equal(card.milestone,'已导出财务报表 XLSX。财务报表已备份。');
  assert.equal(card.trace[4].text,card.milestone);
  assert.doesNotMatch(card.milestone,/PDF/);
});

test('a running step cannot mask an independent completed output or a specifically requested revision',()=>{
  for (const message of ['导入任务已开始运行，已备份凭证清单。','已备份凭证清单，导入任务已开始运行。']) {
    const [n]=organize(conversation(start('a'),user('备份凭证清单后导入'),agent(message),
      user('补充导入错误提示'),done('已添加错误提示。')));
    assert.match(n.milestone,/已备份凭证清单/);
    assert.doesNotMatch(n.milestone,/已开始/);
  }
  for (const [goal,answer] of [
    ['推送并给我提交号','已推送并发布。'],
    ['推送两个版本','已推送 v2.0.0。']
  ]) {
    const [card]=organize(conversation(start('a'),user(goal),agent('v1.0.0 标签已推送到提交 abc1234。'),
      user('补充一下，请确认发布结果'),done(answer)));
    assert.match(card.milestone,/abc1234/);
  }
  const [n]=organize(conversation(start('push'),user('推送标签并备份清单'),
    agent('已推送标签并备份清单。'),user('补充，给出发布结果'),done('已推送并发布。')));
  assert.match(n.milestone,/备份清单/);
});

test('a clarification stays live through both a choice and free-form steering, without creating a new execution',()=>{
  for (const reply of [item('AgentMessage','要继续验证吗？','final_answer'),agent('要继续验证吗？','final_answer')]) {
    const log=new Transcript(id);
    log.ingest(meta);
    for (const input of [start('one'),user(q1),reply,choice('可以，继续验证'),user('还有为什么登录接口会超时呢？'),reply,choice('已切回，可以实测')]) {
      log.ingest(event(input));
      if (input.type==='task_started') continue;
      assert.equal(log.turns.length,1);
      assert.deepEqual(organize(log.turns).map(n=>n.state),['进行中']);
    }
    log.ingest(event(done(a1)));
    assert.equal(log.turns[0].promptCount,4);
    assert.equal(log.turns[0].pending,false);
    assert.equal(log.turns[0].answer,a1);
    assert.notEqual(organize(log.turns)[0].state,'进行中');
    log.ingest(event(start('two')));
    log.ingest(event(user(q2)));
    assert.deepEqual(log.turns.map(t=>t.pending),[false,true]);
  }
});

test('a new execution seals a prior final reply even in logs missing the terminal event',async t=>{
  const prior=item('AgentMessage',a1,'final_answer');
  assert.equal(conversation(user(q1),prior)[0].pending,false);
  const path=await mkdtemp(join(tmpdir(),'timeline-boundary-'));
  t.after(()=>rm(path,{recursive:true,force:true}));
  const folder=join(path,'sessions','2026','12','30');
  await mkdir(folder,{recursive:true});
  const rows=[meta,...[start('one'),user(q1),prior,start('two'),user(q2)].map(event)];
  await writeFile(join(folder,'rollout-check-'+id+'.jsonl'),rows.map(e=>JSON.stringify(e)+'\n').join(''));
  const read=createReader(path);
  try {
    const turns=await read(id);
    assert.deepEqual(turns.map(t=>t.pending),[false,true]);
    assert.equal(fullTurn(turns[0]).answer,a1);
  } finally {read.clear();}
});

test('in-flight completion survives a supplement, without replacing the final answer or signing a new execution',()=>{
  for (const report of [agent(a1),item('AgentMessage',a1,'commentary'),item('AgentMessage',a1,'final_answer')]) {
    const t=conversation(start('one'),user(q1),report,agent(a1),user('补充两条边界测试'),done('已补齐边界测试。'));
    const [entry]=organize(t);
    assert.equal(t.length,1);
    assert.equal(t[0].answer,'已补齐边界测试。');
    assert.equal(t[0].promptCount,2);
    assert.equal(organize(t).length,1);
    assert.deepEqual(roles(entry),['原请求','阶段成果','补充']);
    assert.equal(entry.milestone,a1);
    assert.notEqual(entry.state,'已验证','earlier tests cannot verify a later change');
    assert.match(entry.outcome+entry.action,/边界测试/);
    assert.ok(!JSON.stringify(t).includes('回归测试通过'));
    const legacy={...t[0],turnId:undefined};
    Object.defineProperty(legacy,'turnId',{value:'one',enumerable:false});
    assert.equal(turnSignature(t[0]),turnSignature(legacy));
  }
});

test('no plan, quoted example, confirmation option, log or protected report becomes a completed action',()=>{
  const t=conversation(start('one'),user(q1),
    agent('我会完成登录修复。'),agent('验证通过后更新客户端'),agent('如果登录接口已修复，测试会通过。'),
    agent('> 已完成生产部署。\n~~~\n已完成示例交付。\n~~~'),agent('登录接口已更新。token=SECRET'),
    item('Reasoning','已发布内部版本。'),item('CommandExecution','已完成脚本安装。'),
    item('AgentMessage','请选择以下方式。','final_answer'),
    choice('只处理当前环境'),user('再查一下空值情况'),done('已经查过边界条件。'));
  const cards=organize(t);
  assert.equal(cards.length,1);
  assert.deepEqual(roles(cards[0]),['原请求','确认','补充']);
  assert.doesNotMatch(JSON.stringify(cards),/SECRET|opaque|部署|脚本安装|模型提供的选项|已发布内部|验证通过后/);
  for (const text of ['不要记录本轮','token=SECRET']) {
    const [s]=conversation(start('private'),user(q1),agent(a1),user(text),done('已停止。'));
    assert.equal(segments(s),undefined);
  }
});

test('a corrected or withdrawn goal keeps its earlier receipt strictly historical',()=>{
  const turns=conversation(start('a'),user('导出订单为 CSV'),agent('已导出订单为 CSV。'),
    user('改成 XLSX'),agent('已生成 XLSX 订单文件。'),user('撤回导出，不要发布'),done('已撤回导出。'));
  const cards=organize(turns);
  assert.equal(cards.length,1);
  const [n]=cards;
  assert.deepEqual(roles(n),['原请求','此前汇报','修改','此前汇报','撤回']);
  assert.equal(n.milestone,undefined);
  assert.doesNotMatch([n.outcome,n.action].join(' '),/CSV|XLSX/);
  assert.notEqual(n.state,'已验证');
});

test('one execution may have two independently addressable goals, including completion after steering',async()=>{
  for(const reports of [[agent(a1),user(q2)],[user(q2),agent(a1)]]) {
    const t=conversation(start('one'),user(q1),...reports,done(a2));
    const entries=organize(t);
    assert.equal(t.length,1);
    assert.deepEqual(entries.map(members),[[1],[1]]);
    const [first,second]=entries;
    assert.match(first.outcome+first.action+first.milestone,/超时/);
    assert.doesNotMatch(JSON.stringify(first),/图标/);
    assert.match(second.question,/图标/);
    assert.doesNotMatch(JSON.stringify(second),/登录|回归测试/);
    assert.notEqual(cardKey(first),cardKey(second));
    assert.notEqual(bindingKey(first,t),bindingKey(second,t));
    const links=entries.map(n=>references(id,t,n.start,n.end,n.rounds,n.slots)[0]);
    assert.notEqual(links[0].key,links[1].key);
    for (const [i,link] of links.entries()) {
      let reached;
      await locateRound(id,t,link,(phrase,guide)=>{reached={phrase,guide};return 'revealed';});
      assert.equal(reached.guide.prompt,i+1);
      assert.equal(reached.guide.prompts,2);
      assert.equal(reached.guide.round,1);
      assert.equal(reached.guide.rounds,1);
      assert.match(reached.phrase,i?/首页图标/:/登录接口/);
    }
    await assert.rejects(locateRound(id,both(),links[1],()=>assert.fail('stale route')));
  }
});

test('one explicit second task in a bubble shares its real target, while checklists stay together',async()=>{
  const turns=conversation(start('a'),user(q1+'。另一个任务：设计首页图标'),done(a1+a2));
  const cards=organize(turns);
  assert.equal(cards.length,2);
  let prompt;
  const link=references(id,turns,1,1,undefined,cards[1].slots)[0];
  await locateRound(id,turns,link,(_,guide)=>{prompt=guide.prompt;return 'revealed';});
  assert.equal(prompt,1);
  const one=conversation(start('b'),user('修复登录接口\n1. 提取重试逻辑\n2. 检查空值\n3. 跑单测'),done(a1));
  assert.equal(organize(one).length,1);
});

test('no answer to an independent request does not acquire its neighbour’s verification',()=>{
  const t=conversation(start('a'),user(q1),user(q2),done(a1));
  const [first,second]=organize(t);
  assert.equal(first.state,'已验证');
  assert.equal(second.state,'待跟进');
  assert.ok(second.remaining);
  assert.doesNotMatch(JSON.stringify(second),/测试通过/);
});

test('corrections return to the named sibling and a later execution can continue only that card',()=>{
  const t=conversation(start('a'),user(q1),user(q2),user('把登录接口超时改为 3 秒'),done(a1+a2),
    start('b'),user('继续修复登录接口超时'),done('登录接口超时已解决。'),
    start('c'),user('新问题：整理订单清单'),done('订单已整理完成。'));
  const cards=organize(t);
  assert.equal(t.length,3);
  const first=cards.find(n=>n.start===1 && !n.cardId),second=cards.find(n=>n.cardId);
  assert.deepEqual(members(first),[1,2]);
  assert.deepEqual(members(second),[1]);
  assert.deepEqual(roles(first),['原请求','修改']);
  assert.doesNotMatch(JSON.stringify(second),/3 秒|登录接口/);
  assert.deepEqual(topicsFor(cards).flatMap(g=>g.starts).sort(),cards.map(cardKey).sort());
});

test('incremental and cold loads preserve the same bounded trace and drop abandoned reports on resume and rollback',async()=>{
  const path=join(root,'sessions','2026','12','30');
  await mkdir(path,{recursive:true});
  const file=join(path,'rollout-test-'+id+'.jsonl');
  const lines=(...rows)=>rows.map(p=>JSON.stringify(event(p))+'\n').join('');
  await writeFile(file,JSON.stringify(meta)+'\n'+lines(start('a'),item('UserMessage',q1+'。说明。'.repeat(150)),
    item('AgentMessage',a1,'final_answer'),user(q2)));
  const read=createReader(root);
  const live=await read(id);
  assert.equal(live.length,1);
  assert.ok(organize(live).every(n=>n.state==='进行中'));
  await appendFile(file,lines(done(a2)));
  for (const force of [false,true]) {
    const t=await read(id,{force});
    assert.equal(organize(t).length,2);
    assert.ok(t[0].question.length<=240);
    assert.equal(fullTurn(t[0]).answer,a2);
    assert.equal(fullTurn(t[0]).trace.length,2);
    assert.equal(organize([fullTurn(t[0])])[0].trace[1].text,a1);
  }
  await appendFile(file,lines(start('b'),user('导出报表'),agent('已导出旧版本报表。'),{type:'turn_aborted',turn_id:'b'},
    {type:'task_started',turn_id:'c',turn_attribution:{turn_trigger:'resume_interrupted_task',parent_turn_id:'b'}},
    user('改成 PDF'),done('新格式已应用。')));
  const t=await read(id);
  assert.equal(t.length,2);
  assert.doesNotMatch(JSON.stringify(organize(t)),/旧版本/);
  assert.doesNotMatch(JSON.stringify(segments(fullTurn(t[1]))),/旧版本/);
  await appendFile(file,lines({type:'thread_rolled_back',num_turns:2}));
  assert.equal((await read(id)).length,0);
  read.clear();
});


const note=(part,question,outcome,evidence=outcome)=>({
  round:1,part,question,outcome,evidence,action:'',kind:'开发',state:'已处理',
  continues:false,relation:'new',topicId:'',issueId:0,confidence:'high'
});
const answers=()=>[note(0,'登录接口超时修复',a1),note(1,'首页图标设计',a2)];
async function mockSession(rows,notes,codes) {
  let prompt;
  const proc=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
  const sent=[];
  proc.stdin.on('data',bytes=>{
    const {method,params,id}=JSON.parse(bytes);
    if (!id) return;
    if (method==='thread/start') prompt=params.developerInstructions;
    const answer=msg=>proc.stdout.write(JSON.stringify(msg)+'\n');
    const result=({
      'account/read':{account:{type:'chatgpt'}},'config/read':{config:{}},
      'thread/start':{modelProvider:'openai',isolatedDynamicTools:true,thread:{id:'temp',
        ephemeral:true,environments:[]},instructionSources:[],sandbox:{type:'readOnly'}},
      'turn/start':{turn:{id:'job'}}
    })[method] || {};
    answer({id,result});
    if (method==='turn/start') {
      sent.push(params);
      answer({method:'item/completed',params:{threadId:'temp',turnId:'job',
        item:{type:'agentMessage',text:JSON.stringify({notes})}}});
      answer({method:'turn/completed',params:{threadId:'temp',turn:{id:'job',status:'completed'}}});
    }
  });
  const results=await session(proc,rows,new AbortController().signal,'balanced',!!codes,undefined,codes);
  assert.equal(sent.length,1);
  const [{input,outputSchema}]=sent;
  assert.ok(outputSchema.properties.notes.items.required.includes('part'));
  return {results,wire:JSON.parse(input[0].text).rows,prompt};
}
function jobFor(id,t,rows,notes) {
  const rounds=rows.map(r=>r.round);
  return {rounds,planned:rounds,notes,digest:fingerprint([jobKeys(id,t,rounds),rows])};
}
test('the worker uses one batch, validates independent evidence per part and stores only checked fields',async()=>{
  const id='worker';
  const t=both();
  const source=await sources(id);
  const index=coverage(t,source);
  assert.deepEqual(index.missing,[1]);
  const rows=reviewRows(t,index,[1]);
  const {results,wire}=await mockSession(rows,answers());
  assert.deepEqual(wire.map(n=>[n.round,n.part,n.canLink]),[[1,0,false],[1,1,false]]);
  assert.deepEqual(wire.map(n=>n.answer),[a1,a2]);
  for (const broken of [[results[1],results[0]],[results[0],results[0]],[{...results[0],part:8}]])
    await assert.rejects(commitReview(id,t,source,index,jobFor(id,t,rows,broken)),/顺序/);
  assert.deepEqual(await commitReview(id,t,source,index,jobFor(id,t,rows,results)),[1]);
  const data=await sources(id);
  assert.equal(data.filled.length,1);
  assert.equal(data.filled[0].parts.length,2);
  assert.doesNotMatch(JSON.stringify(data),/evidence"|trace"|另提|另外帮我/);
  const verified=coverage(t,data);
  assert.deepEqual(verified.missing,[]);
  assert.deepEqual(entriesFor(t,verified).map(n=>n.question),results.map(n=>n.question));
  const forged=[results[0],{...results[1],evidence:a1,outcome:'不属于该问题的结论。'}];
  const rejections=new Map();
  await commitReview(id,t,source,index,{...jobFor(id,t,rows,forged),rejections});
  assert.deepEqual([...rejections],[[1,'evidence_mismatch']]);
  const after=entriesFor(t,coverage(t,await sources(id)));
  assert.equal(after[0].automatic,true);
  assert.ok(!after[1].automatic);
  assert.doesNotMatch(JSON.stringify(after),/不属于该问题/);
});

test('local receipts never leave the process and legacy summary text is not lent to a sibling',async()=>{
  const turns=conversation(start('a'),user(q1),agent('登录接口已修复，内部工单号 XJ-319。'),user(q2),done(a2));
  const index=coverage(turns,{});
  const rows=reviewRows(turns,index,[1]);
  assert.doesNotMatch(JSON.stringify(rows),/工单|XJ-319|登录/);
  const legacy={filled:[{round:1,question:'首页图标与登录接口',action:'',outcome:'只有旧版混合结论。',
    state:'已处理',signature:turnSignature(turns[0])}]};
  const copy=structuredClone(legacy);
  const old=coverage(turns,legacy);
  assert.deepEqual(old.missing,[],'do not trigger a paid backfill during migration');
  const cards=entriesFor(turns,old);
  assert.equal(cards.length,2);
  assert.ok(cards[0].localEvidenceOnly);
  assert.doesNotMatch(JSON.stringify(cards),/旧版混合/);
  assert.deepEqual(legacy,copy);
});

test('refining two cards with the same round keeps sibling data and the true round number',async()=>{
  const id='refine';
  const t=both();
  for (const i of [1,0,1]) {
    const source=await sources(id);
    const index=coverage(t,source);
    const cards=entriesFor(t,index);
    const start=cardKey(cards[i]);
    const {digest,payload}=refinementPlan(t,index,start);
    assert.equal(payload.round,1);
    assert.deepEqual(payload.turns.map(r=>r.answer),[i?a2:a1]);
    assert.doesNotMatch(JSON.stringify(payload),i?/登录接口/:/首页图标/);
    const n=answers()[i];
    await commitRefinement(id,t,source,index,{start,digest,notes:[n]});
    const after=await sources(id);
    const updated=entriesFor(t,coverage(t,after));
    assert.equal(updated[i].question,n.question);
    assert.equal(updated[i].curated,true);
    assert.equal(updated.length,2);
  }
  const source=await sources(id);
  assert.deepEqual(source.saved.map(n=>n.start),[1,1]);
  assert.deepEqual(coverage(t,source).missing,[]);
  const revised=conversation(start('a'),user(q1),user('另外查询本周会员人数'),done('本周会员新增五人。'));
  assert.ok(!entriesFor(revised,coverage(revised,source)).some(n=>n.curated));
});


test('test additions stay with the original request, future plans are excluded and UI labels are not withdrawals',()=>{
  const t=conversation(start('login'),user(q1),agent('登录接口超时修好了，接下来我会测试边界情况。'),
    user('再帮我写两条测试'),done('测试通过。'));
  const cards=organize(t);
  assert.equal(cards.length,1);
  assert.equal(cards[0].milestone,'登录接口超时修好了');
  assert.deepEqual(roles(cards[0]),['原请求','阶段成果','补充']);
  const ui=organize(conversation(start('ui'),user('新增取消按钮'),agent('取消按钮已添加。'),
    user('再优化这个按钮的颜色'),done('颜色改成了蓝色。')));
  assert.equal(ui.length,1);
  assert.equal(ui[0].milestone,'取消按钮已添加。');
});

test('separate conclusions in one sentence stay with the right sibling',()=>{
  const [a,b]=organize(conversation(start('a'),user(q1),user(q2),done('登录接口超时已修复，首页图标仍然失败。')));
  assert.equal(a.state,'已处理');
  assert.doesNotMatch(JSON.stringify(a),/图标|失败/);
  assert.equal(b.state,'待跟进');
  assert.doesNotMatch(JSON.stringify(b),/登录|已修复/);
});

test('an earlier completed execution remains readable in the local history after a follow-up',()=>{
  const t=conversation(start('a'),user(q1),done('登录接口超时已修复。'),
    start('b'),user('继续补充登录接口的测试'),done('补充了登录测试。'));
  const [entry]=organize(t);
  assert.deepEqual(members(entry),[1,2]);
  assert.equal(entry.history[1],'登录接口超时已修复。');
  assert.match(entry.outcome,/登录测试/);
});

test('long final replies are attributed before clipping, including their middle and full replay',async()=>{
  const dir=join(root,'long');
  const path=join(dir,'sessions','2026','12','30');
  await mkdir(path,{recursive:true});
  const response='细节未提及。'.repeat(230)+a1+'其他说明。'.repeat(230)+a2;
  const rows=[start('long'),user(q1),user(q2),done(response)].map(event);
  await writeFile(join(path,'rollout-long-'+id+'.jsonl'),[meta,...rows].map(r=>JSON.stringify(r)+'\n').join(''));
  const read=createReader(dir);
  const turns=await read(id);
  assert.doesNotMatch(turns[0].answer,/登录/);
  assert.deepEqual(segments(turns[0]).map(p=>p.final),[a1,a2]);
  const index=coverage(turns,{});
  const [job]=reviewRows(turns,index,[1]);
  assert.deepEqual(job.issues.map(p=>p.answer),[a1,a2]);
  assert.deepEqual(organize(turns),organize(turns.map(fullTurn)));
  const {replayMetrics}=await import('./quality-replay.mjs');
  const metrics=replayMetrics(turns,{filled:[]},'standard');
  assert.deepEqual([metrics.rounds,metrics.cards],[1,2]);
  read.clear();
});

test('explicit returns to a shared round resolve the right issue and ambiguous requests do not pick the last one',async()=>{
  for (const [question,slot] of [['回到第 1 轮继续处理登录接口超时',0],['回到第 1 轮继续设计首页图标',1],['回到第 1 轮继续修改',null]]) {
    const turns=conversation(start('a'),user(q1),user(q2),done(a1+a2),
      start('b'),user('新问题：导出账单明细'),done('已导出账单明细。'),
      start('c'),user(question),done('已处理指定事项。'));
    const n=organize(turns).find(n=>members(n).includes(3));
    if (slot===null) assert.deepEqual(members(n),[3]);
    else {
      assert.deepEqual(members(n),[1,3]);
      assert.equal(n.slots[1],slot);
    }
  }
  const {resolveReference}=await import(dir+'directory.mjs');
  const turns=conversation(start('a'),user(q1),user(q2),done(a1+a2),
    start('b'),user('新问题：导出账单明细'),done('已导出账单明细。'),
    start('c'),user('接着上次的配色问题'),done('配色已调整。'));
  const issueId=cardKey(organize(turns)[1]);
  const cat=[{id:'T1',name:'视觉设计',issues:[{issueId}]}];
  const note=resolveReference({round:3,topicId:'T1',issueId,relation:'revisit',confidence:'high',
    question:'配色变化',kind:'开发',action:'配色已调整。',outcome:'',state:'已处理',signature:turnSignature(turns[2])},cat,turns);
  assert.equal(note.related.round,1);
  assert.equal(note.related.cardId,issueId);
  const found=organize(turns,[],[],[note]).find(n=>members(n).includes(3));
  assert.equal(cardKey(found),issueId);
  assert.deepEqual(members(found),[1,3]);
});

test('remote navigation for siblings uses only the chosen user bubble and its actual ordinal',async()=>{
  const {remoteRoute}=await import(dir+'navigator.mjs');
  const {createHash,randomBytes}=await import('node:crypto');
  const pair={secret:randomBytes(32).toString('hex'),expires:Date.now()+60000};
  const t=conversation(start('a'),user(q1),user('补充网络检查'),user(q2),done(a1+a2));
  const cards=organize(t);
  assert.equal(cards.length,2);
  for (const [i,card] of cards.entries()) {
    const link=references(id,t,1,1,undefined,card.slots)[0];
    const route=remoteRoute(id,t,link,pair);
    assert.equal(route.status,'route');
    const [header,...marks]=route.wire.split(' ');
    assert.deepEqual(header.split('-').slice(-4),['1','1',i?'3':'1','3']);
    const nonce=header.split('-')[1];
    const token=text=>'atq-1-'+createHash('sha256').update(nonce+'|'+text).digest('hex').slice(0,32);
    assert.ok(marks.includes(token(i?q2:q1)));
    assert.ok(!marks.includes(token(i?q1:q2)) && !marks.includes(token('补充网络检查')));
    assert.doesNotMatch(route.wire,/登录|图标|网络/);
    const other=conversation(start('b'),user('检查其他事项'),user(i?q2:q1),done('已完成。'));
    assert.equal(remoteRoute(id,[...t,...other],link,pair).status,'ambiguous');
  }
});

test('the isolated CLI receives one safe correction per affected turn, only on retries',async()=>{
  const rows=[{round:1,issues:[{part:0,answer:'a'},{part:1,answer:'b'}]},
    ...[2,3,4,5].map(round=>({round,answer:'sample'}))];
  const codes=new Map([[1,'evidence_mismatch'],[2,'title_issue'],[3,'vague_action'],
    [4,'table_outcome'],[5,'invalid_fields'],[81,'title_issue']]);
  const first=await mockSession(rows,[]);
  const retry=await mockSession(rows,[],codes);
  assert.deepEqual(first.wire,retry.wire);
  assert.doesNotMatch(first.prompt,/上次核验未通过/);
  assert.equal(retry.prompt.match(/第 1 轮请/g).length,1);
  for (const rule of [/第 1 轮请.*连续短句/,/第 2 轮请.*不要照抄/,/第 3 轮请.*action 留空/,
    /第 4 轮请.*表格/,/第 5 轮请.*字段类型/]) assert.match(retry.prompt,rule);
  assert.doesNotMatch(retry.prompt,/第 81 轮|evidence_mismatch|invalid_fields/);
  const bad=await mockSession(rows,[],new Map([[1,'PRIVATE do something'],[2,'__proto__']]));
  assert.doesNotMatch(bad.prompt,/PRIVATE|__proto__|上次核验未通过/);
  assert.match(bad.prompt,/本批有重试项/);
});
