// macOS JXA. Only inspect the foreground Codex window. Never activate an app,
// send keystrokes, change system permissions, or print any UI text.
const skip = ['AXTextArea','AXTextField','AXButton','AXToolbar','AXMenu','AXOutline','AXSecureTextField'];

// The outer window also contains project navigation and embedded panels. Find
// the main landmark on the host page without entering any nested app frame.
function findMain(win,read,children,deadline) {
  const stack = [[win,false]];
  let main = null;
  for (let count=0;stack.length;count++) {
    if (count>=3000 || Date.now()>deadline) return {status:'timeout'};
    const [node,inside] = stack.pop();
    const role = read(node,'AXRole');
    if (role==='AXStaticText' || skip.includes(role) || (inside && role==='AXWebArea')) continue;
    if (inside && read(node,'AXSubrole')==='AXLandmarkMain') {
      if (main) return {status:'ambiguous'};
      main = node;
      continue;
    }
    const web = inside || role==='AXWebArea';
    for (const child of children(node)) stack.push([child,web]);
  }
  return {main};
}

// Identical on both sides of the pipe. Match the whole user bubble, even
// when the accessibility tree splits a sentence across text nodes.
function questionStamp(text) {
  const s=text.replace(/\s/g,'');
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return [s.length,h>>>0];
}

function wholeQuestion(text,phrase,stamp) {
  const actual=questionStamp(text);
  // The guide only carries numeric length/hash pairs for raw and rendered
  // versions. Still require the literal phrase in that same user bubble.
  for (let i=0;i<stamp.length;i+=2) {
    if (actual[0]===stamp[i] && actual[1]===stamp[i+1])
      return text.replace(/\s/g,'').includes(phrase.replace(/\s/g,''));
  }
  return false;
}

// A user-message rail entry can represent a single prompt or a not-yet-
// expanded turn. Bound the possible positions from both ends. The button
// only requests a neighborhood. A number alone is never a verified hit.
function railRange(guide,count) {
  const {round,rounds,prompt,prompts}=guide;
  if (![round,rounds,prompt,prompts].every(Number.isSafeInteger) ||
      round<1 || round>rounds || prompt<round || prompts-prompt<rounds-round ||
      count<rounds || count>prompts) return null;
  return [Math.max(round,count-(prompts-prompt)), Math.min(prompt,count-(rounds-round))];
}

function railNumber(node,read) {
  if (read(node,'AXRole')!=='AXButton') return 0;
  const label=read(node,'AXTitle')||read(node,'AXDescription')||'';
  const m=/^(?:跳转到用户消息\s*|跳至使用者訊息\s*|Jump to user message )([1-9]\d{0,6})(?:, bookmarked turn|，已添加书签)?$/i.exec(label);
  return m ? Number(m[1]) : 0;
}

// No arbitrary content buttons. Inspect only the named host navigation
// landmark OUTSIDE the transcript and never descend into an app frame.
function messageRail(main,region,env,deadline) {
  const {read,children,same}=env,queue=[main];
  let rail;
  for (let i=0;queue.length;i++) {
    if (i>=180 || Date.now()>deadline) return null;
    const node=queue.pop(),role=read(node,'AXRole');
    if (role!=='AXGroup' || same(node,region)) continue;
    if (read(node,'AXSubrole')==='AXLandmarkNavigation') {
      const name=read(node,'AXTitle')||read(node,'AXDescription')||'';
      if (/^(用户消息|使用者訊息|User messages)$/i.test(name)) {
        if (rail) return null;
        rail=node;
      }
    } else queue.push(...children(node));
  }
  if (!rail) return null;
  const buttons=[];
  queue.push(rail);
  for (let i=0;queue.length;i++) {
    if (i>=4096 || Date.now()>deadline) return null;
    const n=queue.pop(),role=read(n,'AXRole');
    if (role==='AXGroup') queue.push(...children(n).slice().reverse());
    else if (role==='AXButton') {
      if (railNumber(n,read)!==buttons.length+1) return null;
      buttons.push(n);
    }
  }
  return buttons;
}

