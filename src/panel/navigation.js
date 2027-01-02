// Prepare only the accessibility bridge. No round, text or key is sent
// until an actual click. Polling for new summaries never renews the lease.
let lastPrepare=-Infinity, displayMode;
// One Linux profile may serve several desktops. Enabling the Mac helper
// must not remove click-to-copy from desktops without a native adapter.
const remoteNavigator=()=>snapshot?.navigation==='navigator' && /Mac/i.test(navigator.platform);
const searchOnly=()=>snapshot?.navigation==='search' || (snapshot?.navigation==='navigator' && !remoteNavigator());
const [shortcut,pasteKey]=/Mac/i.test(navigator.platform)?['⌘F','⌘V']:['Ctrl+F','Ctrl+V'];
const findHint='点主对话，按 '+shortcut+' 再按 '+pasteKey+' 查找。';
const locateHelp=$('#locateHelp'), jumpSteps=Array.from(locateHelp.children);
const copySteps=['点轮次复制定位词。','切到主对话，','按 '+shortcut+' 再按 '+pasteKey+' 查找。'].map(text=>el('span','',text));
let visibilityEpoch=0;
function roundIcon(single=true) {
  const icon=el('span','out');
  if (!single) icon.innerHTML='<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.2v7.4M3.3 6.9 6 9.6l2.7-2.7"/></svg>';
  else if (searchOnly()) icon.innerHTML='<svg width="13" height="13" aria-hidden="true"><use href="#i-copy"/></svg>';
  else icon.textContent='↗';
  return icon;
}
const roundAction=label=>searchOnly() ? '复制'+label+'的定位词' : '在主对话定位'+label;
function prepareLocator() {
  if (preview || snapshot?.navigation==='navigator' || searchOnly() || document.hidden || !timer || !snapshot?.total || !/Mac/i.test(navigator.platform)) return;
  const now=performance.now();
  if (now-lastPrepare<8000) return;
  lastPrepare=now;
  tool('timeline_prepare',{}).catch(()=>{}); // Older hosts still support click-to-locate.
}
const intent=['pointerover','focusin','wheel','keydown'];
function onVisibility() {
  if (document.hidden) return suspend();
  suspended=false;
  schedulePoll();
  if (displayMode==='fullscreen') prepareLocator();
  poll();
}
// Show progress on the clicked control. A successful direct jump should
// not open a second copy of the index or push the next question down.
let activeJump=null,lastResult=null,confirmed=null,confirmTimer;
const announce=$('#actionStatus');
const jumpProgress=$('#jumpProgress'),jumpMessage=$('#jumpMessage'),cancelJump=$('#cancelJump');
function renderJumpMessage() {
  if (!activeJump || jumpProgress.hidden) return;
  const {message,compact}=activeJump;
  jumpMessage.textContent=message;
  if (compact && jumpMessage.scrollWidth>jumpMessage.clientWidth) jumpMessage.textContent=compact;
}
function setJumpStatus(message,compact) {
  if (activeJump.message===message) return;
  activeJump.message=message;
  activeJump.compact=compact;
  announce.textContent=message;
  renderJumpMessage();
}
// Keep the remote receipt focused until the click actually cancels its route.
cancelJump.onpointerdown=e=>e.preventDefault();
cancelJump.onclick=stopJump;
function clearConfirmation() {
  clearTimeout(confirmTimer);
  confirmed?.classList.remove('sent');
  confirmed=null;
  announce.classList.remove('searchHint');
  announce.textContent='';
}
function jumpAction(className,icon,label) {
  const button=el('button',className);
  button.innerHTML='<svg width="14" height="14" aria-hidden="true"><use href="#i-'+icon+'"/></svg>';
  button.append(el('span','',label));
  return button;
}
let jumpRequest;
function stopJump() {
  if (!activeJump) return;
  const {trigger,retrying,hint}=activeJump;
  activeJump.abortRoute?.();
  activeJump=null;
  clearTimeout(hint);
  retrying?.replaceChildren();
  trigger.removeAttribute('aria-busy');
  main.classList.remove('locating');
  jumpProgress.hidden=true;
  jumpMessage.textContent='';
  announce.textContent='';
}
// Scoped to a single click. The authenticated, text-free request crosses
// the remote panel boundary via the focused accessibility element. Each
// response has its own control, so a timeout can never mean "success".
function remoteJump(job,packet,current) {
  if (!document.hasFocus() || !current()) return {status:'inactive'};
  const {wire,signature,publicKey}=packet;
  const nonce=wire?.match(/^atv1-([a-f0-9]{32})-/)?.[1];
  if (!nonce || wire.length>24576 || !/^[a-z0-9 -]+$/.test(wire) ||
      !(publicKey ? /^[a-f0-9]{64}$/.test(publicKey) && /^[a-f0-9]{128}$/.test(signature)
        : /^[a-f0-9]{64}$/.test(signature))) return {status:'unavailable'};
  return new Promise(resolve=>{
    const group=el('div','atlas-receipts-'+nonce);
    group.setAttribute('role','group');
    group.setAttribute('aria-label','远程定位状态');
    const button=(cls,label)=>{
      const b=el('button',cls,label);
      b.type='button';
      b.tabIndex=-1;
      group.append(b);
      return b;
    };
    const mark=button(wire+(publicKey?' atpk-'+publicKey:'')+' atsig-'+signature,'正在定位，请按 Esc 取消');
    let done=false,timer,accepted=false,deadline,stopAnnouncing,blurTimer;
    function finish(status) {
      if (done) return;
      done=true;
      stopAnnouncing?.();
      window.removeEventListener('blur',onBlur);
      clearTimeout(blurTimer);
      clearTimeout(timer);
      clearTimeout(deadline);
      const restore=group.contains(document.activeElement);
      group.remove();
      if (restore && job.trigger.isConnected && document.hasFocus()) job.trigger.focus({preventScroll:true});
      resolve({status});
    }
    for (const status of ['accepted','revealed','no-anchor','page-gap','timeout','ambiguous','no-scroll',
        'revoked','identity-changed','trust-error','inactive']) {
      const b=status==='accepted' ? mark : button('atresult-'+nonce+'-'+status,'定位回执 '+status);
      b.onclick=e=>{
        if (!e.isTrusted || done || !current() || !document.hasFocus()) return;
        if (status==='accepted') {
          if (!accepted) deadline=setTimeout(()=>finish('timeout'),31500);
          accepted=true;
          clearTimeout(timer);
          timer=setTimeout(()=>finish(document.hasFocus()?'interrupted':'inactive'),5000);
        } else if (accepted) finish(status);
      };
    }
    job.abortRoute=()=>finish('cancelled');
    // Pressing the host's own navigation button may briefly focus it.
    // Allow the helper to return focus from that exact button only.
    function onBlur() {
      clearTimeout(blurTimer);
      blurTimer=setTimeout(()=>{
        if (!group.contains(document.activeElement) || !document.hasFocus()) finish('inactive');
      },400);
    }
    mark.onblur=onBlur;
    window.addEventListener('blur',onBlur);
    main.append(group);
    timer=setTimeout(()=>finish('not-paired'),2600);
    stopAnnouncing=announceRequest(group,mark,()=>!accepted && current());
    if (document.activeElement!==mark) finish('inactive');
  });
}
// Only one native step can own the window. A newer click supersedes all
// queued steps and UI feedback, including a rapid A → B → A sequence.
async function followRound(link,current,paired=false) {
  if (jumpRequest) await jumpRequest.catch(()=>{});
  const until=Date.now()+30000;
  // A long thread can take one native step per page. Give a moving
  // viewport the time budget, even if it needs more than 42 steps.
  // Track each side separately when a gap has a stationary endpoint.
  const best=new Map();
  let stalled=0,response,begin=true,transient=0;
  while (Date.now()<until) {
    if (!current()) return;
    jumpRequest=tool('timeline_locate',{round:link.round,key:link.key,begin,...(paired && {navigator:true})});
    begin=false;
    try { response=await jumpRequest; }
    finally { jumpRequest=null; }
    if (!current()) return;
    const {status,near}=response;
    if (['empty-page','stale-rows','row-order','no-anchor'].includes(status) && transient<2) {
      await new Promise(resolve=>setTimeout(resolve,180*++transient));
      continue;
    }
    if (!['page-limit','history-loading'].includes(status) || !Number.isSafeInteger(near) || near<=0) break;
    // Reaching another user bubble in the same execution is still progress.
    const delta=response.promptDelta ?? near-link.round;
    const distance=Math.abs(delta);
    if (!distance) break;
    const loading=status==='history-loading';
    const side=status+(delta<0 ? '-before' : '-after');
    if (distance<(best.get(side) ?? Infinity)) {
      best.set(side,distance);
      stalled=0;
    } else stalled++;
    if (stalled>=(loading ? 9 : 5) || Date.now()>=until) break;
    const location='（已到第 '+near+' 轮附近）';
    if (near===link.round) setJumpStatus(loading ? '等待第 '+near+' 轮的消息加载' : '正在核对第 '+near+' 轮的提问');
    else if (loading) setJumpStatus('等待更早消息'+location,'等待加载（第 '+near+' 轮附近）');
    else setJumpStatus('正在前往第 '+link.round+' 轮'+location,'第 '+near+' 轮附近 → 第 '+link.round+' 轮');
    const delay=loading ? Math.min(1000,180*2**stalled) : 45;
    await new Promise(resolve=>setTimeout(resolve,delay));
  }
  return response;
}
async function jumpToRound(link,trigger,getBox,retrying,event) {
  if (remoteNavigator() && !event?.isTrusted) return;
  if (activeJump?.trigger===trigger || link.pending) return;
  const row=trigger.closest('.node');
  if (preview) {
    getBox()?.querySelector('.jumpResult')?.replaceChildren('离线示例仅显示索引。请在会话中点击轮次定位。');
    return;
  }
  stopJump();
  clearConfirmation();
  // Keep this round's controls in place until the retry completes.
  if (retrying) {
    for (const action of retrying.querySelectorAll('button')) action.disabled=true;
  } else lastResult?.replaceChildren();
  lastResult=null;
  const job={trigger,retrying};
  activeJump=job;
  const current=()=>activeJump===job && !document.hidden && !suspended && !signal.aborted &&
    trigger.isConnected && row.isConnected && !trigger.closest('[hidden]');
  job.hint=setTimeout(()=>{
    if (!current()) return;
    jumpProgress.hidden=false;
    renderJumpMessage();
  },450);
  main.classList.add('locating');
  trigger.setAttribute('aria-busy','true');
  const copying=searchOnly();
  const paired=remoteNavigator();
  const epoch=visibilityEpoch;
  setJumpStatus(copying ? '正在获取定位词' : '正在定位第 '+link.round+' 轮');
  let response;
  try {
    response=await followRound(link,current,paired);
    if (!current() || !response) return;
    if (paired && response.status==='route') response=await remoteJump(job,response,current);
    if (!current()) return;
    // Only an explicit click on a copy control can write the clipboard.
    // Never copy a delayed result after the tab, round or view has changed.
    if (copying && response.status==='search' && response.phrase) {
      if (epoch!==visibilityEpoch || document.hidden || suspended || signal.aborted ||
          !trigger.isConnected || trigger.closest('[hidden]')) return;
      try {
        await navigator.clipboard.writeText(response.phrase);
        response={status:'copied'};
      } catch {
        response.status='copy-denied';
      }
    }
    if (!current()) return;
  } catch {
    if (!current()) return;
    response={status:'disconnected'};
  } finally {
    if (activeJump===job) stopJump();
  }
  // Filtering, a manual collapse or a new revision may have removed the row.
  if (!trigger.isConnected || !row.isConnected || trigger.closest('[hidden]')) return;
  const {status,phrase}=response;
  if (status==='revealed' || status==='copied') {
    trigger.classList.add('sent');
    confirmed=trigger;
    const copied=status==='copied';
    announce.classList.toggle('searchHint',copied || !!response.matchedRole);
    if (copied) announce.replaceChildren('已复制第 '+link.round+' 轮定位词。',el('span','',findHint));
    else if (response.matchedRole) announce.textContent='已定位到第 '+link.round+' 轮的'+response.matchedRole+'。';
    else announce.textContent=(paired?'已定位到第 ':'已请求主对话显示第 ')+link.round+' 轮。';
    confirmTimer=setTimeout(clearConfirmation,copied?4200:1700);
    return;
  }
  const box=getBox();
  if (!box) return;
  const result=box.querySelector('.jumpResult');
  lastResult=result;
  const item=box.querySelector('[data-round="'+link.round+'"]');
  if (box.querySelector('.history') && item) item.after(result);
  const reason=({
    search:'请复制定位词。'+findHint,
    unsupported:'当前环境不支持自动滚动。请复制定位词，按 '+shortcut+' 查找。',
    ambiguous:'有多条相同消息，无法确认第 '+link.round+' 轮。可复制定位词手动查找。',
    permission:'定位需要 macOS 辅助功能权限。请在「系统设置 → 隐私与安全性 → 辅助功能」允许当前应用。'+(phrase?'也可复制定位词手动查找。':''),
    inactive:'请切回当前对话窗口后重试。',
    interrupted:'定位已中断。请保持主对话和时间线在同一前台窗口后重试。',
    'not-ready':'主对话还没准备好，请稍后重试。',
    'not-loaded':'当前已加载的消息中未找到第 '+link.round+' 轮。',
    'empty-page':'主对话暂时没有可识别的消息。请等消息显示后重试。',
    'stale-rows':'主对话正在重新加载，原来的消息位置已变化。请重试。',
    'row-order':'主对话的消息顺序还不稳定，请稍后重试。',
    'no-anchor':'无法从当前画面确认会话。请让一条完整提问出现在主对话中后重试。',
    'text-mismatch':'第 '+link.round+' 轮附近有相似提问，未能核对完整内容。',
    'no-edge':'主对话暂时没有可用的翻页位置。',
    'unstable-page':'主对话反复切换位置，已停止定位。',
    'page-gap':'第 '+link.round+' 轮所在的历史片段还没有加载，请稍后重试。',
    'history-loading':response.near ? '已停在第 '+response.near+' 轮附近。更早的消息仍在加载。' : '主对话正在加载更早的消息，请稍后重试。',
    'page-limit':'本次查找已到上限，可从当前位置继续。',
    timeout:'定位超时，请稍后重试。',
    'no-scroll':'已找到消息，窗口未响应滚动请求。',
    'no-phrase':'没有合适的定位词，请按时间核对。',
    'not-paired':'请在 Mac 打开一次本地时间线。如设置中提示缺少辅助功能权限，请先授权再重试。',
    'identity-changed':'服务器身份已变化，已停止定位。请确认变更原因，再核对识别码。',
    revoked:'你已在 Mac 上撤销此服务器的信任。重新核对身份后可恢复定位。',
    'trust-error':'Mac 无法读取或保存信任记录。请检查助手目录权限。',
    disconnected:'定位请求未完成。请重试或刷新时间线。'
  })[status] || '暂时无法直接定位。';
  const note=el('span','',reason);
  const actions=el('div','jumpActions');
  result.replaceChildren(note);
  if (status!=='no-phrase' && status!=='unsupported' && !(copying && phrase)) {
    const verify=['revoked','identity-changed'].includes(status);
    const retry=jumpAction('retryJump','retry',verify?'核对身份':status==='history-loading' && response.near ? '继续定位' : status==='page-limit'?'继续查找':'重试');
    retry.onclick=e=>{
      if (verify) {openSettings(true);return;}
      const button=item || trigger;
      button.focus({preventScroll:true});
      jumpToRound(link,button,()=>box,result,e);
    };
    actions.append(retry);
  }
  if (paired && !phrase && status!=='no-phrase') {
    const manual=jumpAction('copyAnchor','copy','复制定位词');
    manual.onclick=async()=>{
      const epoch=visibilityEpoch;
      manual.disabled=true;
      try {
        const result=await tool('timeline_locate',{round:link.round,key:link.key});
        if (!manual.isConnected || document.hidden || epoch!==visibilityEpoch || suspended || signal.aborted) return;
        if (!result.phrase) {note.textContent='没有合适的定位词，请按时间核对。';return;}
        await navigator.clipboard.writeText(result.phrase);
        note.textContent='已复制定位词。'+findHint;
      } catch {note.textContent='复制失败，请检查剪贴板权限。';}
      finally {manual.disabled=false;}
    };
    actions.append(manual);
  }
  if (phrase) {
    const copy=jumpAction('copyAnchor','copy','复制定位词');
    copy.title='复制后在主对话按 '+shortcut+' 粘贴查找';
    function selectPhrase() {
      const selected=el('input','anchorText');
      selected.readOnly=true;
      selected.value=phrase;
      selected.setAttribute('aria-label','手动复制定位词');
      note.textContent='请手动复制下方文字，再到主对话按 '+shortcut+' 查找。';
      copy.remove();
      if (!actions.childElementCount) actions.remove();
      note.after(selected);
      selected.focus({preventScroll:true});
      selected.select();
      selected.scrollIntoView({block:'nearest'});
    }
    copy.onclick=async ()=>{
      try {
        await navigator.clipboard.writeText(phrase);
        if (!copy.isConnected || copy.disabled) return;
        note.textContent='点击主对话，按 '+shortcut+' 粘贴查找。';
        copy.classList.add('copied');
        copy.querySelector('use').setAttribute('href','#i-check');
        copy.querySelector('span').textContent='已复制';
      } catch {
        if (!copy.isConnected || copy.disabled) return;
        selectPhrase();
      }
    };
    if (status==='copy-denied') selectPhrase();
    else actions.append(copy);
  }
  if (actions.childElementCount) result.append(actions);
  if (row.matches(':focus-within') && result.getBoundingClientRect().bottom>innerHeight-12)
    result.scrollIntoView({block:'nearest'});
}
