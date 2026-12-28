import { join } from 'node:path';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

async function contents(dir) {
  try { return await readdir(dir); }
  catch (e) { if (e.code==='ENOENT') return []; throw e; }
}

// Decide once, before the first preference or review write. Existing profiles
// without a switch predate default-on. A CLI status check remains read-only.
export async function backgroundMode(dir,home,initialize=false,onFirstUse) {
  const file=join(dir,'background.json');
  const read=async()=>JSON.parse(await readFile(file,'utf8'))?.enabled===true;
  try { return await read(); }
  catch (e) { if (e.code!=='ENOENT') return false; }
  try {
    const enabled=!(await contents(dir)).some(name=>name!=='.DS_Store' && name!=='overview') &&
      !(await contents(join(home,'thread-timeline','activation'))).length &&
      !(await contents(join(home,'plugins/cache/timeline-local/timeline-auto'))).length;
    if (!initialize) return enabled;
    await mkdir(dir,{recursive:true,mode:0o700});
    // Never overwrite an explicit choice made in another process.
    try { await writeFile(file,JSON.stringify({enabled}),{flag:'wx',mode:0o600}); }
    catch (e) { if (e.code==='EEXIST') return await read(); throw e; }
    if (enabled) onFirstUse?.();
    return enabled;
  } catch { return false; }
}
