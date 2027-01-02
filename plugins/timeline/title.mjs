import { comparisonText } from './text-primitives.mjs';
import { informationKind } from './semantics.mjs';
import { adoption } from './continuity.mjs';
import { intent } from './focus.mjs';
import { imageOnly, readable } from './turn-data.mjs';

// Local topic labels are composed from a subject and an intent. Keep the literal
// request in the transcript only. The same quality gate applies to saved titles.
const compact = s => comparisonText(s.normalize('NFKC'));
const conversational = /^(?:你好|麻烦|请|帮忙|帮我|我[们想要的]|能否|能不能|能不|可不可以|可以|怎么|如何|为啥|为什么|有没有|这个|那个|接下来|继续|再帮|你|咱们)|[吗呢吧呀啊嘛呗啦哦]$|^(?:can you|could you|how do|please|why is)\b/i;
export const titleGuide = '以用户要解决的问题或要弄清的规则为题，书面短语，建议 8–20 字，最多 32 字。先去掉举例、假设和测试数据，再概括仍成立的目标与限制。回答只用于补全指代，局部做法、验证样本和编号不能替代目标。追问时回看最初目标，纠正偏题的旧标题。问“轮次怎么算追加或新开，比如提 PR 后又修复”写“轮次归并判定规则”，不写“PR 修订”。问“首页为何慢”，即使用了缓存，仍以首页加载性能为题。不要照抄提问，不用问句、祈使句、语气词、句末标点或未经证实的结论。';

const decisionCue = /需不需要|要不要|该不该|应不应该|用不用|值不值得|适不适合|有没有必要/;

