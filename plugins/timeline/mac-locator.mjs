import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./reveal-mac.js',import.meta.url));
const statuses = new Set(['prepared','revealed','permission','ambiguous','inactive',
  'not-ready','not-loaded','page-limit','history-loading','timeout','no-scroll','unavailable']);
const launch = () => spawn('/usr/bin/osascript',['-l','JavaScript',script],{stdio:['pipe','pipe','ignore']});

// One helper per MCP process, only during a short burst of interaction.
// A blank line prepares the window. Only a click supplies a search phrase.
// Never use argv, a shell, temporary files, or logs for message text.
export function createMacLocator({start=launch,idleMs=20000,timeoutMs=8500}={}) {
  let current;
  function retire(worker,reason='unavailable') {
    if (!worker || worker.closed) return;
    worker.closed=true;
    if (current===worker) current=null;
    clearTimeout(worker.timer);
    worker.resolve?.(reason);
    worker.resolve=null;
    // EOF lets the JXA finally block restore the original UI state.
    worker.child.stdin.end();
    if (worker.child.exitCode===null && !worker.child.signalCode) {
      const guard=setTimeout(()=>worker.child.kill(),1500);
      guard.unref();
      worker.child.once('close',()=>clearTimeout(guard));
    }
  }
  function open() {
    const child=start();
    const worker={child,count:0,born:Date.now()};
    const failed=()=>retire(worker);
    child.on('error',failed);
    child.stdin.on('error',failed);
    child.stdout.on('error',failed);
    child.once('close',failed);
    const output=createInterface({input:child.stdout,crlfDelay:Infinity});
    output.on('line',line=>{
      const progress=/^(page-limit|history-loading):([1-9]\d{0,8})$/.exec(line);
      if (!worker.resolve || (!progress && !statuses.has(line))) return failed();
      clearTimeout(worker.timer);
      worker.resolve(progress ? {status:progress[1],near:Number(progress[2])} : line);
      worker.resolve=null;
      // Bound native allocations as well as idle lifetime.
      if (['inactive','permission','unavailable','not-ready','timeout'].includes(line) ||
          ++worker.count>=40 || Date.now()-worker.born>=90000) return retire(worker);
      worker.timer=setTimeout(()=>retire(worker),idleMs);
      worker.timer.unref();
    });
    return worker;
  }
  async function request(phrase='',guide) {
    if (start===launch && process.platform!=='darwin') return 'unsupported';
    // The MCP server dispatches serially. A concurrent caller must never share
    // the reply channel with an in-flight request.
    if (current?.resolve) return 'unavailable';
    const line=encodeURIComponent(phrase)+(guide?'\t'+JSON.stringify(guide):'')+'\n';
    const worker=current ??= open();
    clearTimeout(worker.timer);
    return new Promise(resolve=>{
      worker.resolve=resolve;
      worker.timer=setTimeout(()=>retire(worker,'timeout'),timeoutMs);
      worker.child.stdin.write(line);
    });
  }
  return {prepare:()=>request(),reveal:request,close:()=>retire(current)};
}

export const locator=createMacLocator();
