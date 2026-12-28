import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, delimiter, dirname, isAbsolute, join, resolve } from 'node:path';

export const workerArgs=['app-server','--listen','stdio://','-c','forced_login_method="chatgpt"',
  '--disable','plugins','--disable','apps'];
export const threadOptions={ephemeral:true,isolatedDynamicTools:true,dynamicTools:[],
    environments:[],modelProvider:'openai',model:'gpt-6.1-sol',approvalPolicy:'never',sandbox:'read-only'};
export function confirmsIsolation(r) {
  return r?.isolatedDynamicTools===true && r.thread?.ephemeral===true && r.modelProvider==='openai' &&
    r.sandbox?.type==='readOnly' && r.instructionSources?.length===0 && r.thread.environments?.length===0;
}

function executable(path) {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch { return false; }
}

// Resolve once per invocation, never via a shell, project-relative PATH or
// transcript data. An explicit location must not fall back to a different CLI.
export function findCodex({
  env=process.env, platform=process.platform, userHome=homedir(),
  node=process.execPath, cwd=process.cwd(), check=executable
}={}) {
  const specified=env.CODEX_BINARY;
  if (specified && specified!=='codex') {
    if (!isAbsolute(specified) || !check(specified))
      throw Error('CODEX_BINARY 必须指向可执行的 Codex CLI 绝对路径。');
    return specified;
  }
  const hint=env.TIMELINE_CLI_HINT;
  if (!specified && hint && isAbsolute(hint) && check(hint)) return hint;
  const dirs=new Set();
  if (platform==='darwin' && !specified) {
    // An installer may be using a bundled Node from a relocated application.
    let parent=dirname(node);
    while (dirname(parent)!==parent && basename(parent)!=='Resources') parent=dirname(parent);
    const resources=[];
    if (basename(parent)==='Resources' && basename(dirname(parent))==='Contents')
      resources.push(parent);
    for (const root of ['/Applications',join(userHome,'Applications')])
      for (const app of ['ChatGPT.app','Codex.app'])
        resources.push(join(root,app,'Contents','Resources'));
    for (const root of resources) {
      dirs.add(join(root,'codex-cli','bin'));
      dirs.add(root);
    }
  }
  for (const dir of (env.PATH||'').split(delimiter))
    if (isAbsolute(dir) && resolve(dir)!==resolve(cwd)) dirs.add(dir);
  if (!specified && platform!=='win32') {
    for (const dir of ['/opt/homebrew/bin','/usr/local/bin',join(userHome,'.local/bin'),'/usr/bin']) dirs.add(dir);
  }
  for (const dir of dirs) {
    const file=join(dir,platform==='win32'?'codex.exe':'codex');
    if (check(file)) return file;
  }
  throw Error('未找到 Codex CLI。请安装桌面版或 Codex CLI，或用 CODEX_BINARY 指定绝对路径。');
}

// A CLI installed by npm may start with /usr/bin/env node. Inherit neither
// the full shell environment nor its search path in a background model job.
export function workerEnv(home,tmp,env=process.env) {
  const base={HOME:env.HOME || homedir(),CODEX_HOME:home,TMPDIR:tmp,LANG:'en_US.UTF-8'};
  if (process.platform==='win32') {
    const root=env.SystemRoot || 'C:\\Windows';
    return {...base,SystemRoot:root,USERPROFILE:env.USERPROFILE||homedir(),TEMP:tmp,TMP:tmp,
      PATH:[dirname(process.execPath),join(root,'System32'),root].join(delimiter)};
  }
  return {...base,PATH:[dirname(process.execPath),'/usr/bin','/bin'].join(delimiter)};
}
