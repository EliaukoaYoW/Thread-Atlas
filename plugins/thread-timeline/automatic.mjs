import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { home } from './transcript.mjs';
import { states } from './summary.mjs';
import { requestSignature } from './turn-data.mjs';
import { readSemantics, skipRecording } from './semantics.mjs';
export { isBatchRequest, skipRecording } from './semantics.mjs';
import { titleIssue } from './title.mjs';

export const data = process.env.PLUGIN_DATA || join(home,'thread-timeline');
// Only the trusted companion writes the one-turn marker. All summary data
// stays in this plugin's existing private directory across upgrades.
const activePath = id => join(home,'thread-timeline','activation',id+'.json');
const recordsPath = id => join(data, id + '.automatic.json');

export async function loadData(path, fallback) {
  try { return JSON.parse(await readFile(path,'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

export async function writeData(path, value) {
  await mkdir(dirname(path),{mode:0o700,recursive:true});
  const temp = path + '.' + randomUUID();
  await writeFile(temp,JSON.stringify(value),{mode:0o600,flag:'wx'});
  await rename(temp,path);
}

export const activeFor = id => loadData(activePath(id),null);
export const recordsFor = id => loadData(recordsPath(id),[]);

// A draft is bound to the live thread and the pending user message, not to a
// model-provided offset. The view only promotes it after task_complete.
export async function record(id, turns, args) {
  const {question, state, continues} = args;
  const last = turns.at(-1);
  const active = await activeFor(id);
  if (!last?.pending || !last.turnId || last.turnId !== active?.turnId ||
      (active.requiresImage && !last.hasImage) || skipRecording(last.question))
    throw new Error('本轮没有匹配的自动整理请求，仍使用本地摘要。');
  const previous = turns.at(-2);
  const link = continues && previous?.turnId && !previous.pending && !previous.aborted;
  const problem = titleIssue(question,link ? [previous,last] : [last]);
  if (problem) throw new Error(problem);
  if (typeof continues !== 'boolean' || !states.slice(0,-1).includes(state) || state === '已中断')
    throw new Error('自动摘要的内容或状态无效。');
  const fields = readSemantics(args);
  const rows = await recordsFor(id);
  const existing = rows.find(r => r.turnId === last.turnId);
  const note = {
    turnId:last.turnId, request:requestSignature(last),
    previous:link ? previous.turnId : null,
    question,...fields,state
  };
  if (existing?.request === note.request) return; // retries must not overwrite a recorded decision
  const valid = new Set(turns.map(t => t.turnId));
  await writeData(recordsPath(id),[...rows.filter(r => valid.has(r.turnId) && r.turnId !== last.turnId),note]);
  return active;
}
