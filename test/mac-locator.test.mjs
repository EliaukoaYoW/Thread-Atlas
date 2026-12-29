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
  // Only official user-message navigation buttons can receive a press.
  assert.doesNotMatch(script,/AXMenuBar|AXMenuItemCmdChar|AXFocusedUIElement|AXUIElementSetAttributeValue\(.*AXValue|CGEventCreate(?:Keyboard|Mouse)Event|CGWarpMouse|CGEventPostToPid|NSPasteboard|NSPanel/);
  assert.equal(script.match(/CGEventPost\(/g)?.length,1);
  assert.equal(script.match(/AXPress/g)?.length,1);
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
  assert.equal(log.turns[0].promptCount,2);
  assert.ok(!JSON.stringify(log.turns).includes('promptCount'));
  assert.ok(!JSON.stringify(log.turns).includes('firstPromptLength'));
  const [link]=references('chat',log.turns,1,1);
  await locateRound('chat',log.turns,link,(text,guide)=>{
    assert.ok(first.includes(text));
    assert.equal(guide.question[0],first.replace(/\s/g,'').length);
    assert.deepEqual([guide.prompt,guide.prompts,guide.rounds],[1,2,1]);
    return 'revealed';
  });
});

async function navigationFixture() {
  const script=await readFile('plugins/timeline/reveal-mac.js','utf8');
  let now=0;
  const open=runInNewContext(script+'\nmacSession',{Date:{now:()=>now}});
  const turns=Array.from({length:10},(_,i)=>({question:'问题'+(i+1)+'的独立描述',answer:'回答'}));
  const bubble=(n,prefix='')=>({AXRole:'AXGroup',AXDOMClassList:['bg-user-message'],
    children:[{AXRole:'AXStaticText',AXValue:prefix+turns[n-1].question}]});
  const region={AXRole:'AXGroup',AXDOMClassList:['thread-scroll-container'],children:[bubble(10)]};
  const buttons=Array.from({length:10},(_,i)=>({AXRole:'AXButton',AXEnabled:true,AXTitle:'跳转到用户消息 '+(i+1)}));
  const rail={AXRole:'AXGroup',AXSubrole:'AXLandmarkNavigation',AXTitle:'用户消息',
    children:[{AXRole:'AXGroup',children:buttons}]};
  const main={AXRole:'AXGroup',AXSubrole:'AXLandmarkMain',children:[region,rail]};
  const win={AXRole:'AXWindow',children:[{AXRole:'AXWebArea',children:[main]}]};
  const presses=[],moves=[];
  const env={active:true,current:()=>env.active,sliced:true,same:(a,b)=>a===b,
    children:n=>n.children||[],read:(n,k)=>n[k],pause:()=>{now+=40;},
    scroll:n=>{moves.push(n);return 0;},
    pressMessage:n=>{presses.push(n);return 0;}};
  const session=open(win,env);
  const jump=(n,begin=false)=>locateRound('chat',turns,{...references('chat',turns,n,n)[0],begin},(q,g)=>session.find(q,g));
  return {jump,presses,moves,rail,region,main,buttons,env,bubble,turns};
}

test('a viewport with only escaped turns 122 and 123 can page to 111 without relying on an answer',async()=>{
  const f=await navigationFixture();
  f.main.children=[f.region];
  while (f.turns.length<123) f.turns.push({question:'第'+(f.turns.length+1)+'轮独立的问题',answer:'答复'});
  const [first,last]=['请优化','请在'].map((start,i)=>{
    f.turns[121+i].question=start+' \\\x60plugins/timeline/panel.html\\\x60 修改侧栏样式\\\n1\\. \\*\\*bold\\*\\* 标题';
    const row=f.bubble(122+i);
    row.children[0].AXValue=start+' \x60plugins/timeline/panel.html\x60 修改侧栏样式\n1. **bold** 标题';
    return row;
  });
  const target=f.bubble(111);
  f.region.children=[first,last];
  f.env.scroll=n=>{f.moves.push(n);if (n===first) f.region.children=[target];return 0;};
  assert.equal((await f.jump(111,true)).status,'revealed');
  assert.deepEqual(f.moves,[first,target.children[0]]);
  assert.deepEqual(f.presses,[]);
});

