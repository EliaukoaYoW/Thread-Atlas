// Persistent mode uses one signing identity per Linux plugin profile. Only
// the public key and signed, expiring envelopes enter the panel.
import {createHash,createHmac,createPrivateKey,createPublicKey,generateKeyPairSync,randomBytes,sign} from 'node:crypto';
import {constants} from 'node:fs';
import {mkdir,open,link,unlink,rename,readFile,realpath} from 'node:fs/promises';
import {join} from 'node:path';

export const keyFile='navigator-key.json';
const code=pub=>createHash('sha256').update(Buffer.from(pub,'hex')).digest('hex').slice(0,16).toUpperCase().match(/.{4}/g).join(' ');
// A slot is independent of the signing key. Replacing the key must not
// silently enroll it as a different server. Never expose raw host IDs,
// account names or paths in the panel. Minimal containers get a local ID.
async function profileSlot(dir) {
  const machine=await readFile('/etc/machine-id','utf8').then(v=>v.trim(),()=>'');
  if (/^[a-f0-9]{32}$/.test(machine) && !/^0+$/.test(machine))
    return createHmac('sha256','thread-atlas/nav-profile/v1')
      .update(JSON.stringify([machine,process.getuid(),await realpath(dir)])).digest('hex').slice(0,32);
  const file=join(dir,'navigator-profile');
  let f;
  try {
    try {
      f=await open(file,'wx',0o600);
      await f.writeFile(randomBytes(16).toString('hex'));
    } catch (e) {if(e.code!=='EEXIST') throw e;}
    finally {await f?.close();f=null;}
    f=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
    const st=await f.stat();
    if (!st.isFile() || st.size!==32 || st.uid!==process.getuid() || st.mode&0o077 || st.nlink!==1) throw Error();
    const slot=await f.readFile('utf8');
    if (!/^[a-f0-9]{32}$/.test(slot)) throw Error();
    return slot;
  } finally {await f?.close();}
}
export function identityStore(dir) {
  const file=join(dir,keyFile);
  let slot;
  const profile=async()=>slot??=await profileSlot(dir);
  async function load() {
    let f;
    try {
      f=await open(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      const st=await f.stat();
      if (!st.isFile() || st.uid!==process.getuid() || (st.mode&0o077) || st.nlink!==1 || st.size>1024) throw Error();
      const {key,enabled}=JSON.parse(await f.readFile('utf8'));
      if (key===null && enabled===false) return {enabled:false};
      const privateKey=createPrivateKey({key:Buffer.from(key,'base64'),format:'der',type:'pkcs8'});
      if (privateKey.asymmetricKeyType!=='ed25519' || typeof enabled!=='boolean') throw Error();
      const pub=Buffer.from(createPublicKey(privateKey).export({format:'jwk'}).x,'base64url').toString('hex');
      return {key,enabled,pub,code:code(pub),sign:wire=>({
        publicKey:pub,signature:sign(null,Buffer.from(wire),privateKey).toString('hex')
      })};
    } catch (e) {
      if (e.code==='ENOENT') return null;
      throw Error('无法读取服务器定位密钥，请检查插件数据目录和权限。');
    } finally {await f?.close();}
  }
  async function save(key,enabled,create) {
    const tmp=file+'.'+randomBytes(12).toString('hex');
    try {
      const f=await open(tmp,'wx',0o600);
      try {await f.writeFile(JSON.stringify({key,enabled}));}
      finally {await f.close();}
      if (create) await link(tmp,file);
      else await rename(tmp,file);
    } finally {await unlink(tmp).catch(()=>{});}
  }
  async function status() {
    const entry=await load();
    return {platform:'linux',enabled:!!entry?.enabled,automatic:!entry,code:entry?.code};
  }
  async function action({action,publicKey}) {
    await mkdir(dir,{recursive:true,mode:0o700});
    const lock=file+'.lock';
    const handle=await open(lock,'wx',0o600);
    try {
      let entry=await load();
      if (action==='connect' || action==='first-use') {
        if (action==='first-use' && entry) return entry;
        if (!entry?.key) {
          const {privateKey}=generateKeyPairSync('ed25519');
          await save(privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),action==='first-use',!entry);
          entry=await load();
        }
        if (action==='first-use') return entry;
        const wire=['atjoin2',randomBytes(16).toString('hex'),Math.floor(Date.now()/1000),entry.pub,await profile()].join('-');
        return {...await status(),wire,...entry.sign(wire)};
      }
      if (action==='disconnect') {
        // Keep the explicit opt-out even if an old tab sends a late click.
        await save(null,false,!entry);
      } else if (action==='confirm' && entry?.pub && entry.pub===publicKey) {
        if (!entry.enabled) await save(entry.key,true,false);
      } else throw Error('配对信息已变化，请重新连接。');
      return await status();
    } finally {await handle.close();await unlink(lock);}
  }
  return {status,action:args=>{
    if (!['connect','confirm','disconnect'].includes(args.action)) throw Error('操作无效。');
    return action(args);
  },async signer(firstUse=false){
    try {
      const entry=(await load()) || (firstUse ? await action({action:'first-use'}) : null);
      return entry?.enabled ? {sign:entry.sign,slot:await profile()} : null;
    } catch {return null;}
  }};
}
