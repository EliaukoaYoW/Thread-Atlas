function parseQuery(text) {
  const match = text.match(/^(?:[#＃]\s*(\d+)|第\s*(\d+)\s*轮)(?=\s|$)/u);
  const rest = match ? text.slice(match[0].length) : text;
  return {round:match ? Number(match[1] || match[2]) : null,
    terms:[...new Set(rest.split(/\s+/).filter(Boolean))]};
}
// Keyed rows have independent fingerprints. A snapshot can change the content
// (including locator keys), while queries and controls patch the existing row.
// Store the exact JSON once per rendered card, never in a data attribute.
// Compact mode is inherited from main. Expansion, search, refine receipts,
// current and located styles have separate in-place updates: none should
// invalidate a text node just because a button or a CSS class changed.
function renderRow(note,q,terms,hit) {
  const key=cardKey(note);
  let item=rowsByKey.get(key);
  if (!item) {
    item=entry(note);
    item.row.dataset.start=key;
    item.row.dataset.end=note.end;
    Object.assign(item,{note,content:JSON.stringify(note),query:'',hit:''});
    rowsByKey.set(key,item);
    // A refreshed summary can arrive during the landing highlight. Keep
    // its original timeout, without restarting the animation on other rows.
    if (locatedRow && +locatedRow.dataset.start===key) {
      locatedRow=item.row;
      locatedRow.classList.add('located');
    }
  } else {
    // A merged card can inherit an open member. A detached search result
    // may also have missed a refine receipt while it was filtered out.
    if (item.open!==expanded.has(key)) item.setOpen(expanded.has(key));
    if (!item.row.isConnected) {
      const button=item.row.querySelector('.refine');
      if (button) drawRefine(button);
    }
  }
  const match=hit ? JSON.stringify(hit) : '';
  if (item.hit!==match) {
    const hint=item.row.querySelector('.historyMatch');
    if (hint) {
      hint.hidden=!hit;
      hint.firstChild.textContent=hit?(hit[2] || '历史第 '+hit[0]+' 轮'):'';
      hint.lastChild.textContent=hit?hit[1]:'';
      if (hit && item.query===q) highlight(hint,terms);
    }
    item.hit=match;
  }
  if (item.query!==q) {
    highlight(item.row,terms);
    markRound(item.row,note);
    item.query=q;
  }
  return item.row;
}

function patchList(rows,active,pinned) {
  const keep=new Set(rows);
  for (const row of [...list.children]) if (!keep.has(row)) row.remove();
  // Inserting one new card leaves the cursor on the next retained sibling.
  // In particular, never detach a selected row to reorder its neighbours.
  let cursor=list.firstElementChild;
  for (const [i,row] of rows.entries()) {
    if (active && row.dataset.position!==String(i+1)) row.dataset.position=i+1;
    if (row===pinned && row.parentNode===list && row!==cursor) {
      const after=row.nextElementSibling;
      while (cursor!==row) {
        const next=cursor.nextElementSibling;
        list.insertBefore(cursor,after);
        cursor=next;
      }
    }
    if (row===cursor) cursor=cursor.nextElementSibling;
    else if (row.parentNode===list && list.moveBefore) list.moveBefore(row,cursor);
    else list.insertBefore(row,cursor);
  }
}

function render(pinned) {
  $('#clearSearch').hidden = !search.value;
  if (!snapshot) return;
  const q = search.value.trim().toLowerCase();
  const {terms,round} = parseQuery(q);
  const prNumber=q.match(/^pr\s*[#＃]\s*(\d+)$/)?.[1];
  const subject=topics.find(g=>g.name===topic);
  const active=Boolean(q || filterBy || subject);
  const cursor=q===lastQuery && filterBy===lastState && topic===lastTopic ? Number(selectedRow?.dataset.start) : NaN;
  topicBar.hidden=!subject;
  clearTopic.firstChild.textContent='主题：'+topic;
  clearTopic.setAttribute('aria-label','取消主题筛选「'+topic+'」');
  main.classList.toggle('filtering',active);
  targetRound = round;
  const historyHits=new Map();
  const found = (subject?.notes || snapshot.entries).filter(n => {
    if (prNumber) return n.pr==='PR #'+prNumber;
    if (round !== null && !includesRound(n,round)) return false;
    if (!terms.length) return true;
    const haystack = [n.question,n.topic,topicNames.get(cardKey(n)),n.milestone,n.pr,n.cause,n.action,n.rationale,n.attempt,n.evolution,n.outcome,n.remaining,n.caveat,n.kind,n.state].join(' ').toLowerCase();
    const missing=terms.filter(term=>!haystack.includes(term));
    if (!missing.length) return true;
    const records=[...Object.entries(n.history || {}),
      ...(n.trace || []).map(e=>[e.round,e.text,e.role])].filter(([i])=>round===null || +i===round);
    const matches=term=>records.find(([,text,role])=>((role || '')+' '+text).toLowerCase().includes(term));
    if (!missing.every(matches)) return false;
    historyHits.set(cardKey(n),matches(missing[0]));
    return true;
  });
  stateCounts=new Map([['',found.length]]);
  for (const n of found) stateCounts.set(n.state,(stateCounts.get(n.state)||0)+1);
  if (!menu.hidden) buildMenu();
  const visible=filterBy ? found.filter(n=>n.state===filterBy) : found;
  updateExport(visible,active);
  filter.classList.toggle('active',Boolean(filterBy));
  filter.title=filterBy ? '当前筛选为'+filterBy : '按状态筛选';
  matches.hidden=!active;
  previousResult.hidden=nextResult.hidden=visible.length<2;
  removeState.hidden=!filterBy;
  removeState.firstChild.textContent=filterBy;
  removeState.setAttribute('aria-label','清除'+filterBy+'筛选');
  const count = $('#count');
  const total=snapshot.total+' 轮 ', issues=snapshot.entries.length+' 个问题';
  if (count.textContent!==(preview?'示例 ':'')+total+issues) {
    count.replaceChildren();
    if (preview) count.append(el('span','example','示例 '));
    count.append(el('span','roundCount',total),el('span','',issues));
  }
  feedback.textContent = visible.length ? '' : round !== null && (round < 1 || round > snapshot.total)
    ? '当前会话共 ' + snapshot.total + ' 轮，请检查轮次。'
    : filterBy && found.length ? '当前范围内没有「'+filterBy+'」的问题。'
    : active ? '当前摘要中未找到匹配项。试试其他关键词，或在主对话按 '+(/Mac/i.test(navigator.platform)?'⌘F':'Ctrl+F')+' 搜索原文。' : '本轮对话结束后，摘要会显示在这里。';
  if (!visible.length && active) {
    const reset=el('button','resetSearch','清除条件，回到原位置');
    reset.onclick=()=>{filterBy=topic='';clearSearch();};
    feedback.append(reset);
  }
  const rows=visible.map(note=>renderRow(note,q,terms,historyHits.get(cardKey(note))));
  lastQuery=q;
  lastState=filterBy;
  lastTopic=topic;
  patchList(rows,active,pinned);
  selectRow(active ? rowAt(cursor) || rows[0] || null : null);
  updateJump();
}
function markRound(row,note) {
  for (const h of row.querySelectorAll('[data-round]')) h.classList.toggle('target',+h.dataset.round === targetRound);
  row.querySelector('.rounds').classList.toggle('specified',targetRound !== null && includesRound(note,targetRound));
}
function syncHeaderHeight() {
  document.documentElement.style.setProperty('--head',header.offsetHeight+'px');
}
const sizeObserver = new ResizeObserver(() => {
  syncHeaderHeight();
  updateJump();
  renderJumpMessage();
});
// A hot style update can change padding without resizing the content box.
sizeObserver.observe(header,{box:'border-box'});
sizeObserver.observe(list);
sizeObserver.observe(brief);
window.addEventListener('resize',updateJump,{signal});
function followResult() {
  // Follow manual scrolling only once the selected hit has left the viewport.
  // Keep a clicked result selected if several hits fit on the same screen.
  if (selectedRow && menu.hidden) {
    const rect=selectedRow.getBoundingClientRect(), y=header.getBoundingClientRect().bottom;
    if (rect.bottom<=y || rect.top>=innerHeight) {
      const visible=document.elementFromPoint(innerWidth/2,y+10)?.closest('.node');
      if (visible) selectRow(visible);
    }
  }
}
window.addEventListener('scroll',() => {
  header.classList.toggle('scrolled',window.scrollY > 2);
  // Don't let intermediate rows replace the selected hit on a long jump.
  if (scrollTimer) waitForLanding();
  else followResult();
  updateJump();
},{passive:true,signal});
function searchChanged() {
  const q = search.value.trim().toLowerCase();
  const changed=lastQuery!==q || lastState!==filterBy || lastTopic!==topic;
  if (changed) {
    if (!filtering() && (q || filterBy || topic)) searchOrigin=bookmark();
    hideBack();
  }
  render();
  if (!changed) return;
  if (filtering()) scrollToOffset(0);
  else { restore(searchOrigin); searchOrigin = null; }
}
search.addEventListener('input',e => { if (!e.isComposing) searchChanged(); });
search.addEventListener('compositionstart',()=>{composing=true;});
search.addEventListener('compositionend',()=>{composing=false;searchChanged();});
function clearSearch() {
  search.value = '';
  searchChanged();
  search.focus({preventScroll:true});
}
$('#find').addEventListener('click',e => {
  if (!e.target.closest('button')) search.focus({preventScroll:true});
});
$('#clearSearch').addEventListener('click',clearSearch);
document.addEventListener('keydown',event => {
  if (reviewDialog.open) return;
  if (event.key==='Escape' && gear.hasAttribute('aria-busy')) {
    cancelFirstRead();
    return;
  }
  if (event.defaultPrevented || event.isComposing || event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
  const key = event.key, target = event.target;
  if (key === '/' && target !== search) {
    event.preventDefault();
    search.focus({preventScroll:true});
    search.select();
    return;
  }
  if (key === 'Escape') {
    if (activeJump) {
      event.preventDefault();
      stopJump();
      return;
    }
    if (target.matches('.manualNote')) {
      event.preventDefault();
      target.parentElement.querySelector('.closeManual')?.click();
      return;
    }
    const open = target.closest('.node')?.querySelector('.summary[aria-expanded=true]');
    if (open && !target.closest('details[open]')) {
      event.preventDefault();
      open.click();
      open.focus();
    } else if (search.value || filterBy) {
      event.preventDefault();
      if (!search.value) filterBy='';
      clearSearch();
    } else if (topic) {
      event.preventDefault();
      clearTopic.click();
    }
    return;
  }
  if (key !== 'ArrowDown' && key !== 'ArrowUp' && !(key === 'Enter' && target === search)) return;
  if (target !== search && !target.matches('.summary')) return;
  const next = key !== 'ArrowUp';
  const row = target === search ? (key==='Enter' && selectedRow ? selectedRow : next ? list.firstElementChild : list.lastElementChild)
    : next ? target.closest('.node').nextElementSibling : target.closest('.node').previousElementSibling;
  event.preventDefault();
  if (!row) {
    if (!next) search.focus();
    return;
  }
  const button = row.querySelector('.summary');
  button.focus({preventScroll:true});
  navigateTo(button,'nearest');
  if (key === 'Enter') {
    if (button.getAttribute('aria-expanded') === 'false') button.click();
    else {
      const target=row.querySelector('.roundLink.target');
      if (target) navigateTo(target,'nearest');
    }
  }
},{signal});
$('#density').addEventListener('click',() => {
  const place = bookmark();
  const compact = main.classList.toggle('compact');
  // Include cached rows hidden by the search filter. Preserve their
  // navigation feedback and restore the open indexes on the way back.
  if (compact) {
    for (const start of expanded) folded.add(start);
    for (const start of folded) rowsByKey.get(start)?.setOpen(false);
    expanded.clear();
  } else {
    for (const start of folded) {
      expanded.add(start);
      rowsByKey.get(start)?.setOpen(true);
    }
    folded.clear();
  }
  $('#density').setAttribute('aria-pressed',String(compact));
  $('#density').title = compact ? '显示方案和结论' : '只看标题';
  restore(place);
});
function goToEdge(top) {
  if (top && briefVisible()) return returnToBrief();
  if (top) hideBack();
  else if (scrollY>4 && !back) {
    const start=bookmark().start;
    if (start && start!==Number(list.firstElementChild?.dataset.start) && start!==Number(list.lastElementChild?.dataset.start)) showBack('返回第 '+(rowsByKey.get(start)?.note.start ?? start)+' 轮');
  }
  const button = (top ? list.firstElementChild : list.lastElementChild)?.querySelector('.summary');
  if (button) navigateTo(button,top ? 'start' : 'end');
  button?.focus({preventScroll:true});
  updateJump();
}
jump.onclick=()=>goToEdge(jump.classList.contains('top'));
$('#progress').onclick=()=>goToEdge(false);
function show(data,force=false) {
  if (data.navigation==='navigator' && !/Mac/i.test(navigator.platform)) data={...data,navigation:'search'};
  if (data.unchanged || (!force && snapshot && snapshot.revision === data.revision)) return;
  const selection=snapshot && window.getSelection();
  const anchor=selection && !selection.isCollapsed && selection.anchorNode;
  const pinned=anchor && list.contains(anchor)
    ? (anchor.nodeType===Node.ELEMENT_NODE ? anchor : anchor.parentElement)?.closest('.node') : null;
  const here=snapshot && bookmark(pinned);
  const oldEnd = snapshot?.entries.at(-1);
  const newEnd = data.entries.at(-1);
  const endVisible = list.lastElementChild?.getBoundingClientRect().bottom <= innerHeight + 24;
  const reviewOnly=(data.review==='saved' || (data.grouping && snapshot?.grouping!==data.grouping)) &&
    snapshot?.total===data.total;
  const follow = !pinned && !reviewOnly && !force && !confirmingOpen && snapshot && endVisible && !filtering() && !back && !expanded.size &&
    !document.activeElement.closest('input,textarea,footer,#hint,#sessionBrief');
  if (snapshot && (confirmingOpen || data.total < snapshot.total)) {
    // Catching up with the opening result and undoing turns are not new
    // activity. Keep the corrected count visible instead of covering it.
    unseen = false;
  } else if (!reviewOnly && snapshot && JSON.stringify(oldEnd) !== JSON.stringify(newEnd)) {
    unseen = !follow;
  }
  const updated = new Map(data.entries.map(n => [cardKey(n),n]));
  // Move expansion only from real members, never intervening questions.
  if (snapshot) {
    const previous=new Map(snapshot.entries.map(n=>[n.links?.[0]?.key,cardKey(n)]));
    for (const note of data.entries) for (const link of note.links || []) {
      if (!link.key || link.round===note.start) continue;
      const key=previous.get(link.key);
      for (const open of [expanded,folded]) if (open.delete(key)) open.add(cardKey(note));
    }
  }
  const focused = document.activeElement?.closest('.node');
  for (const [start,item] of rowsByKey) {
    const note = updated.get(start);
    if (!note || snapshot.navigation!==data.navigation || item.content!==JSON.stringify(note)) {
      if (lastResult && item.row.contains(lastResult)) lastResult=null;
      rowsByKey.delete(start);
      if (!note || item.note.links?.[0]?.key !== note.links?.[0]?.key) {
        if (locatedRow===item.row) locatedRow=null;
        expanded.delete(start);
        folded.delete(start);
      }
    }
  }
  const firstContent = !snapshot?.total && data.total;
  snapshot = data;
  const steps=searchOnly()?copySteps:jumpSteps;
  if (!preview && locateHelp.firstElementChild!==steps[0]) locateHelp.replaceChildren(...steps);
  indexBrief(data,updated);
  if (timer) schedulePoll();
  updateHint();
  render(pinned);
  if (firstContent && displayMode==='fullscreen') prepareLocator();
  if (follow) list.lastElementChild?.scrollIntoView({block:'end'});
  else restore(here,true);
  if (focused && !focused.isConnected) rowAt(+focused.dataset.start)?.querySelector('.summary').focus({preventScroll:true});
  updateJump();
}