function jumpByMessage(main,region,guide,phrase,env,deadline,buttons,[lo,hi]) {
  const {read,children,current,pause,same,pressMessage}=env;
  let position=lo;
  // Loading a sparse older page may change button numbers. Limit correction
  // to one nearby button, then let ordinary verified paging take over.
  for (let attempt=0;attempt<2 && Date.now()+350<deadline;attempt++) {
    const button=buttons[position-1];
    if (!current()) return {status:'inactive'};
    const active=threadRegion(main,read,children,deadline);
    if (!active || !same(region,active)) return {status:'inactive'};
    const mountedRows=visibleRows(active,read,children);
    if (!mountedRows?.users.some(n=>userNumber(n,guide,read,children)) &&
        !answerPosition(active,mountedRows,guide,env,deadline)) return null;
    if (!button || railNumber(button,read)!==position || read(button,'AXEnabled')!==true) return null;
    if (!current()) return {status:'inactive'};
    if (pressMessage(button)!==0) return null;
    const started=Date.now(),until=Math.min(deadline,started+1550);
    let next;
    do {
      pause();
      if (!current()) return {status:'inactive'};
      try {
        const mounted=threadRegion(main,read,children,deadline);
        if (!mounted) continue;
        if (!same(region,mounted)) return {status:'inactive'};
        const rows=visibleRows(region,read,children);
        if (!rows) continue;
        const hit=matchQuestion(rows.users,phrase,guide.question,read,children,deadline);
        if (hit.status!=='not-loaded') return hit;
        if (attempt || lo===hi || Date.now()-started<340) continue;
        const numbers=rows.users.map(n=>userNumber(n,guide,read,children)).filter(Boolean);
        if (!numbers.length || numbers.some((n,i)=>i && n<=numbers[i-1])) continue;
        const last=numbers[numbers.length-1];
        if (guide.prompt>last && position<hi) {
          // A partially collapsed rail can have fewer buttons than bubbles.
          next=Math.min(hi,position+guide.prompt-last);
          break;
        }
      } catch (error) {if (error.message!=='stale') throw error;}
    } while (Date.now()<until);
    if (!next) return null;
    position=next;
  }
  return null;
}

function uniqueText(main,phrase,read,children,deadline=Date.now()+2600,stamp) {
  const stack = [main];
  let target = null;
  for (let count=0;stack.length;count++) {
    if (count>=6000 || Date.now()>deadline) return {status:'timeout'};
    const node = stack.pop();
    const role = read(node,'AXRole');
    if (role==='AXStaticText') {
      const text = read(node,'AXValue');
      if (typeof text!=='string' || text.indexOf(phrase)<0) continue;
      if (stamp && !wholeQuestion(text,phrase,stamp)) continue;
      if (target || (!stamp && text.indexOf(phrase)!==text.lastIndexOf(phrase))) return {status:'ambiguous'};
      target = node;
    } else if (role!=='AXWebArea' && !skip.includes(role)) {
      for (const child of children(node)) stack.push(child);
    }
  }
  return target ? {target} : {status:'not-loaded'};
}

