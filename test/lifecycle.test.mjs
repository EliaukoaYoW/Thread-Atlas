import test from 'node:test';
import assert from 'node:assert/strict';
import { turns,notes } from './lifecycle-example.mjs';
import { organize, entriesFor, indexNotes } from '../plugins/thread-timeline/summary.mjs';
import { requestSignature, turnSignature, members, roundLabel, revisionOf } from '../plugins/thread-timeline/turn-data.mjs';
import { references, locateRound } from '../plugins/thread-timeline/navigate.mjs';
import { searchTurns } from './search-decisions.mjs';

test('local reversal keeps the adopted result through a confirmation, without inferring a missing reason',()=>{
  const rows=structuredClone(searchTurns);
  rows[2].question='那这个就这么定了。';
  rows[2].answer='保留联合索引，结果缓存已移除。';
  const [note]=organize(rows);
  assert.equal(note.end,3);
  assert.match(note.cause,/索引/);
  assert.match(note.evolution,/搜不到.*撤掉结果缓存/);
  assert.match(note.action,/联合索引/);
  assert.doesNotMatch(note.action+note.outcome,/缓存|300/);
  assert.match(note.outcome,/420 毫秒/);
  assert.match(organize(searchTurns)[0].outcome,/420 毫秒/);
  rows[1].question='换个办法。';
  assert.equal(organize(rows)[0].evolution,undefined);
  rows[1].question='另外，优化图片上传。';
  assert.ok(organize(rows).length>1);
});

test('technical changes outside search distinguish a superseded option from a suggestion',()=>{
  const [note]=organize([{...turns[0],answer:'因为响应时间过长，放弃轮询，改用文件事件。回归测试通过。'}]);
  assert.match(note.evolution,/响应时间过长.*放弃轮询/);
  assert.doesNotMatch(note.action,/轮询/);
  assert.match(note.action,/文件事件/);
  assert.equal(note.state,'已验证');
  const [advice]=organize([{...turns[0],answer:'建议放弃轮询，改用文件事件。'}]);
  assert.equal(advice.evolution,undefined);
  assert.equal(advice.action,'');
  const [changed]=organize([{...turns[0],answer:'已撤回旧方案，改用分页。复测通过。'}]);
  assert.equal(changed.evolution,undefined);
  assert.equal(changed.remaining,undefined);
  assert.equal(changed.state,'已验证');
});

test('local partial evidence cannot claim verification while the device still freezes',()=>{
  const [note]=organize([{...turns[0],answer:'单元测试通过，但真机上仍然会卡住。'}]);
  assert.equal(note.state,'待跟进');
});

const sequence=messages=>messages.map((question,i)=>({...turns[i%turns.length],turnId:'case-'+i,question,answer:'已处理。'}));
const memberships=entries=>entries.map(members);
const expected=[[4],[1,2,3,5,6,7,8,9]];

test('strict keeps confirmed links, standard recovers revisions, broad links concrete adjacent topics across sources',()=>{
  const ts=sequence(['解决导出报表重复提交','再优化一下','报表导出重复提交涉及多少订单？','另一个问题，报表导出重复提交如何生成告警？']);
  const automatic=ts.slice(0,2).map((t,i)=>({...notes[i],turnId:t.turnId,request:requestSignature(t)}));
  const index=indexNotes(ts,[],automatic);
  const read=mode=>memberships(entriesFor(ts,index,mode));
  const before=JSON.stringify(automatic);
  assert.deepEqual(read('strict'),[[1],[2],[3],[4]]);
  assert.deepEqual(read('standard'),[[1,2],[3],[4]]);
  assert.deepEqual(read('broad'),[[1,2,3],[4]]);
  assert.deepEqual(read('standard'),[[1,2],[3],[4]]);
  assert.equal(JSON.stringify(automatic),before);
  const linked=indexNotes(ts,[],[automatic[0],{...automatic[1],previous:ts[0].turnId}]);
  assert.deepEqual(memberships(entriesFor(ts,linked,'strict')),[[1,2],[3],[4]]);
});

