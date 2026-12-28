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
  const s=text.replace(/[\s*_#\x60~，。！？,.!?]/g,'').slice(0,12);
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
  let node=region;
  for (let depth=0;depth<7;depth++) {
    const items=children(node);
    const users=items.filter(n=>(read(n,'AXDOMClassList')||[]).includes('bg-user-message'));
    if (users.length) return {items,users};
    if (!items.length || items.length>4) break;
    node=items[0];
    const role=read(node,'AXRole');
    if (role==='AXWebArea' || skip.includes(role)) break;
  }
}

// A later message can quote the entire question. Only count complete
// matching user rows. Never select a quote inside a longer row or a reply.
function matchQuestion(users,phrase,stamp,read,children,deadline) {
  let match=null;
  for (const row of users) {
    const stack=[row];
    let text='',target=null;
    for (let i=0;stack.length && i<128;i++) {
      if (Date.now()>deadline) return {status:'timeout'};
      const node=stack.pop(),role=read(node,'AXRole');
      if (role==='AXStaticText') {
        const value=read(node,'AXValue');
        if (typeof value!=='string' || !value.trim()) continue;
        if (!target) target=node;
        text+=value;
        if (text.length>8192) break;
      } else if (role!=='AXWebArea' && !skip.includes(role)) {
        stack.push(...children(node).slice().reverse());
      }
    }
    if (!target || stack.length || text.length>8192 || !wholeQuestion(text,phrase,stamp)) continue;
    if (match) return {status:'ambiguous'};
    match={target,row};
  }
  return match || {status:'not-loaded'};
}

function userNumber(node,guide,read,children) {
  const stack=[node];
  let prefix='';
  for (let i=0;stack.length && i<45 && prefix.length<64;i++) {
    const n=stack.pop();
    const role=read(n,'AXRole');
    if (role==='AXStaticText') {
      const value=read(n,'AXValue');
      if (typeof value==='string') prefix+=value.slice(0,64);
      const number=guide.markers[prefixId(prefix)];
      if (number) return number;
    } else if (role!=='AXWebArea' && !skip.includes(role)) {
      stack.push(...children(n).slice().reverse());
    }
  }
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

// A marker can only tell us which edge to expose next. Stop on conflicting
// ordering, changed context or a stalled list. A long answer can take us
// past the target. Allow one correction from the other side.
function pageToText(region,phrase,guide,env,deadline,main) {
  const {read,children,current,scroll,pause,same=(a,b)=>a===b}=env;
  let direction=0,lastEdge=null,repeated=0,corrected=false,waitingUntil=0;
  const started=Date.now();
  let near=0;
  const held=env.boundary;
  if (held && (held.round!==guide.round || !same(held.region,region) || started>=held.until))
    env.boundary=null;
  const progress=reason=>({status:env.sliced && near ? reason+':'+near : reason});
  // Count page moves. A spinner above a mounted page can still be off
  // screen. Try to expose it once, then wait for the next page.
  for (let step=0;step<18 && Date.now()<deadline;) {
    if (!current()) return {status:'inactive'};
    const rows=visibleRows(region,read,children);
    if (!rows) {
      // The old rows may detach before the next page is mounted.
      if (env.sliced && Date.now()-started<420) {pause();pause();continue;}
      if (env.boundary) return {status:'history-loading:'+env.boundary.near};
      return near ? progress('page-limit') : {status:'not-loaded'};
    }
    if (guide.question) {
      const match=matchQuestion(rows.users,phrase,guide.question,read,children,deadline);
      if (match.status!=='not-loaded') {env.boundary=null;return match;}
    }
    const numbers=rows.users.map(n=>userNumber(n,guide,read,children)).filter(Boolean);
    if (!numbers.length || numbers.some((n,i)=>i && n<=numbers[i-1])) return {status:'not-loaded'};
    const down=guide.round>numbers[numbers.length-1];
    if (!down && guide.round>=numbers[0]) return {status:'not-loaded'};
    const previous=near;
    near=down?numbers[numbers.length-1]:numbers[0];
    if (env.sliced) env.lastKnown=near;
    if (direction && (direction>0)!==down) {
      if (corrected) return {status:'not-loaded'};
      corrected=true;
    }
    direction=down ? 1 : -1;
    const items=down ? rows.items.slice().reverse() : rows.items;
    const edge=items.find(n=>['AXGroup','AXStaticText','AXHeading','AXList'].includes(read(n,'AXRole')));
    if (!edge) return {status:'not-loaded'};
    repeated=lastEdge && previous===near && same(lastEdge,edge) ? repeated+1 : 0;
    const boundary=!down && loadingEarlier(edge,read,children);
    // Across RPCs, observe a loading edge without scrolling it repeatedly.
    // Never block a new destination, a changed page or a new window.
    if (env.sliced && boundary && env.boundary?.near===near)
      return progress('history-loading');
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
    if (env.sliced && boundary) env.boundary={region,round:guide.round,near,until:Date.now()+9500};
    for (let tick=0;tick<4;tick++) pause();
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
      if (error.message==='stale') return 'not-loaded';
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
    let match=stamp && region ? {status:'not-loaded'} :
      uniqueText(view.main,phrase,read,children,Math.min(deadline,Date.now()+2600),stamp);
    if (region && match.status==='not-loaded')
      match=pageToText(region,phrase,guide,env,Math.min(deadline,Date.now()+4800),view.main);
    if (!match.target) return match.status;
    if (match.row) {
      match=matchQuestion([match.row],phrase,stamp,read,children,deadline);
      if (!match.target) return match.status;
    } else {
      const text=read(match.target,'AXValue');
      if (typeof text!=='string' || !text.includes(phrase) ||
          (stamp && !wholeQuestion(text,phrase,stamp))) return 'not-loaded';
    }
    if (!current()) return 'inactive';
    return scroll(match.target)===0 ? 'revealed' : 'no-scroll';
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
      sliced:true,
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
