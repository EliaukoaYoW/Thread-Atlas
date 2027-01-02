function closeMenu(focus=false) {
  menu.hidden=true;
  filter.setAttribute('aria-expanded','false');
  if (focus) filter.focus({preventScroll:true});
}
function buildMenu() {
  const focused=document.activeElement?.dataset.state;
  menu.replaceChildren();
  for (const state of ['',...statusOrder]) {
    if (state && !stateCounts.get(state) && state!==filterBy) continue;
    if (menu.childElementCount===1) menu.append(el('div','divider'));
    const item=el('button');
    item.tabIndex=-1;
    item.dataset.state=state;
    item.setAttribute('role','menuitemradio');
    item.setAttribute('aria-checked',String(filterBy===state));
    item.innerHTML='<svg width="16" height="16" aria-hidden="true"><use href="#i-check"/></svg>';
    item.append(el('span','',state || '全部状态'),el('span','amount',String(stateCounts.get(state)||0)));
    item.onclick=()=>{
      closeMenu(true);
      filterBy=state;
      searchChanged();
    };
    menu.append(item);
  }
  if (focused!==undefined) ([...menu.querySelectorAll('button')].find(b=>b.dataset.state===focused) ||
    menu.querySelector('[aria-checked=true]')).focus({preventScroll:true});
}
function toggleMenu() {
  if (!menu.hidden) return closeMenu(true);
  buildMenu();
  menu.hidden=false;
  filter.setAttribute('aria-expanded','true');
  menu.querySelector('[aria-checked=true]').focus({preventScroll:true});
}
filter.onclick=toggleMenu;
filter.onkeydown=e=>{
  if (e.key==='ArrowDown' || e.key==='ArrowUp') { e.preventDefault();toggleMenu(); }
};
menu.onkeydown=e=>{
  if (e.key==='Escape') {e.preventDefault();closeMenu(true);return;}
  if (e.key==='Tab') {closeMenu(true);return;}
  const buttons=[...menu.querySelectorAll('button')], i=buttons.indexOf(e.target);
  const index={ArrowDown:i+1,ArrowUp:i-1,Home:0,End:buttons.length-1}[e.key];
  if (!Number.isInteger(index)) return;
  e.preventDefault();
  buttons[(index+buttons.length)%buttons.length].focus();
};
for (const type of ['pointerdown','focusin']) document.addEventListener(type,e=>{
  if (!menu.hidden && !menu.contains(e.target) && !filter.contains(e.target)) closeMenu();
},{signal});
removeState.onclick=e=>{
  filterBy='';
  searchChanged();
  if (e.detail===0 || search.value) search.focus({preventScroll:true});
};

function selectRow(row) {
  if (selectedRow!==row) {
    selectedRow?.classList.remove('current');
    selectedRow?.removeAttribute('aria-current');
  }
  selectedRow=row;
  if (!filtering()) return;
  const count=list.childElementCount;
  row?.classList.toggle('current',count>1);
  if (row && !row.hasAttribute('aria-current')) row.setAttribute('aria-current','true');
  $('#resultLabel').textContent='匹配 '+count+' 个问题';
  $('#position').textContent=count>1 && row ? row.dataset.position+' / '+count : '';
}
function moveResult(step) {
  if (!selectedRow) return;
  const other=step>0 ? selectedRow.nextElementSibling || list.firstElementChild :
    selectedRow.previousElementSibling || list.lastElementChild;
  selectRow(other);
  navigateTo(other.querySelector('.summary'));
}
previousResult.onclick=()=>moveResult(-1);
nextResult.onclick=()=>moveResult(1);
function trackRow(e) {
  const row=e.target.closest('.node');
  if (filtering() && row && row!==selectedRow) selectRow(row);
}
list.addEventListener('focusin',trackRow);
list.addEventListener('click',trackRow,true);

function showBack(label) {
  back={place:bookmark(),query:search.value,state:filterBy,topic,origin:searchOrigin,selected:selectedRow?.dataset.start};
  $('#goBack span').textContent=label;
  returnBar.hidden=false;
}
function hideBack() {
  back=null;
  returnBar.hidden=true;
}
$('#goBack').onclick=()=>{
  if (!back) return;
  const saved=back;
  if (saved.brief && briefVisible()) return returnToBrief(saved.place.scroll);
  hideBack();
  search.value=saved.query;
  filterBy=saved.state;
  topic=topics.some(g=>g.name===saved.topic) ? saved.topic : '';
  searchOrigin=saved.origin;
  render();
  const row=rowAt(Number(saved.selected ?? saved.place.start));
  if (filtering() && row) selectRow(row);
  restore(saved.place);
  (saved.brief && briefVisible() ? briefToggle : row?.querySelector('.summary') || search).focus({preventScroll:true});
};
$('#dismissBack').onclick=e=>{
  const place=bookmark();
  hideBack();
  restore(place);
  if (e.detail===0) (rowAt(place.start)?.querySelector('.summary') || search).focus({preventScroll:true});
};