test('inline code can be rendered across nodes without accepting a later quote',async()=>{
  const f=await navigationFixture();
  const parts=['调整插件的安装标识为 ','timeline@thread-atlas','。'];
  f.turns[6].question=parts.join('\x60');
  const rendered=f.bubble(7);
  rendered.children=parts.map(AXValue=>({AXRole:'AXStaticText',AXValue}));
  const quote={...rendered,children:[...rendered.children,{AXRole:'AXStaticText',AXValue:'以上为引用'}]};
  f.region.children=[quote,rendered];
  assert.equal((await f.jump(7)).status,'revealed');
  assert.deepEqual(f.moves,[rendered.children[0]]);
  f.region.children=[f.bubble(7)];
  assert.equal((await f.jump(7)).status,'revealed');
  f.region.children=[quote];
  assert.equal((await f.jump(7)).status,'text-mismatch');
  f.turns[5].question=parts.join('');
  assert.equal((await f.jump(7)).status,'ambiguous');
});

test('a loader inside two mounted blocks advances from the moving edge, not the tail',async()=>{
  const f=await navigationFixture();
  f.main.children=[f.region]; // narrow layout
  const spinner={AXRole:'AXGroup',AXSubrole:'AXApplicationStatus',
    children:[{AXRole:'AXStaticText',AXValue:'正在加载更早的消息…'}]};
  const nudges=[];
  f.env.frame=n=>n===f.region?[0,0,700,800]:[300,228,16,16];
  f.env.nudge=n=>nudges.push(n);
  f.region.children=[f.bubble(2),spinner,f.bubble(8)];
  assert.equal((await f.jump(7)).status,'history-loading:8');
  assert.equal((await f.jump(7)).status,'history-loading:8');
  assert.deepEqual(nudges,[spinner]);
  f.region.children=[f.bubble(4),spinner,f.bubble(8)];
  assert.equal((await f.jump(7)).status,'history-loading:4');
  assert.deepEqual(f.moves,[]);
  f.region.children=[f.bubble(4),f.bubble(7),f.bubble(8)];
  assert.equal((await f.jump(7)).status,'revealed');
  assert.deepEqual(f.moves,[f.region.children[1].children[0]]);
});

test('1 to 30 starts from the current viewport even with a mounted footer',async()=>{
  const f=await navigationFixture();
  f.main.children=[f.region];
  while(f.turns.length<87) f.turns.push({question:'第'+(f.turns.length+1)+'轮独立的问题',answer:'答复'});
  const next=f.bubble(2),later=f.bubble(3),footer={AXRole:'AXGroup'};
  const target=f.bubble(30);
  f.region.children=[f.bubble(1),next,later,footer];
  f.env.frame=n=>n===f.region?[0,0,700,800]:[next,later,footer].includes(n)?[0,800,500,0]:[20,180,400,42];
  f.env.scroll=n=>{
    f.moves.push(n);
    if (n===next) f.region.children=[target];
    return 0;
  };
  assert.equal((await f.jump(1)).status,'revealed');
  assert.equal((await f.jump(30)).status,'revealed');
  assert.deepEqual(f.moves.slice(1),[next,target.children[0]]);
  assert.deepEqual(f.presses,[]);
});

test('a successful AX request on an invisible row is not a confirmed landing',async()=>{
  const f=await navigationFixture();
  f.env.frame=n=>n===f.region?[0,0,700,800]:[30,800,450,0];
  assert.equal((await f.jump(10)).status,'no-scroll');
  assert.equal(f.moves.length,1);
});

