import { fingerprint, members, turnSignature } from './turn-data.mjs';

export const bindingKey=(note,turns)=>fingerprint([note.start,note.question,
  members(note).map(n=>turnSignature(turns[n-1]))]).slice(0,32);

// Local projection over issue titles. Semantic bindings outrank lexical
// matches. Never mine solution details or test fixtures for topic names.
const words=new Intl.Segmenter('zh-CN',{granularity:'word'});
const key=s=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,'');
const vague=/^(?:对话时间线|时间线插件|时间线|插件|codex插件|codex|用户|界面|功能|问题|方案|系统|项目|后台|摘要|设置|设计|性能|测试|验证|优化|修复|调整|更新|开发|处理|实现|改进|支持|检查|说明|使用|代码|当前会话|会话|技术问题|其他|未分类|pr|api|feature|plugin|update|review|fix|the|test)$/i;
const usable=s=>s.length>=2 && s.length<=20 && !vague.test(key(s)) &&
  /[\p{L}]/u.test(s) && !/[#＃\n<>?？]/.test(s) && !/^(?:第\d+轮|待确认|新问题|继续|如何|为什么)/.test(s);

// Abstract nouns may be absent from the title. Reject sentences, paths,
// generic actions and invented IDs independently of other summary fields.
export function topicHint(_title,value) {
  if (typeof value!=='string') return;
  const name=value.trim();
  if (usable(name) && /^[\p{L}\p{N}][\p{L}\p{N} +&·-]*$/u.test(name) &&
      !/(?:方案$|没有|已经|尚未|建议|需要|应该|^示例|^例如|^比如|^这个|^其他|^新的$|^未分类|^待定|^未知|^sk-)/i.test(name)) return name;
}

// A compound may be written in either order ("导出账单", "账单导出").
// Never merge on a bare action, a common tool, or a generic suffix.
const objectAction=/(?:导出|导入|上传|下载|同步|搜索|检索|备份|恢复|通知|推送|订阅|审核|预览|渲染|支付|退款)/gu;
const alias=s=>s.replace(/检索/g,'搜索').replace(/登陆/g,'登录').replace(/帐户|帐号|账号/g,'账户');
const categoryRules=[
  ['问题归并',/(?:多轮|轮次|问答|追问|摘要).{0,8}(?:合并|归并|聚合|追加)/],
  ['摘要标题提炼',/(?:摘要标题|模型标题|标题.{0,4}(?:抽取|提炼|生成|跑偏|偏离|错配))/],
  ['自动摘要',/(?:自动(?:提炼|整理|生成)?摘要|摘要.{0,4}(?:自动|补齐)|时间线自动补齐)/],
  ['插件安装与入口',/(?:插件.{0,3}(?:安装|入口|接入)|安装.{0,10}入口)/],
  ['会话概览',/(?:会话|对话)(?:的)?概览/]
];
function candidates(title) {
  const result=new Map();
  const add=name=>{if (usable(name)) result.set(key(name),name);};
  const base=title.replace(/^(?:对话时间线|时间线)(?=.{4})/,'')
    .replace(/(?:修复|更新|调整|优化|设计|改进|测试|问题|分析|验证|设置|排查|说明|实现|重试|检查|评估|处理|方案|配置)+$/,'').trim();
  // Also consider noun phrases away from the start of a title. Keep
  // compounds intact, e.g. 登录接口 and 搜索接口 must not match on 接口性能.
  const parts=base.split(/(?:的|和|与|及|、|，|：|中|后(?!台)|降低|无法|支持|提升|配置|调整|改进|优化|修复|解决|处理|设计|设置|实现|增加|改为|失败|原因|延迟|重试|权限|部署|验证|排查|跟进|异常)/u);
  for (const part of parts) {
    if (part.length<4 || /^(?:默认|当前|长对话|用户|本地规则|多个问题|常见问题|使用体验|性能优化|解决方案|技术方案|使用说明)/.test(part)) continue;
    add(part);
    for (const match of part.matchAll(/[\p{Script=Han}A-Za-z0-9]{2,8}?(?:摘要|调度|接口|服务|索引|引擎|订单|报表|通知|账户|账号|权限|日志|查询|队列|系统|缓存|组件|面板|编辑器|概览|搜索|导出|导入)/gu)) add(match[0]);
  }
  for (const part of parts) {
    const name=alias(part).replace(/^(?:如何|提高|支持|批量|自动|批量处理)/,'');
    for (const action of name.matchAll(objectAction)) {
      if (action.index===0) {
        const object=name.slice(action[0].length).split(/(?:速度|超时|乱码|丢失|性能|缓慢|重复|格式|功能|出错|报错)/)[0];
        if (/^[\p{L}]{2,6}$/u.test(object) && !/^(?:服务|接口|结果|任务|文件|数据)$/.test(object)) add(object+action[0]);
      } else if (action.index<=6 && action.index>=2) add(name.slice(0,action.index)+action[0]);
    }
  }
  for (const [name,pattern] of categoryRules) if (pattern.test(title)) add(name);
  // Short navigation/icon nouns need a shared surface or explicit object.
  if (/主对话(?:轮次)?定位|跳转主对话/.test(base)) add('主对话定位');
  if (title.includes('时间线')) {
    if (/图标|\bicon\b/i.test(base)) add('时间线图标');
    if (/定位/.test(base) && !/地理|地图|坐标|位置服务|定位到/.test(base)) add('主对话定位');
    if (/标题模式|只看标题/.test(base)) add('标题模式');
  }
  // Use whole leading words only. In particular, do not group by a suffix
  // such as “性能优化” shared by entirely different deliverables.
  for (const {segment,index,isWordLike} of words.segment(base)) {
    if (index+segment.length>16 || /[，。·/、|：:]/.test(segment)) break;
    if (!isWordLike) continue;
    const name=base.slice(0,index+segment.length).trim();
    if ((key(name).length<4 && !/^[A-Z]{3}$/.test(name)) || /(?:与|和|的|及|用|后|时|中|第|\d+个)$/.test(name)) continue;
    if (/^\p{Script=Han}$/u.test(segment) && !base.endsWith(segment) &&
        !/(?:图标|索引|接口|定位|授权|加载|归并|开关|重试|导出|回滚|登录|搜索|权限|通知)$/.test(name)) continue;
    add(name);
  }
  if (key(base).length>=3) add(base);
  add(title);
  return result;
}

export function topicsFor(entries) {
  const ready=entries.filter(n=>n.state!=='进行中' && n.state!=='已中断' &&
    n.question && n.question!=='待确认的讨论主题' && (n.action || n.outcome || n.remaining || n.attempt));
  if (ready.reduce((sum,n)=>sum+(n.rounds?.length ?? (n.end-n.start+1)),0)<3) return [];
  const counts=new Map(),rows=[],hints=new Map();
  for (const note of ready) {
    const names=candidates(note.question);
    const hint=topicHint(note.question,note.topic);
    if (hint) {
      names.set(key(hint),hint);
      // Propagate an abstract name to another title only when the specific
      // compound uniquely identifies that name in this snapshot.
      for (const id of names.keys()) {
        if (id.length<4) continue;
        if (!hints.has(id)) hints.set(id,hint);
        else if (key(hints.get(id) || '')!==key(hint)) hints.set(id,null);
      }
    }
    for (const id of names.keys()) counts.set(id,(counts.get(id)||0)+1);
    rows.push({note,names,hint});
  }
  const groups=new Map();
  for (const {note,names,hint} of rows) {
    let best=hint || note.question,weight=0;
    for (const [id,name] of hint ? [] : names) {
      const count=counts.get(id);
      if (count<2) continue;
      const score=count+(hints.get(id) ? 1 : 0);
      if (score>weight || (score===weight && id.length>key(best).length)) {
        best=hints.get(id) || name;
        weight=score;
      }
    }
    const id=key(best);
    const group=groups.get(id) || {name:best,starts:[]};
    group.starts.push(note.start);
    // Entries are ordered by last activity, not by their first turn.
    // Reinsert an existing key so returning to a topic promotes it.
    groups.delete(id);
    groups.set(id,group);
  }
  return Array.from(groups.values()).reverse();
}
