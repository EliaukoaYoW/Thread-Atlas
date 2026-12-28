import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { compareVersions, createUpdates, downloadRelease, latestVersion, managed } from '../plugins/timeline/updates.mjs';

const base='https://github.com/EliaukoaYoW/Thread-Atlas/releases';
const redirect=location=>new Response(null,{status:302,headers:{location}});
const check={action:'check'};
const apply=ticket=>({action:'install',ticket});
const options={version:'0.29.0',name:'timeline',canInstall:async()=>true,latest:async()=>'0.30.0'};

test('only stable numeric releases are compared, component by component',()=>{
  assert.equal(compareVersions('0.9.10','0.10.0'),-1);
  assert.equal(compareVersions('1.0.0','0.99.99'),1);
  assert.equal(compareVersions('0.29.1','0.29.1'),0);
  for (const v of ['0.0.0-beta','v0.1','1.2.03','1.2.3/other']) assert.throws(()=>compareVersions(v,'0.1.2'));
});

test('checks are manual and use only the fixed release endpoint without thread data',async()=>{
  const calls=[];
  const updates=createUpdates({...options,latest:()=>latestVersion(async(url,opts)=>{
    calls.push({url,...opts});
    return redirect(base+'/tag/v0.29.0');
  })});
  assert.equal(updates.info.current,'0.29.0');
  assert.equal(calls.length,0);
  await assert.rejects(updates.run('secret',{...check,url:'https://example.org'}));
  const current=await updates.run('secret',check);
  assert.equal(current.status,'current');
  assert.equal(current.ticket,undefined);
  assert.equal(calls.length,1);
  const [{signal,...request}]=calls;
  assert.deepEqual(request,{url:base+'/latest',redirect:'manual',method:'HEAD'});
});

test('unknown redirects are never followed, and fallback excludes prereleases and drafts',async()=>{
  const fallback=data=>latestVersion(async url=>{
    if (url===base+'/latest') return redirect('https://example.org/tag/v8.0.0');
    assert.equal(url,'https://api.github.com/repos/EliaukoaYoW/Thread-Atlas/releases/latest');
    return Response.json({tag_name:'v0.30.0',draft:false,prerelease:false,...data});
  });
  assert.equal(await fallback({}),'0.30.0');
  for (const data of [{draft:true},{prerelease:true},{tag_name:'v1.2.3-rc'}])
    await assert.rejects(fallback(data),/无效/);
  await assert.rejects(latestVersion(async()=>new Response(null,{status:429})),/限制/);
  await assert.rejects(latestVersion(async()=>{throw Error('internal');}),/无法连接/);
});

test('development, unmanaged and ahead installations only compare releases',async()=>{
  for (const change of [{name:'thread-timeline'},{canInstall:async()=>false},{version:'0.31.0'}]) {
    const updates=createUpdates({...options,...change});
    const result=await updates.run('a',check);
    assert.equal(result.status,change.version?'ahead':'available');
    assert.equal(result.ticket,undefined);
    await assert.rejects(updates.run('a',apply('fake')));
  }
});

test('only the matching managed cache and installer marker can update',async t=>{
  const home=await mkdtemp(join(tmpdir(),'atlas-check-'));
  t.after(()=>rm(home,{force:true,recursive:true}));
  const market=join(home,'timeline-install/thread-atlas');
  const cache=join(home,'plugins/cache/thread-atlas/timeline/0.29.0');
  for (const path of [market,cache]) await mkdir(path,{recursive:true});
  assert.equal(await managed(home,'0.29.0',cache),false);
  const mark=(id,version)=>writeFile(join(market,'.timeline-install.json'),JSON.stringify({id,version}));
  await mark('thread-timeline@timeline-local','0.29.0');
  assert.equal(await managed(home,'0.29.0',cache),false);
  await mark('timeline@thread-atlas','0.29.0');
  assert.equal(await managed(home,'0.29.0',cache),true);
  assert.equal(await managed(home,'0.29.0',market),false);
  await mark('timeline@thread-atlas','0.29.1');
  assert.equal(await managed(home,'0.29.0',cache),false);
});

