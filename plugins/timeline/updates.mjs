import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';

const repo='EliaukoaYoW/Thread-Atlas';
const releases='https://github.com/'+repo+'/releases';
const numeric=/^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;
const tagVersion=tag=>typeof tag==='string' && tag.startsWith('v') && numeric.test(tag.slice(1)) ? tag.slice(1) : null;
const networkError='无法连接 GitHub，请稍后重试。';
const assetError='发行包不完整或校验失败，已停止更新。';

export function compareVersions(a,b) {
  if (!numeric.test(a) || !numeric.test(b)) throw Error('无法识别版本号。');
  const left=a.split('.').map(Number),right=b.split('.').map(Number);
  for (let i=0;i<3;i++) if (left[i]!==right[i]) return Math.sign(left[i]-right[i]);
  return 0;
}

async function bytes(response,limit,onProgress) {
  if (response.status!==200 || !response.body || Number(response.headers.get('content-length'))>limit) {
    await response.body?.cancel();
    throw Error(assetError);
  }
  const chunks=[];
  let size=0;
  for await (const chunk of response.body) {
    size+=chunk.length;
    if (size>limit) throw Error(assetError);
    if (chunk.length) onProgress?.();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}

// No API credentials, client identifiers, local paths or thread data. The
// public release redirect works even when the REST API quota is exhausted.
export async function latestVersion(request=fetch) {
  let limited=false;
  try {
    const response=await request(releases+'/latest',{method:'HEAD',redirect:'manual',signal:AbortSignal.timeout(4200)});
    const location=response.headers.get('location');
    if ([301,302,303,307,308].includes(response.status) && location) {
      const url=new URL(location,releases+'/latest').href;
      const prefix=releases+'/tag/';
      const version=url.startsWith(prefix) && tagVersion(url.slice(prefix.length));
      if (version) return version;
    }
    limited=[403,429].includes(response.status);
  } catch { /* Fall back to the public stable release API. */ }
  let response;
  try {
    response=await request('https://api.github.com/repos/'+repo+'/releases/latest',
      {redirect:'error',signal:AbortSignal.timeout(4200)});
  } catch { /* Report a connectivity problem without exposing request internals. */ }
  if (response?.status===200) {
    try {
      const data=JSON.parse((await bytes(response,256*1024)).toString('utf8'));
      const version=tagVersion(data.tag_name);
      if (version && data.draft===false && data.prerelease===false) return version;
    } catch { /* Malformed or oversized responses cannot authorize installation. */ }
    throw Error('GitHub 返回的发行版本号无效。');
  }
  await response?.body?.cancel();
  if (response?.status===404) throw Error('暂未找到公开发行版。');
  limited ||= [403,429].includes(response?.status);
  throw Error(limited?'GitHub 暂时限制了访问，请稍后重试。':networkError);
}

export async function downloadRelease(version,request=fetch,platform=process.platform) {
  if (!numeric.test(version)) throw Error(assetError);
  const linux=platform==='linux' && compareVersions(version,'0.31.2')>=0;
  // Stay inside the panel's 120 s install timeout, leaving time for the CLI.
  const deadline=AbortSignal.timeout(linux?55000:25000);
  async function receive(name,limit,signal,progress) {
    const options={redirect:'manual',signal};
    let response=await request(releases+'/download/v'+version+'/'+name,options);
    if (linux && name==='thread-atlas-linux-update.zip.sha256' && response.status===404) {
      await response.body?.cancel();
      return null;
    }
    if ([302,303,307,308].includes(response.status)) {
      await response.body?.cancel();
      const url=new URL(response.headers.get('location'));
      if (!['https://release-assets.githubusercontent.com','https://objects.githubusercontent.com'].includes(url.origin) ||
          url.username || url.password) throw Error(assetError);
      progress?.();
      response=await request(url,options);
    }
    if (linux && (response.status===408 || response.status>=500)) {
      await response.body?.cancel();
      throw Error('temporary');
    }
    progress?.();
    return bytes(response,limit,progress);
  }
  // Retry a stalled or interrupted Linux transfer once. The same deadline
  // covers both files, retries and redirects. Never retry an integrity error.
  async function download(name,limit) {
    if (!linux) return receive(name,limit,deadline);
    for (let attempt=0;;attempt++) {
      const idle=new AbortController();
      const timer=setTimeout(()=>idle.abort(),18000);
      timer.unref();
      try {
        return await receive(name,limit,AbortSignal.any([deadline,idle.signal]),()=>timer.refresh());
      } catch (error) {
        if (deadline.aborted || attempt || error.message===assetError) throw error;
      } finally {clearTimeout(timer);}
    }
  }
  try {
    let name=linux?'thread-atlas-linux-update.zip':'thread-atlas.zip';
    let sum=await download(name+'.sha256',256);
    // Only an absent optional checksum can select the full installer.
    if (sum===null) {
      name='thread-atlas.zip';
      sum=await download(name+'.sha256',256);
    }
    const match=/^([0-9a-f]{64}) [ *]([a-z-]+\.zip)\r?\n?$/i.exec(sum.toString('utf8'));
    if (!match || match[2]!==name) throw Error(assetError);
    const digest=match[1];
    const zip=await download(name,8*1024*1024);
    if (createHash('sha256').update(zip).digest('hex')!==digest.toLowerCase()) throw Error(assetError);
    return zip;
  } catch (error) {
    if (error.message===assetError) throw error;
    if (linux && (deadline.aborted || ['AbortError','TimeoutError'].includes(error.name)))
      throw Error('Linux 下载超时，仍保留原版本。请检查服务器到 GitHub 发布附件的连接后重试。');
    throw Error('下载失败，请重新检查更新。');
  }
}

// Only the official, installer-managed cache may replace itself. A development
// marketplace can compare releases, but never migrate to the public channel.
export async function managed(home,version,root=fileURLToPath(new URL('.',import.meta.url))) {
  try {
    const base=await realpath(home);
    const market=join(base,'timeline-install','thread-atlas');
    if (await realpath(root)!==join(base,'plugins/cache/thread-atlas/timeline',version) ||
        await realpath(market)!==market || !(await lstat(join(market,'.timeline-install.json'))).isFile()) return false;
    const state=JSON.parse(await readFile(join(market,'.timeline-install.json'),'utf8'));
    return state.id==='timeline@thread-atlas' && state.version===version;
  } catch { return false; }
}

export function createUpdates({home,version,name,latest=latestVersion,canInstall=managed,
    download=downloadRelease,install,now=Date.now}) {
  const development=name!=='timeline';
  const info={current:version,platform:process.platform,development};
  let offer;
  async function run(thread,params) {
    if (params?.action==='check' && Object.keys(params).length===1) {
      offer=null;
      const available=await latest();
      const order=compareVersions(available,version);
      const status=order>0?'available':order===0?'current':'ahead';
      const result={...info,status,latest:available};
      if (order>0 && !development && await canInstall(home,version)) {
        offer={thread,version:available,ticket:randomUUID(),expires:now()+600000};
        result.ticket=offer.ticket;
      }
      return result;
    }
    if (params?.action!=='install' || Object.keys(params).length!==2 || !offer ||
        params.ticket!==offer.ticket || thread!==offer.thread || now()>=offer.expires)
      throw Error('请重新检查版本后再更新。');
    const next=offer.version;
    offer=null;
    if (!await canInstall(home,version)) throw Error('安装来源或版本已改变，请刷新时间线。');
    const zip=await download(next);
    try {
      const update=install || (await import('./install-update.mjs')).installUpdate;
      await update({home,version,next,zip});
    } catch (e) {
      throw Error(e.updateMessage || '安装未完成，请检查插件版本后重试。');
    }
    return {status:'installed',version:next};
  }
  return {info,run};
}
