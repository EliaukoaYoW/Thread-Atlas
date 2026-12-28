import { locator } from './mac-locator.mjs';
import { fingerprint, fullTurn, turnSignature, members, readable } from './turn-data.mjs';
import { unsafe, skipRecording } from './semantics.mjs';

const keyFor = (id,round,t) => fingerprint([id,round,turnSignature(t)]);
export function references(id,turns,start,end,rounds) {
  return members({start,end,rounds}).map(round=>{
    const t=turns[round-1];
    return {round,time:t.time,key:keyFor(id,round,t),pending:t.pending};
  });
}

// Keep a literal, searchable phrase, never a transcript. Prefer a distinctive
// question over a generic "continue", then try the corresponding answer.
function phrases(text) {
  return text.replace(/\x60\x60\x60[\s\S]*?(\x60\x60\x60|$)/g,' ')
    .split(/[\n。？！!?，,；;*|<>\x60#\[\]]/u).map(s=>s.trim())
    .filter(s=>s.length>=5 && !/https?:|[/\\]|@|\d{8,}|^（仅附件）/.test(s))
    .map(s=>Array.from(s).slice(0,24).join('')).slice(0,12)
    .sort((a,b)=>b.length-a.length);
}
// Identical on both sides of the pipe. Match the whole user bubble, even
// when the accessibility tree splits a sentence across text nodes.
function questionStamp(text) {
  const s=text.replace(/\s/g,'');
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return [s.length,h>>>0];
}

// The transcript can contain entities and Markdown while the user bubble
// exposes the rendered text. Keep identity on the original bytes and accept
// only exact whole-message variants, never an arbitrary substring.
const unbold=text=>text.replace(/\*\*([^*]+)\*\*/g,'$1');
// AX exposes inline code as text without the surrounding backticks.
// Only strip paired inline delimiters. Leave unmatched ticks and fences intact.
const uncode=text=>text.replace(/(^|[^\x60])(\x60{1,2})([^\x60\n]+)\2(?!\x60)/g,'$1$3');
const plain=text=>unbold(uncode(text));
// Only remove known formatting. A different sentence or a longer quotation
// must still fail the whole-bubble check.
export const rendered=text=>plain(text)
  .replace(/^[ \t]{0,3}(?:>[ \t]?)+(?:[ \t]*)/gm,'')
  .replace(/^[ \t]{0,3}(?:#{1,6}|[-+*]|\d{1,5}[.)])[ \t]+/gm,'')
  .replace(/!?\[([^\]\n]+)\]\((?:https?:\/\/|\/|\.\/)[^()\s]+\)/gi,'$1');
const visible=text=>rendered(readable(text)).replace(/\s/g,'');
export const bubble=t=>t.question.slice(0,t.firstPromptLength);
export function chooseAnchor(turns,round,forSearch=false) {
  const t = fullTurn(turns[round-1]);
  if (t.pending || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) return null;
  const question=bubble(t);
  const all=readable(t.question);
  if (unsafe.test(plain(all)) || skipRecording(plain(all))) return null;
  const decoded=question===t.question ? all : readable(question);
  if (question!==t.question && (unsafe.test(plain(decoded)) || skipRecording(plain(decoded)))) return null;
  const display=rendered(decoded);
  if (unsafe.test(display) || skipRecording(display)) return null;
  const questions=phrases(decoded);
  // The desktop Find box cannot use the native whole-bubble signature.
  // Avoid strings repeated within the same answer or quoted in other turns.
  if (forSearch) {
    const answer=plain(readable(t.answer));
    if (unsafe.test(answer)) return null;
    // Later steering messages are separate bubbles. Check them for
    // collisions, but never promote their text above the original prompt.
    const text=plain(all)+'\n'+answer;
    const candidates=[...questions,...phrases(answer)];
    const remaining=new Set(candidates.filter(s=>text.includes(s) && text.indexOf(s)===text.lastIndexOf(s)));
    for (let i=0;i<turns.length && remaining.size;i++) {
      if (i===round-1) continue;
      // Decode the bounded previews only once. Never reread unrelated turns.
      const other=plain(readable(turns[i].question))+'\n'+plain(readable(turns[i].answer));
      for (const s of remaining) if (other.includes(s)) remaining.delete(s);
    }
    const [phrase]=remaining;
    if (phrase) return {phrase,distinct:true};
    return candidates.length ? {phrase:candidates[0],distinct:false} : null;
  }
  const unique=phrase=>!turns.some((other,i)=>i!==round-1 &&
    (other.question.includes(phrase) || other.answer.includes(phrase)));
  // A quote can contain every phrase without being the same user message.
  // Identical prompts, including clipped previews, still need a unique reply.
  const preview=visible(bubble(turns[round-1]));
  const duplicate=turns.some((other,i)=>i!==round-1 && visible(bubble(other))===preview);
  if (questions.length && question.length<=8192 && !duplicate) {
    const common=questions.filter(s=>question.includes(s) && display.includes(s));
    const clean=phrases(display).filter(s=>decoded.includes(s));
    const phrase=common.find(unique) || clean.find(unique) || common[0] || clean[0] || questions.find(unique) || questions[0];
    const variants=new Set([question,decoded].flatMap(s=>[s,unbold(s),uncode(s),plain(s),rendered(s)]));
    return {phrase,distinct:unique(phrase),question:[...variants].flatMap(questionStamp)};
  }
  // Equivalent renderings must not be distinguished by formatting alone.
  const candidates=duplicate ? phrases(t.answer) : [...questions,...phrases(t.answer)];
  const phrase=candidates.find(unique);
  if (phrase) return {phrase,distinct:true};
  const fallback=questions[0]||candidates[0];
  return fallback ? {phrase:fallback,distinct:false} : null;
}

// Shared with the other end of the Node/JXA pipe. Direction only, never
// sufficient evidence to report a hit or select the final message.
function prefixId(text) {
  const s=text.replace(/[\s*_#\x60~，。！？,.!?]/g,'').slice(0,12);
  if (s.length<5) return 0;
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return h>>>0;
}

// Use the bounded in-memory previews. Suppress duplicate markers even if
// only one occurrence would fit in the window around the destination.
function directionGuide(turns,round) {
  const seen=new Map(),replies=new Map(),extra=new Set();
  let prompts=0,prompt=0;
  for (let i=0;i<turns.length;i++) {
    const t=turns[i];
    if (i===round-1) prompt=prompts+1;
    prompts+=t.promptCount || 1;
    if (t.index?.sensitive || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) continue;
    const raw=readable(bubble(t));
    const visibleId=prefixId(rendered(raw)),rawId=prefixId(raw);
    if (rawId && visibleId && rawId!==visibleId) extra.add(rawId);
    for (const id of new Set([visibleId,rawId])) {
      if (id) seen.set(id,seen.has(id) ? 0 : i+1);
    }
    // A virtual page may contain only the answer. A long, unique line can
    // confirm the current page, never the destination. No answer text in IPC.
    for (const line of rendered(t.answer.slice(0,960)).split('\n').slice(0,24)) {
      const head=line.replace(/\s/g,'').slice(0,40);
      if (head.length<24) continue;
      const hash=questionStamp(head)[1];
      replies.set(hash,replies.has(hash) ? 0 : i+1);
      break;
    }
  }
  const start=Math.max(1,Math.min(round-1500,turns.length-2999));
  const markers={};
  // Keep one marker per turn before spending any spare capacity on raw
  // Markdown variants. The helper rejects oversized requests.
  let remaining=3000;
  for (const secondary of [false,true]) {
    for (const [id,n] of seen) {
      if (!remaining) break;
      if (n>=start && n<start+3000 && extra.has(id)===secondary) {
        markers[id]=n;
        remaining--;
      }
    }
  }
  const replyMarkers={};
  const replyStart=Math.max(1,Math.min(round-500,turns.length-999));
  for (const [hash,n] of replies) if (n>=replyStart && n<replyStart+1000) replyMarkers[hash]=n;
  return {round,markers,replyMarkers,rounds:turns.length,prompt,prompts};
}

// The process reading the transcript can be on a different machine from
// the desktop. A Linux process cannot operate the Mac accessibility tree.
export const searchOnly=process.platform==='linux';
export function validateLink(id,turns,{round,key}) {
  const t = turns[round-1];
  if (!Number.isSafeInteger(round) || !t || key!==keyFor(id,round,t))
    throw new Error('轮次已变化，请刷新时间线。');
}
export async function locateRound(id,turns,{round,key,begin},reveal=searchOnly ? null : locator.reveal) {
  validateLink(id,turns,{round,key});
  const anchor = chooseAnchor(turns,round,reveal===null);
  if (!anchor) return {status:'no-phrase'};
  if (!anchor.question && !anchor.distinct) return {status:'ambiguous',phrase:anchor.phrase};
  if (reveal===null) return {status:'search',phrase:anchor.phrase};
  const guide=directionGuide(turns,round);
  if (begin===true) guide.begin=1;
  if (anchor.question) guide.question=anchor.question;
  const status=await reveal(anchor.phrase,guide);
  if (status==='revealed') return {status};
  const result={status:status?.status ?? status,phrase:anchor.phrase};
  if (status?.near && (Object.values(guide.markers).includes(status.near) ||
      Object.values(guide.replyMarkers).includes(status.near))) result.near=status.near;
  return result;
}