test('grouping modes respect independent tickets, privacy boundaries and curated membership',()=>{
  const ts=sequence(['报表导出重复提交 PR #1','报表导出重复提交 PR #2','本轮不要记录','报表导出重复提交 PR #1']);
  const curated={start:1,end:2,question:'报表重复提交处理',state:'已处理',signature:'v2-'+revisionOf(ts.slice(0,2))};
  for (const mode of ['strict','standard','broad']) {
    assert.deepEqual(memberships(entriesFor(ts,indexNotes(ts),mode)),[[1],[2],[3],[4]]);
    assert.deepEqual(memberships(entriesFor(ts,indexNotes(ts,[curated]),mode)),[[1,2],[3],[4]]);
  }
});
for (const mode of ['local','automatic','backfill']) {
  test(mode+': implementation → PR → detour → review → fix → regression → reopened → verified',async()=>{
    const automatic=mode==='automatic'?notes:[];
    const filled=mode==='backfill'?notes.map((n,i)=>({...n,round:i+1,signature:turnSignature(turns[i])})):[];
    const run=count=>organize(turns.slice(0,count),[],automatic,filled);
    assert.equal(run(3).length,1);
    assert.equal(run(3)[0].state,'待跟进');
    assert.equal(run(6).at(-1).state,'已验证');
    const reopened=run(7).at(-1);
    assert.equal(reopened.state,'待跟进');
    assert.match(reopened.outcome,/空参数/);
    assert.match(reopened.action,/请求 ID/);
    const entries=run(9);
    assert.deepEqual(memberships(entries),expected);
    const [other,pr]=entries;
    assert.equal(pr.question,run(1)[0].question);
    assert.equal(pr.pr,'PR #42');
    assert.equal(pr.state,'已验证');
    assert.equal(pr.time,turns.at(-1).time);
    assert.match(pr.action,/请求 ID.*跳过空请求.*空值保护/);
    assert.doesNotMatch(pr.action,/防抖|评审|搜索/);
    assert.match(pr.outcome,/三组回归测试通过/);
    assert.equal(roundLabel(members(pr)),'第 1–3、5–9 轮');
    assert.equal(other.pr,undefined);
    if (mode!=='local') {
      assert.deepEqual(Object.keys(pr.history).map(Number),expected[1]);
      assert.match(pr.history[1],/防抖/);
      assert.match(pr.history[7],/空参数/);
    }
    const links=references('demo',turns,pr.start,pr.end,pr.rounds);
    assert.deepEqual(links.map(l=>l.round),expected[1]);
    const link=links[3];
    let seen;
    await locateRound('demo',turns,link,async (text,guide)=>{seen=guide.round;return 'revealed';});
    assert.equal(seen,5);
    await assert.rejects(locateRound('demo',turns,{...link,round:4}),/轮次已变化/);
  });
}

test('a known PR takes precedence over an accidental adjacent link and only normal completion can reopen it',()=>{
  const records=structuredClone(notes);
  records[4].previous=turns[3].turnId;
  const pending=organize([...turns.slice(0,4),{...turns[4],pending:true,answer:''}],[],records);
  assert.deepEqual(memberships(pending),[[1,2,3],[4],[5]]);
  assert.equal(pending.at(-1).state,'进行中');
  assert.deepEqual(memberships(organize(turns,[],records)),expected);
  assert.deepEqual(memberships(organize(turns.slice(0,4),[],records)),[[1,2,3],[4]]);
});

test('conflicting PR numbers, repository scopes, ambiguous names and multi-PR comparisons stay separate',()=>{
  const rows=sequence(['修复 https://github.com/one/project/pull/7','修复 https://github.com/two/project/pull/7',
    '修复 PR #7','对比 PR #7 和 PR #8','PR one/project#7 的评审','PR two/project#7 回归','修复 PR #10']);
  assert.deepEqual(memberships(organize(rows)),[[3],[4],[1,5],[2,6],[7]]);
});

test('an independent historic bug found during review can point back without taking ownership',()=>{
  const rows=sequence(['修复 PR #23','PR #23 评审时发现一个无关的历史缺陷，单独处理','修复一下','PR #23 的评审意见处理完了吗']);
  const [bug,pr]=organize(rows);
  assert.deepEqual(memberships([bug,pr]),[[2,3],[1,4]]);
  assert.equal(bug.relatedStart,1);
  assert.equal(pr.pr,'PR #23');
});

