import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('./reveal-mac.js',import.meta.url));
const statuses = new Set(['prepared','revealed','permission','ambiguous','inactive',
  'not-ready','not-loaded','page-limit','history-loading','timeout','no-scroll','unavailable',
  'empty-page','stale-rows','row-order','no-anchor','text-mismatch','no-edge','unstable-page','page-gap']);
const launch = () => spawn('/usr/bin/osascript',['-l','JavaScript',script],{stdio:['pipe','pipe','ignore']});

// One helper per MCP process, only during a short burst of interaction.
// A blank line prepares the window. Only a click supplies a search phrase.
// Never use argv, a shell, temporary files, or logs for message text.
export function createMacLocator({start=launch,idleMs=20000,timeoutMs=8500}={}) {
  let current,closing;
  function retire(worker,reason='unavailable') {
    if (!worker || worker.closed) return;
    worker.closed=true;
    if (current===worker) current=null;
    clearTimeout(worker.timer);
    worker.resolve?.(reason);
    worker.resolve=null;
    // EOF lets the JXA finally block restore the original UI state.
    if (worker.child.exitCode===null && !worker.child.signalCode) {
      // Let the owning process restore AXEnhancedUserInterface before a
      // replacement observes the flag. Never overlap two real helpers.
      if (worker.child.pid) {
        closing=new Promise(resolve=>worker.child.once('close',()=>{closing=null;resolve();}));
      }
      const guard=setTimeout(()=>worker.child.kill('SIGKILL'),1500);
      guard.unref();
      worker.child.once('close',()=>clearTimeout(guard));
    }
    worker.child.stdin.end();
  }
  function open() {
    const child=start();
    const worker={child,count:0,steps:0,born:Date.now()};
    const failed=()=>retire(worker);
    child.on('error',failed);
    child.stdin.on('error',failed);
    child.stdout.on('error',failed);
    child.once('close',failed);
    const output=createInterface({input:child.stdout,crlfDelay:Infinity});
    output.on('line',line=>{
      const progress=/^(page-limit|history-loading|followup):([1-9]\d{0,8})$/.exec(line);
      if (!worker.resolve || (!progress && !statuses.has(line))) return failed();
      clearTimeout(worker.timer);
      worker.resolve(progress ? {status:progress[1],near:Number(progress[2])} : line);
      worker.resolve=null;
      // Count completed jumps, not warmups and intermediate page responses.
      // Defer normal rotation until the end of a jump. Retain a hard limit
      // for a lost panel or a continuous sequence of abandoned requests.
      const age=Date.now()-worker.born;
      if (line!=='prepared') worker.steps++;
      if (!progress && line!=='prepared') worker.count++;
      if (['inactive','permission','unavailable','not-ready','timeout'].includes(line) ||
          worker.steps>=240 || age>=180000 ||
          (!progress && line!=='prepared' && (worker.count>=40 || age>=90000))) return retire(worker);
      worker.timer=setTimeout(()=>retire(worker),idleMs);
      worker.timer.unref();
    });
    return worker;
  }
  async function request(phrase='',guide) {
    if (start===launch && process.platform!=='darwin') return 'unsupported';
    if (closing) {
      let timer;
      try {
        await Promise.race([closing,new Promise(resolve=>{timer=setTimeout(resolve,1800);})]);
      } finally { clearTimeout(timer); }
      if (closing) return 'unavailable';
    }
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
