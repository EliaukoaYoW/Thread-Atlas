// Paired Linux sessions only. The companion accepts a short-lived signed route
// through the existing panel. No server listener or transcript copy.
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { constants } from 'node:fs';
import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { chooseAnchor, questionVariants, rendered, validateLink } from './navigate.mjs';
import { promptText } from './intents.mjs';
import { fullTurn, readable } from './turn-data.mjs';
import { unsafe, skipRecording } from './semantics.mjs';

export const pairFile='atlas-navigator.session';
export function validPair(p) {
  return Number.isSafeInteger(p?.expires) && typeof p.secret==='string' && /^[a-f0-9]{64}$/.test(p.secret) &&
    (p.thread===undefined || (typeof p.thread==='string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(p.thread)));
}

export async function privatePair(home) {
  let f;
  try {
    f=await open(join(home,pairFile),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const st=await f.stat();
    if (!st.isFile() || st.uid!==process.getuid() || st.mode&0o077 || st.nlink!==1 || st.size>512) return null;
    const p=JSON.parse(await f.readFile('utf8'));
    return validPair(p) ? p : null;
  } catch {return null;}
  finally {await f?.close();}
}
export async function readPair(home,id,now=Date.now()) {
  const p=await privatePair(home);
  return p && p.expires>now && p.expires-now<=1800000 &&
    (p.thread===undefined || p.thread===id) ? p : null;
}

const clean=text=>text.replace(/\s/gu,'');
const variants=(t,i)=>questionVariants(promptText(t,i));
const digest=(nonce,s)=>createHash('sha256').update(nonce+'|'+s).digest('hex').slice(0,32);
const excluded=t=>t.pending || t.index?.sensitive || skipRecording(t.question) ||
  unsafe.test(t.question) || unsafe.test(t.answer) || unsafe.test(rendered(readable(t.question)));

export function remoteRoute(id,turns,link,pair,now=Date.now()) {
  const selectedPrompt=validateLink(id,turns,link);
  if (typeof pair?.sign!=='function' && (!validPair(pair) || pair.expires<=now || pair.expires-now>1800000 ||
      (pair.thread!==undefined && pair.thread!==id))) return {status:'not-paired'};
  const {round}=link;
  const selected=turns[round-1];
  if (excluded(selected)) return {status:'no-phrase'};
  const target=fullTurn(selected);
  const anchor=chooseAnchor([target],1,false,selectedPrompt);
  if (!anchor) return {status:'no-phrase'};
  if (!anchor.question) return {status:'ambiguous'};
  const nonce=randomBytes(16).toString('hex');
  // One namespace per click. Only the exact target has to be read in full.
  // Omit ambiguous prefixes even when the collision is outside our budget.
  const marks=new Map(), preview=new Set(variants(selected,selectedPrompt).map(clean));
  const add=(kind,s,n)=>{
    if (s.length<5 || s.length>8192) return;
    const token=kind+'-'+digest(nonce,s);
    marks.set(token,marks.has(token)&&marks.get(token)!==n ? 0 : n);
  };
  let prompt=0,prompts=0;
  for (let i=0;i<turns.length;i++) {
    const n=i+1,t=n===round ? target : turns[i];
    if (n===round) prompt=prompts+1+selectedPrompt;
    prompts+=turns[i].promptCount || 1;
    // Every whole-question mark on the target round can confirm a hit.
    // Never include the other requests from that execution as destinations.
    const blocked=excluded(t);
    for (let j=0;j<(t.trace?.length || 1);j++) {
      if (n===round && j!==selectedPrompt) continue;
      const forms=variants(t,j);
      // Even a pending or protected turn may duplicate a visible prompt.
      if (n!==round && forms.some(v=>preview.has(clean(v)))) return {status:'ambiguous'};
      if (blocked || forms.some(v=>unsafe.test(v) || skipRecording(v))) continue;
      for (const v of new Set(forms.map(clean))) {
        if (n===round || !t.index || !v.includes('…')) add('atq',v,n);
        if (v.length>28) add('atp',Array.from(v).slice(0,28).join(''),n);
      }
    }
    if (blocked) continue;
    for (const line of rendered(t.answer.slice(0,960)).split('\n').slice(0,24)) {
      const text=Array.from(clean(line)).slice(0,40).join('');
      if (text.length>=24) {add('ata',text,n);break;}
    }
  }
  const parts=['atv1',nonce,Math.floor(now/1000),digest(nonce,id),round,turns.length,prompt,prompts];
  const list=[parts.join('-')];
  // Cover both ends and the intervening pages, even if the conversation
  // exceeds the packet budget. A prefix can guide but never confirm a hit.
  const used=new Set(), extras=[];
  for (const [key,n] of marks) {
    if (!n) continue;
    const [kind,hash]=key.split('-'),entry=[kind,n,hash].join('-');
    if (kind==='atq' && n===round) list.push(entry);
    else if (n!==round && kind!=='ata' && !used.has(n)) {used.add(n);extras.push(entry);}
  }
  if (list.length===1) return {status:'ambiguous'};
  const chosen=new Set(list);
  const slots=Math.min(extras.length,513-list.length);
  for (let i=0;i<slots;i++)
    chosen.add(extras[Math.round(i*(extras.length-1)/Math.max(1,slots-1))]);
  for (const [key,n] of marks) {
    if (chosen.size>=513) break;
    if (n) chosen.add(key.slice(0,3)+'-'+n+'-'+key.slice(4));
  }
  const wire=[...chosen].join(' ')+(pair.slot?' atpeer-'+pair.slot:'');
  if (pair.sign) return {status:'route',wire,...pair.sign(wire)};
  const signature=createHmac('sha256',Buffer.from(pair.secret,'hex')).update(wire).digest('hex');
  return {status:'route',wire,signature};
}