test('no cross-topic join on examples, bare numbers, opted-out messages, stale links or interrupted turns',()=>{
  for (const sample of ['例如 PR #8 可以这样处理','按 #8 检查结果','> PR #8','本轮不要记录 PR #8','password=123 PR #8']) {
    const rows=sequence([sample,'另外，开发搜索','修复 PR #8']);
    assert.deepEqual(memberships(organize(rows)),[[1],[2],[3]],sample);
  }
  const rows=sequence(['查看 PR #12','另外，修复字体','处理 PR #12 的意见']);
  assert.deepEqual(memberships(organize([rows[0],{...rows[1],aborted:true},rows[2]])),[[1],[2],[3]]);
  const stale={...notes[2],question:'审查反馈处理',turnId:rows[2].turnId,request:requestSignature(rows[2]),previous:'replaced'};
  assert.deepEqual(memberships(organize(rows,[],[stale])),[[1],[2],[3]]);
});

test('a specific title or explicit round can resume an earlier issue without a PR',()=>{
  const local=sequence(['解决导出报表重复提交','另外，怎么开发搜索','回到之前的导出报表重复提交问题，补测']);
  assert.deepEqual(memberships(organize(local)),[[2],[1,3]]);
  const rows=sequence(['导出报表重复提交','另外，解释指标','继续修复上次的重复提交','再次修订','回到第 2 轮，详细解释']);
  const records=rows.map((t,i)=>({...notes[0],turnId:t.turnId,request:requestSignature(t),
    question:['报表导出重复提交修复','指标含义说明','报表导出重复提交优化','报表导出重复提交修订','指标解释'][i],
    previous:i===3?rows[2].turnId:null}));
  assert.deepEqual(memberships(organize(rows,[],records)),[[1,3,4],[2,5]]);
});

test('delivery without a number can connect immediately, without promoting a quoted example',()=>{
  const rows=sequence(['修复报表重复提交','帮我提个 PR','评审发现空请求被误拦截','修复这个问题','回归测试']);
  ['已按请求 ID 去重。','已完成提交。','评审发现空请求被拦截。','已跳过空请求。','测试通过。'].forEach((answer,i)=>rows[i].answer=answer);
  const entries=organize(rows);
  assert.equal(entries.length,1);
  assert.match(entries[0].action,/请求 ID.*跳过空请求/);
  const example=sequence(['请解释如何提 PR','另外，开发搜索','修复 PR #42']);
  example[0].answer='例如：\n| 项目 | PR #42 |\n> PR #42 已提交';
  assert.deepEqual(memberships(organize(example)),[[1],[2],[3]]);
});

test('a manual title and per-round records survive a follow-up without exposing the source transcript',()=>{
  const prefix=turns.slice(0,3);
  const saved={start:1,end:3,question:'重复导出保护',state:'待跟进',outcome:'PR #42 等待评审。',
    action:'按请求 ID 去重。',signature:'v2-'+revisionOf(prefix)};
  const item=organize(turns,[saved],notes).at(-1);
  assert.equal(item.question,saved.question);
  assert.deepEqual(Object.keys(item.history).map(Number),expected[1]);
  assert.match(item.history[1],/防抖/);
  assert.doesNotMatch(JSON.stringify(item),/帮我提个|换个方案优化/);
  assert.equal(item.state,'已验证');
});

test('incremental fixes do not duplicate a full summary or revive an abandoned method',()=>{
  const rows=turns.slice(0,6);
  const records=structuredClone(notes);
  records[4].action='按请求 ID 去重，跳过空请求。';
  assert.equal(organize(rows,[],records).at(-1).action,records[4].action);
  records[4].action='改用队列串行提交。';
  assert.equal(organize(rows,[],records).at(-1).action,records[4].action);
  records[4].action='';
  records[4].outcome='已撤回该方案。';
  assert.equal(organize(rows,[],records).at(-1).action,'');
});

test('a saved disjoint note is invalidated by a member edit only',()=>{
  const rounds=expected[1];
  const base={start:1,end:9,rounds,question:'报表提交请求治理',action:'按请求 ID 去重。',outcome:'回归测试通过。',state:'已验证',
    signature:'v2-'+revisionOf(rounds.map(n=>turns[n-1]))};
  const changed=structuredClone(turns);
  changed[3].answer='更新独立搜索逻辑。';
  assert.equal(organize(changed,[base]).at(-1).curated,true);
  changed[4].answer='该方案已经回滚。';
  assert.ok(organize(changed,[base]).every(n=>!n.curated));
});
