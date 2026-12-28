import { readable } from './turn-data.mjs';

// A turn can contain both a request and an illustration. Keep the two
// separate for topic selection and linking; never edit the underlying turn.
const cues=[
  /(?:因为)?(?:比如说?|比方说|例如|举(?:个|一个)?例(?:子)?|打个比方|假设(?!检验)|假如)/,
  /(?:示例|样例|例子|测试用例|测试数据|模拟数据|模拟场景|模拟测试|仿真数据|演示数据|用例|例)\s*(?:中|里|为|是|[：:])/,
  /(?:模拟|演示|仿真)(?:过程|场景|样本|环境)?(?:中|里|时使用的)|模拟(?:了|一个|的)|(?:虚构|虚拟|假想|占位)(?=的|编号|数据|样本|场景|\s)/,
  /(?:模拟|示例|样例|测试用例|测试数据)(?=\s+[a-z])|\be\.g\.|\b(?:for (?:example|instance)|such as|example|hypothetical|fictional|sample|demo|mock(?:ed)?|fixture|simulat(?:ion|ed)|test (?:case|data))\b(?![./_-])/
];
const example=new RegExp(cues.map(r=>r.source).join('|'),'i');
const resume=/[，,]\s*(?=(?:但(?:是)?|而)?(?:实际|真正|核心|重点|本质|我的(?:问题|需求)|我(?:想|要|关心)|请|我们需要|the (?:actual|real)|my question|please\b))/i;
const asExample=/(?:以|拿|就用)[^，,。！？；\n]{1,60}?(?:为例|举例|打比方|来说明)/g;
const justExample=/(?:只|仅|不过)?(?:是|作为|用作)(?:一?个)?(?:具体的?)?(?:例子|示例|举例|样例|假设|模拟的?|虚构|测试数据|占位)|\b(?:is|was) (?:just |only )?an? example\b/i;

function exampleStart(sentence) {
  const start=sentence.search(example);
  const qualifier=sentence.search(justExample);
  if (qualifier<0 || (start>=0 && start<qualifier)) return start;
  // In “A，B 只是个例子” the qualifier applies to B, not the whole line.
  return Math.max(sentence.lastIndexOf('，',qualifier),sentence.lastIndexOf(',',qualifier))+1;
}

export function intent(text) {
  const examples=[];
  const omit=s=>{ examples.push(s); return ' '; };
  // Ignore Markdown blocks for intent and linking. Formatting alone is
  // not evidence that their contents illustrate a different topic.
  const visible=readable(text).replace(/\x60{3}[\s\S]*?(?:\x60{3}|$)|^[ \t]*[>|].*$/gm,' ')
    .replace(/[（(][^()（）\n]*[)）]/g,s=>exampleStart(s)>=0 || /^[（(]\s*如(?!何|果)/.test(s) ? omit(s) : s)
    .replace(asExample,omit)
    .replace(/((?:如|例|例子|用例|example)[：:])\s*\n/gi,'$1 ');
  const goal=visible.split(/(?<=[。？！?!；;\n])|(?<!e\.g\.)(?<=\.)\s+(?=[A-Z])/u).map(sentence=>{
    const from=exampleStart(sentence);
    if (from<0) return sentence;
    const tail=sentence.slice(from);
    let end=tail.search(resume);
    if (end<0 && !sentence.slice(0,from).trim())
      end=tail.search(/[，,]\s*(?:[^，,。！？]{0,10}(?:如何|怎么|怎样)|what\b|how\b)/i);
    examples.push(end<0 ? tail : tail.slice(0,end));
    if (end>=0) return sentence.slice(0,from)+tail.slice(end);
    return sentence.slice(0,from)+(sentence.endsWith('\n') ? '\n' : '。');
  }).join('').replace(/^[，,。；;：:\s]+|[，,：: \t]+(?=[。；]|$)/g,'').trim();
  return {goal,examples:examples.join('\n')};
}
