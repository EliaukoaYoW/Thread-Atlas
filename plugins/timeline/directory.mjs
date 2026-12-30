// Only approved issue titles go into the directory. Never persist the prompt,
// examples, responses or a second copy of the timeline.
import { entriesFor } from './summary.mjs';
import { cardKey, issueRound, members, fingerprint, turnSignature } from './turn-data.mjs';
import { topicHint, topicsFor, bindingKey, entryTopic } from './overview.mjs';
import { unsafe, skipRecording } from './semantics.mjs';

const topicId=name=>'T'+fingerprint(name.normalize('NFKC').replace(/\s/g,'').toLowerCase()).slice(0,12);
const safeTitle=s=>typeof s==='string' && s.length<=32 && !unsafe.test(s) &&
  !/[/\\@:<>#＃\r\n]|\d{8}|sk-|https?\b/i.test(s);
const maxBatch=48, refreshAfter=30*60_000;

function approved(turns,index,grouping) {
  return entriesFor(turns,index,grouping).filter(e=>e.automatic && !e.curated &&
    safeTitle(e.question) && !/待确认的讨论主题|图片内容待确认/.test(e.question) &&
    // A bridge turn may still be local. In that case only reuse an exact
    // stored title; never send a guessed local caption as a model title.
    members(e).some(n=>{
      const record=index.completed[n-1];
      const saved=record?.parts?.find(p=>p.slot===e.slots?.[n]) ?? record;
      return saved?.question===e.question;
    }) &&
    members(e).every(n=>{
      const t=turns[n-1];
      return !t.pending && !t.aborted && !t.index?.sensitive && !skipRecording(t.question) &&
        !unsafe.test(t.question) && !unsafe.test(t.answer);
    }));
}

function catalogue(entries,limit=12,establishedOnly=false) {
  // Include stable names inferred from multiple approved titles, even for
  // older summaries without an explicit topic field.
  const shared=new Map();
  for (const group of topicsFor(entries)) if (group.starts.length>1 && topicHint('',group.name))
    for (const start of group.starts) shared.set(start,group.name);
  const map=new Map();
  for (let i=entries.length-1;i>=0;i--) {
    const e=entries[i], name=shared.get(cardKey(e)) || entryTopic(e);
    if (!name) continue;
    const id=topicId(name);
    if (!safeTitle(name)) continue;
    if (!map.has(id)) map.set(id,{id,name,issues:[]});
    const {issues}=map.get(id);
    if (issues.length<2) issues.push({issueId:cardKey(e),title:e.question});
  }
  // A run of recent one-off labels must not evict the established catalogue.
  const known=[...map.values()].filter(g=>g.issues.length>1);
  return (establishedOnly || known.length>=4 ? known : known.concat([...map.values()].filter(g=>g.issues.length===1))).slice(0,limit);
}

function fragmentation(entries) {
  const topics=topicsFor(entries);
  const singletons=new Set(topics.filter(g=>g.starts.length===1).map(g=>g.starts[0]));
  const recent=entries.slice(-10).filter(e=>singletons.has(cardKey(e)));
  const fragmented=entries.length>=6 && (singletons.size>=topics.length*0.65 || recent.length>=6);
  return {fragmented,singletons};
}

export function priorCatalogue(turns,index,before,grouping) {
  if (index.titleAccess!==true) return [];
  const prior=approved(turns,index,grouping).filter(e=>e.end<before);
  if (index.autoTopics && !index.directory && !fragmentation(prior).fragmented) return [];
  return catalogue(prior);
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
  const {fragmented,singletons}=fragmentation(entries);
  if (index.autoTopics && !fragmented && !index.directory?.more) return;
  if (pending.length<(fragmented ? 6 : 10) && !(index.directory?.more && pending.length)) return;
  const due=(index.directory?.at||0)+refreshAfter;
  if (index.directory && now<due) return {due};
  const selected=pending.slice(-maxBatch);
  if (selected.length<maxBatch && fragmented && !index.directory?.more) {
    const revisit=seen.filter(e=>singletons.has(cardKey(e)));
    selected.unshift(...revisit.slice(-Math.min(8,maxBatch-selected.length)));
  }
  const rows=selected.map(e=>{
    const topic=entryTopic(e);
    return {issueId:cardKey(e),title:e.question,...(topic && {topic})};
  });
  // Seed even the first batch with repeated labels from the whole session.
  // Only send issue numbers, approved titles and topic names.
  const payload={issues:rows,catalogue:catalogue(entries,20,true)};
  const ids=new Set(payload.catalogue.map(t=>t.id));
  for (const t of catalogue(seen,20,false)) {
    if (payload.catalogue.length>=20) break;
    if (!ids.has(t.id)) payload.catalogue.push(t);
  }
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
    const round=issueRound(note.issueId);
    if (Number.isSafeInteger(note.issueId) && round>0 && round<note.round && turns[round-1])
      note.related={round,...(round!==note.issueId && {cardId:note.issueId}),signature:turnSignature(turns[round-1])};
  }
  return note;
}
