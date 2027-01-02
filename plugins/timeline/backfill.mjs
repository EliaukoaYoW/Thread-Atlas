import { join } from 'node:path';
import { data, activeFor, loadData, recordsFor, skipRecording, writeData } from './automatic.mjs';
import { clip, fingerprint, indexNotes, states, turnSignature } from './summary.mjs';
import { readSemantics, unsafe } from './semantics.mjs';
import { fullTurn, historyQuestion } from './turn-data.mjs';
import { issueKey } from './turn-data.mjs';
import { evidenceKey } from './intents.mjs';
import { titleIssue } from './title.mjs';
import { rejection, rejectCode } from './diagnostics.mjs';

const pathFor = id => join(data,id+'.backfill.json');
export const accessPath=id=>join(data,id+'.topic-access.json');
// Absence selects the automatic policy. An explicit refusal or an unreadable
// preference must never turn into permission on upgrade.
async function topicPolicy(id) {
  const saved=await loadData(accessPath(id),undefined).catch(()=>null);
  if (saved===undefined) return {titleAccess:true,autoTopics:true};
  return {titleAccess:saved?.allowed===true};
}
export const titleAccess=async id=>(await topicPolicy(id)).titleAccess;
export const directoryPath = id => join(data,id+'.topics.json');
export const notesPath = id => join(data,id+'.json');
export const getNotes = id => loadData(notesPath(id),[]);

export async function sources(id) {
  const [saved,automatic,filled,directory,access] = await Promise.all([
    getNotes(id),recordsFor(id),loadData(pathFor(id),[]),
    loadData(directoryPath(id),null).catch(()=>null),topicPolicy(id)
  ]);
  return {saved,automatic,filled,...access,...(Number.isFinite(directory?.at) && directory.bindings && {directory})};
}

export function coverage(turns,{saved,automatic,filled,directory,titleAccess,autoTopics}) {
  const index = indexNotes(turns,saved,automatic,filled);
  const missing = [];
  for (const [i,t] of turns.entries()) {
    if (index.covered.has(i+1) || t.pending || t.aborted !== false || !t.answer.trim()) continue;
    if (t.index?.sensitive || skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer)) continue;
    if (index.split.has(i+1) && !index.plans.get(i+1).some(p=>p.final && !index.refined.has(issueKey(i+1,p.slot)))) continue;
    missing.push(i+1);
  }
  return {...index,missing,...(titleAccess===true && {titleAccess,autoTopics:autoTopics===true}),...(directory && {directory})};
}

export const pageSize = 6;
const stale = '待补齐的问答已变化，请重新获取缺少摘要的轮次。';
const excerpt = (s,n) => s.length <= n ? s :
  clip(s,Math.ceil(n*0.6)) + s.slice(-Math.floor(n*0.4));

// One automatic page per live submission, oldest gaps first. Recomputing gaps
// from saved notes resumes interrupted work without a separate cursor or queue.
export function page(id,turns,index,{start=1,end=turns.length,active}={}) {
  if (active && (!turns.at(-1)?.pending || !active.turnId || turns.at(-1).turnId !== active.turnId))
    throw new Error(stale);
  const eligible = active ? index.missing : index.missing.filter(n => n>=start && n<=end);
  const selected = eligible.slice(0,pageSize);
  const rows = selected.map((round,i)=>{
    const t = fullTurn(turns[round-1]);
    const previous = index.completed[round-2] || [...index.notes.values()].find(n=>n.end===round-1 && n.state!=='已中断');
    const adjacent = selected[i-1] === round-1;
    const canLink = adjacent || Boolean(previous);
    // Supply a short boundary summary for a follow-up spanning two pages.
    const prior = !adjacent && canLink ? {
      question:previous.question,action:previous.action,outcome:previous.outcome,
      remaining:previous.remaining
    } : undefined;
    return {round,question:excerpt(historyQuestion(t),active ? 400 : 1000),
      answer:excerpt(t.answer,active ? 1200 : 2400),canLink,prior};
  });
  const scope = [active ? 'live' : 'history',start,end].join(':');
  const hash = fingerprint([id,scope,active?.turnId,rows,selected.map(n=>turnSignature(turns[n-1]))]);
  return {batch:rows.length ? scope+':'+hash : null, rows,
    next:active ? null : eligible[selected.length] ?? null, remaining:eligible.length-rows.length};
}

