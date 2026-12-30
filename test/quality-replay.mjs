// Opt-in, aggregate-only local replay. Run from a source checkout with
// PLUGIN_DATA=<existing data dir> CODEX_THREAD_ID=<id> node test/quality-replay.mjs 118
// An optional second integer simulates a not-yet-filled round in memory.
// No scheduler, model, plugin service, transcript export or file writes.
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {createReader} from '../plugins/timeline/transcript.mjs';
import {sources,coverage} from '../plugins/timeline/backfill.mjs';
import {preferences} from '../plugins/timeline/preferences.mjs';
import {entriesFor} from '../plugins/timeline/summary.mjs';
import {topicsFor} from '../plugins/timeline/overview.mjs';
import {members,fingerprint,turnSignature} from '../plugins/timeline/turn-data.mjs';

export function replayMetrics(turns,source,grouping,omit) {
  const snapshot={...source,filled:source.filled.filter(n=>n.round<=turns.length && n.round!==omit)};
  const index=coverage(turns,snapshot);
  const cards=entriesFor(turns,index,grouping);
  const rounds=cards.flatMap(members);
  assert.deepEqual([...new Set(rounds)].sort((a,b)=>a-b),turns.map((_,i)=>i+1),'Missing rounds');
  const assigned=cards.flatMap(card=>members(card).map(n=>[n,card.slots?.[n]??0]));
  const expected=turns.flatMap((_,i)=>(index.plans.get(i+1) || [{slot:0}]).map(p=>[i+1,p.slot]));
  const order=([a,b],[c,d])=>a-c || b-d;
  assert.deepEqual(assigned.sort(order),expected.sort(order),'Missing or repeated issue within a turn');
  const groups=topicsFor(cards.filter(n=>members(n).every(r=>!turns[r-1].index?.sensitive)));
  const pending=cards.filter(n=>n.state==='待跟进');
  const merged=cards.filter(n=>members(n).length>1);
  const joints=merged.flatMap(n=>[n.action,n.outcome]).reduce((total,text)=>
    total+((text||'').match(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu)?.length||0),0);
  return {
    fingerprint:fingerprint([turns.map(turnSignature),snapshot,grouping]).slice(0,16),
    rounds:turns.length,missing:index.missing.length,cards:cards.length,
    follow:pending.length,emptyFollow:pending.filter(n=>!n.remaining?.trim()).length,
    topics:groups.length,singletons:groups.filter(g=>g.starts.length===1).length,
    longest:Math.max(0,...cards.map(n=>members(n).length)),
    sevenOrMore:merged.filter(n=>members(n).length>=7).map(members),joints,
    rationale:cards.filter(n=>n.rationale).length,evolution:cards.filter(n=>n.evolution).length,
    decisions:cards.filter(n=>n.rationale || n.evolution).length
  };
}

if (process.argv[1]===fileURLToPath(import.meta.url) && process.argv[2] && !process.env.NODE_TEST_CONTEXT) {
  const id=process.env.CODEX_THREAD_ID,limit=Number(process.argv[2]),omit=Number(process.argv[3]||0);
  assert.ok(process.env.PLUGIN_DATA && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id||''),
    'Set PLUGIN_DATA and CODEX_THREAD_ID to select a local timeline');
  assert.ok(Number.isSafeInteger(limit) && limit>0 && Number.isSafeInteger(omit) && omit>=0 && omit<=limit);
  const turns=(await createReader()(id)).slice(0,limit);
  assert.equal(turns.length,limit,'Not enough turns');
  const source=await sources(id);
  assert.ok(source.automatic.length || source.filled.length || source.saved.length,'No summaries in selected directory');
  const {grouping}=await preferences();
  console.log(JSON.stringify(replayMetrics(turns,source,grouping,omit)));
}
