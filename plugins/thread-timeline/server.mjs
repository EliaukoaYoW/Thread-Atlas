// Stable stdio entrypoint. A compatible install may replace the version
// directory while the desktop still holds this process and its open panels.
import { createInterface } from 'node:readline';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { dirname, basename, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { home } from './transcript.mjs';

const initial=dirname(fileURLToPath(import.meta.url));
const parent=dirname(initial);
const release=/^\d+\.\d+\.\d+$/;
const installed=release.test(basename(initial)) &&
  await realpath(join(home,'plugins/cache/thread-atlas/thread-timeline')).catch(()=>null)===parent;
const read=(root,name)=>readFile(join(root,name),'utf8');
const entry=await read(initial,'server.mjs');
const config=await read(initial,'mcp.json');
const hash=text=>createHash('sha256').update(text).digest('hex').slice(0,20);

async function panelStamp(root) {
  const s=await lstat(join(root,'panel.html'),{bigint:true});
  if (!s.isFile() || s.size>1024*1024) throw Error('invalid panel');
  return [s.ino,s.mtimeNs,s.size].join(':');
}

async function load(root,stamp) {
  const {version,name}=JSON.parse(await read(root,'plugin.json'));
  if (name!=='thread-timeline' || !release.test(version) || (installed && version!==basename(root)))
    throw Error('invalid release');
  const source=await read(root,'panel.html');
  if (!source.includes('id="timeline-view"') || !source.includes('id="timeline-shell"') ||
      !source.includes('data-build="dev"') || !source.includes('</html>'))
    throw Error('incomplete panel');
  const build=version+'-'+hash(source);
  const html=source.replace('data-build="dev"','data-build="'+build+'"');
  const runtime=await import(pathToFileURL(join(root,'runtime.mjs')).href);
  if (typeof runtime.dispatch!=='function' || typeof runtime.dispose!=='function') throw Error('incompatible runtime');
  return {root,stamp,runtime,view:{build,html}};
}

let current=await load(initial,await panelStamp(initial));
async function replacement() {
  // Only follow an actual cache replacement in this local marketplace.
  // Never select the highest sibling, follow a symlink or accept an input path.
  const dirs=(await readdir(parent,{withFileTypes:true})).filter(d=>d.isDirectory() && release.test(d.name));
  if (dirs.length!==1) throw Error('ambiguous install');
  const root=join(parent,dirs[0].name);
  if (await realpath(root)!==root || await read(root,'server.mjs')!==entry || await read(root,'mcp.json')!==config)
    throw Error('incompatible entrypoint');
  const files=await readdir(root,{withFileTypes:true});
  if (files.some(f=>f.isSymbolicLink())) throw Error('unexpected link');
  return root;
}

async function checkInstall() {
  let root=current.root;
  try {
    let stamp;
    try { stamp=await panelStamp(root); }
    catch (error) {
      if (!installed || error.code!=='ENOENT') throw error;
      root=await replacement();
      stamp=await panelStamp(root);
    }
    if (current.root!==root || current.stamp!==stamp) {
      const next=await load(root,stamp);
      if (next.runtime!==current.runtime) {
        if (installed) process.chdir(root);
        current.runtime.dispose();
      }
      current=next;
    }
    delete current.view.stale;
  } catch {
    // A partial update must not empty an open panel or interrupt a write.
    current.view.stale=true;
  }
}

for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let request;
  try {
    request = JSON.parse(line);
    if (request.id == null) continue;
    // Requests are serialized. Switch only between calls, never mid-write.
    if (request.method==='resources/read' || request.method==='tools/call') await checkInstall();
    const result = await current.runtime.dispatch(request.method, request.params ?? {},current.view);
    console.log(JSON.stringify({ jsonrpc: '2.0', id: request.id, result }));
  } catch (e) {
    console.log(JSON.stringify({ jsonrpc: '2.0', id: request?.id ?? null,
      error: { code: request ? e.code || -32603 : -32700, message: 'Invalid MCP request' } }));
  }
}
current.runtime.dispose();