// Recompute eligibility at write time. The model cannot widen a batch, fill a
// pending turn or replace a manual correction made since the page was read.
export async function fill(id,turns,{batch,notes}) {
  if (typeof batch !== 'string' || !/^(live|history):\d+:\d+:[a-f0-9]{64}$/.test(batch))
    throw new Error(stale);
  const [mode,from,to] = batch.split(':');
  const active = mode==='live' ? await activeFor(id) : undefined;
  if (mode==='live' && !active) throw new Error(stale);
  const source = await sources(id);
  const index = coverage(turns,source);
  const expected = page(id,turns,index,{start:Number(from),end:Number(to),active});
  if (expected.batch !== batch) throw new Error(stale);
  return saveRows(id,turns,source,expected.rows,notes);
}

export function validatedFields(note) {
  try { return readSemantics(note); }
  catch (error) { throw rejection('invalid_fields',error.message); }
}

// Internal callers must bind rows to the current coverage before writing.
// Background work never receives or creates a model-callable fill ticket.
export async function saveRows(id,turns,source,rows,notes,reviewCheck,rejections=new Map()) {
  if (!Array.isArray(notes) || notes.length !== rows.length)
    throw rejection('invalid_fields','每个返回的轮次都需一条摘要，请按原顺序补齐。');
  function validate(row,note,target) {
    const {round,continues,question,state} = note || {};
    if (round !== row.round || typeof continues !== 'boolean' || (continues && !row.canLink))
      throw rejection('invalid_fields','轮次不在本批范围内，或无法关联上一轮。');
    const t = target || turns[round-1];
    const problem = titleIssue(question,continues ? [turns[round-2],t] : [t]);
    if (problem) throw rejection('title_issue','第 '+round+' 轮标题需改写。'+problem);
    if (!states.includes(state) || state==='进行中' || state==='已中断')
      throw rejection('invalid_fields','补齐的摘要状态无效。');
    return {round,signature:turnSignature(t),previous:continues ? turnSignature(turns[round-2]) : null,
      ...(continues && reviewCheck && {reviewLink:true}),
      ...(reviewCheck && note.rationale && {checkedReason:true}),
      ...(reviewCheck && note.relation && {relation:note.relation}),
      ...(reviewCheck && note.related && {related:note.related}),question,...validatedFields(note),state};
  }
  // An unsupported claim should not discard independent good summaries.
  // Explicit user batches keep their all-or-nothing contract.
  function rejected(row,error) {
    rejections.set(row.round,rejectCode(error?.rejectCode) || 'invalid_fields');
  }
  const additions=[];
  for (const [i,row] of rows.entries()) {
    if (reviewCheck && row.issues) {
      const t=turns[row.round-1],parts=[];
      for (const issue of row.issues) {
        const n=notes[i]?.find(n=>n.part===issue.part);
        if (!n) continue;
        if (n.continues || n.round!==row.round) { rejected(row); continue; }
        const input={round:row.round,canLink:false,question:issue.question,answer:issue.answer};
        try {
          const result=validate(input,reviewCheck(input,n),input);
          const {round,signature,previous,related,...fields}=result;
          parts.push({slot:issue.part,...fields});
        } catch (error) { rejected(row,error); }
      }
      if (parts.length) additions.push({round:row.round,signature:turnSignature(t),partsStamp:evidenceKey(t),parts});
    } else if (!reviewCheck) additions.push(validate(row,notes[i]));
    else if (notes[i]) {
      try { additions.push(validate(row,reviewCheck(row,notes[i]))); }
      catch (error) { rejected(row,error); }
    }
  }
  if (!additions.length) {
    // Omitted rows are not local rejections. Leave their reason to the scheduler.
    if (reviewCheck && !rejections.size) return [];
    throw rejection(rejections.values().next().value);
  }
  const replaced = new Set(additions.map(n=>n.round));
  // A separate store keeps the original automatic and hand-curated files intact.
  const unchanged = source.filled.filter(n=>!replaced.has(n.round));
  await writeData(pathFor(id),[...unchanged,...additions]);
  return reviewCheck ? [...replaced] : additions.length;
}
