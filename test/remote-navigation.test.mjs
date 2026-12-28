import assert from 'node:assert/strict';
import test from 'node:test';
import { references, locateRound, searchOnly } from '../plugins/timeline/navigate.mjs';

const question='如何给每个项目分别配置索引';
const answer='每个项目用独立目录保存索引';
const rows=[{question,answer},{question:'沿用上次讨论的方案',answer:'你问过'+question}];
const link=references('thread',rows,1,1)[0];

test('Linux chooses a search phrase when a question is quoted, desktop still matches the full question',async()=>{
  assert.deepEqual(await locateRound('thread',rows,link,null),{status:'search',phrase:answer});
  assert.deepEqual(await locateRound('thread',rows,link,async (phrase,guide)=>{
    assert.equal(phrase,question);
    assert.equal(guide.round,1);
    assert.ok(guide.question.length>=2);
    return 'revealed';
  }),{status:'revealed'});
  assert.equal(searchOnly,process.platform==='linux');
  if (searchOnly) assert.equal((await locateRound('thread',rows,link)).status,'search');
});

test('a remote click is bound to the current turn and never returns an entire answer',async()=>{
  const turns=[{question:'继续',answer:'已经修正会话索引中的重名记录。'+'其余信息'.repeat(25)}];
  const [ref]=references('demo',turns,1,1);
  assert.deepEqual(await locateRound('demo',turns,ref,null),{status:'search',phrase:'已经修正会话索引中的重名记录'});
  await assert.rejects(locateRound('other',turns,ref,null),/已变化/);
  turns[0].answer='重新生成后的回复';
  await assert.rejects(locateRound('demo',turns,ref,null),/已变化/);
});

test('the Linux search hint stays on the initial bubble, even with longer follow-ups',async()=>{
  const extra='这条补充说明更长，仍应保留最初的目标';
  for (const [addition,expected] of [[extra,question],[extra+question,answer]]) {
    const turns=[{question:question+'\n'+addition,firstPromptLength:question.length,answer}];
    const [ref]=references('demo',turns,1,1);
    assert.deepEqual(await locateRound('demo',turns,ref,null),{status:'search',phrase:expected});
  }
});

test('no automatic copy for repeated, pending, or sensitive turns',async()=>{
  const repeated=[rows[0],rows[0]];
  assert.equal((await locateRound('thread',repeated,link,null)).status,'ambiguous');
  for (const row of [{question,answer,pending:true},{question,answer:'token=example'},
    {question:'password&#x3D;example',answer},{question:'好',answer:'行'}]) {
    const [ref]=references('demo',[row],1,1);
    assert.deepEqual(await locateRound('demo',[row],ref,null),{status:'no-phrase'});
  }
});
