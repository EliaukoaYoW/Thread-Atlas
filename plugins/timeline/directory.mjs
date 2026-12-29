// Only approved issue titles go into the directory. Never persist the prompt,
// examples, responses or a second copy of the timeline.
import { entriesFor } from './summary.mjs';
import { members, fingerprint, turnSignature } from './turn-data.mjs';
import { topicHint, topicsFor, bindingKey, canonicalTopic } from './overview.mjs';
import { unsafe, skipRecording } from './semantics.mjs';

const topicId=name=>'T'+fingerprint(name.normalize('NFKC').replace(/\s/g,'').toLowerCase()).slice(0,12);
const safeTitle=s=>typeof s==='string' && s.length<=32 && !unsafe.test(s) &&
  !/[/\\@:<>#＃\r\n]|\d{8}|sk-|https?\b/i.test(s);
const maxBatch=48, refreshAfter=30*60_000;

function approved(turns,index,grouping) {
  return entriesFor(turns,index,grouping).filter(e=>e.automatic && !e.curated &&
    safeTitle(e.question) && !/待确认的讨论主题|图片内容待确认/.test(e.question) &&
    members(e).every(n=>{
      const t=turns[n-1];
      return index.completed[n-1] && !t.index?.sensitive && !skipRecording(t.question) &&
        !unsafe.test(t.question) && !unsafe.test(t.answer);
    }));
}

function catalogue(entries,limit=12) {
  const map=new Map();
  for (let i=entries.length-1;i>=0;i--) {
    const e=entries[i], name=canonicalTopic(e.question,e.topic);
    if (!name) continue;
    const id=topicId(name);
    if (map.size===limit && !map.has(id)) continue;
    if (!map.has(id)) map.set(id,{id,name,issues:[]});
    const {issues}=map.get(id);
    if (issues.length<2) issues.push({issueId:e.start,title:e.question});
  }
  return [...map.values()];
}

export function priorCatalogue(turns,index,before,grouping) {
  if (index.titleAccess!==true) return [];
  if (!index.directory && !index.completed.some(n=>n?.topic)) return [];
  return catalogue(approved(turns,index,grouping).filter(e=>e.end<before));
}

// Reconcile only a changed backlog. Revisit earlier singleton assignments
// alongside new titles, so aliases can converge without rewriting any notes.
export function planDirectory(turns,index,now,grouping) {
  if (index.titleAccess!==true) return;
  if (index.completed.filter(Boolean).length<6) return;
  const entries=approved(turns,index,grouping);
  if (entries.length<6) return;
  const pending=[],seen=[];
  for (const e of entries) {
    const key=bindingKey(e,turns);
    (index.directory?.bindings?.[key] ? seen : pending).push(e);
  }
  if (!pending.length) return;
  const topics=topicsFor(entries);
  const fragmented=topics.length && topics.filter(g=>g.starts.length===1).length>=topics.length*0.65;
  if (pending.length<(fragmented ? 6 : 10) && !(index.directory?.more && pending.length)) return;
  const due=(index.directory?.at||0)+refreshAfter;
  if (index.directory && now<due) return {due};
  const selected=pending.slice(-maxBatch);
  if (selected.length<maxBatch && fragmented && !index.directory?.more) {
    const singletons=new Set(topics.filter(g=>g.starts.length===1).map(g=>g.starts[0]));
    const revisit=seen.filter(e=>singletons.has(e.start));
    selected.unshift(...revisit.slice(-Math.min(8,maxBatch-selected.length)));
  }
  const rows=selected.map(e=>{
    const topic=canonicalTopic(e.question,e.topic);
    return {issueId:e.start,title:e.question,...(topic && {topic})};
  });
  const payload={issues:rows,catalogue:catalogue(seen,20)};
  const keys=selected.map(e=>bindingKey(e,turns));
  const digest=fingerprint([keys,payload,grouping,index.directory?.at]);
  const retained={};
  for (const e of seen) {
    const key=bindingKey(e,turns);
    retained[key]=index.directory.bindings[key];
  }
  return {payload,digest,keys,retained,more:pending.length>maxBatch};
}

// Strictly a partition. Bad, incomplete, oversized or duplicate output must
// never remove a good assignment or silently hide an issue.
export function bindDirectory(plan,groups,at) {
  if (!Array.isArray(groups) || !groups.length || groups.length>plan.keys.length) return;
  const known=new Map(plan.payload.catalogue.map(t=>[t.id,t.name]));
  const pending=new Map(plan.payload.issues.map((e,i)=>[e.issueId,plan.keys[i]]));
  const bindings={...plan.retained};
  for (const g of groups) {
    const name=g?.topicId ? known.get(g.topicId) : topicHint('',g?.topic);
    if (!name || unsafe.test(name) || !safeTitle(name) || !Array.isArray(g.issues) || !g.issues.length) return;
    for (const n of g.issues) {
      if (!pending.has(n)) return;
      bindings[pending.get(n)]=name;
      pending.delete(n);
    }
  }
  if (pending.size) return;
  return {at,more:plan.more,bindings};
}

// The worker can only point at a supplied topic and one of its actual
// issues. Recheck the target signature in the lifecycle reducer on replay.
export function resolveReference(note,catalogue,turns) {
  delete note.related;
  const existing=catalogue.find(t=>t.id===note.topicId);
  if (note.topicId) note.topic=existing?.name;
  if (!['new','continue','adopt','revise','verify','revisit'].includes(note.relation)) {
    delete note.relation;
    return note;
  }
  if (note.relation==='new' || note.relation==='revisit' || note.confidence==='low') note.continues=false;
  if (note.confidence==='high' && note.relation==='revisit' && existing?.issues.some(e=>e.issueId===note.issueId)) {
    const round=note.issueId;
    if (round>0 && round<note.round) note.related={round,signature:turnSignature(turns[round-1])};
  }
  return note;
}
