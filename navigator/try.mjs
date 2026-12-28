// One foreground trial on an explicitly named, trusted host. SSH carries
// pairing and cleanup only. The navigation path has no network dependency.
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';

const [, , host, seconds='600', thread]=process.argv;
if (process.platform!=='darwin' || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,126}$/.test(host || '') ||
    !/^\d+$/.test(seconds) || +seconds<30 || +seconds>1800 || process.argv.length>5 ||
    (thread!==undefined && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(thread))) {
  console.error('Usage on macOS: node navigator/try.mjs trusted-ssh-alias [30..1800 seconds] [thread-uuid]');
  process.exit(2);
}
const pair={secret:randomBytes(32).toString('hex'),expires:Date.now()+seconds*1000,thread};
const command=[
  'set -eu',
  'set -- "${CODEX_HOME:-$HOME/.codex}"/plugins/cache/thread-atlas/timeline/[0-9]*/pair.mjs',
  '[ "$#" -eq 1 ] && [ -f "$1" ] && [ ! -L "$1" ] || { echo "Install a pairing-capable Timeline on Linux first." >&2; exit 2; }',
  'if [ -x "$HOME/.local/libexec/thread-atlas/node" ]; then exec "$HOME/.local/libexec/thread-atlas/node" "$1"; fi',
  'exec node "$1"'
].join('\n');
async function remote(op) {
  const ssh=spawn('ssh',['-T','-o','BatchMode=yes','-o','ConnectTimeout=8',
    '-o','ClearAllForwardings=yes','-o','ForwardAgent=no','-o','ForwardX11=no',host,command],
    {stdio:['pipe','ignore','inherit'],timeout:15000});
  const closed=once(ssh,'close');
  ssh.stdin.on('error',()=>{}); // The exit code reports a refused connection.
  ssh.stdin.end(JSON.stringify({op,pair})+'\n');
  const [code]=await closed;
  if (code!==0) throw Error('SSH '+op+' failed');
}

const binary=fileURLToPath(new URL('./build/atlas-navigator',import.meta.url));
const helper=spawn(binary,[],{stdio:['pipe','pipe','inherit']});
const lines=createInterface({input:helper.stdout});
const stop=()=>{if (helper.exitCode===null && !helper.killed) helper.kill('SIGTERM');};
for (const sig of ['SIGINT','SIGTERM','SIGHUP']) process.on(sig,stop);
let attempted=false;
try {
  const exit=once(helper,'close').then(([code])=>code);
  const first=once(lines,'line').then(([line])=>line);
  helper.stdin.on('error',()=>{});
  helper.stdin.end(JSON.stringify(pair)+'\n');
  const status=await Promise.race([first,exit]);
  if (status!=='ready') throw Error('Helper unavailable ('+status+'). Check Codex and Accessibility.');
  lines.on('line',s=>console.log(s));
  attempted=true;
  await remote('open');
  if (helper.exitCode===null && !helper.killed) console.log('Paired. Refresh the remote timeline. Ctrl+C ends this trial.');
  if (await exit!==0) throw Error('Helper stopped unexpectedly.');
} catch (error) {
  console.error(error.code==='ENOENT'?'Build the helper first and check ssh on PATH.':error.message);
  process.exitCode=1;
} finally {
  stop();
  if (attempted) {
    try {await remote('close');}
    catch {
      console.error('Could not confirm cleanup. Pair expires at '+new Date(pair.expires).toISOString());
      process.exitCode=1;
    }
  }
}
