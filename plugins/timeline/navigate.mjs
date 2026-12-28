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
export function chooseAnchor(turns,round) {
  const t = fullTurn(turns[round-1]);
  if (t.pending || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) return null;
  const decoded=readable(t.question);
  if (unsafe.test(plain(decoded)) || skipRecording(plain(decoded))) return null;
  const questions=phrases(decoded);
  const unique=phrase=>!turns.some((other,i)=>i!==round-1 &&
    (other.question.includes(phrase) || other.answer.includes(phrase)));
  // A quote can contain every phrase without being the same user message.
  // Identical prompts, including clipped previews, still need a unique reply.
  const preview=visible(turns[round-1].question);
  const duplicate=turns.some((other,i)=>i!==round-1 && visible(other.question)===preview);
  if (questions.length && t.question.length<=8192 && !duplicate) {
    const common=questions.filter(s=>t.question.includes(s));
    const phrase=common.find(unique) || questions.find(unique);
    const variants=new Set([t.question,decoded,plain(decoded),plain(t.question)]);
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
    const id=prefixId(readable(t.question));
    if (id) seen.set(id,seen.has(id) ? 0 : i+1);
  }
  const start=Math.max(1,Math.min(round-1500,turns.length-2999));
  const markers={};
  for (const [id,n] of seen) if (n>=start && n<start+3000) markers[id]=n;
  return {round,markers};
}

export async function locateRound(id,turns,{round,key},reveal=locator.reveal) {
  const t = turns[round-1];
  if (!Number.isSafeInteger(round) || !t || key!==keyFor(id,round,t))
    throw new Error('轮次已变化，请刷新时间线。');
  const anchor = chooseAnchor(turns,round);
  if (!anchor) return {status:'no-phrase'};
  if (!anchor.question && !anchor.distinct) return {status:'ambiguous',phrase:anchor.phrase};
  const guide=directionGuide(turns,round);
  if (anchor.question) guide.question=anchor.question;
  const status=await reveal(anchor.phrase,guide);
  return status==='revealed' ? {status} : {status,phrase:anchor.phrase};
}
