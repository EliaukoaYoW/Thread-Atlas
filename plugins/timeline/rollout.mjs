import { constants } from 'node:fs';
import { lstat, open, readdir, realpath } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, sep } from 'node:path';

const filename=/^rollout-.+-([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12})(?:_([\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}))?\.jsonl$/i;
export const isEdit=file=>!!filename.exec(basename(file))?.[2];
const matches=(name,id)=>filename.exec(name)?.[1]===id;

// An edit can leave the old file unchanged. Codex's own pointer wins over
// timestamps (including when the client switches back to an older branch).
async function indexed(root,id) {
  const dbFile=join(root,'state_5.sqlite');
  if (!(await lstat(dbFile).catch(()=>null))?.isFile()) return;
  let db;
  try {
    const Database=process.getBuiltinModule?.('node:sqlite')?.DatabaseSync;
    if (!Database) return;
    db=new Database(dbFile,{readOnly:true,allowExtension:false});
    return db.prepare('SELECT rollout_path FROM threads WHERE id = ?').get(id)?.rollout_path;
  } catch { /* Older Node, unavailable index or a different Codex schema. */ }
  finally { db?.close(); }
}

async function entries(dir) {
  try {return await readdir(dir,{withFileTypes:true});}
  catch(e) {if (e.code==='ENOENT') return []; throw e;}
}

// Older runtimes have no SQLite. Walk calendar names newest first and stop
// at the matching session. An edit may be days after the UUIDv7 creation date.
async function* segments(dir,id,first,depth=0) {
  const names=(await entries(dir)).filter(e=>depth===3
    ? e.isFile() && matches(e.name,id)
    : e.isDirectory() && (depth===0 ? /^\d{4}$/ : /^\d{2}$/).test(e.name)
      && (!first || e.name>=first[depth])).map(e=>e.name).sort().reverse();
  for (const name of names) {
    const path=join(dir,name);
    if (depth===3) yield path;
    else yield* segments(path,id,name===first?.[depth] ? first : null,depth+1);
  }
}

function files(root,id) {
  const stamp=parseInt(id.replaceAll('-','').slice(0,12),16);
  const first=new Date(stamp-86400000).toISOString().slice(0,10).split('-');
  return segments(join(root,'sessions'),id,first);
}

export async function locate(id,root) {
  const file=await indexed(root,id);
  if (file) {
    const sessions=join(root,'sessions');
    const parts=relative(sessions,file).split(sep);
    if (!isAbsolute(file) || parts.length!==4 || !/^\d{4}-\d{2}-\d{2}$/.test(parts.slice(0,3).join('-')) ||
        !matches(parts[3],id) || await realpath(dirname(file))!==join(await realpath(sessions),...parts.slice(0,3)))
      throw new Error('会话索引与本地记录不匹配。');
    return file;
  }
  for await (const candidate of files(root,id)) return candidate;
  throw new Error('找不到当前会话的本地记录。请确认此对话在本机运行且已保存。');
}

// history_base.thread_id names the original thread or the suffix of an
// earlier edit. Only calendar entries already matched to this thread may
// supply a parent. A timestamp or a coincidentally valid newline is not an ID.
export function history(root,id,file) {
  const paths=files(root,id);
  const seen=new Set([filename.exec(basename(file))?.[2]?.toLowerCase()]);
  const byId=new Map();
  return async (parent,end)=>{
    const invalid='找不到编辑前的会话边界，请稍后刷新时间线。';
    const key=parent.toLowerCase();
    if (seen.has(key)) throw new Error('编辑记录中出现循环引用。');
    seen.add(key);
    // Reuse one directory iterator. A branch may skip intermediate edits,
    // and multiple edits can have the same wall-clock timestamp.
    while (!byId.has(key)) {
      const {value:candidate,done}=await paths.next();
      if (done) throw new Error(invalid);
      const suffix=filename.exec(basename(candidate))[2]?.toLowerCase();
      if (candidate===file || suffix===id) continue;
      byId.set(suffix || id,candidate);
    }
    const candidate=byId.get(key);
    const handle=await open(candidate,constants.O_RDONLY | constants.O_NOFOLLOW);
    try {
      const info=await handle.stat();
      if (!info.isFile() || end>info.size) throw new Error(invalid);
      const last=Buffer.alloc(1);
      await handle.read(last,0,1,end-1);
      if (last[0]!==10) throw new Error(invalid);
      return {file:candidate,ino:info.ino,offset:0};
    } finally {await handle.close();}
  };
}