test('a wheel step requires a foreground, unobstructed, stable chat loader',async()=>{
  const script=await readFile('plugins/timeline/reveal-mac.js','utf8');
  const win={AXRole:'AXWindow'},web={AXRole:'AXWebArea',AXParent:win};
  const region={AXRole:'AXGroup',AXParent:web};
  const spinner={AXRole:'AXGroup',AXSubrole:'AXApplicationStatus',AXParent:region};
  const overlay={AXRole:'AXGroup',AXDOMClassList:['pointer-events-none'],AXParent:web};
  let hit=spinner,active=true,flags=0,pressed=false,y=226;
  const posts=[];
  const $={
    AXUIElementCreateSystemWide:()=>({}),
    AXUIElementCopyElementAtPosition:(_,x,y,out)=>{out[0]=hit;return 0;},
    CGEventCreateScrollWheelEvent2:(_a,_b,_c,amount)=>({amount}),
    CGPointMake:(x,y)=>[x,y],CGEventSetLocation:(e,p)=>{e.pos=p;},CGEventSetFlags:()=>{},
    CGEventSourceFlagsState:()=>flags,CGEventSourceButtonState:()=>pressed,
    CGEventPost:(_,e)=>posts.push(e)
  };
  const wheel=runInNewContext(script+'\nwheelAtBoundary',{$,Ref:()=>[]});
  const env={current:()=>active,same:(a,b)=>a===b,read:(n,k)=>n[k],attr:(n,k)=>n[k],
    frame:n=>n===region?[0,0,700,800]:[340,y,16,16]};
  const run=()=>wheel(spinner,region,env,win);
  assert.equal(run(),true);
  assert.deepEqual(posts,[{amount:48,pos:[348,234]}]);
  hit=overlay;
  assert.equal(run(),true);
  for (hit of [{AXRole:'AXSheet',AXParent:web},{AXRole:'AXGroup',AXParent:web},
    {...overlay,AXParent:{AXRole:'AXWebArea',AXParent:web}},
    {...overlay,AXParent:{AXRole:'AXWebArea',AXParent:{AXRole:'AXWindow'}}}]) assert.equal(run(),false);
  hit=spinner;
  active=false; assert.equal(run(),false);
  active=true; pressed=true; assert.equal(run(),false);
  pressed=false; flags=0x100000; assert.equal(run(),false);
  flags=0; y=755; assert.equal(run(),false);
  assert.equal(posts.length,2);
});

// Run the panel's actual request loop against a controllable clock.
async function followFixture(round,request) {
  const html=await readFile('plugins/timeline/panel.html','utf8');
  const source=html.slice(html.indexOf('async function followRound('),html.indexOf('async function jumpToRound('));
  let now=0,calls=0;
  const messages=[];
  const follow=runInNewContext(source+'\nfollowRound',{
    jumpRequest:null,setJumpStatus:message=>messages.push(message),Date:{now:()=>now},setTimeout:(fn,ms)=>{now+=ms;fn();},
    tool:async (name,args)=>{
      assert.equal(name,'timeline_locate');
      assert.equal(args.round,round);
      now+=160;
      return request(++calls,args);
    }
  });
  const result=await follow({round},()=>true);
  return {result,calls,now,messages};
}

test('jump hints distinguish travel from waiting for history and do not estimate percentages',async()=>{
  const {messages}=await followFixture(20,n=>[
    {status:'page-limit',near:90},{status:'history-loading',near:60},{status:'revealed'}
  ][n-1]);
  assert.deepEqual(messages,['正在前往第 20 轮（已到第 90 轮附近）','等待更早消息（已到第 60 轮附近）']);
});

test('a moving viewport can take over 42 steps, but a timeout or oscillation still stops',async()=>{
  const moving=await followFixture(1,n=>n===77?{status:'revealed'}:{status:'page-limit',near:78-n});
  assert.equal(moving.result.status,'revealed');
  assert.equal(moving.calls,77);
  const timed=await followFixture(1,n=>({status:'page-limit',near:800-n}));
  assert.ok(timed.now>=30000 && timed.now<=30205);
  const stuck=await followFixture(77,n=>({status:'history-loading',near:n%2?47:80}));
  assert.equal(stuck.calls,11);
});

