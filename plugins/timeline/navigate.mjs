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
const plain=text=>text.replace(/\*\*([^*]+)\*\*/g,'$1');
const visible=text=>plain(readable(text)).replace(/\s/g,'');
const bubble=t=>t.question.slice(0,t.firstPromptLength);
export function chooseAnchor(turns,round,forSearch=false) {
  const t = fullTurn(turns[round-1]);
  if (t.pending || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) return null;
  const question=bubble(t);
  const all=readable(t.question);
  if (unsafe.test(plain(all)) || skipRecording(plain(all))) return null;
  const decoded=question===t.question ? all : readable(question);
  if (question!==t.question && (unsafe.test(plain(decoded)) || skipRecording(plain(decoded)))) return null;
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
    const common=questions.filter(s=>question.includes(s));
    const phrase=common.find(unique) || questions.find(unique);
    const variants=new Set([question,decoded,plain(decoded),plain(question)]);
    return {phrase:phrase||common[0]||questions[0],distinct:!!phrase,question:[...variants].flatMap(questionStamp)};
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
  const seen=new Map();
  for (let i=0;i<turns.length;i++) {
    const t=turns[i];
    if (t.index?.sensitive || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) continue;
    const id=prefixId(readable(bubble(t)));
    if (id) seen.set(id,seen.has(id) ? 0 : i+1);
  }
  const start=Math.max(1,Math.min(round-1500,turns.length-2999));
  const markers={};
  for (const [id,n] of seen) if (n>=start && n<start+3000) markers[id]=n;
  return {round,markers};
}

// The process reading the transcript can be on a different machine from
// the desktop. A Linux process cannot operate the Mac accessibility tree.
export const searchOnly=process.platform==='linux';
export async function locateRound(id,turns,{round,key},reveal=searchOnly ? null : locator.reveal) {
  const t = turns[round-1];
  if (!Number.isSafeInteger(round) || !t || key!==keyFor(id,round,t))
    throw new Error('轮次已变化，请刷新时间线。');
  const anchor = chooseAnchor(turns,round,reveal===null);
  if (!anchor) return {status:'no-phrase'};
  if (!anchor.question && !anchor.distinct) return {status:'ambiguous',phrase:anchor.phrase};
  if (reveal===null) return {status:'search',phrase:anchor.phrase};
  const guide=directionGuide(turns,round);
  if (anchor.question) guide.question=anchor.question;
  const status=await reveal(anchor.phrase,guide);
  if (status==='revealed') return {status};
  const result={status:status?.status ?? status,phrase:anchor.phrase};
  if (status?.near && Object.values(guide.markers).includes(status.near)) result.near=status.near;
  return result;
}
