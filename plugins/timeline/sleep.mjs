import { watch } from 'node:fs';
import { lstat } from 'node:fs/promises';
import { basename, join } from 'node:path';

// The App bridge is request/response. Never hold its serial queue open.
// A file event retires the idle ticket immediately. A quiet renewal checks
// the active segment, with occasional metadata audits for lost events.
const firstCheck=30_000, quietCheck=60_000, expiry=90_000, audit=300_000;
const maxPanels=4;
async function metadata(dir,names) {
  const stamps=await Promise.all([...names].map(async name=>{
    try {
      const {ino,size,mtimeMs}=await lstat(join(dir,name));
      return [ino,size,mtimeMs];
    } catch(e) {
      if (e.code!=='ENOENT') throw e;
      return null;
    }
  }));
  return JSON.stringify(stamps);
}
export function createSleep({dir,listen=watch,clock=Date.now,stat=lstat,inspect=metadata}) {
  let retryDirectory=0;
  const active=new Map();
  function close(slot) {
    if (!slot || active.get(slot.token)!==slot) return;
    active.delete(slot.token);
    clearTimeout(slot.timer);
    for (const watcher of slot.handles) watcher.close();
  }
  function release(id,token) {
    const slot=active.get(token);
    if (slot?.id===id) close(slot);
  }
  function renew(slot) {
    clearTimeout(slot.timer);
    slot.until=clock()+expiry;
    slot.timer=setTimeout(()=>close(slot),expiry);
    slot.timer.unref();
  }
  function observe(slot,path,matches,lost=()=>close(slot)) {
    const handle=listen(path,{persistent:false},(event,file)=>{
      if (file==null || matches(String(file))) close(slot);
    });
    slot.handles.push(handle);
    handle.on('error',lost);
    handle.on('close',lost);
  }
  // Register before reading summaries/settings, and check for an append
  // between the reader's last stat and the listener registration.
  async function begin(id,token,stamp) {
    if (!stamp) return;
    close(active.get(token));
    if (active.size>=maxPanels) close(active.values().next().value);
    const slot={id,token,stamp,handles:[],since:clock()};
    active.set(token,slot);
    renew(slot);
    try {
      observe(slot,stamp.file,()=>true);
      const names=slot.names=new Set([id+'.json',id+'.automatic.json',id+'.backfill.json',id+'.topics.json',id+'.topic-access.json','preferences.json','background.json']);
      // macOS can support a file watch while denying directory events.
      // Only inspect this thread's own files and the two profile switches.
      const fallback=()=>{
        if (active.get(token)!==slot) return;
        slot.fallback=true;
        retryDirectory=clock()+audit;
      };
      if (clock()<retryDirectory) slot.fallback=true;
      else {
        try { observe(slot,dir,name=>names.has(name) || name===basename(dir),fallback); }
        catch { fallback(); }
      }
      slot.files=await inspect(dir,names);
      return slot;
    } catch {
      close(slot); // Unsupported filesystems keep the normal polling path.
    }
  }
  async function valid(slot) {
    const {file,ino,mtimeMs,size}=slot.stamp;
    try {
      const s=await stat(file);
      if (s.isFile() && s.ino===ino && s.size===size && s.mtimeMs===mtimeMs) {
        slot.auditAt=clock()+audit;
        return active.get(slot.token)===slot;
      }
    } catch { /* Wake and let the reader locate the current file again. */ }
    close(slot);
    return false;
  }
  function delay(slot) {
    const now=clock();
    return Math.max(1,Math.min(slot.due-now,now-slot.since<firstCheck ? firstCheck : quietCheck));
  }
  async function enter(slot,{revision,allow,review,due}) {
    if (!slot) return;
    if (!(due>clock()+12_000) || !await valid(slot)) return close(slot);
    Object.assign(slot,{revision,allow,review,due});
    return delay(slot);
  }
  async function peek(id,token,revision,allow) {
    const slot=active.get(token);
    if (!slot || slot.id!==id) return;
    const now=clock();
    if (slot.revision!==revision || slot.allow!==allow || now>=slot.due || now>=slot.until || now<slot.since)
      return close(slot);
    // A new edit segment doesn't append to the file we're watching.
    if (slot.stamp.isCurrent) {
      try { if (!await slot.stamp.isCurrent()) return close(slot); }
      catch { return close(slot); }
      if (active.get(token)!==slot) return;
    }
    const auditDue=now>=slot.auditAt;
    if (auditDue && !await valid(slot)) return;
    if (auditDue || slot.fallback) {
      try {
        if (await inspect(dir,slot.names)!==slot.files) return close(slot);
      } catch { return close(slot); }
      if (active.get(token)!==slot) return;
    }
    renew(slot);
    return {unchanged:true,review:slot.review,sleepMs:delay(slot)};
  }
  return {begin,enter,peek,release,clear(){for (const slot of active.values()) close(slot);}};
}
