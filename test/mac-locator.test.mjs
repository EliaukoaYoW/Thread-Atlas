import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter, once } from 'node:events';
import { PassThrough } from 'node:stream';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { createMacLocator } from '../plugins/thread-timeline/mac-locator.mjs';

test('a boxed zero byte count from JXA exits on EOF and restores the session',async()=>{
  const src=await readFile('plugins/thread-timeline/reveal-mac.js','utf8');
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
  const script=await readFile('plugins/thread-timeline/reveal-mac.js','utf8');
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