test('an offer is bound to one thread and version, expires, and cannot be replayed',async()=>{
  let version='0.30.0',clock=0,managed=true;
  const events=[];
  const updates=createUpdates({...options,latest:async()=>version,now:()=>clock,canInstall:async()=>managed,
    download:async next=>events.push('download '+next),install:async({next})=>events.push('install '+next)});
  const offer=async()=>apply((await updates.run('a',check)).ticket);
  const expired=await offer();
  clock=600001;
  await assert.rejects(updates.run('a',expired));
  const old=await offer();
  managed=false;
  await assert.rejects(updates.run('a',old),/安装来源/);
  managed=true;
  const request=await offer();
  version='9.9.9';
  await assert.rejects(updates.run('b',request));
  await assert.rejects(updates.run('a',{...request,version}));
  assert.deepEqual(events,[]);
  assert.deepEqual(await updates.run('a',request),{status:'installed',version:'0.30.0'});
  await assert.rejects(updates.run('a',request));
  assert.deepEqual(events,['download 0.30.0','install 0.30.0']);
});

test('release downloads verify the pinned version, size, redirect origin and SHA-256',async()=>{
  const zip=Buffer.from('sample');
  const sum=createHash('sha256').update(zip).digest('hex')+'  thread-atlas.zip\n';
  const asset='https://release-assets.githubusercontent.com/file';
  const download=(content,origin=asset)=>downloadRelease('0.30.0',async(url,options)=>{
    assert.equal(options.redirect,'manual');
    const prefix=base+'/download/v0.30.0/thread-atlas.zip';
    if (url===prefix+'.sha256') return new Response(sum);
    if (url===prefix) return redirect(origin);
    assert.equal(String(url),asset);
    return content;
  });
  assert.deepEqual(await download(new Response(zip)),zip);
  await assert.rejects(download(new Response('other')),/校验失败/);
  await assert.rejects(download(new Response(zip),'https://example.org/'),/校验失败/);
  await assert.rejects(download(new Response(zip,{headers:{'content-length':9000000}})),/校验失败/);
});

const portableName='thread-atlas-linux-update.zip', fullName='thread-atlas.zip';
const sample=Buffer.from('release bytes');
const checksum=name=>new Response(createHash('sha256').update(sample).digest('hex')+'  '+name+'\n');
test('Linux requests only portable updates, Mac and older releases keep the full installer',async()=>{
  for(const [platform,version,name] of [['linux','0.31.2',portableName],['linux','0.31.1',fullName],
     ['darwin','0.31.2',fullName],['win32','0.31.2',fullName]]) {
    const urls=[];
    const bytes=await downloadRelease(version,async url=>{
      urls.push(url);
      return url.endsWith('.sha256')?checksum(name):new Response(sample);
    },platform);
    const prefix=base+'/download/v'+version+'/'+name;
    assert.deepEqual(urls,[prefix+'.sha256',prefix]);
    assert.deepEqual(bytes,sample);
  }
});

test('only a missing Linux checksum permits looking for the full archive',async()=>{
  const urls=[];
  assert.deepEqual(await downloadRelease('0.31.2',async url=>{
    urls.push(url.split('/').pop());
    if(url.endsWith(portableName+'.sha256')) return new Response(null,{status:404});
    return url.endsWith('.sha256')?checksum(fullName):new Response(sample);
  },'linux'),sample);
  assert.deepEqual(urls,[portableName+'.sha256',fullName+'.sha256',fullName]);
  for (const response of [new Response('bad'),redirect('https://example.org/file'),new Response(null,{status:404})]) {
    const calls=[];
    await assert.rejects(downloadRelease('0.31.2',async url=>{
      calls.push(url.split('/').pop());
      return url.endsWith('.sha256')?checksum(portableName):response;
    },'linux'),/校验失败/);
    assert.deepEqual(calls,[portableName+'.sha256',portableName]);
  }
  await assert.rejects(downloadRelease('0.31.2',async()=>checksum(fullName),'linux'),/校验失败/);
});

test('Linux retries a transient failure once per file, keeping the same version and checksum',async()=>{
  for(const failure of ['offline','timeout','busy']) {
    let tries=0;
    const result=await downloadRelease('0.31.2',async(url,{signal})=>{
      assert.ok(!signal.aborted);
      if (url.endsWith('.sha256')) return checksum(portableName);
      assert.equal(url,base+'/download/v0.31.2/'+portableName);
      if (tries++) return new Response(sample);
      if (failure==='busy') return new Response(null,{status:503});
      if (failure==='timeout') throw new DOMException('timeout','TimeoutError');
      throw new TypeError('offline');
    },'linux');
    assert.equal(tries,2);
    assert.deepEqual(result,sample);
  }
  let attempts=0;
  await assert.rejects(downloadRelease('0.31.2',async()=>{
    attempts++;
    throw new DOMException('timeout','TimeoutError');
  },'linux'),/Linux 下载超时/);
  assert.equal(attempts,2);
});