function bookmark(pinned) {
  const y = header.getBoundingClientRect().bottom;
  // If the first visible row grows above a selection, anchor the selected
  // text instead. Ignore an old selection left offscreen after scrolling.
  const anchor=pinned?.getBoundingClientRect();
  if (anchor && anchor.bottom>y && anchor.top<innerHeight)
    return {start:+pinned.dataset.start,offset:anchor.top,height:anchor.height,scroll:scrollY,pinned:true};
  const row = document.elementFromPoint(innerWidth/2,y+6)?.closest('.node') ||
    [...list.children].find(n => n.getBoundingClientRect().bottom > y);
  const rect=row?.getBoundingClientRect();
  return {start:Number(row?.dataset.start),offset:rect ? rect.top-y : 0,height:rect?.height,scroll:scrollY};
}
function rowAt(round) {
  const saved = rowsByKey.get(round)?.row;
  if (saved?.isConnected) return saved;
  return [...list.children].find(n=>includesRound(rowsByKey.get(+n.dataset.start)?.note,round));
}
function restore(place,refresh=false) {
  if (!place) return;
  const row = rowAt(place.start);
  let target=place.scroll;
  if (row && (place.scroll || place.pinned)) {
    // A new-activity badge may resize the header. Selected text is anchored
    // to the viewport rather than to the bottom edge of that header.
    const y = place.pinned ? 0 : header.getBoundingClientRect().bottom;
    const {top,height} = row.getBoundingClientRect();
    const offset = height===place.height ? place.offset : Math.max(place.offset,Math.min(0,40-height));
    target=scrollY+top-y-offset;
  }
  if (!refresh) return scrollToOffset(target);
  // Refresh is not navigation. Preserve the current landing highlight and
  // avoid interrupting a user jump or double-applying native anchoring.
  if (scrollTimer || target===scrollY) return;
  // Scroll offsets snap to device pixels, but wrapped lines have fractional
  // heights. Keep only that subpixel remainder on the list, never accumulate
  // it across batches or compensate for clamping at the ends of the page.
  const top=target-(parseFloat(list.style.top) || 0);
  window.scrollTo({top,behavior:'instant'});
  const remainder=scrollY-top;
  list.style.top=Math.abs(remainder)<1 ? remainder+'px' : '';
}
// Smooth motion is opt-in. Restoring a bookmark, filtering and background
// updates must never animate. Read the preference on every user action.
const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const navigationBehavior=()=>reducedMotion.matches ? 'instant' : 'smooth';
let locatedRow,locationTimer,scrollTimer,offsetFrame;
function clearNavigation() {
  cancelAnimationFrame(offsetFrame);
  clearTimeout(scrollTimer);
  scrollTimer=null;
  clearTimeout(locationTimer);
  locatedRow?.classList.remove('located');
  locatedRow=null;
}
function scrollToOffset(top,behavior='instant') {
  const interrupted=!!scrollTimer;
  clearNavigation();
  const apply=()=>window.scrollTo({top,behavior});
  apply();
  // Chromium can deliver one last compositor frame after a quick reversal.
  // Recheck only interrupted jumps, before the next paint.
  if (interrupted) offsetFrame=requestAnimationFrame(()=>{
    if (Math.abs(scrollY-top)>1) apply();
  });
}
function finishNavigation() {
  clearTimeout(scrollTimer);
  scrollTimer=null;
  if (locatedRow) locationTimer=setTimeout(clearNavigation,1400);
  followResult();
}
// A new click may interrupt the last scroll, or the destination may already
// be visible. Neither case reliably fires a distinct scrollend event.
function waitForLanding() {
  clearTimeout(scrollTimer);
  scrollTimer=setTimeout(finishNavigation,100);
}
function navigateTo(element,block='start',mark=null) {
  clearNavigation();
  if (mark) {
    locatedRow=mark;
    mark.classList.add('located');
  }
  const behavior=navigationBehavior();
  element.scrollIntoView({block,behavior});
  if (behavior==='smooth') waitForLanding();
  else finishNavigation();
}
function focusLocation(row) {
  // The return bar has just changed height, before ResizeObserver runs.
  syncHeaderHeight();
  const button=row.querySelector('.summary');
  button.focus({preventScroll:true});
  navigateTo(button,'start',row);
}
function locate(start) {
  showBack(lastQuery ? '返回搜索结果' : topic ? '返回主题' : filterBy ? '返回筛选结果' : '返回原位置');
  search.value = '';
  filterBy='';
  topic='';
  searchOrigin = null;
  render();
  const row = rowAt(start);
  if (row) focusLocation(row);
}
function updateJump() {
  const tail = list.lastElementChild?.querySelector('.summary');
  const reached = tail && tail.getBoundingClientRect().bottom <= innerHeight + 1;
  const progress=$('#progress');
  const withBrief=briefVisible();
  const long=list.offsetHeight+(withBrief ? brief.offsetHeight : 0)>innerHeight-header.offsetHeight;
  toBrief.hidden=!withBrief || !long;
  if (filtering()) {jump.hidden=progress.hidden=true;return;}
  if (reached) unseen = false;
  const top = Boolean(reached && scrollY > 4);
  progress.hidden=!tail || !unseen;
  jump.hidden = unseen || !tail || !long;
  const label = top ? (withBrief?'回到概览':'回到开头') : '到最新';
  if (jump.title !== label) {
    jump.title = label;
    jump.setAttribute('aria-label',label);
    jump.classList.toggle('top',top);
  }
}
