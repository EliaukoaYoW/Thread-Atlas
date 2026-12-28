import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createMacLocator } from '../plugins/timeline/mac-locator.mjs';
import { references, locateRound } from '../plugins/timeline/navigate.mjs';
import { Transcript } from '../plugins/timeline/transcript.mjs';

test('a boxed zero byte count from JXA exits on EOF and restores the session',async()=>{
  const src=await readFile('plugins/timeline/reveal-mac.js','utf8');
  const serve=runInNewContext(src+'\nserve');
  let closed=0;
  serve({close:()=>closed++},{availableData:{length:Object(0)}},{});
  assert.equal(closed,1);
});

function mock(t,opts={}) {
  const jobs=[];
  const start=()=>{
    const job=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),writes:[]});
    job.stdin.on('data',d=>job.writes.push(d.toString()));
    job.stdin.on('end',()=>{job.stdout.end();job.emit('close',0);});
    jobs.push(job);
    return job;
  };
  const client=createMacLocator({start,...opts});
  t.after(()=>client.close());
  return {jobs,client};
}

test('a preparation sends no text, and the same helper can handle more than one UTF-8 click',async t=>{
  const {jobs,client}=mock(t);
  const ready=client.prepare();
  assert.deepEqual(jobs[0].writes,['\n']);
  jobs[0].stdout.write('prepared\n');
  assert.equal(await ready,'prepared');
  const phrase='定位 100% 的字符 🎧';
  for (const result of ['revealed','not-loaded','ambiguous']) {
    const find=client.reveal(phrase);
    assert.equal(await client.reveal('不能与前一个请求共用响应'),'unavailable');
    assert.equal(decodeURIComponent(jobs[0].writes.at(-1).trim()),phrase);
    jobs[0].stdout.write(result+'\n');
    assert.equal(await find,result);
  }
  assert.equal(jobs.length,1);
  client.close();
  assert.equal(jobs[0].stdin.writableEnded,true);
});

test('idle timeout closes the pipe, the next click starts clean, and denial exits immediately',async t=>{
  const {jobs,client}=mock(t,{idleMs:12});
  const keepAlive=setTimeout(()=>{},1500);
  t.after(()=>clearTimeout(keepAlive));
  const first=client.prepare();
  jobs[0].stdout.write('prepared\n');
  await first;
  await once(jobs[0],'close');
  const second=client.reveal('只有点击才会提交短语');
  assert.equal(jobs.length,2);
  jobs[1].stdout.write('permission\n');
  assert.equal(await second,'permission');
  assert.equal(jobs[1].stdin.writableEnded,true);
});

test('a timed out or disconnected worker cannot claim a later click',async t=>{
  const {jobs,client}=mock(t,{timeoutMs:25});
  assert.equal(await client.reveal('一次超时的定位'),'timeout');
  assert.equal(jobs[0].stdin.writableEnded,true);
  const next=client.reveal('新的用户点击');
  jobs[1].emit('error',new Error('closed'));
  assert.equal(await next,'unavailable');
  const last=client.reveal('下一次有效点击');
  jobs[2].stdout.write('revealed\n');
  assert.equal(await last,'revealed');
});

test('the worker receives the phrase and only numeric guide data, even across pipe reads',async t=>{
  const {jobs,client}=mock(t);
  const guide={round:16,markers:{9124:16,5193:19}};
  const phrase='主对话历史定位';
  const response=client.reveal(phrase,guide);
  const line=jobs[0].writes[0];
  const chunks=[line.slice(0,16),line.slice(16,-4),line.slice(-4),''];
  const script=await readFile('plugins/timeline/reveal-mac.js','utf8');
  const serve=runInNewContext(script+'\nserve',{
    ObjC:{unwrap:value=>value},
    $:Object.assign(value=>({dataUsingEncoding:()=>value}),{
      NSString:{alloc:{initWithDataEncoding:value=>value}}
    })
  });
  let closed=false;
  serve({
    find(text,route){
      assert.equal(text,phrase);
      assert.equal(JSON.stringify(route),JSON.stringify(guide));
      return 'history-loading';
    },
    close:()=>{closed=true}
  },{get availableData(){return chunks.shift()}},{writeData:data=>jobs[0].stdout.write(data)});
  assert.equal(closed,true);
  assert.equal(await response,'history-loading');
});