test('replay the 47–80 gap with a changing left edge and a formatted question at 77',async()=>{
  const f=await navigationFixture();
  f.main.children=[f.region];
  while(f.turns.length<83) f.turns.push({question:'第'+(f.turns.length+1)+'轮独立的问题',answer:'答复'});
  f.turns[76].question='调整插件的安装标识为 \x60timeline@thread-atlas\x60。';
  const rendered=f.bubble(77);
  rendered.children[0].AXValue='调整插件的安装标识为 timeline@thread-atlas。';
  const loads=[47,52,56,61,66,71,76];
  const spinner={AXRole:'AXGroup',AXSubrole:'AXApplicationStatus',
    children:[{AXRole:'AXStaticText',AXValue:'正在加载更早的消息…'}]};
  f.env.frame=n=>n===f.region?[0,0,700,800]:[320,222,16,16];
  const seen=[];
  const mount=()=>{f.region.children=loads.length?[f.bubble(loads[0]),spinner,f.bubble(80)]:[rendered,f.bubble(80)];};
  mount();
  f.env.nudge=n=>{
    assert.equal(n,spinner);
    seen.push(loads.shift());
    mount();
    return true;
  };
  const replay=await followFixture(77,async()=>{
    const {status}=await f.jump(77);
    const [kind,near]=status.split(':');
    return {status:kind,near:Number(near)};
  });
  assert.deepEqual(seen,[47,52,56,61,66,71,76]);
  assert.equal(replay.result.status,'revealed');
  assert.deepEqual(f.moves,[rendered.children[0]]);
});

test('shuffled rows cannot veto a verified native jump or reverse visual paging',async()=>{
  for (const rail of [true,false]) {
    const f=await navigationFixture();
    const high=f.bubble(9),low=f.bubble(3),target=f.bubble(2);
    f.region.children=[high,low];
    f.env.frame=n=>n===f.region?[0,0,700,800]:[0,n===high?530:110,380,45];
    if (!rail) f.main.children.pop();
    f.env.pressMessage=b=>{f.presses.push(b);f.region.children=[target];return 0;};
    f.env.scroll=n=>{f.moves.push(n);if(n===low)f.region.children=[target];return 0;};
    assert.equal((await f.jump(2,true)).status,'revealed');
    assert.deepEqual(f.presses,rail?[f.buttons[1]]:[]);
    assert.deepEqual(f.moves,rail?[target.children[0]]:[low,target.children[0]]);
  }
});

test('a gap without a labelled spinner exposes a verified edge and resumes',async()=>{
  for (const spacer of [null,{AXRole:'AXGroup'},{AXRole:'AXGroup',AXSubrole:'AXApplicationStatus'}]) {
    const f=await navigationFixture();
    f.main.children.pop();
    const lower=f.bubble(2),upper=f.bubble(9),target=f.bubble(8);
    f.region.children=[lower,...(spacer?[spacer]:[]),upper];
    f.env.nudge=()=>assert.fail('never wheel on an unverified loader');
    assert.equal((await f.jump(8,true)).status,'history-loading:9');
    assert.equal(f.moves.length,1);
    assert.ok(f.moves[0]===upper || (spacer?.AXSubrole && f.moves[0]===spacer));
    await f.jump(8);
    assert.equal(f.moves.length,1);
    f.region.children=[target,upper];
    assert.equal((await f.jump(8)).status,'revealed');
  }
});

test('a manual retry on the same round immediately re-arms the rail',async()=>{
  const f=await navigationFixture();
  const target=f.bubble(2);
  f.env.pressMessage=b=>{f.presses.push(b);if(f.presses.length===2) f.region.children=[target];return 0;};
  assert.notEqual((await f.jump(2,true)).status,'revealed');
  await f.jump(2);
  assert.equal(f.presses.length,1);
  assert.equal((await f.jump(2,true)).status,'revealed');
  assert.deepEqual(f.presses,[f.buttons[1],f.buttons[1]]);
});

test('only the start of a new panel click resets native navigation',async()=>{
  const begin=[];
  await followFixture(7,(n,args)=>{
    begin.push(!!args?.begin);
    return n===1?{status:'page-limit',near:5}:{status:'revealed'};
  });
  assert.deepEqual(begin,[true,false]);
});

