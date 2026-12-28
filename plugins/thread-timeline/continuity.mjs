// A short approval supplies the action, the preceding proposal supplies the
// object. Only accept complete utterances. "方案不错，另外做一个…" is a new goal.
const approval=/^(?:我(?:觉得|认为)?|那|好[的啊]?|可以)?(?:你(?:说的|提的)?)?(?:这个|那个|这套|这版|上述|刚才的|上面的)?(?:交互设计|设计|方案|建议|思路|做法|交互|安排)?(?:挺好|很好|不错|可以|可行|没问题|就这样|挺不错|赞同|同意)?(?:就|请|那就|直接|开始|按此|按这个|照此|照这个|按你说的)*(?:实现|实施|执行|落地|做|动手|开工)(?:一下|起来)?[吧啊了]*$/;
const choice=/^(?:就|那就|好|可以)?(?:按(?:照)?|照|选|用|采用|同意|采纳|就按|就用)(?:你(?:说的|提的|刚才的)?|这个|上述|刚才的|上面(?:的)?|第?[一二三四五六七八九\dABC]个?)(?:方案|思路|建议|设计|做法|版本)?(?:来|做|改|处理|执行|实现|实施|优化|调整|进行优化|开始做)?(?:一下)?[吧啊了]*$/i;
export function adoption(text) {
  if (!text || text.length>55) return false;
  const s=text.replace(/[\s，,。！!、]/g,'');
  return /^(?:我)?(?:非常|很)?(?:赞同|同意|认可)(?:你说的|上面的)(?:[\p{Script=Han}]{2,8})?(?:开始|就|直接)(?:进行)?(?:优化|实现|实施|改进|修改|执行)吧?$/u.test(s) || approval.test(s) || choice.test(s) || /^(?:go ahead|let.s implement (?:it|that)|use (?:the )?(?:first|second) option)[.!]*$/i.test(text.trim());
}

// A request for a remedy continues the diagnosis. Do not consume a new
// named task ("给导出功能提个方案") or an explicit topic change.
export const remedy=text=>/^(?:那|请|能否|帮我)?(?:提|给|出|想)(?:一?个|一份)?(?:改进|修复|解决|优化)?方案(?:吧|[，,。 ]+(?:看看|怎么|如何|帮我看看|说说)|$)/.test(text) &&
  !/(?:另外|顺便|另一个|换个话题|无关)/.test(text);

// A newly reported symptom may concern a component of the preceding goal.
// Use the user's own reference, and inherit a known topic only. The issue,
// title, facts and status stay independent.
export function contextualTopic(text,prior) {
  if (!prior?.topic || text.length>100) return;
  const part=text.match(/^(?:目前的|当前的|刚才的|刚刚的|这个|这次的)([\p{Script=Han}]{2,10}?)(?:是不是|怎么|为什么|好像|感觉|不太|没有|仍然|有点)/u)?.[1];
  const component=part?.replace(/(?:的)?(?:提炼|归纳|生成|显示|展示|加载|识别|更新|处理|切换)$/,'');
  if (!component || component.length<2 || /^(?:结果|问题|方案|功能|内容|状态|页面|数据|设计|系统|程序|代码|插件)$/.test(component)) return;
  if (prior.question.includes(component) || prior.action?.includes(component)) return prior.topic;
}

// A previous-link is evidence about two neighbours, not every earlier goal
// in their chain. Split a discussion only with two independent mentions of
// a new object, both reflected in the corresponding refined titles.
export function focusShift(prev,now,next,question,following) {
  if (!prev || !now?.previous || !next?.previous ||
      !['咨询','其他'].includes(now.kind) ||
      !question || !following) return false;
  const canon=s=>s.toLowerCase().replace(/的/g,'');
  const before=canon(prev.question),after=canon(next.question);
  const a=canon(question),b=canon(following);
  // An acceptance often says only “就按这个做”. Let two agreeing
  // topic hints and the original explicit object disambiguate that case.
  const topic=canon(now.topic || '');
  if (topic.length>=4 && topic===canon(next.topic || '') && prev.topic &&
      canon(prev.topic)!==topic && !before.includes(topic) && a.includes(topic) &&
      canon(now.question).includes(topic) && after.includes(topic) &&
      (adoption(following) || b.includes(topic))) return true;
  if (!['咨询','其他'].includes(next.kind)) return false;
  for (const word of canon(now.question).matchAll(/(?=([\p{Script=Han}]{4}))|\b([a-z][\w.-]{3,})\b/gu)) {
    const key=word[1]||word[2];
    if (/^(?:当前会话|对话时间|这个问题|如何实现|解决方案|如何处理|使用方法|默认设置|性能优化|使用体验|什么情况|时间线插|codex|this|that|with|from|what|does|should)$/.test(key)) continue;
    if (after.includes(key) && a.includes(key) && b.includes(key) && !before.includes(key)) return true;
  }
  return false;
}