const entityTitle=(title,turns)=>/&(?:amp;)?#(?:x[\da-f]+|\d+);/i.test(title) ||
  turns.some(t=>t.question.includes('&') && [...t.question.matchAll(/&(?:amp;)?#(x[\da-f]{1,6}|\d{1,7});/gi)]
    .some(m=>{
      const fragment=compact(title.replace(/(?:说明|方案|处理|分析|优化)$/,''));
      const code=readable(m[0]).codePointAt(0);
      return fragment===m[1].toLowerCase() || fragment==='x'+code.toString(16) || fragment===String(code);
    }));
export function titleIssue(title, turns) {
  if (typeof title !== 'string' || !title.trim() || title !== title.trim() || [...title].length > 32 ||
      /[\r\n?!？！…。，,；;：:]/.test(title) || /[.、]$/.test(title) || conversational.test(title) || decisionCue.test(title))
    return '请用不超过 32 字的书面短语，去掉口语、疑问句和句末标点。';
  if (entityTitle(title,turns)) return '请概括实际问题，忽略字符编码。';
  const normalized = compact(title);
  if (normalized.length < 3 || /^(?:问题|任务|会话|请求|内容|方案|情况|事项)(?:分析|处理|整理|讨论|说明|确认)$/.test(normalized))
    return '请点明具体对象和事项。';
  if (turns.some(t => compact(readable(t.question)).includes(normalized)))
    return '标题与原提问重复，请结合回答重新概括。';
  return '';
}

function clean(s) {
  return s.replace(/```[\s\S]*?(?:```|$)/g,' ').replace(/!?\[([^\]]+)\]\([^)]+\)/g,'$1')
    .replace(/https?:\/\/\S+|(?:^|\s)\/(?:[^/\s]+\/)+[^\s，。？！]+/g,' ')
    .replace(/[*#~`<>]/g,'').replace(/[ \t]+/g,' ').trim();
}
const strip = /^(?:你好|麻烦(?:你)?|劳烦|拜托|请问|请你?|可不可以|能不能|可以|能否|能|帮忙|帮我|给我|我这边|我想(?:要)?|我希望|我需要|我|你|想要|先|接下来|另外|顺便|再|进一步|今天|最近|看看|看下|看一看|看一下|一下|我这台电脑的|这台电脑的|这个|那个|这台|我的|为什么|为啥|怎么(?:样)?|如何|到底|有没有|是否|把|让|将|对(?=这)|能看出|有个|好像|就是|新问题|还有|然后|需要|[\s，,])+|(?:到底|怎么回事|怎么办|怎么做|咋办|可不可以|行不行|一下|一下子|什么原因|是怎么回事|有没有|可以吗|[吗呢吧呀啊嘛呗啦哦了么的\s])+$/g;
const filler = /^(?:再试试|好|行|继续|还是不行|还是一样|这|那|它|看|还有|就用|按这个方案做|没用|不对|没问题|这样|图片|仅附件|问题|谢谢|好的|请|做|试试|新问题|这个方案|麻烦|[0-9]+)$/;
const intents = [
  [/(?:修复|修正|修好|解决|修一下|fix\b)/i, '修复'],
  [/排查|检查|检测|查查|查一下|核查|诊断|确认|验证|复测|测试|check\b/i,'检查'],
  [/对比|比较|区别|差别|选哪个|哪个好|compare\b/i,'对比'],
  [/翻译|译成|translate\b/i,'翻译'],
  [/复用|沿用/,'复用方案'],
  [/保留|恢复/,''],
  [/润色|改写|书面化|提炼|凝练|转述|精简|缩写|重写|polish\b/i,'改写'],
  [/导出|导入|转换|迁移|部署|安装|重构|合并|拆分|调整|删除|优化|整理|配置|设计|分析|总结|校对|生成|实现|开发|添加|创建|搭建|适配|更新|设置|修改|查找|评估|绘制|改进|编写|查阅|解释|说明/,''],
  [/改一下|改成|更改|换成|换一下|调整一下|改(?=第|下|$)|换个/,'调整'],
  [/做一?个|做一?份|写一?个|写一?份|加一?个|新增|增加|做出|build\b|create\b/i,'制作']
];
const symptom = /报错|错误|异常|故障|失败|乱码|卡顿|崩溃|闪退|失效|超时|冲突|乱序|错位|丢失|无响应|空白|黑屏|打不开|无法|不显示|没反应|不生效|太慢|很慢|慢得|这么慢|一直慢|缓慢|加载慢|响应慢|error\b|failure\b/i;
const segmentation = new Intl.Segmenter('zh',{ granularity:'word' });
const ignore = /^(?:大家|这里|那边|我|我们|我家|你|你们|我的|这|那|这个|一个|一份|一种|一些|一下|一点|能|能不能|有|没有|能否|可以|需要|会|现在|还是|怎么|为何|为什么|有些|就是|什么|时候|总|总是|一直|突然|最近|应该|如果|已经|然后|一下子|还有|出现|为什么|提示|目前|看起来|之前|的话|好像|似乎|感觉|比较|特别|这个|吗|呢|吧|啊|是|在|把|让|都|的|了|得|地|也|又|正|请|帮|一下|how|do|i|my|the|please|can|you|to|a|is|why|could|would|it|this)$/i;

function subject(text) {
  const terms = [];
  const normalized = text.replace(strip,'').replace(/^(?:一下|一下子|下|一个|一份|一张|一套|一种|个|昨天的|下一个问题)/,'')
    .replace(/^(?:肯定|一定|最好|当然|也要|希望|能不能|必须|可能|现在|还是|还得|就要|继续|再|需要|不妨|考虑|请你)+/,'')
    .replace(/(?:点了|点|按了|点击后)?没反应/g,'无响应').replace(/打不开/g,'打开失败')
    .replace(/(?:都)?做了哪些改动|有什么变化|改了什么/g,'变更').replace(/怎么跑起来/g,'启动')
    .replace(/(?:要|得)?以网页展示/g,'网页展示')
    .replace(/(?:这一?段话|这段文字)(?:说得|写得)?更?书面(?:化)?/g,'文字风格')
    .replace(/(?:时|的时候)?(?:总是|老是|一直|反复)?(?:提示|出现|发生|显示)(?=.{0,10}(?:错误|异常|失败|乱码|报错))/g,'')
    .replace(/(?:功能|跑起来|运行起来)?(?:特别慢|这么慢|太慢|很慢)/g,'性能问题')
    .replace(/功能性能问题/g,'运行缓慢')
    .replace(/导出\s*(PDF|CSV|Excel|PPTX?|Word|PNG|JPG)\b/i,'$1 导出')
    .replace(/(?:放在一起|放一起|放到一起|能不能|有没有|看看|怎么样|怎么|怎么回事|怎么样了|为啥|一下子|一下|这台电脑的|这里面)/g,'');
  for (const {segment,isWordLike} of segmentation.segment(normalized)) {
    if (!isWordLike || (ignore.test(segment) && !/^[A-Z]$/.test(segment))) continue;
    if (terms.at(-1) !== segment) terms.push(segment);
  }
  const selected = [];
  let length = 0;
  for (const word of terms) {
    if (length + word.length > 22) continue;
    if (/[a-z]$/i.test(selected.at(-1)||'') && /^[a-z]/i.test(word)) selected.push(' ');
    selected.push(word);
    length += word.length;
  }
  return selected.join('').replace(/(?<=\p{Script=Han})(?=[A-Za-z])|(?<=[A-Za-z])(?=\p{Script=Han})/gu, ' ')
    .replace(/([A-Za-z]|模块|版本|方案)(\d+)$/,'$1 $2').trim();
}

// Reconnect a writing instruction with its object across clause boundaries.
// An interface request in the same group is a second topic, not a qualifier.
function editorialLabel(questions) {
  if (!/书面|照抄|凝练|转述|精炼|提炼|措辞|精简|润色|改写/.test(questions)) return '';
  const subject = questions.match(/问题标题|摘要标题|章节标题|标题|摘要|文案|说明文字|段落|正文|措辞|引言|结论|报告|论文|邮件|提问|问题/)?.[0];
  if (!subject) return '';
  const object = ['问题','提问'].includes(subject) ? '问题表述' : subject;
  const change = /精简|提炼|精炼|凝练/.test(questions) ? '精炼' : /书面|转述|照抄|改写/.test(questions) ? '改写' : '语言润色';
  const surface = questions.match(/侧栏|侧边栏|面板|工具栏|弹窗|插件|界面|网页|页面/)?.[0];
  const layout = surface && /设计|原生|展示|呈现|布局|样式/.test(questions);
  return object + change + (layout ? '与' + (surface === '插件' ? '插件界面' : surface) + '设计' : '');
}

// Use multi-turn evidence for otherwise ambiguous phrases like “和上次比呢”.
function contextLabel(questions, evidence, examples) {
  // An ordered set of goals is one quoted object, not independent clauses.
  const ranked=questions.match(/(?:[\p{L}\p{N} ]{2,16}\s*[＞>]\s*){2,}[\p{L}\p{N} ]{2,16}/u);
  if (ranked && /优先级|优先顺序|排序|优先考虑/.test(questions)) {
    const target=/摘要|语义质量|归并质量|提炼/.test(questions) ? '摘要质量' :
      /性能|响应速度/.test(ranked[0]) && /成本|开销/.test(ranked[0]) ? '性能与成本' : '多目标';
    return target+'优先级'+(/实现|落地|执行|落实/.test(questions)?'的落实方式':'与取舍');
  }
  const approval=questions.match(/^(?:我)?(?:非常|很)?(?:赞同|同意|认可)(?:你说的|上面的)([\p{Script=Han}A-Za-z ]{2,12})[，,]\s*(?:开始|就|直接)(?:进行)?(优化|改进|修改|实施|实现)/u);
  if (approval) {
    const object=approval[1].replace(/^(?:解决|改善|优化|调整)(?=.{2})/,'');
    if (!/^(?:方案|设计|建议|这个|方法|做法|思路)$/.test(object)) return object+approval[2];
  }
  if (/轮次|对话轮|会话轮/.test(questions) && /归纳|归并|合并|追加|拆分/.test(questions) &&
      /定义|规则|判定|判断|如何|怎么|新一?轮/.test(questions)) {
    const update=/更新.{0,10}摘要|摘要.{0,6}更新/.test(questions) || /更新.{0,6}轮.{0,3}摘要/.test(examples);
    return '轮次归并判定'+(update ? '与摘要更新' : '')+'规则';
  }
  if (/占用|体积|多大|大小|磁盘空间|存储空间/.test(questions) &&
      /聊天记录|对话记录|原始对话|原文|历史消息|会话记录|原始问答/.test(questions)) {
    const object = questions.match(/插件|应用|软件|客户端|扩展|工具/)?.[0] || '';
    const resource = /内存/.test(questions) && !/磁盘/.test(questions) ? '内存' : '磁盘';
    return object + resource + '占用与聊天记录保存方式';
  }
  const quality=questions.match(/(标题|主题|摘要|分类|标签).{0,8}(?:不够准确|不准|不相符|跑偏|偏离|偏题|错配)/);
  if (quality && /提取|抽取|提炼|归纳|生成|识别/.test(questions))
    return quality[1]+'提炼准确性改进';
  if (/标题.{0,6}(?:抽取|生成|提炼).{0,5}(?:失败|异常)/.test(questions) && /归并|合并|追加/.test(questions))
    return '标题提炼与追问归并异常';
  const jump = questions.match(/(?:^|[，。！？])([^，。？！]{2,15})后.{0,10}(?:跳回|滚回|返回|回到)(?:页面|列表)?(?:最)?顶部/);
  if (jump && /搜索|筛选|刷新|滚动|列表|时间线/.test(questions))
    return subject(jump[1]) + '后的阅读位置丢失';
  const why = questions.match(/^为什么(?:需要|要)(记录|保留|设置|保存|使用|启用|检查|验证)([^，。？！]{2,14})[？?]?$/);
  if (why) return subject(why[2]) + why[1] + '的作用';
  const editorial = editorialLabel(questions);
  if (editorial) return editorial;
  const disk = /\bSSD\b/i.test(evidence) ? 'SSD ' : /硬盘|磁盘/.test(evidence) ? '磁盘' : '';
  if (/健康|寿命|介质错误/.test(questions) && disk) return disk + '健康状况检查';
  if (/日志/.test(questions) && /反复|持续|重复|频繁/.test(questions) && /写|刷新|生成/.test(evidence)) {
    const app = questions.match(/[A-Za-z][\w.+-]{2,}/)?.[0];
    return (app ? app + ' ' : '') + '日志重复写入排查';
  }
  if (/写入|多写|写了多少/.test(questions) && /写入/.test(evidence) && /累计|增量|新增|对比|昨天|上次/.test(evidence))
    return disk + '写入量' + (/哪个软件|来源|哪个应用|归因/.test(questions) ? '变化与来源分析' : '变化分析');
  if (/对话|会话/.test(questions) && /时间线/.test(questions) && /摘要|总结/.test(questions) && /开发|设计|实现/.test(questions))
    return (/\bcodex\b/i.test(questions) ? 'Codex ' : '') + '对话摘要时间线设计';
  return '';
}

function candidate(clause) {
  const raw = clause.replace(/^(?:目前)?(?:对于|我想问的是|我关心的是|(?:真正|实际)的?(?:问题|需求)是|核心问题是|重点是)/,'')
    .replace(/(?:是)?怎么个说法[呢啊]?$|(?:是)?怎么回事$/,'').replace(strip,'');
  if (raw.length < 2 || filler.test(raw)) return null;
  const document=raw.match(/^(?:编写|撰写|写|整理|生成)(?:一份|一个|一下)?(.{2,16}(?:文档|说明|手册|指南|报告|教程|清单|周报))$/);
  if (document) return {label:document[1].length<5 ? document[1]+'编写' : document[1],score:9};
  const design=raw.match(/^(?:制定|设计)(.{2,18}(?:策略|规则|流程|标准|机制))$/);
  if (design) return {label:subject(design[1])+'设计',score:9};
  const rule=raw.match(/^(?:解释|说明)?(.{2,14}?)(?:是)?(?:如何|怎么|怎样)(?:来)?(划分|分配|归类|分类|判断|判定|分组|合并|拆分|归档|计算)$/);
  if (rule) return {label:subject(rule[1])+rule[2]+'规则',score:9};
  const decision=raw.match(/^(?:判断|判定)(?:是否|要不要|何时|什么时候)(?:需要|要)?(拆分|合并|归并|追加|保留|更新|重试)(.{2,12})$/);
  if (decision) return {label:subject(decision[2])+decision[1]+'判定规则',score:9};
  const issue = symptom.test(raw);
  const intent = /参考|案例|范例/.test(raw) ? [/优秀参考|参考|案例|范例/,'案例调研']
    : intents.find(([pattern]) => pattern.test(raw));
  const verb = intent && raw.match(intent[0])[0];
  let purpose = issue ? '排查' : intent ? intent[1] || verb : /原因|为什么|为啥/.test(clause) ? '原因分析'
    : /书面/.test(raw) ? '规范化' : /改动|改了什么|有哪些变化/.test(raw) ? '回顾'
    : /怎么|如何|怎样/.test(clause) ? '方法' : /是什么|什么意思/.test(clause) ? '释义' : '说明';
  const assess = decisionCue.test(raw);
  let object = raw.replace(decisionCue,'');
  if (verb && (!issue || ['修复','检查'].includes(intent[1])))
    object = object.replace(object.endsWith(verb+'下') ? verb+'下' : verb,'');
  if (assess && !issue) purpose = intent && purpose!=='评估' ? purpose+'评估' : '评估';
  if (purpose === '复用方案') object = object.replace(/自身|(?:的)?方案$/g,'');
  if (purpose === '安装') object = object.replace(/^(?:到|在)(?:日常(?:使用的?)?|本机(?:的)?|当前(?:的)?)/,'');
  if (purpose === '案例调研') object = object.replace(/^(?:查看|找找|查找|推荐|看|找)?(?:几个|一些|几种)?/,'');
  if (purpose === '翻译') object = object.replace(/(?:成|为|到)([中英日韩德俄法西葡])(?:文|语)$/,'$1文');
  if (purpose === '制作' && /插件|接口|软件|程序|网站|应用|功能/.test(object)) purpose = '开发';
  if (purpose === '对比') object = object.replace(/和|与|跟|或|vs\.?/i,'与');
  if (purpose === '方法' && /访问|使用|打开|连接/.test(object)) purpose = '方案';
  object = subject(object.replace(/(?:如何|怎么|怎样)$/,''));
  if (['保留','恢复'].includes(purpose) && /^(搜索|分享|下载|预览|导出|打印|收藏|同步)$/.test(object)) object += '功能';
  if (!object || filler.test(object) || /^(?:设计|创建|做|开发)?(?:插件|东西|事情|网页|功能|处理|操作|问题|内容|情况|方案|参考)$/.test(object)) return null;
  if (object.endsWith(purpose)) purpose = '方案';
  if (purpose === '方法' && /机制|原理|架构|方式/.test(object)) purpose = '解析';
  if (purpose === '说明' && /展示|显示|布局|交互/.test(object)) purpose = '方案';
  const score = (issue ? 6 : 0) + (intent ? 5 : 0) + (/[a-z]/i.test(object) ? 2 : 0)
    + Math.min(object.length,10)/5 - Math.max(0,clause.length - 28)/4;
  return { label: object + (/[a-z0-9]$/i.test(object) ? ' ' : '') + purpose, score };
}

// With no caption, use a specific observation from the answer, never the
// placeholder or a guessed user intention. No image data is available here.
function imageHeadline(turn) {
  if (turn.pending) return '图片分析中';
  const reply=clean(intent(turn.answer || '').goal).slice(0,400);
  const first=reply.split(/[。！!\n]/,1)[0].trim();
  const caption=first.replace(/^(?:问题|现象|主题|图中内容)\s*[：:]\s*/,'')
    .replace(/^(?:这张)?(?:截图|图片|图(?=中|上|里))(?:中|上|里)?(?:显示|可以看到|能看到)?(?:的是|是|有|的)?[，,:：\s]*/,'')
    .replace(/^(?:这是一张|这是|一个)/,'').split(/[，,；;]/,1)[0].trim();
  if (caption.length<4 || caption.length>28 || /[?？]/.test(first) ||
      /^(?:我|请|建议|可以|已收到|收到|目前|暂时|无法|没有|没看到)|看不清|无法(?:识别|判断|确认|查看)|不确定|可能是|看起来像/.test(caption) ||
      /[/\\]|data:image|codex-clipboard/i.test(caption)) return '图片内容待确认';
  const label=symptom.test(caption) ? candidate(caption)?.label : caption;
  return titleIssue(label,[turn]) ? '图片内容待确认' : label;
}

// In "check A, B and C ... is that correct? Last time we changed ..."
// the retrospective is context, not another candidate for the main object.
export function inspectionTitle(input) {
  const request=readable(input).split(/[?？。！\n]/,1)[0].trim();
  const match=request.match(/^(?:请|帮我|麻烦)?(?:扫描|检查|核对|审查|排查|评估)(?:一下|下)?(?:目前|当前|现有)?的?(?:这些|这个)?(.{2,70}?)[，,]?(?:是否|是不是|有没有)(?:正确|合理|准确|有误|问题|出错)$/);
  if (!match) return;
  const objects=match[1].split(/(?:[，,、]\s*)?(?:以及|还有|和|与)|[，,、]/).map(s=>s.trim()).filter(Boolean);
  if (objects.length<2 || objects.some(x=>x.length>16 || /[?？。!！\/\\]/.test(x))) return;
  const head=objects[0];
  // Drop repeated qualifiers, e.g. 订单校验、计费、订单退款.
  const names=objects.map((s,i)=>{
    const noun=s.split('的').at(-1);
    const prefix=i && noun.match(/^(.{2,6})(.{2,})$/);
    if (prefix && head.startsWith(prefix[1])) return prefix[2];
    return noun;
  });
  const title=names.slice(0,-1).join('、')+'与'+names.at(-1)+'效果排查';
  if (title.length<=32) return title;
}

export function headline(group) {
  if (group.length===1 && imageOnly(group[0])) return imageHeadline(group[0]);
  if (group.length===1 && informationKind(group[0].question)) {
    const request=readable(group[0].question).trim();
    const batch=request.match(/(\d+)\s*(?:个|条|份)?(?:已?合并的?)?\s*(?:PRs?\b|合并请求)/i);
    const effect=request.match(/(PR\s*#?\s*)?(\d+)\s*的?效果/i);
    const label=batch ? batch[1]+' 个 PR 的变更要点' :
      effect ? (effect[1] ? 'PR #':'')+effect[2]+' 的效果分析' : '';
    if (label && !titleIssue(label,group)) return label;
  }
  const inspection=group.length===1 && inspectionTitle(group[0].question);
  if (inspection && !titleIssue(inspection,group)) return inspection;
  const requests = group.map((t,i)=>intent(imageOnly(t) || (i && adoption(t.question)) ? '' : t.question));
  const questions = requests.map(t => clean(t.goal).slice(0,1800));
  const answers = group.map(t => clean(intent(t.answer || '').goal).slice(0,400));
  const request = questions.join('。');
  // For broad follow-ups, favor short descriptive section titles over filler
  // like “关于…是怎么样的”. Never use example or question headings.
  if (questions.length === 1 && request.length <= 24 && /关于|怎么样|什么情况|怎样的/.test(request)) {
    const sections = [...intent(group[0].answer || '').goal.matchAll(/^#{1,4}\s+([^\n]+)/gm)]
      .map(m => clean(m[1]).replace(/^(?:\d+|[一二三四五六七八九十]+)[、.．]\s*/, ''))
      .filter(s => s.length <= 12 && !/示例|举例|例如|如何|怎么|总结|小结/.test(s) && !titleIssue(s,group));
    const topic = sections.slice(0,2).join('与');
    if (topic && !titleIssue(topic,group)) return topic;
  }
  const label = contextLabel(request,request + '。' + answers.join('。'),requests.map(t=>t.examples).join('。'));
  if (label && !titleIssue(label,group)) return label;
  const clauses = s => s.split(/[;；。？！!?\n，,：:]/).map(s => s.trim()).filter(Boolean);
  for (const texts of [questions,answers]) {
    if (texts===answers && !request.replace(/[。\s]/g,'') && requests.some(t=>t.examples)) break;
    const choices = texts.flatMap((text,i) => clauses(text).map(candidate).filter(Boolean)
      .map(c => ({ ...c, score:c.score - (i === 0 ? 0 : 2) + (/机制|工作原理|技术架构|实现方式|复用方案/.test(c.label) ? 5 : 0) })));
    choices.sort((a,b) => b.score-a.score);
    for (const {label} of choices) {
      if (!titleIssue(label,group)) return label;
      const alternative = label + '方案';
      if (!label.endsWith('方案') && !titleIssue(alternative,group)) return alternative;
    }
  }
  return request.includes('附件') ? '附件内容核对' : '待确认的讨论主题';
}

// Prefer a paraphrase to a lexical match. Intervene only when the proposed
// title actually names an illustration or a method specific to the reply.
const generic=/^(?:问题|方案|处理|用户|使用|功能|方法|规则|定义|设计|优化|开发|实现|说明|调整|更新|修复|验证|测试|示例|分析|管理|操作|原因|排查|结果|流程|判断|机制|异常|失败|解决|系统|内容|对话|示范|方式|条件|支持|策略|数据|设置|检查|the|and|for|case|example)$/i;
const technique=/(?:采用|改用|使用|通过|引入|利用|基于|借助|换成|改为|(?:^|已|再)用|\b(?:using|via|with)\s+)[^，。！？,;；\n]{2,48}/gi;
function keywords(title) {
  const words=[];
  let singles='';
  // The segmenter sometimes splits a technical noun into individual Han characters.
  for (const {segment,isWordLike} of segmentation.segment(title)) {
    singles=/^\p{Script=Han}$/u.test(segment) ? singles+segment : '';
    if (singles.length>=2) words.push(singles.slice(-2));
    if (isWordLike && segment.length>=2) words.push(segment);
  }
  return words.filter(w=>!generic.test(w) && !ignore.test(w));
}

export function focusNote(note,group) {
  if (!note?.question) return note;
  if (entityTitle(note.question,group)) return {...note,question:headline(group)};
  if (group.every(imageOnly)) return note;
  const requests=group.map(t=>intent(imageOnly(t) ? '' : t.question));
  const goal=requests.map(t=>t.goal).join('\n').toLowerCase();
  // A shorthand approval has no independent title. Evaluate it with the
  // original goal after the lifecycle has resolved the actual members.
  if (group.length===1 && note.previous && /^(?:就)?按(?:照)?(?:你|上次|之前|刚才)/.test(goal)) return note;
  const anchor=compact(goal.replace(/按(?:照)?(?:你|上次|之前|刚才)(?:说的|建议的)?|方案|继续|再来|优化|再测|一次|一下|帮我|这个|问题|修复|处理|请|吧/g,''));
  if (anchor.length<4) return note;
  const replies=group.map(t=>intent(t.answer||''));
  const userExamples=requests.map(t=>t.examples).join('\n').toLowerCase();
  const examples=userExamples+'\n'+replies.map(t=>t.examples).join('\n').toLowerCase();
  const methods=[...replies.map(t=>t.goal),note.action||''].flatMap(text=>text.match(technique)||[]).join('\n').toLowerCase();
  const title=note.question.toLowerCase();
  const ungroundedId=title.match(/\bpr\s*[#＃]\s*\d+/)?.[0];
  if (!examples.trim() && !methods && !ungroundedId) return note;
  const terms=keywords(title);
  const outside=terms.filter(w=>!goal.includes(w));
  const grounded=terms.length-outside.length;
  // One shared short word (e.g. 尺寸) is weak evidence, especially across
  // turns. Keep the model's wording unless the example has a distinct match.
  // An explicit user example can account for the entire subject even when
  // it is short ("退款" in "退款失败分析"). An answer alone cannot do that.
  const matches=[...new Set(outside.filter(w=>examples.includes(w)))];
  const illustrated=matches.some(w=>/[a-z]/i.test(w)) ||
    (grounded<2 && (matches.length>=2 || matches.some(w=>w.length>=3))) ||
    (!grounded && terms.length===1 && userExamples.includes(terms[0]));
  const implementation=outside.filter(w=>methods.includes(w));
  const method=!note.start && (implementation.some(w=>/[a-z]/i.test(w) || w.length>=3) ||
    (!grounded && new Set(implementation).size>=2));
  if (!illustrated && !method && !(ungroundedId && !goal.includes(ungroundedId))) return note;
  const question=headline(group);
  return question==='待确认的讨论主题' || question===note.question ? note : {...note,question};
}