test('skip empty wrappers and embedded panels, wait through short unrecognized rows',async()=>{
  const f=await navigationFixture();
  const target=f.bubble(3);
  f.region.children=[{AXRole:'AXGroup'},{AXRole:'AXWebArea',children:[f.bubble(3)]},
    {AXRole:'AXGroup',children:[target]}];
  assert.equal((await f.jump(3)).status,'revealed');
  f.region.children=[f.bubble(1)];
  f.region.children[0].children[0].AXValue='继续';
  const pause=f.env.pause;
  let ticks=0;
  f.env.pause=()=>{pause();if(++ticks===3)f.region.children=[target];};
  assert.equal((await f.jump(3,true)).status,'revealed');
  assert.equal(f.presses.length,0);
});

test('a long reply can identify a page for the rail but never count as the target',async()=>{
  for (const short of [true,false]) {
    const f=await navigationFixture();
    const body='这里是第十轮的独立答复内容，解释怎么处理之前历史加载缓慢和索引失效的问题。';
    f.turns[9].answer=body;
    f.turns[9].question='好的';
    const text={AXRole:'AXStaticText',AXValue:body};
    f.region.children=[...(short?[f.bubble(10)]:[]),text];
    const target=f.bubble(2);
    f.env.pressMessage=b=>{f.presses.push(b);f.region.children=[target];return 0;};
    assert.equal((await f.jump(2,true)).status,'revealed');
    assert.deepEqual(f.presses,[f.buttons[1]]);
    assert.deepEqual(f.moves,[target.children[0]]);
  }
});

test('rendered markdown and fragmented bubbles still require the entire question',async()=>{
  const f=await navigationFixture();
  const visible='请检查定位失败的问题。发布说明里有链接。'+'不同的参数与处理方式。'.repeat(17);
  f.turns[6].question='> 请检查定位失败的问题。\n- [发布说明](https://example.test)里有链接。\n'+ '不同的参数与处理方式。'.repeat(17);
  const target=f.bubble(7);
  target.children=Array.from(visible,AXValue=>({AXRole:'AXStaticText',AXValue}));
  f.region.children=[target];
  assert.equal((await f.jump(7)).status,'revealed');
  target.children.push({AXRole:'AXStaticText',AXValue:'其他要求'});
  assert.notEqual((await f.jump(7,true)).status,'revealed');
  assert.equal(f.moves.length,1);
});

test('a preparation burst and a long jump do not tear down the helper mid-flight',async t=>{
  const {jobs,client}=mock(t);
  for (let i=0;i<110;i++){
    const preparing=i<48;
    const response=preparing ? client.prepare() : client.reveal('前往目标轮次');
    jobs.at(-1).stdout.write(preparing?'prepared\n':'page-limit:4\n');
    await response;
  }
  assert.equal(jobs.length,1);
});

test('reply hints never override a conflicting prompt or repeated reply',async()=>{
  const body='这是一段很长的答复，说明如何检查历史记录加载缓慢和索引失效的问题。';
  for (const other of [true,false]) {
    const f=await navigationFixture();
    f.turns[9].answer=body;
    if (!other) f.turns[4].answer=body;
    f.region.children=[...(other?[f.bubble(10,'另一个完全不同的问题')]:[]),{AXRole:'AXStaticText',AXValue:body}];
    assert.equal((await f.jump(2,true)).status,other?'no-anchor':'empty-page');
    assert.deepEqual([f.presses,f.moves],[[],[]]);
  }
});

test('a reply at the requested round must still reveal its user bubble',async()=>{
  for (const loaded of [true,false]) {
    const f=await navigationFixture();
    f.main.children.pop();
    const target=f.bubble(3);
    const text={AXRole:'AXStaticText',AXValue:f.turns[2].answer='答复中的一段独特说明文字，验证这条回答只能用于推断位置，不可用于确认提问。'};
    f.region.children=[text];
    f.env.scroll=n=>{f.moves.push(n);if(loaded) f.region.children=[target,text];return 0;};
    assert.equal((await f.jump(3,true)).status,loaded?'revealed':'empty-page');
    assert.deepEqual(f.moves,loaded?[text,target.children[0]]:[text]);
  }
});

