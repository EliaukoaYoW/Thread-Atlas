import test from 'node:test';
import assert from 'node:assert/strict';
import { topicsFor,topicHint } from '../plugins/thread-timeline/overview.mjs';
import { readSemantics } from '../plugins/thread-timeline/semantics.mjs';

const note=(question,i)=>({question,start:i+1,end:i+1,action:'采用联合索引。',outcome:'实测 420 毫秒。',state:'已处理'});
test('only three substantive completed rounds qualify, counting actual non-contiguous members',()=>{
  const two={...note('搜索接口性能优化',0),end:20,rounds:[1,20]};
  assert.deepEqual(topicsFor([two]),[]);
  const follow=note('增加检索结果预览',20);
  for(const state of ['进行中','已中断']) assert.deepEqual(topicsFor([two,{...follow,state}]),[]);
  assert.deepEqual(topicsFor([two,{...follow,question:'待确认的讨论主题'}]),[]);
  assert.equal(topicsFor([{...two,rounds:[1,7,20]}]).length,1);
});
test('the topic index can skip intervening issues and returns to an old topic without merging records',()=>{
  const rows=['后台摘要调度频率设置','时间线图标设计','主对话定位权限','后台摘要失败重试','主对话定位延迟'].map(note);
  const old=structuredClone(rows);
  assert.deepEqual(topicsFor(rows),[
    {name:'主对话定位',starts:[3,5]},
    {name:'后台摘要',starts:[1,4]},
    {name:'时间线图标设计',starts:[2]}
  ]);
  assert.deepEqual(rows,old);
  assert.deepEqual(topicsFor(rows.slice(0,4))[0].starts,[1,4]);
  assert.equal(topicsFor(rows.slice(0,3)).length,3);
});
test('generic title suffixes and identical methods or benchmarks do not imply a shared topic',()=>{
  const rows=['登录接口性能优化','搜索接口性能优化','图片导出性能优化'].map(note);
  assert.equal(topicsFor(rows).length,3);
  assert.doesNotMatch(JSON.stringify(topicsFor(rows)),/索引|420/);
});
test('a hint requires a concrete title phrase, can link different wording, and can be dropped independently',()=>{
  assert.equal(topicHint('数据库索引调优','示例 PR #42'),undefined);
  assert.equal(topicHint('插件开发','插件'),undefined);
  const rows=['异步队列调优','搜索接口限流','重试任务的异步队列'].map(note);
  rows[0].topic=rows[2].topic='异步队列';
  assert.deepEqual(topicsFor(rows)[0],{name:'异步队列',starts:[1,3]});
  assert.equal(readSemantics({...rows[0],topic:'没有出现过的方案'}).topic,undefined);
  assert.equal(readSemantics(rows[0]).topic,'异步队列');
});
test('topic order follows the most recent member of each issue, never its start number',()=>{
  const a={...note('搜索接口性能优化',0),rounds:[1,5],end:5};
  const rows=[note('图片导出优化',1),note('搜索接口稳定性',2),note('文件格式检测',3),a];
  assert.deepEqual(topicsFor(rows)[0],{name:'搜索接口',starts:[3,1]});
});
