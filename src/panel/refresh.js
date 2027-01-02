const reload = $('#refresh'), refreshError = $('#refreshError'), refreshStatus = $('#refreshStatus');
let generation = 0, loading = false, lastClick = -Infinity, resetIcon, startup;
function readyToUpdate() {
  return !preview && !document.hidden && !composing && !activeJump &&
    menu.hidden && !document.querySelector('.manualNote,.anchorText') && !window.getSelection()?.toString();
}
// Only in-memory UI state passes to the next view. Never persist a query,
// clipboard fallback, transcript or position under a global storage key.
function savePlace() {
  const focus=document.activeElement;
  return {snapshot,seq,displayMode,lastPrepare,hintDismissed,unseen,reviewPaused,
    query:search.value,filterBy,topic,allTopics,collapseChoice,collapseChanges,selected:Number(selectedRow?.dataset.start),searchOrigin,back,
    backLabel:$('#goBack span').textContent,place:bookmark(),compact:main.classList.contains('compact'),
    expanded:[...expanded],folded:[...folded],about:$('footer details').open,
    caret:focus===search?[search.selectionStart,search.selectionEnd]:null,
    focusRow:focus.closest('.node')?.dataset.start,refreshFocus:focus===reload};
}
function restorePlace(s) {
  displayMode=s.displayMode;
  lastPrepare=s.lastPrepare;
  hintDismissed=s.hintDismissed;
  unseen=s.unseen;
  search.value=s.query;
  filterBy=s.filterBy;
  topic=s.topic || '';
  allTopics=!!s.allTopics;
  collapseChoice=s.collapseChoice;
  collapseChanges=s.collapseChanges || 0;
  searchOrigin=s.searchOrigin;
  if (s.compact) $('#density').click();
  for (const n of s.expanded) expanded.add(n);
  for (const n of s.folded) folded.add(n);
  if (s.back) {
    back=s.back;
    $('#goBack span').textContent=s.backLabel;
    returnBar.hidden=false;
  }
  $('footer details').open=s.about;
  show(s.snapshot);
  if (filtering() && s.selected) selectRow(rowAt(s.selected) || list.firstElementChild);
  syncHeaderHeight();
  restore(s.place);
  if (s.caret) {
    search.focus({preventScroll:true});
    search.setSelectionRange(...s.caret);
  } else if (s.focusRow) rowAt(+s.focusRow)?.querySelector('.summary').focus({preventScroll:true});
  else if (s.refreshFocus) reload.focus({preventScroll:true});
  header.classList.toggle('scrolled',scrollY>2);
  updateJump();
  refreshStatus.textContent='时间线已更新到 v'+currentVersion();
}
function refreshFailed(error) {
  reviewRunning(false);
  if (!snapshot) feedback.textContent = '';
  refreshError.textContent = error.message || '暂时无法读取时间线，请重试。';
}
function stopLoading() {
  loading = false;
  reload.removeAttribute('aria-busy');
  reload.title = '刷新时间线';
  refreshStatus.textContent = '';
}
async function refresh(manual=false,regroup=false,probe=false) {
  if (document.hidden || suspended || signal.aborted || dialogTask==='install' || (!manual && !regroup && loading)) return;
  if (sleeping) schedulePoll();
  // Only reads and teardown advance generation. A manual read supersedes
  // an outstanding poll, including a slow initial verification.
  if (manual) {
    const now = performance.now();
    if (reload.hasAttribute('aria-busy') && now-lastClick < 600) return;
    lastClick = now;
    clearTimeout(resetIcon);
    reload.classList.remove('done');
    reload.setAttribute('aria-busy','true');
    refreshStatus.textContent = reload.title = '正在刷新时间线';
  }
  const ticket = ++generation;
  loading = true;
  try {
    // A failed initial handshake leaves no polling timer. Retry it on click.
    if (!preview && !timer) await connect();
    if (ticket !== generation) return;
    const args = manual ? {force:true} : snapshot ? {revision:snapshot.revision} : {};
    if (hasTasks() || readyToUpdate()) args.panelBuild=manual ? currentBuild() : failedBuild || currentBuild();
    if (confirmingOpen && snapshot?.topics) args.confirmOverview=true;
    if (!manual && !regroup && args.panelBuild) args.review=!reviewPaused;
    if (!preview) {
      args.watch=watchId;
      watching=true;
      if (probe) args.probe=true;
    }
    const result=preview ? null : await rpc('tools/call',{name:'timeline_refresh',arguments:args});
    if (ticket !== generation) return;
    const data=preview || unpack(result);
    if (args.confirmOverview && data.unchanged && !collapseChanges && data.overviewCollapsed!==undefined) {
      collapseChoice=data.overviewCollapsed;
      drawBrief();
    }
    if (data.showDefault) $('#modelNotice').hidden=false;
    // Manual reads do not poll the worker. A missing status on those reads
    // says nothing about an existing job. Unchanged polls do carry status.
    if (!preview && (args.review!==undefined || data.review!==undefined || data.busy))
      reviewRunning(!data.busy && data.review==='running');
    if (!preview && typeof args.review==='boolean' && reviewActive!==!!data.review) {
      reviewActive=!!data.review;
      paintTasks();
    }
    acceptTasks(data.tasks);
    show(data,manual);
    if (!preview) schedulePoll(data);
    confirmingOpen = false;
    // Only a matching, current refresh RPC may deliver installed UI code.
    // Neither tool-result notifications nor timeline entries can update it.
    const update=result?._meta?.panelUpdate;
    if (update?.build===currentBuild() || (!update && args.panelBuild===currentBuild())) failedBuild='';
    if (update && args.panelBuild && !hasTasks() && readyToUpdate() && !reviewDialog.open && !gear.hasAttribute('aria-busy') && update.build!==currentBuild()) {
      try {
        const replaced=upgrade(update,savePlace());
        if (replaced) return;
        failedBuild='';
      } catch {
        failedBuild=update.build;
      }
    }
    refreshError.textContent = result?._meta?.reloadWarning || failedBuild
      ? '新版暂未加载，当前界面仍可使用。请点刷新重试。'
      : data.review==='unsupported' && !data.tasks?.some(t=>t.state==='failed' && t.message)
        ? '当前 Codex 版本不支持后台摘要所需的隔离能力，请升级' : '';
    if (manual && !refreshError.textContent) {
      reload.classList.add('done');
      resetIcon = setTimeout(()=>reload.classList.remove('done'),1000);
    }
  } catch (error) {
    if (ticket === generation) refreshFailed(error);
  } finally {
    if (ticket === generation) {
      stopLoading();
      if (manual && reload.classList.contains('done')) refreshStatus.textContent = '时间线已刷新';
    }
  }
}
reload.onclick = () => refresh(true);
const poll = () => refresh();
// The idle path has no repeating timer. Renew a bounded file watch or
// check the next deferred batch, whichever is sooner. Waking is read-only
// until a normal visible refresh has rechecked the current conversation.
const watchId=token();
let pollDelay, sleeping=false, lastCheck=0, watching=false, suspended=false;
function clearPoll() {
  if (sleeping) clearTimeout(timer);
  else clearInterval(timer);
  timer=null;
  sleeping=false;
}
function schedulePoll(data) {
  if (preview || suspended || document.hidden || signal.aborted) return;
  if (!hasTasks() && data?.unchanged && Number.isFinite(data.sleepMs) && data.sleepMs>0) {
    clearPoll();
    sleeping=true;
    lastCheck=Date.now();
    timer=setTimeout(()=>refresh(false,false,true),Math.min(60000,data.sleepMs));
    return;
  }
  const active=[...tasks.values()].filter(pendingTask);
  let delay=data?.busy || snapshot?.entries.at(-1)?.state==='进行中'?4000:12000;
  if (active.length) {
    const first=tasks.get('refine');
    const next=pendingTask(first)?first:active[0];
    delay=next.state==='limited'?Math.max(1500,Math.min(10000,next.wait)):
      next.state==='waiting'?4000:1500;
  }
  if (!sleeping && timer && pollDelay===delay) return;
  clearPoll();
  pollDelay=delay;
  timer=setInterval(poll,delay);
}
function releaseWatch() {
  if (!watching) return;
  watching=false;
  // Teardown cannot wait for a reply. A signed-out host or a disconnected
  // frame can drop this message, so the server also expires silent panels.
  send({id:-(++seq),method:'tools/call',params:{name:'timeline_refresh',arguments:{watch:watchId,release:true}}});
}
function suspend() {
  stopJump();
  visibilityEpoch++;
  clearNavigation();
  cancelFirstRead();
  reviewRunning(false);
  suspended=true;
  tasks.clear();
  paintTasks();
  generation++;
  clearPoll();
  clearTimeout(startup);
  stopLoading();
  releaseWatch();
}
function checkOnReturn() {
  if (sleeping && Date.now()-lastCheck>=1500) refresh(false,false,true);
}
function theme(context) {
  if (context?.displayMode && displayMode!==context.displayMode) {
    displayMode=context.displayMode;
    if (displayMode==='fullscreen') prepareLocator();
  }
  if (['dark','light'].includes(context?.theme)) document.documentElement.style.colorScheme = context.theme;
  const vars = context?.styles?.variables || {};
  for (const [key,value] of Object.entries(vars)) {
    if (/^--(color-(background|text|border|ring)-[a-z]+|border-radius-md|font-(sans|mono|weight-(medium|semibold)|text-(xs|sm)-size))$/.test(key) && typeof value === 'string')
      document.documentElement.style.setProperty(key,value);
  }
}
function receive(event) {
  const m = event.data;
  if (event.source !== window.parent || m?.jsonrpc !== '2.0') return;
  if (!m.method && requests.has(m.id)) {
    requests.get(m.id)(m);
    requests.delete(m.id);
  } else if (m.method === 'ui/notifications/tool-result') {
    // The host can replay the original open result when restoring a tab.
    // It has no ordering token. Use it once for first paint, never to
    // override a refresh (even one in flight) or a hot-restored snapshot.
    if (snapshot || generation) return;
    try {
      const initial=unpack(m.params);
      if (Array.isArray(initial.entries)) {
        show(initial);
        confirmingOpen = true;
      }
    } catch(e) { refreshFailed(e); }
    // Confirm against the local thread immediately. Only a refresh reply
    // may replace that first view, including with a lower count after undo.
    refresh();
  } else if (m.method === 'ui/notifications/host-context-changed') theme(m.params);
  else if (m.method === 'ui/resource-teardown') {
    stop();
    send({ id:m.id, result:{} });
  }
}
signal.addEventListener('abort',()=>{
  clearTimeout(taskClock);
  stopJump();
  ++generation;
  clearPoll();
  releaseWatch();
  clearNavigation();
  clearTimeout(startup);
  clearTimeout(resetIcon);
  clearConfirmation();
  sizeObserver.disconnect();
},{once:true});
let connecting;
function connect() {
  return connecting ??= initialize().finally(()=>{ connecting=null; });
}
async function initialize() {
  const init = await rpc('ui/initialize',{ appInfo:{ name:'timeline',version:currentVersion() },appCapabilities:{},protocolVersion:'2026-01-26' });
  if (signal.aborted) return;
  theme(init.hostContext);
  send({method:'ui/notifications/initialized',params:{}});
  listen();
}
function listen() {
  document.addEventListener('visibilitychange',onVisibility,{signal});
  window.addEventListener('pagehide',suspend,{signal});
  window.addEventListener('pageshow',()=>{if (suspended) onVisibility();},{signal});
  window.addEventListener('focus',checkOnReturn,{signal});
  document.documentElement.addEventListener('pointerenter',checkOnReturn,{signal});
  schedulePoll();
  if (snapshot) updateHint();
  if (/Mac/i.test(navigator.platform)) {
    for (const event of intent) main.addEventListener(event,prepareLocator,{passive:true,signal});
    if (displayMode==='fullscreen') prepareLocator();
  }
  startup = setTimeout(() => { if (!snapshot) refresh(); },1200);
}
if (preview) {
  $('#locateHelp').textContent='展开合并的问题，查看每轮记录。';
  show(preview);
  // The offline examples also exercise live data changes without a host.
  window.demoTimeline={show,get snapshot(){return snapshot;}};
} else if (window.parent !== window) {
  window.addEventListener('message',receive,{signal});
  if (resume) {
    restorePlace(resume);
    resume=null;
    listen();
  } else connect().catch(refreshFailed);
} else {
  $('header').hidden = $('footer').hidden = true;
  feedback.textContent = '此文件仅包含界面。请回到 Codex，在会话右侧新建标签页，选择「对话时间线」。也可以在输入框中用 @ 选择插件，发送「打开时间线」。';
}
