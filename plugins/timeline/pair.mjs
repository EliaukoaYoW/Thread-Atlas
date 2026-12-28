// Standalone Linux CLI for the optional developer trial. This is deliberately
// not an MCP tool. A panel cannot initiate pairing or choose an SSH host.
import { mkdir, realpath, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { pairFile, privatePair, validPair } from './navigator.mjs';

export async function updatePair(home,{op,pair}) {
  if (!validPair(pair) || !['open','close'].includes(op)) throw Error();
  const path=join(home,pairFile);
  const lock=path+'.lock';
  await mkdir(lock,{mode:0o700});
  try {
    const prior=await privatePair(home);
    if (op==='close') {
      // A delayed close must never tear down a later session.
      if (prior?.secret===pair.secret) await unlink(path);
      return;
    }
    const now=Date.now();
    if (pair.expires<=now || pair.expires-now>1800000) throw Error();
    if (prior && prior.expires<=now) await unlink(path);
    await writeFile(path,JSON.stringify(pair),{mode:0o600,flag:'wx'});
  } finally {await rmdir(lock);}
}
async function run() {
  if (process.platform!=='linux' || process.stdin.isTTY) throw Error();
  let input='';
  for await (const chunk of process.stdin) {
    input+=chunk;
    if (input.length>512) throw Error();
  }
  await updatePair(process.env.CODEX_HOME || join(homedir(),'.codex'),JSON.parse(input));
}
if (process.argv[1] && pathToFileURL(await realpath(process.argv[1])).href===import.meta.url) run().catch(()=>{
  console.error('Pairing unavailable. Check the host, clock, permissions or an existing trial.');
  process.exitCode=1;
});
