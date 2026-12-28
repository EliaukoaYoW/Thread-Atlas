// Synthetic evidence and expected notes shared by the offline design and tests.
import { turnSignature } from '../plugins/thread-timeline/turn-data.mjs';

const rows=[
  ['搜索接口太慢了，先加个缓存看看。','根因是原查询缺少合适的数据库索引。已将搜索结果缓存 5 分钟。压测 P95 从 1.2 秒降到 300 毫秒。'],
  ['发现刚发布的内容搜不到，还是撤掉吧，换个办法。','已撤掉结果缓存，改用数据库联合索引，以便兼顾查询速度和实时性。新内容可立即搜到，P95 为 420 毫秒。'],
  ['再测一下搜索速度和新内容是否可见。','回归测试通过。新内容可立即搜到，P95 从 1.2 秒降至 420 毫秒。']
];
export const searchTurns=rows.map(([question,answer],i)=>({
  question,answer,aborted:false,pending:false,time:new Date(Date.UTC(2026,11,26,2,10+i*7)).toISOString()
}));
export const searchNotes=[
  {action:'将搜索结果缓存 5 分钟。',outcome:'缓存方案的 P95 为 300 毫秒。',
    cause:'原查询缺少合适的数据库索引。',evidence:'300 毫秒',state:'已处理'},
  {action:'采用联合索引。',rationale:'兼顾查询速度和实时性',
    evolution:'缓存会延迟新内容的检索，已撤销。',changeEvidence:'发现刚发布的内容搜不到',
    outcome:'新内容可立即搜到，P95 为 420 毫秒。',evidence:'P95 为 420 毫秒',state:'已处理'},
  {action:'',outcome:'P95 从 1.2 秒降至 420 毫秒。',
    evidence:'回归测试通过。',state:'已验证'}
].map((n,i)=>({kind:'开发',question:'搜索接口性能优化',round:i+1,continues:i>0,...n}));

export const searchRecords=searchNotes.map(({evidence,changeEvidence,continues,...note},i)=>({
  ...note,signature:turnSignature(searchTurns[i]),previous:continues ? turnSignature(searchTurns[i-1]) : null
}));
