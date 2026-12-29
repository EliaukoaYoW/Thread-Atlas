import test from 'node:test';
import assert from 'node:assert/strict';
import {createPublicKey,verify} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chmod,mkdtemp,readFile,rm,stat,symlink,writeFile} from 'node:fs/promises';
import {Script} from 'node:vm';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {setTimeout as wait} from 'node:timers/promises';
import {identityStore,keyFile} from '../plugins/timeline/remote-identity.mjs';
import {references} from '../plugins/timeline/navigate.mjs';
import {remoteRoute} from '../plugins/timeline/navigator.mjs';
import {createAssistant,removeAssistant,packagedHelper} from '../plugins/timeline/desktop-assistant.mjs';

async function sandbox(t) {
  const folder=await mkdtemp(join(tmpdir(),'atlas-pair-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  return folder;
}
const posix={skip:process.platform==='win32'};

test('the hot-loadable timeline scripts parse together with the pairing controls',async()=>{
  const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  const matches=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)];
  assert.ok(matches.length>=2);
  for (const [,script] of matches) new Script(script);
});

test('a paired Linux profile keeps click-to-copy on desktops without the Mac adapter',async()=>{
  const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  const flags=html.slice(html.indexOf('const remoteNavigator='),html.indexOf('const [shortcut,pasteKey]'));
  const script=new Script(flags+'\n[remoteNavigator(),searchOnly()]');
  const modes=(platform,navigation)=>Array.from(script.runInNewContext({navigator:{platform},snapshot:{navigation}}));
  assert.deepEqual(modes('MacIntel','navigator'),[true,false]);
  assert.deepEqual(modes('MacIntel','search'),[false,true]);
  assert.deepEqual(modes('MacIntel',undefined),[false,false]);
  for(const platform of ['Win32','Linux x86_64']) assert.deepEqual(modes(platform,'navigator'),[false,true]);
});
test('turning on background summaries enables the visible topic switch without opting in',async()=>{
  const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  const start=html.indexOf('function describeMode(');
  const mode=new Script(html.slice(start,html.indexOf('modelEnabled.onchange=',start))+'\ndescribeMode');
  const controls={modelEnabled:{checked:false},titleAccess:{checked:false},accessHelp:{},scope:{},
    accessDisclosure:'per-chat consent',options:{titleAccess:false}};
  const accessBox={};
  const update=mode.runInNewContext({...controls,$:selector=>selector==='#accessBox'?accessBox:null});
  update();
  assert.equal(accessBox.hidden,false);
  assert.equal(controls.titleAccess.disabled,true);
  controls.modelEnabled.checked=true;
  update();
  assert.equal(controls.titleAccess.disabled,false);
  assert.equal(controls.titleAccess.checked,false);
  assert.equal(controls.accessHelp.textContent,controls.accessDisclosure);
});
test('no trust menu or server list, recovery only on a blocked jump or an explicit disconnect',async()=>{
  const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  assert.doesNotMatch(html,/manageNavigation|管理定位|已信任的服务器|远程定位助手|已就绪。在远程会话/);
  const start=html.indexOf('function assistantView(');
  const view=new Script(html.slice(start,html.indexOf('function announceRequest(',start))+'\nassistantView');
  const el=(tag,cls,text='')=>({
    text,children:[],
    append(...nodes){this.children.push(...nodes);},
    replaceChildren(...nodes){this.children=nodes;},
    toString(){return this.text+this.children.join('');}
  });
  const assistantBody=el(),assistantInfo=el();
  const env={assistantBody,assistantInfo,el,assistantTimer:null,setTimeout:()=>1,clearTimeout,pairingBusy:false,
    verifyIdentity:false,navigator:{platform:'MacIntel'}};
  const render=view.runInNewContext(env);
  const remote={platform:'linux',enabled:true,code:'REMOTE_ID'};
  const local={platform:'darwin',enabled:true,state:'permission',trusted:['SERVER_ID']};
  render(local);
  assert.match(String(assistantBody),/去授权/);
  assert.doesNotMatch(String(assistantBody),/SERVER_ID|已信任|撤销/);
  for(const state of ['starting','recovering','ready','shared']){
    render({...local,state});
    assert.ok(assistantInfo.hidden,state);
    assert.equal(String(assistantBody),'');
  }
  render({...local,state:'failed'});
  assert.match(String(assistantBody),/重试/);
  render({...local,state:'ready'});
  assert.ok(assistantInfo.hidden);
  render({platform:'linux',enabled:false,automatic:true});
  assert.ok(assistantInfo.hidden);
  render(remote);
  assert.ok(assistantInfo.hidden);
  env.verifyIdentity=true;
  render(remote);
  assert.match(String(assistantBody),/核对身份/);
  assert.doesNotMatch(String(assistantBody),/REMOTE_ID/);
  env.verifyIdentity=false;
  render({platform:'linux',enabled:false,automatic:false});
  assert.match(String(assistantBody),/重新连接/);
  render(remote);
  assert.ok(assistantInfo.hidden);
  assert.equal(String(assistantBody),'');
  env.navigator.platform='Win32';
  env.verifyIdentity=true;
  for(const info of [local,remote]){
    render(info);
    assert.ok(assistantInfo.hidden);
    assert.equal(String(assistantBody),'');
  }
});
test('missing focus notification is retried once, without stealing focus or repeating an accepted request',async()=>{
  const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
  const script=new Script(html.slice(html.indexOf('function announceRequest('),html.indexOf('function confirmHost('))+'\nannounceRequest');
  function fixture(){
    const queue=new Set();
    const document={hasFocus:()=>true};
    let pending=true,count=0;
    const group={isConnected:true,focus(){document.activeElement=group;}};
    const mark={focus(){count++;document.activeElement=mark;}};
    const announce=script.runInNewContext({document,setTimeout:fn=>{queue.add(fn);return fn;},clearTimeout:fn=>queue.delete(fn)});
    const cancel=announce(group,mark,()=>pending);
    return {cancel,accept:()=>{pending=false;},blur:()=>{document.activeElement={};},count:()=>count,
      tick(){for (const fn of [...queue]) {queue.delete(fn);fn();}}};
  }
  const f=fixture();f.tick();f.tick();f.tick();assert.equal(f.count(),2);
  for(const op of ['accept','blur','cancel']){
    for(const between of [true,false]){
      const t=fixture();
      if (between) t.tick();
      t[op]();t.tick();t.tick();
      assert.equal(t.count(),1);
    }
  }
});
test('Linux identity pairs only after confirmation, persists, signs, and rotates on disconnect',posix,async t=>{
  const dir=await sandbox(t);
  const api=identityStore(dir);
  assert.equal(await api.signer(),null);
  const proposal=await api.action({action:'connect'});
  assert.equal(await api.signer(),null);
  assert.match(proposal.code,/^[A-F0-9]{4}( [A-F0-9]{4}){3}$/);
  const key=createPublicKey({key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(proposal.publicKey,'hex').toString('base64url')},format:'jwk'});
  const valid=({wire,signature})=>verify(null,Buffer.from(wire),key,Buffer.from(signature,'hex'));
  assert(valid(proposal));
  await assert.rejects(api.action({action:'confirm',publicKey:'0'.repeat(64)}));
  await api.action({action:'confirm',publicKey:proposal.publicKey});
  const revived=identityStore(dir);
  assert.equal((await revived.status()).enabled,true);
  const file=join(dir,keyFile);
  assert.equal((await stat(file)).mode&0o777,0o600);
  const privateKey=JSON.parse(await readFile(file)).key;
  const turns=[{question:'验证远程会话跳转',answer:'已完成。'}];
  const link=references('a',turns,1,1)[0];
  const packet=remoteRoute('a',turns,link,await revived.signer());
  assert(valid(packet));
  assert(!valid({...packet,wire:packet.wire+'x'}));
  assert(!JSON.stringify([packet,proposal,await api.status()]).includes(privateKey));
  await api.action({action:'disconnect'});
  assert.equal(await revived.signer(),null);
  assert.notEqual((await api.action({action:'connect'})).publicKey,proposal.publicKey);
  await chmod(file,0o644);
  assert.equal(await api.signer(),null);
  await rm(file);
  await symlink('/dev/null',file);
  assert.equal(await api.signer(),null);
});

