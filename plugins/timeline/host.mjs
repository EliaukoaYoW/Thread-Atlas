import { readFileSync, readlinkSync, statSync } from 'node:fs';
import { basename, isAbsolute } from 'node:path';

export const networkKeys=Object.freeze([
  'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY',
  'http_proxy','https_proxy','all_proxy','no_proxy',
  'CODEX_CA_CERTIFICATE','SSL_CERT_FILE'
]);

// /proc uses NUL separators. Only decode values for keys we actually use.
// In particular, a proxy URL may contain '=' and credentials.
function networkSettings(bytes) {
  const env={};
  try {
    for (let start=0;start<bytes.length;) {
      const zero=bytes.indexOf(0,start);
      const end=zero<0 ? bytes.length : zero;
      const entry=bytes.subarray(start,end);
      const sep=entry.indexOf(61);
      if (sep>0 && sep<=32) {
        const key=entry.toString('utf8',0,sep);
        if (networkKeys.includes(key)) env[key]=entry.toString('utf8',sep+1);
      }
      start=end+1;
    }
    return env;
  } finally { bytes.fill(0); }
}

// Read only the direct, same-user Codex parent at job start. Never walk the
// process tree or expose /proc errors or the host environment to the panel.
export function linuxHost({
  platform=process.platform, parent=()=>process.ppid, uid=process.getuid?.(),
  stat=statSync, readlink=readlinkSync, read=readFileSync
}={}) {
  if (platform!=='linux') return {};
  try {
    const pid=parent();
    if (!Number.isSafeInteger(pid) || pid<=1) return {};
    const root='/proc/'+pid;
    if (stat(root).uid!==uid) return {};
    const exe=readlink(root+'/exe');
    const cli=exe.replace(/ \(deleted\)$/,'');
    if (!isAbsolute(cli) || basename(cli)!=='codex') return {};
    const env=networkSettings(read(root+'/environ'));
    if (parent()!==pid || readlink(root+'/exe')!==exe) return {};
    // If an upgrade unlinked this binary, try its replacement at the original
    // path. Candidate discovery will skip it if it no longer exists.
    return {cli,env};
  } catch { return {}; }
}