test('an unmounted chat never authorizes a jump to quoted screen text',async()=>{
  const f=await navigationFixture();
  f.main.children=[f.bubble(3).children[0],f.rail];
  assert.equal((await f.jump(3,true)).status,'empty-page');
  assert.deepEqual(f.moves,[]);
  f.main.children=[f.region];
  f.region.children=[f.bubble(7),f.bubble(4)];
  f.env.frame=()=>[0,0,1,1];
  assert.equal((await f.jump(3,true)).status,'row-order');
  f.env.frame=()=>{throw new Error('stale');};
  assert.equal((await f.jump(3,true)).status,'stale-rows');
  assert.deepEqual(f.moves,[]);
});

test('even formatted large conversations stay within the locator pipe limit',async()=>{
  const turns=Array.from({length:3200},(_,i)=>({
    question:'- 关于第'+i+'项的用户提问',
    answer:'第'+i+'项的详细答复内容足够长，支持分段定位时提取方向信息。'
  }));
  const [target]=references('chat',turns,1800,1800);
  await locateRound('chat',turns,target,(phrase,guide)=>{
    assert.ok(Object.keys(guide.markers).length<=3000);
    assert.ok(Object.keys(guide.replyMarkers).length<=1000);
    assert.ok(Object.values(guide.markers).includes(target.round));
    assert.ok(Object.values(guide.replyMarkers).includes(target.round));
    assert.ok(encodeURIComponent(phrase).length+JSON.stringify(guide).length+2<98304);
    assert.ok(!JSON.stringify(guide).includes('详细答复'));
    return 'revealed';
  });
});

test('the host navigation rail mounts a distant message without exposing Find',async()=>{
  const f=await navigationFixture();
  const hit=f.bubble(3);
  f.env.pressMessage=b=>{f.presses.push(b);f.region.children=[f.bubble(3,'引用'),hit];return 0;};
  assert.equal((await f.jump(3)).status,'revealed');
  assert.deepEqual(f.presses,[f.buttons[2]]);
  assert.deepEqual(f.moves,[hit.children[0]]);
  assert.equal((await f.jump(3)).status,'revealed');
  assert.equal(f.presses.length,1);
});

test('a steering message can shift the native index, so verify and correct the landing',async()=>{
  const f=await navigationFixture();
  f.turns[0].promptCount=2;
  f.turns[9].promptCount=2;
  f.buttons.push({AXRole:'AXButton',AXEnabled:true,AXTitle:'Jump to user message 11, bookmarked turn'});
  f.env.pressMessage=b=>{
    f.presses.push(b);
    f.region.children=[f.bubble(b===f.buttons[2]?2:3)];
    return 0;
  };
  assert.equal((await f.jump(3)).status,'revealed');
  assert.deepEqual(f.presses,[f.buttons[2],f.buttons[3]]);
  assert.equal(f.moves.at(-1).AXValue,f.turns[2].question);
});

test('skip untrusted controls, ambiguous rails, malformed numbering and unrelated threads',async()=>{
  for (const mode of ['web','transcript','duplicate','other','disabled','wrong-label','missing','other-thread']) {
    const f=await navigationFixture();
    if (mode==='web') f.main.children[1]={AXRole:'AXWebArea',children:[f.rail]};
    if (mode==='transcript') {f.main.children.pop();f.region.children.push(f.rail);}
    if (mode==='duplicate') f.main.children.push({...f.rail});
    if (mode==='other') f.rail.AXTitle='侧栏';
    if (mode==='disabled') f.buttons[2].AXEnabled=false;
    if (mode==='wrong-label') f.buttons[2].AXTitle='跳转到用户消息 3 并删除';
    if (mode==='missing') f.buttons.pop();
    if (mode==='other-thread') f.region.children=[f.bubble(10,'另一会话')];
    assert.notEqual((await f.jump(3)).status,'revealed',mode);
    assert.equal(f.presses.length,0,mode);
  }
});

test('a pressed marker alone is never success, and a changed foreground ends the request',async()=>{
  const f=await navigationFixture();
  assert.notEqual((await f.jump(3)).status,'revealed');
  assert.notEqual((await f.jump(3)).status,'revealed');
  assert.equal(f.presses.length,1);
  const g=await navigationFixture();
  g.env.pressMessage=()=>{g.env.active=false;return 0;};
  assert.equal((await g.jump(3)).status,'inactive');
  assert.equal(g.moves.length,0);
});