test('only a numeric progress marker for the active thread can resume a lookup',async t=>{
  const {jobs,client}=mock(t);
  const turns=[{question:'修复历史轮次翻页',answer:'已修改'},{question:'修复主题分组问题',answer:'已检查'}];
  const [link]=references('chat',turns,1,1);
  for (const [line,status,near] of [['history-loading:2','history-loading',2],
    ['page-limit:200','page-limit'],['revealed:2','unavailable']]) {
    const result=locateRound('chat',turns,link,client.reveal);
    jobs[0].stdout.write(line+'\n');
    const r=await result;
    assert.equal(r.status,status);
    assert.equal(r.near,near);
  }
});

test('a long jump waits at a loading edge across requests, resumes silently, and verifies the full bubble',async()=>{
  const script=await readFile('plugins/timeline/reveal-mac.js','utf8');
  // The native command and field mutation paths must stay out of the helper.
  assert.doesNotMatch(script,/AXMenuBar|AXMenuItemCmdChar|AXPress|AXFocusedUIElement.*AXValue|CGEvent|NSPasteboard/);
  let now=0;
  const open=runInNewContext(script+'\nmacSession',{Date:{now:()=>now}});
  const text=AXValue=>({AXRole:'AXStaticText',AXValue});
  const bubble=q=>({AXRole:'AXGroup',AXDOMClassList:['bg-user-message'],children:[text(q)]});
  const turns=Array.from({length:83},(_,i)=>({question:'轮次'+(i+1)+'的独立提问',answer:'答复'}));
  const spinner={AXRole:'AXGroup',children:[text('正在加载更早的消息…')]};
  const target=bubble(turns[32].question);
  const region={AXRole:'AXGroup',AXDOMClassList:['thread-scroll-container'],children:[spinner,bubble(turns[69].question)]};
  const main={AXRole:'AXGroup',AXSubrole:'AXLandmarkMain',children:[region]};
  const win={AXRole:'AXWindow',children:[{AXRole:'AXWebArea',children:[main]}]};
  const moves=[];
  const session=open(win,{
    read:(node,key)=>node[key],children:n=>n.children||[],current:()=>true,sliced:true,
    pause:()=>{now+=40;},scroll:n=>{moves.push(n);return 0;}
  });
  const jump=n=>locateRound('chat',turns,references('chat',turns,n,n)[0],(q,g)=>session.find(q,g));
  for (let i=0;i<4;i++) {
    const r=await jump(33);
    assert.equal(r.status,'history-loading:70');
    now+=700;
  }
  assert.deepEqual(moves,[spinner]);
  region.children=[];
  assert.equal((await jump(33)).status,'history-loading:70');
  region.children=[bubble('引用'+turns[32].question),target,text(turns[32].question)];
  assert.equal((await jump(33)).status,'revealed');
  assert.deepEqual(moves,[spinner,target.children[0]]);
  region.children=[spinner,bubble(turns[69].question)];
  assert.equal((await jump(33)).status,'history-loading:70');
  assert.equal((await jump(70)).status,'revealed');
  assert.equal(moves.at(-1).AXValue,turns[69].question);
});

test('a turn with separate steering messages targets its first whole bubble, including newlines',async()=>{
  const log=new Transcript('chat');
  log.ingest({type:'session_meta',payload:{id:'chat'}});
  const first='修复历史轮次翻页\n保留查找框中的内容';
  const extra='这一行很长但只是追加的内容不能作为最初的定位词';
  const event=payload=>log.ingest({type:'event_msg',timestamp:'2026-12-01T00:00:00Z',payload});
  event({type:'task_started',turn_id:'first'});
  event({type:'user_message',message:first});
  event({type:'user_message',message:extra});
  event({type:'turn_aborted',turn_id:'first'});
  event({type:'task_started',turn_id:'resumed',turn_attribution:{turn_trigger:'resume_interrupted_task',parent_turn_id:'first'}});
  event({type:'task_complete',turn_id:'resumed',last_agent_message:'已验证'});
  assert.equal(log.turns[0].question,first+'\n'+extra);
  assert.ok(!JSON.stringify(log.turns).includes('firstPromptLength'));
  const [link]=references('chat',log.turns,1,1);
  await locateRound('chat',log.turns,link,(text,guide)=>{
    assert.ok(first.includes(text));
    assert.equal(guide.question[0],first.replace(/\s/g,'').length);
    return 'revealed';
  });
});