// Shared with the other end of the Node/JXA pipe. Direction only, never
// sufficient evidence to report a hit or select the final message.
function prefixId(text) {
  const s=text.replace(/[\s\\*_#\x60~，。！？,.!?]/g,'').slice(0,12);
  if (s.length<5) return 0;
  let h=0;
  for (let i=0;i<s.length;i++) h=Math.imul(31,h)+s.charCodeAt(i)|0;
  return h>>>0;
}

function threadRegion(main,read,children,deadline) {
  const stack=[main];
  for (let i=0;stack.length && i<350 && Date.now()<deadline;i++) {
    const n=stack.pop();
    const role=read(n,'AXRole');
    if (role==='AXWebArea' || role==='AXStaticText' || skip.includes(role)) continue;
    if ((read(n,'AXDOMClassList')||[]).includes('thread-scroll-container')) return n;
    stack.push(...children(n).slice().reverse());
  }
}

// Only the current window of messages is mounted. Walk through the virtual
// list wrappers, never through an embedded panel, toolbar or message editor.
function visibleRows(region,read,children) {
  const queue=[[region,0]];
  // A loading placeholder may precede the actual list. Don't descend into
  // controls, web areas, or an unbounded tree of rendered answer content.
  for (let i=0;i<queue.length && i<32;i++) {
    const [node,depth]=queue[i];
    const items=children(node);
    const users=items.filter(n=>(read(n,'AXDOMClassList')||[]).includes('bg-user-message'));
    if (users.length) return {items,users};
    if (depth>=6) continue;
    for (const child of items) {
      if (queue.length>=32) break;
      if (['AXGroup','AXList','AXListItem'].includes(read(child,'AXRole'))) queue.push([child,depth+1]);
    }
  }
}

// A later message can quote the entire question. Only count complete
// matching user rows. Never select a quote inside a longer row or a reply.
function matchQuestion(users,phrase,stamp,read,children,deadline,preferPhrase=false) {
  let match=null;
  for (const row of users) {
    const stack=[row];
    let text='',target=null;
    for (let i=0;stack.length && i<512;i++) {
      if (Date.now()>deadline) return {status:'timeout'};
      const node=stack.pop(),role=read(node,'AXRole');
      if (role==='AXStaticText') {
        const value=read(node,'AXValue');
        if (typeof value!=='string' || !value.trim()) continue;
        if (!target || (preferPhrase && value.includes(phrase))) target=node;
        text+=value;
        if (text.length>8192) break;
      } else if (role!=='AXWebArea' && !skip.includes(role)) {
        const nodes=children(node);
        if (!nodes.length && role==='AXLink') {
          const label=read(node,'AXTitle');
          if (typeof label==='string' && label.trim()) {
            if (!target) target=node;
            text+=label;
          }
        } else stack.push(...nodes.slice().reverse());
      }
    }
    if (!target || stack.length || text.length>8192 || !wholeQuestion(text,phrase,stamp)) continue;
    if (match) return {status:'ambiguous'};
    match={target,row};
  }
  return match || {status:'not-loaded'};
}

function userPrefix(node,read,children) {
  const stack=[node];
  let prefix='';
  for (let i=0;stack.length && i<45 && prefix.length<64;i++) {
    const n=stack.pop();
    const role=read(n,'AXRole');
    if (role==='AXStaticText') {
      const value=read(n,'AXValue');
      if (typeof value==='string') prefix+=value.slice(0,64);
      if (prefix.replace(/[\s\\*_#\x60~，。！？,.!?]/g,'').length>=12) break;
    } else if (role!=='AXWebArea' && !skip.includes(role)) {
      stack.push(...children(n).slice().reverse());
    }
  }
  return prefixId(prefix);
}

function userNumber(node,guide,read,children) {
  return guide.markers[userPrefix(node,read,children)];
}

// A long answer may fill the viewport. Use its unique line fingerprint as
// a direction hint only, and never read nested panels or the user's input.
function answerPosition(region,rows,guide,env,deadline) {
  const {read,children}=env;
  if (!guide.replyMarkers || !Object.keys(guide.replyMarkers).length) return null;
  // A copied reply cannot override a conflicting user prompt. Only use
  // answer hints on pages with no identifiable prompt or just short ones.
  if (rows?.users.some(n=>userPrefix(n,read,children))) return null;
  const queue=[region];
  for (let i=0;i<queue.length && i<128 && Date.now()<deadline;i++) {
    const node=queue[i],role=read(node,'AXRole');
    if (skip.includes(role) || role==='AXWebArea') continue;
    if (role==='AXStaticText') {
      const text=read(node,'AXValue');
      if (typeof text!=='string') continue;
      for (const line of text.slice(0,960).split('\n').slice(0,24)) {
        const head=line.replace(/\s/g,'').slice(0,40);
        if (head.length<24) continue;
        const number=guide.replyMarkers[questionStamp(head)[1]];
        if (number) return {node,number,reply:true};
      }
    } else if (!(read(node,'AXDOMClassList')||[]).includes('bg-user-message')) {
      for (const child of children(node)) {
        if (queue.length>=128) break;
        queue.push(child);
      }
    }
  }
  return null;
}

function increasing(list) {
  return list.every((x,i)=>!i || x.number>list[i-1].number);
}

// Only repair conflicting AX order when the actual positions support it.
// Offscreen rows can all be clipped to the same Y. Sorting those by round
// would fabricate a direction, so prefer the rail or a fresh frame.
function visualOrder(list,frame) {
  if (!frame) return null;
  const measured=list.map(x=>({...x,y:frame(x.node)?.[1]}));
  if (measured.some(x=>!Number.isFinite(x.y))) return null;
  measured.sort((a,b)=>a.y-b.y);
  if (measured.some((x,i)=>i && x.y===measured[i-1].y)) return null;
  return increasing(measured) ? measured : null;
}

// The host can display a spinner while it fetches the previous block.
// Scrolling that same element repeatedly cannot reveal another message.
function loadingEarlier(edge,read,children) {
  const queue=[edge];
  for (let count=0;queue.length && count<8;count++) {
    const n=queue.pop();
    const role=read(n,'AXRole');
    if (role==='AXStaticText') {
      const text=read(n,'AXValue');
      if (typeof text==='string' && /^(?:正在加载更早的消息|加载更早的消息中|Loading (?:earlier|previous|older) messages)[.…\s]*$/i.test(text)) return true;
    } else if (role==='AXGroup') queue.push(...children(n));
  }
  return false;
}

// Only a verified loading indicator in the main chat may receive a small
// wheel step. AXScrollToVisible on an already visible spinner is a no-op.
function wheelAtBoundary(node,region,env,win) {
  const {read,attr,frame,same,current}=env;
  if (!current() || read(node,'AXSubrole')!=='AXApplicationStatus') return false;
  const g=frame(node),box=frame(region);
  if (!g || !box || g[2]<8 || g[2]>64 || g[3]<8 || g[3]>64) return false;
  const x=g[0]+g[2]/2,y=g[1]+g[3]/2;
  if (x<box[0]+24 || x>box[0]+box[2]-24 || y<box[1]+18 || y>box[1]+box[3]-110) return false;
  const hit=Ref();
  if ($.AXUIElementCopyElementAtPosition($.AXUIElementCreateSystemWide(),x,y,hit)!==0) return false;
  // Electron sometimes reports a pointer-transparent host decoration
  // above the actual spinner. Reject dialogs, app frames and other windows.
  let n=hit[0],inside=false,transparent=false,web=null;
  for (let i=0;n && i<32 && !same(n,win);i++,n=attr(n,'AXParent')) {
    const role=read(n,'AXRole');
    if (skip.includes(role) || role==='AXSheet' || role==='AXWindow') return false;
    if (same(n,region)) inside=true;
    if (i===0 && role==='AXGroup') transparent=(read(n,'AXDOMClassList')||[]).includes('pointer-events-none');
    if (role==='AXWebArea') {if (web) return false;web=n;}
  }
  if (!n || !same(n,win) || !web || !(inside || transparent)) return false;
  n=region;
  for (let i=0;n && i<28 && !same(n,web);i++) n=attr(n,'AXParent');
  if (!n || !same(n,web)) return false;
  const event=$.CGEventCreateScrollWheelEvent2(null,0,1,48,0,0);
  if (!event) return false;
  $.CGEventSetLocation(event,$.CGPointMake(x,y));
  $.CGEventSetFlags(event,0);
  const latest=frame(node);
  if (!latest || latest.some((v,i)=>v!==g[i]) || !current() ||
      ($.CGEventSourceFlagsState(1)&0x1e0000) ||
      $.CGEventSourceButtonState(1,0) || $.CGEventSourceButtonState(1,1)) return false;
  $.CGEventPost(1,event);
  return true;
}

function inView(region,node,frame) {
  const r=frame(region),b=frame(node);
  // Electron clips off-screen virtual rows to zero or one point.
  return !!(r && b && b[2]>1 && b[3]>1 && b[1]+b[3]>r[1]+3 && b[1]<r[1]+r[3]-3);
}

// Older and newer blocks may coexist, separated by a loader. Its position
// relative to verified user messages tells us which turns are still missing.
function missingBlock(rows,identified,prompt,env,followups) {
  const {read,children,same=(a,b)=>a===b}=env;
  const right=identified.findIndex(x=>x.number>prompt);
  if (right<1) return null;
  const before=identified[right-1],after=identified[right];
  const leftIndex=rows.items.findIndex(n=>same(n,before.node));
  const rightIndex=rows.items.findIndex(n=>same(n,after.node));
  let marker=null;
  for (let i=leftIndex+1;leftIndex>=0 && i<rightIndex;i++) {
    const node=rows.items[i];
    if (read(node,'AXSubrole')==='AXApplicationStatus') {
      if (loadingEarlier(node,read,children))
        return {node,left:before.number,right:after.number};
      marker=node;
    }
  }
  // No loaded original between two ordered rows. Hand the matching
  // ordinal back to the reader; no scroll is allowed on this hint alone.
  if (!marker && leftIndex>=0 && rightIndex>leftIndex && followups?.includes(after.number))
    return {related:after.number};
  // No labelled spinner: expose a boundary, never synthesize a wheel event.
  // A named control may appear only after the boundary has entered view.
  const fromLeft=prompt-before.number<after.number-prompt;
  const closest=(fromLeft ? before : after).node;
  return {node:marker || closest,left:before.number,right:after.number,
    passive:true,alternate:closest};
}

// Preserve a bounded wait across RPCs. A changed target, region or block
// starts fresh. Never keep sending scroll events to a stalled loader.
function waitForBlock(block,region,guide,env) {
  const {current,scroll,frame,nudge}=env;
  const {left,right,node}=block;
  let held=env.boundary;
  if (!held || held.left!==left || held.right!==right) {
    // If one side of a gap stays pinned, report progress on the moving
    // side so the panel doesn't time out while more pages are arriving.
    const near=left && (!right || held?.right===right || (!held && guide.prompt-left<right-guide.prompt)) ? left : right;
    held=env.boundary={region,prompt:guide.prompt,left,right,near,until:Date.now()+11000,
      exposed:false,attempts:0,next:0,passive:block.passive};
  }
  if (!current()) return {status:'inactive'};
  if (block.passive) {
    if (held.attempts<2 && Date.now()>=held.next) {
      const target=held.attempts ? block.alternate : node;
      if (scroll(target)!==0) return {status:'no-scroll'};
      held.attempts++;
      held.next=Date.now()+1000;
    }
    if (held.attempts===2 && Date.now()>=held.next) return {status:'page-gap'};
    return {status:'history-loading:'+held.near};
  }
  if (held.passive) {
    held.passive=false;
    held.attempts=held.next=0;
  }
  if (frame && nudge && inView(region,node,frame)) {
    if (held.attempts<2 && Date.now()>=held.next) {
      held.attempts++;
      held.next=Date.now()+1200;
      nudge(node,region);
    }
  } else if (!held.exposed) {
    if (scroll(node)!==0) return {status:'no-scroll'};
    held.exposed=true;
  }
  return {status:'history-loading:'+held.near};
}

// A marker can only tell us which edge to expose next. Stop on conflicting
// ordering, changed context or a stalled list. A long answer can take us
// past the target. Allow one correction from the other side.
function pageToText(region,phrase,guide,env,deadline,main) {
  const {read,children,current,scroll,pause,same=(a,b)=>a===b}=env;
  // Compare user-message ordinals throughout paging. Several different
  // rows can belong to one execution. A repeated ordinal is still unsafe.
  const {prompt}=guide;
  let direction=0,lastEdge=null,repeated=0,corrected=false,waitingUntil=0;
  const started=Date.now();
  let near=0;
  const held=env.boundary;
  if (held && (held.prompt!==prompt || !same(held.region,region) || started>=held.until))
    env.boundary=null;
  const progress=reason=>({status:env.sliced && near ? reason+':'+near : reason});
  const miss=reason=>({status:env.sliced ? reason : 'not-loaded'});
  // Count page moves. A spinner above a mounted page can still be off
  // screen. Try to expose it once, then wait for the next page.
  for (let step=0;step<18 && Date.now()<deadline;) {
    if (!current()) return {status:'inactive'};
    let rows=visibleRows(region,read,children);
    if (rows && guide.question) {
      const match=matchQuestion(rows.users,phrase,guide.question,read,children,deadline,guide.mountedOnly);
      if (match.status!=='not-loaded') {env.boundary=null;return match;}
    }
    if (guide.mountedOnly) return {status:'not-loaded'};
    let identified=rows ? rows.users.map(node=>({node,number:userNumber(node,guide,read,children)})).filter(x=>x.number) : [];
    if (!identified.length && env.sliced) {
      const answer=answerPosition(region,rows,guide,env,deadline);
      if (answer) {
        identified=[answer];
        if (!rows) rows={items:children(region),users:[]};
      }
    }
    if (!identified.length) {
      // Detached rows and short prompts aren't enough to identify a thread.
      // Reacquire before giving up. Never press a button on count alone.
      if (env.sliced && Date.now()-started<420) {pause();pause();continue;}
      if (env.boundary?.near) return {status:'history-loading:'+env.boundary.near};
      return near ? progress('page-limit') : miss(rows?'no-anchor':'empty-page');
    }
    const shuffled=!increasing(identified);
    const ordered=shuffled ? visualOrder(identified,env.frame) : identified;
    if (ordered) identified=ordered;
    const numbers=identified.map(x=>x.number);
    const down=prompt>numbers[numbers.length-1];
    const between=!down && prompt>=numbers[0];
    const previous=near;
    near=down?numbers[numbers.length-1]:numbers[0];
    if (env.sliced) env.lastKnown=near;
    const items=down ? rows.items.slice().reverse() : rows.items;
    let edge=shuffled ? identified[down?identified.length-1:0].node :
      items.find(n=>{
        const role=read(n,'AXRole');
        if (!['AXGroup','AXStaticText','AXHeading','AXList'].includes(role)) return false;
        // The host pins a separate copy of the latest turn after the
        // virtual rows. Exposing that wrapper would jump to the end.
        return !down || role!=='AXGroup' ||
          !(read(n,'AXDOMClassList')||[]).some(c=>['absolute','fixed','sticky'].includes(c));
      });
    const boundary=edge && loadingEarlier(edge,read,children);
    // A downward hop should expose a question ahead of the reader, not
    // the last answer's controls or a pinned tail below the current page.
    if (down && ordered && env.frame && !boundary && !repeated) {
      const frame=env.frame(region);
      if (frame) {
        for (const {node} of identified) {
          const next=env.frame(node);
          if (next && next[1]>=frame[1]+frame[3]-1) {edge=node;break;}
        }
      }
    }
    repeated=edge && lastEdge && previous===near && same(lastEdge,edge) ? repeated+1 : 0;
    if (env.pressMessage && guide.question && !env.triedRail &&
        (shuffled || !edge || between || boundary || repeated || identified[0].reply || Math.abs(prompt-near)>2)) {
      env.triedRail=true;
      const buttons=messageRail(main,region,env,Math.min(deadline,Date.now()+550));
      const range=buttons && railRange(guide,buttons.length);
      if (range) {
        env.boundary=null;
        const hit=jumpByMessage(main,region,guide,phrase,env,deadline,buttons,range);
        if (hit) return hit;
        // After a host jump none of the old page's elements are reliable.
        direction=0;
        lastEdge=null;
        continue;
      }
    }
    if (!ordered) return miss('row-order');
    if (between && identified[0].reply) {
      // The reply at the destination is not the user bubble. Bring the
      // adjacent boundary into view once and reacquire the list.
      if (!env.boundary?.reply) {
        env.boundary={region,prompt,reply:true,until:Date.now()+2500};
        if (!current()) return {status:'inactive'};
        if (scroll(identified[0].node)!==0) return {status:'no-scroll'};
        pause();pause();
        continue;
      }
      return miss('empty-page');
    }
    if (between && numbers.includes(prompt)) return miss('text-mismatch');
    if (!edge) return miss('no-edge');
    if (direction && (direction>0)!==down) {
      if (corrected) return miss('unstable-page');
      corrected=true;
    }
    direction=down ? 1 : -1;
    if (env.sliced) {
      const gap=between ? missingBlock(rows,identified,prompt,env,guide.followups) :
        boundary ? {node:edge,left:down?near:0,right:down?0:near} : null;
      if (gap?.related) return {status:'followup:'+gap.related};
      if (gap) return waitForBlock(gap,region,guide,env);
    }
    if (between) return miss('page-gap');
    env.boundary=null;
    if (env.sliced && (Date.now()-started>=800 || step>=6)) return progress('page-limit');
    const waiting=boundary && repeated>0;
    if (waiting) {
      if (env.sliced) return progress('history-loading');
      if (!waitingUntil) waitingUntil=Math.min(deadline,Date.now()+3200);
      if (Date.now()>=waitingUntil) return {status:'history-loading'};
    } else if (env.sliced && repeated===1) {
      // Electron sometimes keeps the same virtual rows for one more frame.
      // Let the first scroll settle before issuing another one.
      pause();pause();
      continue;
    } else {
      waitingUntil=0;
      step++;
      if (repeated>1) return env.sliced ? progress('page-limit') : {status:'not-loaded'};
    }
    lastEdge=edge;
    if (!current()) return {status:'inactive'};
    if (Date.now()>=deadline) break;
    if (!waiting && scroll(edge)!==0) return {status:'no-scroll'};
    // A virtual list can mount the next window in a single animation
    // frame. Observe it early. The repeated-edge check handles slower frames.
    for (let tick=0;tick<(env.sliced ? 2 : 4);tick++) pause();
    if (!current()) return {status:'inactive'};
    const mounted=threadRegion(main,read,children,deadline);
    if (Date.now()>=deadline) break;
    if (!mounted || !same(region,mounted)) return {status:'inactive'};
    if (!guide.question) {
      const match=uniqueText(region,phrase,read,children,deadline);
      if (match.status!=='not-loaded') return match;
    }
  }
  return progress(waitingUntil?'history-loading':'page-limit');
}

// Hold only the window reference and the ownership of the temporary flag.
// Every click rechecks the current document, text uniqueness and window.
function macSession(win,env) {
  const {read,children,current,enhanced,setEnhanced,pause,scroll}=env;
  let restore=false;
  function enableIfNeeded(view) {
    if (!view.main && !view.status && current() && enhanced()===false) {
      // The setter can report an error even when the setting takes effect.
      restore=true;
      setEnhanced(true);
    }
  }
  function prepare() {
    if (!current()) return 'inactive';
    if (enhanced()===false) enableIfNeeded(findMain(win,read,children,Date.now()+500));
    return 'prepared';
  }
  function find(phrase,guide) {
    if (guide?.begin || guide?.prompt!==env.railPrompt || Date.now()-env.railTime>35000) {
      env.triedRail=false;
      env.boundary=null;
      env.railPrompt=guide?.prompt;
      env.railTime=Date.now();
    }
    env.lastKnown=0;
    const deadline=Date.now()+7750;
    // A virtualized row may disappear between two accessibility calls.
    // Acquire fresh references with the same overall time budget.
    try { return search(phrase,guide,deadline); }
    catch (error) {
      for (let retry=0;retry<3 && error.message==='stale';retry++) {
        if (!current()) return 'inactive';
        // A page was already confirmed on this call. Yield to the panel
        // instead of spending several retries inside a moving AX tree.
        if (env.sliced && env.lastKnown) return 'page-limit:'+env.lastKnown;
        if (Date.now()+200>=deadline) break;
        pause();pause();
        try {return search(phrase,guide,deadline);} catch (next) {error=next;}
      }
      if (error.message==='stale') return env.sliced ? 'stale-rows' : 'not-loaded';
      throw error;
    }
  }
  function search(phrase,guide,deadline) {
    if (!current()) return 'inactive';
    const readyBy=Math.min(deadline,Date.now()+4000);
    let view=findMain(win,read,children,readyBy);
    enableIfNeeded(view);
    while (!view.main && !view.status && Date.now()<readyBy) {
      if (!current()) return 'inactive';
      pause();
      view=findMain(win,read,children,readyBy);
    }
    if (view.status) return view.status;
    if (!view.main) return 'not-ready';
    const region=guide && guide.markers && threadRegion(view.main,read,children,deadline);
    const stamp=guide && guide.question;
    if (env.sliced && guide?.markers && !region) return 'empty-page';
    let match=stamp && region ? {status:'not-loaded'} :
      uniqueText(region || view.main,phrase,read,children,Math.min(deadline,Date.now()+2600),stamp);
    if (region && match.status==='not-loaded')
      match=pageToText(region,phrase,guide,env,Math.min(deadline,Date.now()+4800),view.main);
    if (!match.target) return match.status;
    if (match.row) {
      match=matchQuestion([match.row],phrase,stamp,read,children,deadline,guide.mountedOnly);
      if (!match.target) return env.sliced && match.status==='not-loaded' ? 'stale-rows' : match.status;
    } else {
      const text=read(match.target,'AXValue');
      if (typeof text!=='string' || !text.includes(phrase) ||
          (stamp && !wholeQuestion(text,phrase,stamp))) return env.sliced ? 'stale-rows' : 'not-loaded';
    }
    if (!current()) return 'inactive';
    env.triedRail=false;
    if (scroll(match.target)!==0) return 'no-scroll';
    if (env.frame && region && match.row) {
      // The AX operation is asynchronous and can succeed on a detached
      // virtual row. Confirm the same question in the viewport after paint.
      const until=Math.min(deadline,Date.now()+600);
      let seen=false;
      do {
        pause();
        if (!current()) return 'inactive';
        const updated=threadRegion(view.main,read,children,deadline);
        if (!updated || !env.same(region,updated)) return 'inactive';
        const rows=visibleRows(region,read,children);
        const found=rows && matchQuestion(rows.users,phrase,stamp,read,children,deadline,guide.mountedOnly);
        if (found?.status==='ambiguous') return 'ambiguous';
        const visible=found?.target && inView(region,found.target,env.frame);
        if (visible && seen) return 'revealed';
        seen=visible;
      } while (Date.now()<until);
      return 'no-scroll';
    }
    return 'revealed';
  }
  function close() {
    if (restore && enhanced()===true) setEnhanced(false);
    restore=false;
  }
  return {prepare,find,close};
}

// The parent sends one bounded ASCII line at a time. EOF on idle, shutdown
// or loss of the parent also releases the temporary accessibility setting.
function serve(session,input,output) {
  let pending='';
  try {
    for (;;) {
      const chunk=input.availableData;
      // JXA can box NSUInteger(0) as a truthy object. Explicitly coerce
      // the byte count so EOF always reaches the restoration block.
      if (!(Number(chunk.length)>0)) break;
      pending+=ObjC.unwrap($.NSString.alloc.initWithDataEncoding(chunk,$.NSUTF8StringEncoding));
      if (pending.length>98304) return 'unavailable';
      if (!pending.endsWith('\n')) continue;
      const [encoded,route]=pending.slice(0,-1).split('\t');
      const phrase=decodeURIComponent(encoded);
      pending='';
      if (phrase && (phrase.length<5 || phrase.length>48)) return 'unavailable';
      const result=phrase ? session.find(phrase,route && JSON.parse(route)) : session.prepare();
      output.writeData($(result+'\n').dataUsingEncoding($.NSUTF8StringEncoding));
      if (result==='inactive') break;
    }
  } finally {
    session.close();
  }
}

function run() {
  ObjC.import('AppKit');
  ObjC.import('ApplicationServices');
  if (!$.AXIsProcessTrusted()) return 'permission';
  // AX attributes return generic CF references. Use one consistent bridge type
  // for the app, window and child elements, including output parameters.
  ObjC.bindFunction('AXUIElementCreateApplication',['id',['int']]);
  ObjC.bindFunction('AXUIElementCopyAttributeValue',['int',['id','id','id *']]);
  ObjC.bindFunction('AXUIElementSetAttributeValue',['int',['id','id','id']]);
  ObjC.bindFunction('AXUIElementSetMessagingTimeout',['int',['id','float']]);
  ObjC.bindFunction('AXUIElementPerformAction',['int',['id','id']]);
  ObjC.import('CoreGraphics');
  ObjC.bindFunction('AXValueGetValue',['bool',['id','int','void *']]);
  ObjC.bindFunction('AXUIElementCreateSystemWide',['id',[]]);
  ObjC.bindFunction('AXUIElementCopyElementAtPosition',['int',['id','float','float','id *']]);
  const bytes=$.NSMutableData.dataWithLength(16);
  const frame=node=>{
    const pos=attr(node,'AXPosition'),size=attr(node,'AXSize');
    if (!pos || !size || !$.AXValueGetValue(pos,1,bytes.mutableBytes)) return null;
    const p=$.NSValue.valueWithBytesObjCType(bytes.mutableBytes,'{CGPoint=dd}').pointValue;
    if (!$.AXValueGetValue(size,2,bytes.mutableBytes)) return null;
    const s=$.NSValue.valueWithBytesObjCType(bytes.mutableBytes,'{CGSize=dd}').sizeValue;
    return [p.x,p.y,s.width,s.height];
  };
  const active = () => $.NSWorkspace.sharedWorkspace.frontmostApplication;
  const app = active();
  if (ObjC.unwrap(app.bundleIdentifier)!=='com.openai.codex') return 'inactive';
  const root = $.AXUIElementCreateApplication(app.processIdentifier);
  $.AXUIElementSetMessagingTimeout(root,0.25);
  const attr = (node,key)=>{
    const ref = Ref();
    const result = $.AXUIElementCopyAttributeValue(node,$(key),ref);
    if (result===-25205 || result===-25212) return null;
    if (result===-25202 || result===-25204) throw new Error('stale');
    if (result!==0) throw new Error('unavailable');
    return ref[0];
  };
  const read = (node,key)=>{
    const v = attr(node,key);
    if (v && key==='AXDOMClassList') return ObjC.deepUnwrap(v);
    return v ? ObjC.unwrap(v) : null;
  };
  const children = node=>{
    const list = attr(node,'AXChildren');
    const result = [];
    if (list) for (let i=0; i<list.count; i++) result.push(list.objectAtIndex(i));
    return result;
  };
  try {
    const win = attr(root,'AXFocusedWindow');
    if (!win) return 'inactive';
    const env={
      sliced:true,attr,frame,
      nudge:(node,region)=>wheelAtBoundary(node,region,env,win),
      pressMessage:button=>$.AXUIElementPerformAction(button,$('AXPress')),
      read,children,same:(a,b)=>$.CFEqual(a,b),
      current:()=>{
        if (app.processIdentifier!==active().processIdentifier) return false;
        const focused=attr(root,'AXFocusedWindow');
        return !!focused && $.CFEqual(win,focused);
      },
      enhanced:()=>read(root,'AXEnhancedUserInterface'),
      setEnhanced:value=>$.AXUIElementSetAttributeValue(root,$('AXEnhancedUserInterface'),$(value)),
      pause:()=>delay(0.04),
      scroll:target=>$.AXUIElementPerformAction(target,$('AXScrollToVisible'))
    };
    const session=macSession(win,env);
    return serve(session,$.NSFileHandle.fileHandleWithStandardInput,$.NSFileHandle.fileHandleWithStandardOutput);
  } catch (_) { return 'unavailable'; }
}
