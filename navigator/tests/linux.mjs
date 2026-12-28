import { strict as assert } from 'node:assert';
import { mkdir, mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { join,resolve } from 'node:path';
import { randomBytes, createHmac, createPublicKey, verify } from 'node:crypto';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
const dir=await mkdtemp(join(tmpdir(),'timeline-qa-'));
const root=resolve(process.argv[2] || 'plugins/timeline');
const entry=join(root,'server.mjs');
try {
 const ms=Date.now(), stamp=ms.toString(16).padStart(12,'0'),id=stamp.slice(0,8)+'-'+stamp.slice(8)+'-7000-aaaa-123456789abc';
 const timestamp=new Date(ms).toISOString();
 const folder=join(dir,'sessions',...timestamp.slice(0,10).split('-'));
 await mkdir(folder,{recursive:true});
 const question='为什么新增内容无法及时检索';
 const events=[
   {type:'session_meta',payload:{id}},
   ...[{type:'task_started',turn_id:'qa'},{type:'user_message',message:question},{type:'task_complete',last_agent_message:'因为缓存过期时间太长。'}].map(payload=>({type:'event_msg',timestamp,payload}))
 ];
 await writeFile(join(folder,'rollout-qa-'+id+'.jsonl'),events.map(e=>JSON.stringify(e)+'\n').join(''));
 function call(name,args={},meta=false) {
   const input=JSON.stringify({id:5,method:'tools/call',params:{name,arguments:args,_meta:{threadId:id}}})+'\n';
   const r=JSON.parse(execFileSync(process.execPath,[entry],{input,timeout:6000,encoding:'utf8',env:{CODEX_HOME:dir,HOME:dir,PLUGIN_DATA:join(dir,'data')}}));
   assert(!r.error && !r.result.isError,JSON.stringify(r.error||r.result._meta?.timeline?.error));
   return meta?r.result._meta:r.result._meta.timeline;
 }
 const note=call('timeline_open');
 assert.equal(note.navigation,'navigator');
 assert.equal(note.total,1);
 const {key,round}=note.entries[0].links[0];
 assert.deepEqual(call('timeline_locate',{key,round}),{status:'search',phrase:question});
 assert.equal(call('timeline_refresh',{force:true}).navigation,'navigator');
 await assert.rejects(stat(join(dir,'data/navigator-key.json')),{code:'ENOENT'});
 const file=join(dir,'atlas-navigator.session');
 const secret=randomBytes(32);
 const pair={secret:secret.toString('hex'),expires:Date.now()+65000,thread:id};
 const pairing=op=>execFileSync(process.execPath,[join(root,'pair.mjs')],{
   input:JSON.stringify({op,pair}),timeout:6000,env:{CODEX_HOME:dir,HOME:dir}
 });
 pairing('open');
 assert.equal((await stat(file)).mode&0o777,0o600);
 assert.equal(call('timeline_refresh',{force:true}).navigation,'navigator');
 const link={key,round,navigator:true};
 const signed=call('timeline_locate',link);
 assert.equal(signed.status,'route');
 assert.equal(createHmac('sha256',secret).update(signed.wire).digest('hex'),signed.signature);
 assert(!JSON.stringify(signed).includes(question));
 assert.deepEqual(call('timeline_locate',{key,round}),{status:'search',phrase:question});
 pairing('close');
 await assert.rejects(stat(file),{code:'ENOENT'});
 const automatic=call('timeline_locate',link);
 assert.equal(automatic.status,'route');
 assert.match(automatic.wire,/ atpeer-[a-f0-9]{32}$/);
 assert.equal(call('timeline_locate',link).publicKey,automatic.publicKey);
 assert.equal(call('timeline_refresh',{force:true}).navigation,'navigator');
 console.log('PASS Linux MCP synthetic session, private pairing, signed route, manual copy and rollback');
 // Exercise the same hot-loaded UI RPC and persisted identity as the
 // managed Mac helper. Every call runs in a fresh MCP process.
 const panelBuild=call('timeline_refresh',{panelBuild:'test'},true).panelUpdate.build;
 const assistant=(action,args={})=>call('timeline_refresh',{panelBuild,assistant:{action,...args}});
 assert.equal(assistant('disconnect').enabled,false);
 assert.equal(call('timeline_locate',link).status,'not-paired');
 const request=assistant('connect');
 assert.equal(request.enabled,false);
 assert.equal(call('timeline_locate',link).status,'not-paired');
 const {publicKey}=request;
 const keyObject=createPublicKey({format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from(publicKey,'hex').toString('base64url')}});
 function check({signature,wire}){
   assert.ok(verify(null,Buffer.from(wire),keyObject,Buffer.from(signature,'hex')));
   assert.ok(!wire.includes(question));
 }
 check(request);
 assert.equal(assistant('confirm',{publicKey}).enabled,true);
 assert.equal(call('timeline_refresh',{force:true}).navigation,'navigator');
 const changed=call('timeline_locate',link);
 check(changed);
 assert.equal(changed.wire.slice(-32),automatic.wire.slice(-32));
 assert.notEqual(publicKey,automatic.publicKey);
 assert.equal(assistant('disconnect').enabled,false);
 assert.equal(call('timeline_locate',link).status,'not-paired');
 assert.equal(call('timeline_refresh',{force:true}).navigation,'search');
 console.log('PASS managed enrollment, signed jumps across MCP restarts, disconnect and fallback');
} finally {await rm(dir,{recursive:true,force:true});}