function mock(t,dir,delays=[10,20],bundled=false) {
  const children=[];
  const api=createAssistant(dir,{bundled,prepare:async()=>'/mock',launch:(_file,args)=>{
    assert.deepEqual(args,['--managed']);
    const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough()});
    child.kill=()=>{child.killed=true;child.emit('close',0);};
    children.push(child);
    return child;
  },delays});
  t.after(()=>api.dispose());
  return {children,api};
}
test('a packaged Mac helper starts automatically once, then honors opt-out on restart',posix,async t=>{
  const dir=await sandbox(t);
  const initial=mock(t,dir,undefined,true);
  await initial.api.sync();
  assert.equal(initial.children.length,1);
  await initial.api.action({action:'disable'});
  initial.api.dispose();
  const next=mock(t,dir,undefined,true);
  await next.api.sync();
  assert.equal(next.children.length,0);
  assert.equal((await next.api.status()).enabled,false);
});
test('first click creates a key lazily, binds the slot, survives rotation and respects disconnect',posix,async t=>{
  const dir=await sandbox(t);
  const api=identityStore(dir);
  assert.equal((await api.status()).automatic,true);
  await assert.rejects(stat(join(dir,keyFile)),{code:'ENOENT'});
  const first=await api.signer(true);
  const continued=await identityStore(dir).signer(true);
  assert.equal(first.slot,continued.slot);
  assert.equal(first.sign('a').publicKey,continued.sign('a').publicKey);
  const turns=[{question:'验证远程会话跳转',answer:'已完成。'}];
  const route=remoteRoute('a',turns,references('a',turns,1,1)[0],first);
  assert.ok(route.wire.endsWith(' atpeer-'+first.slot));
  const pk=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(route.publicKey,'hex').toString('base64url')}});
  assert.ok(!verify(null,Buffer.from(route.wire.slice(0,-32)+'0'.repeat(32)),pk,Buffer.from(route.signature,'hex')));
  assert.ok(!route.wire.includes(dir));
  await rm(join(dir,keyFile));
  const rotated=await identityStore(dir).signer(true);
  assert.equal(rotated.slot,first.slot);
  assert.notEqual(rotated.sign('a').publicKey,first.sign('a').publicKey);
  await api.action({action:'disconnect'});
  assert.equal(await identityStore(dir).signer(true),null);
  assert.equal((await api.status()).automatic,false);
  assert.equal(JSON.parse(await readFile(join(dir,keyFile),'utf8')).key,null);
  assert.notEqual((await identityStore(await sandbox(t)).signer(true)).slot,first.slot);
});
test('a source checkout is opt-in, runs one helper, survives restart and stops recovery when disabled',posix,async t=>{
  const dir=await sandbox(t);
  const {api,children}=mock(t,dir);
  await api.sync();
  assert.equal(children.length,0);
  await api.action({action:'enable'});
  children[0].stdout.write('ready\n');
  await Promise.all([api.sync(),api.sync()]);
  assert.equal((await api.status()).state,'ready');
  assert.equal(children.length,1);
  children[0].emit('close',1);
  await wait(60);
  assert.equal(children.length,2);
  children[1].stdout.write('ready\n');
  api.dispose();
  assert(children[1].killed);
  const next=mock(t,dir);
  await next.api.sync();
  assert.equal(next.children.length,1);
  next.children[0].emit('close',1);
  await next.api.action({action:'disable'});
  await wait(60);
  assert.equal(next.children.length,1);
  assert.equal((await next.api.status()).enabled,false);
});
test('denied permission does not loop and crash backoff has a limit',posix,async t=>{
  const dir=await sandbox(t);
  const {api,children}=mock(t,dir,[10]);
  await api.action({action:'enable'});
  children[0].stdout.write('permission\n');
  children[0].emit('close',2);
  await wait(40);
  assert.equal(children.length,1);
  await api.action({action:'retry'});
  children[1].emit('close',1);
  await wait(40);
  children[2].emit('close',1);
  await wait(40);
  assert.equal((await api.status()).state,'failed');
  assert.equal(children.length,3);
});
test('revoke a local key and remove the helper without deleting summaries',posix,async t=>{
  const dir=await sandbox(t);
  const {api}=mock(t,dir);
  const identity=identityStore(dir);
  const proposal=await identity.action({action:'connect'});
  await api.action({action:'enable'});
  const local=join(dir,'navigator');
  const pin=join(local,'peer-'+'a'.repeat(32));
  await writeFile(pin,proposal.publicKey,{mode:0o600});
  assert.deepEqual((await api.status()).trusted,[proposal.code]);
  await api.action({action:'forget',code:proposal.code});
  assert.deepEqual((await api.status()).trusted,[]);
  assert.equal(await readFile(pin,'utf8'),'revoked');
  await writeFile(join(dir,'notes.json'),'test');
  await writeFile(join(local,'atlas-navigator'),'binary');
  await removeAssistant(dir);
  assert.equal((await api.status()).enabled,false);
  await assert.rejects(stat(join(local,'atlas-navigator')),{code:'ENOENT'});
  assert.equal((await identity.status()).enabled,false);
  assert.equal(await readFile(join(dir,'notes.json'),'utf8'),'test');
});
test('a truncated helper is rejected before extraction',async t=>{
  const dir=await sandbox(t);
  await writeFile(join(dir,'navigator-arm64.mjs'),'export default {"arch":"arm64","payload":"AAAA","protocol":"atlas-nav-3"};\n');
  await assert.rejects(packagedHelper(dir,'arm64'),/bundle/);
});
