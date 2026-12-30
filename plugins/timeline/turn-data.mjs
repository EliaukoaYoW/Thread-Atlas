import { createHash } from 'node:crypto';

// Keep the original placeholder in fingerprints, including for pre-image
// releases. Only metadata about the input kind survives parsing.
export const attachment = '（仅附件）';
export const imageOnly = t => t.hasImage && t.question===attachment;
// Decode only the interpretation layer. The exact source is still used
// for identity, undo and the native message locator.
const entities={amp:'&',quot:'"',apos:"'",gt:'>',lt:'<',nbsp:' ',ldquo:'“',rdquo:'”',lsquo:'‘',rsquo:'’',hellip:'…',mdash:'—'};
export function readable(s) {
  // Annotated replies and pasted files contain host-generated metadata.
  s=s.replace(/^# (?:Files pasted by the user:[\s\S]*?|Response annotations:[\s\S]*?<\/response-annotations>)\s*## My request:\s*/i,'');
  if (!s.includes('&')) return s;
  return s.replace(/&(?:amp;)?(#x[\da-f]{1,6}|#\d{1,7}|[a-z]{2,8});/gi,(raw,name)=>{
    if (name[0]!=='#') return Object.hasOwn(entities,name.toLowerCase()) ? entities[name.toLowerCase()] : raw;
    const cp=/^#x/i.test(name)?parseInt(name.slice(2),16):Number(name.slice(1));
    return cp>=32 && cp<=0x10ffff && !(cp>=0xd800 && cp<=0xdfff) ? String.fromCodePoint(cp) : ' ';
  });
}
// Identical on both sides of the pipe. Match the whole user bubble, even
// when the accessibility tree splits a sentence across text nodes.
export function questionStamp(text) {
  const s=text.replace(/\s/g,'');
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return [s.length,h>>>0];
}

// Shared with the other end of the Node/JXA pipe. Direction only, never
// sufficient evidence to report a hit or select the final message.
export function prefixId(text) {
  const s=text.replace(/[\s\\*_#\x60~，。！？,.!?]/g,'').slice(0,12);
  if (s.length<5) return 0;
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return h>>>0;
}

export const historyQuestion = t => imageOnly(t) ? '（仅图片，未附原图）' : readable(t.question);

export function fingerprint(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
export const turnSignature = t => t.index?.signature ?? fingerprint([t.turnId,t]);
export const requestSignature = t => t.index?.request ?? fingerprint([t.time,t.question]);
export const fullTurn = t => t.index?.load() ?? t;
export const revisionOf = turns => fingerprint(turns.map(turnSignature));

// Contiguous records keep their original on-disk representation. An issue
// revisited after a detour owns only the listed turns, never the entire span.
export const members = ({start,end,rounds}) =>
  rounds ?? Array.from({length:end-start+1},(_,i)=>start+i);
// The first prompt keeps the existing card key. Higher words identify
// siblings without inventing negative, fractional or extra round numbers.
export const cardKey = note => note.cardId ?? note.start;
const slotStride = 0x100000000;
export const issueKey = (round,slot=0) => round + slot * slotStride;
export const issueRound = key => key % slotStride;
export const selectedTurns = (turns,note) => note.rounds
  ? note.rounds.map(n=>turns[n-1]) : turns.slice(note.start-1,note.end);
export function roundLabel(numbers) {
  const parts=[];
  for (let i=0;i<numbers.length;) {
    const start=numbers[i++];
    while (i<numbers.length && numbers[i]===numbers[i-1]+1) i++;
    const end=numbers[i-1];
    parts.push(start===end ? String(start) : start+'–'+end);
  }
  return '第 '+parts.join('、')+' 轮';
}

// Preserve signatures of manual summaries made by previous releases, without
// serialising an entire conversation in one large temporary string.
export function rangeSignature(group) {
  const hash = createHash('sha256').update('[');
  group.forEach((t,i)=>{
    if (i) hash.update(',');
    hash.update(JSON.stringify(fullTurn(t)));
  });
  return hash.update(']').digest('hex');
}
