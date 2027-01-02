// Reuse the card fields for both clipboard formats. Keep past attempts in
// their own history and never export navigation, prompts or search hints.
// Keep the complete note for search and copy. Collapse only
// self-contained success or delivery receipts, never failures or measurements.
function presentation(note) {
  const details=[];
  const focus=note.question;
  const tests=/失败|尚未|仅有|未通过|未验证|未覆盖|仍然|部分通过/.test(note.outcome) ||
    /测试数量|测试覆盖|测试用例|测试套件|自动化测试|测试结果|测试报告|测试通过率|验证结果|集成测试|CI\b/i.test(focus);
  const versions=/兼容|版本|升级|安装|部署|回退|降级|回滚|[vV]?\d+\.\d+/.test(focus);
  const receipt=/通过了?|全部|完成|共|已|约|\d+|[一二三四五六七八九十]+项|次|项|个|组|、|和|与|及|均|的|自动化|单元|回归|集成|端到端|交互|宿主|客户端|面板|桌面端?|插件|模拟|窄屏|内存|热加载|热更新|检查|验证|测试|用例|冒烟|CI|构建|成功|[+\/]/gi;
  const install=/主插件|插件|自动摘要|新版|更新|升级|和|与|日常|Codex|版本|客户端|[vV]?\d+\.\d+(?:\.\d+)?|已|安装|加载|启用|部署|发布|更新|热更新|并|至|到|环境|成功|完成|本机|本地|、/gi;
  const changes=/^(?:本次|此次)?(?:共|已)?(?:修改|更新|改动|新增|删除|移除|编辑)(?:了)?\d+(?:个文件|行代码|行)$/;
  function compact(text) {
    if (!text || note.state==='仅建议') return text;
    let result='';
    for (const phrase of text.split(/(?<=[。！？；，;])|(?<=\.)(?=\s)/u)) {
      const part=phrase.replace(/\s+/g,'').replace(/[。；，;.]$/,'');
      const test=!tests && !/桌面端|客户端|移动端|窄屏/.test(part) && /通过|成功/.test(part) && /测试|验证|检查|CI|构建/i.test(part) && !part.replace(receipt,'');
      const delivery=!versions && /已/.test(part) && /安装|启用|部署|发布|更新/.test(part) && !part.replace(install,'');
      const stats=!/文件数|多少|修改范围|改动范围|代码量|行数|变更统计/.test(focus) && changes.test(part);
      const alignment=!tests && !/像素|对齐|偏移|精度|位置/.test(focus) &&
        /^(?:实测|热更新|阅读位置|滚动|恢复|切换后|视口|面板|位置)*(?:偏移|误差)(?:为|是|约)?0(?:px|像素)$/i.test(part);
      if (test || delivery || stats || alignment) details.push(phrase.trim().replace(/[，；;]$/,'。'));
      else result+=phrase;
    }
    return result.trim().replace(/[，；;]$/,'。');
  }
  const action=compact(note.action),outcome=compact(note.outcome);
  let brief='';
  if (!outcome && details.length) {
    const check=details.find(s=>/通过|成功/.test(s) && /测试|验证|检查|构建|CI/i.test(s));
    const delivered=details.find(s=>/安装|启用|部署|发布|更新/.test(s));
    if (check) brief=check.replace(/(?:共\s*)?\d+\s*(?:项|个|组)\s*/,'').replace(/^通过(.+?)(?:[。.]|$)$/,'$1通过。');
    else if (delivered) brief=delivered.replace(/[vV]?\d+\.\d+(?:\.\d+)?\s*/g,'').trim();
    else brief=details[0];
  }
  return {action,outcome,details:details.join(' '),brief};
}
function fields({kind,state,cause,action,rationale,attempt,evolution,milestone,outcome,remaining,caveat}) {
  const report=kind==='咨询' || kind==='其他';
  const decision=(evolution || rationale) && action && !['仅建议','已中断','进行中','待跟进'].includes(state);
  return [
    [kind==='选型' || report ? '背景' : '原因',cause],
    [kind==='排查' ? '方法' : kind==='选型' ? '选择' : report ? '要点' : decision ? '最终方案' : '方案',action],
    [kind==='选型' ? '理由' : '选择理由',rationale],
    [kind==='选型' ? '取舍' : '方案演进',evolution],
    ['尝试',!action && attempt],['阶段成果',milestone,'milestone'],
    [state==='仅建议' ? '建议' : report && state==='已答复' ? '回答' :
      decision && kind!=='选型' && kind!=='排查' ? '结果' : '结论',outcome],
    ['说明',caveat],['未决',remaining]
  ].filter(([,text])=>text);
}
// Keep the semantic label intact for search, speech and copy. Only the
// visual label wraps, so the body keeps the same inset as its neighbours.
function fieldLabel(cls,label) {
  const tag=el('span',cls);
  if (label==='阶段成果') {
    const stacked=el('span','stackedLabel');
    stacked.append(el('span','',label.slice(0,2)),el('span','',label.slice(2)));
    tag.append(stacked);
  } else tag.append(label);
  return tag;
}
function formatNote(note,markdown=false) {
  const {state,question}=note;
  const range=roundLabel(note)+'，'+state+(note.pr?'（'+note.pr+'）':'');
  if (!markdown) return [question,range,...fields(note).map(([label,text])=>label+'  '+text)].join('\n');
  const escape=value=>value.replace(/\s+/g,' ').replace(/[\\\x60*_[\]~|]/g,'\\$&')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  return '## '+escape(question)+'\n\n'+range+'\n\n'+fields(note)
    .map(([label,text])=>'- **'+label+'**　'+escape(text)).join('\n');
}
function manualCopy(box,text,name,done) {
  const manual=el('textarea','manualNote');
  manual.rows=4;
  manual.value=text;
  manual.readOnly=true;
  manual.setAttribute('aria-label','手动复制'+name);
  const close=el('button','closeManual','完成');
  close.onclick=()=>{
    manual.remove();
    close.remove();
    done();
  };
  box.append(manual,close);
  manual.focus();
  manual.select();
  manual.scrollTop=0;
  manual.scrollIntoView({block:'nearest'});
}
function enableCopy(button,box,name,source) {
  const label=button.querySelector('span'),icon=button.querySelector('use');
  button.onclick=async ()=>{
    const text=source();
    if (!text || button.disabled) return;
    const original=label.textContent;
    button.disabled=true;
    function reset() {
      label.textContent=original;
      button.disabled=false;
      icon?.setAttribute('href','#i-copy');
      button.classList.remove('copied');
    }
    try {
      await navigator.clipboard.writeText(text);
      label.textContent='已复制';
      icon?.setAttribute('href','#i-check');
      button.classList.add('copied');
      setTimeout(reset,1400);
    } catch {
      if (!button.isConnected) return;
      button.hidden=true;
      manualCopy(box,text,name,()=>{
        button.hidden=false;
        reset();
        button.focus({preventScroll:true});
      });
    }
  };
}
const exportArea=$('#export');
let exportRows=[],exportFiltered=false;
function updateExport(rows,active) {
  exportArea.hidden=!rows.length;
  // A filter change must not leave a stale manual copy field or receipt.
  if (active===exportFiltered && rows.length===exportRows.length && rows.every((n,i)=>n===exportRows[i])) return;
  exportRows=rows;
  exportFiltered=active;
  $('footer .manualNote')?.remove();
  $('footer .closeManual')?.remove();
  const copy=el('button');
  copy.id='copyList';
  copy.innerHTML='<svg width="14" height="14" aria-hidden="true"><use href="#i-copy"/></svg><span>复制</span>';
  copy.setAttribute('aria-label',(active?'复制筛选结果':'复制时间线')+'（Markdown）');
  copy.title='复制'+(active?'当前筛选的 ':'全部 ')+rows.length+' 个问题及摘要（Markdown）';
  enableCopy(copy,$('footer'),'时间线',()=>
    (active?'# 对话时间线（筛选结果）':'# 对话时间线')+'\n\n'+rows.map(n=>formatNote(n,true)).join('\n\n'));
  exportArea.replaceChildren(copy);
}
function summaryActions(box,note,locateButton) {
  const actions=el('div','summaryActions');
  if (locateButton) actions.append(locateButton);
  if (!preview && !note.localEvidenceOnly) refine(actions,note);
  const copy=el('button','copyNote');
  copy.innerHTML='<svg width="14" height="14" aria-hidden="true"><use href="#i-copy"/></svg>';
  copy.append(el('span','','复制摘要'));
  copy.title='复制问题、状态和当前摘要';
  enableCopy(copy,box,'摘要',()=>formatNote(note));
  actions.append(copy);
  box.append(actions);
}
function executionLog(events,name) {
  const log=el('div','executionLog');
  log.setAttribute('role','list');
  log.setAttribute('aria-label',name);
  for (const {role,text} of events) {
    const item=el('div','event');
    item.setAttribute('role','listitem');
    item.dataset.role=role;
    const label=fieldLabel('eventRole',role);
    if (role!=='阶段成果') label.classList.add('match');
    item.append(label,el('span','message match',text));
    log.append(item);
  }
  return log;
}
function expand(node,note,reveal) {
  const box = el('div','source');
  const single=note.start===note.end;
  box.id = 'q'+cardKey(note);
  const detailed=note.history || note.trace?.length;
  const list = el('div',detailed?'roundList history':'roundList');
  const locateButton = el('button','locate','在时间线中查看');
  locateButton.onclick = ()=>locate(cardKey(note));
  const result = el('div','jumpResult');
  result.setAttribute('role','status');
  if (note.relatedStart) {
    const related=el('button','relatedIssue','查看关联问题（第 '+note.relatedStart+' 轮）');
    related.onclick=()=>locate(note.relatedId ?? note.relatedStart);
    box.append(related);
  }
  // In a multi-turn card each round owns its summary, amendments and
  // receipts. The original prompt stays searchable without being repeated.
  const byRound=new Map();
  if (single && note.trace?.length) {
    box.append(el('span','historyLabel','本轮记录'),executionLog(note.trace,'本轮记录'));
  }
  if (!single) {
    for (const event of note.trace || []) {
      if (!byRound.has(event.round)) byRound.set(event.round,[]);
      byRound.get(event.round).push(event);
    }
    box.append(locateButton);
    if (detailed) box.append(el('span','historyLabel',note.evolution ? '方案演进与逐轮记录' : '逐轮记录'));
    box.append(list);
  }
  box.append(result);
  for (const link of single ? [] : note.links || []) {
    const label = '第 '+link.round+' 轮';
    const item = el('button','roundLink');
    item.dataset.round = link.round;
    item.setAttribute('aria-label',roundAction(label));
    item.title = stamp(link.time)+'，'+(searchOnly()?'复制定位词':'在主对话定位');
    item.append(el('span','roundNumber',label),
      el('span','clock',stamp(link.time).split(' ').at(-1)),
      roundIcon());
    if (detailed) {
      const change=note.history?.[link.round];
      const source=note.localHistorySource?.[link.round];
      const tag=source==='question'?'原提问':source==='answer'?'本地摘录':'';
      const body=change ? el('span','change match',change) :
        el('span','',byRound.has(link.round)?'本轮记录':link.pending?'回答进行中':'暂无可展示的安全摘录');
      if (tag) body.prepend(el('span','localSource',tag));
      item.querySelector('.out').before(body);
      item.setAttribute('aria-label',roundAction(label)+'，'+body.textContent);
    }
    item.disabled = Boolean(link.pending);
    item.onclick = e=>jumpToRound(link,item,()=>box,null,e);
    if (byRound.size) {
      const group=el('div','roundGroup');
      const events=byRound.get(link.round);
      group.append(item);
      if (events) group.append(executionLog(events,label+'的补充记录'));
      list.append(group);
    } else list.append(item);
  }
  if (note.state==='进行中') {
    if (single) box.prepend(locateButton);
    result.textContent = '本轮结束后可定位。';
  } else summaryActions(box,note,single ? locateButton : null);
  node.querySelector('.card').append(box);
  markRound(node,note);
  if ((note.history || note.trace) && search.value) highlight(box,parseQuery(search.value.trim().toLowerCase()).terms);
  if (reveal) requestAnimationFrame(()=>{
    if (!box.isConnected || !node.matches(':focus-within')) return;
    const target = box.querySelector('.target') || box.querySelector('.history .roundLink:has(mark)') ||
      box.querySelector('.history .roundLink') || box;
    if (target.getBoundingClientRect().bottom > innerHeight-18)
      target.scrollIntoView({block:'nearest'});
  });
}
function entry(note) {
  const { end, state } = note;
  const start=cardKey(note);
  const node = el('section','node' + (state === '进行中' ? ' live' : ''));
  const btn = el('button','summary');
  const meta = el('span','meta');
  const label=roundLabel(note);
  const rounds = el('button','rounds',note.rounds && label.length>12?'共 '+note.rounds.length+' 轮':label);
  const single = note.start===end;
  rounds.append(roundIcon(single));
  rounds.title = single ? roundAction('第 '+note.start+' 轮') : '选择要定位的轮次'+(note.rounds?'（'+label+'）':'');
  rounds.setAttribute('aria-label',rounds.title);
  rounds.disabled = note.state==='进行中';
  rounds.classList.toggle('direct',single);
  rounds.onclick = e=>{
    if (!single || !note.links?.[0]) return setOpen(!expanded.has(start),true);
    jumpToRound(note.links[0],rounds,()=>{
      if (!expanded.has(start)) setOpen(true,true);
      return node.querySelector('.source');
    },null,e);
  };
  meta.append(el('span','',stamp(note.time)),rounds);
  if (note.pr && !note.question.includes(note.pr)) meta.append(el('span','pr match',note.pr));
  const tone = state === '已验证' ? 'ok' : state === '进行中' ? 'active' :
    ['已中断','待跟进'].includes(state) ? 'warn' : state === '已答复' ? 'routine' : '';
  const badge = el('span','state ' + tone);
  if (state==='已处理') badge.title='已采取措施，尚无明确的验证结论';
  if (tone === 'ok') badge.innerHTML = '<svg width="14" height="14" aria-hidden="true"><use href="#i-check"/></svg>';
  badge.append(el('span','match',state));
  meta.append(badge);
  const heading = el('span','heading');
  heading.innerHTML = '<svg class="arrow" width="16" height="16" aria-hidden="true"><use href="#i-chevron"/></svg>';
  if (single && !note.trace && state!=='进行中') {
    btn.classList.add('single');
    heading.insertAdjacentHTML('beforeend','<svg class="more" width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="2.5" cy="8" r="1.3"/><circle cx="8" cy="8" r="1.3"/><circle cx="13.5" cy="8" r="1.3"/></svg>');
  }
  heading.prepend(el('span','subject match',note.question));
  btn.append(heading);
  if (note.evolution || note.rationale) btn.classList.add('decision');
  const display=presentation(note);
  const lines=fields({...note,...display,caveat:undefined});
  if (display.brief) lines.splice(lines.length-Number(!!note.remaining),0,['结果',display.brief,'briefResult']);
  if (note.caveat) lines.push(['说明',note.caveat,'technical']);
  if (display.details) lines.push(['细节',display.details,'technical']);
  for (const [label,text,style] of lines) {
    const item = el('span','line '+(style || (label==='未决'?'unresolved':'')));
    item.append(fieldLabel('label',label),el('span','copy match',text));
    btn.append(item);
  }
  if (note.evolution && !single && note.history) {
    const changes=el('span','showChanges','查看演进过程');
    changes.insertAdjacentHTML('beforeend','<svg width="14" height="14" aria-hidden="true" style="transform:rotate(90deg)"><use href="#i-chevron"/></svg>');
    btn.append(changes);
  }
  if (note.history || note.trace) {
    const hint=el('span','line historyMatch');
    hint.hidden=true;
    hint.append(el('span','label'),el('span','copy match'));
    btn.append(hint);
  }
  const card=el('div','card');
  card.append(btn);
  node.append(meta,card);
  const item={row:node,setOpen};
  function setOpen(open,reveal=false) {
    item.open=open;
    btn.setAttribute('aria-expanded',String(open));
    btn.title = (open?'收起':'展开')+(single?(note.trace?'本轮记录':'摘要操作'):note.evolution && note.history?'方案演进':note.history || note.trace?'逐轮记录':'轮次索引');
    if (!single) rounds.setAttribute('aria-expanded',String(open));
    const box=node.querySelector('.source');
    if (open) {
      expanded.add(start);
      btn.setAttribute('aria-controls','q' + start);
      if (box) box.hidden=false;
      else expand(node,note,reveal);
    } else {
      expanded.delete(start);
      btn.removeAttribute('aria-controls');
      if (box && folded.has(start)) box.hidden=true;
      else box?.remove();
    }
  }
  btn.addEventListener('click',event=>{
    const selection=window.getSelection();
    if (event.detail && selection && !selection.isCollapsed && btn.contains(selection.anchorNode)) return;
    setOpen(!expanded.has(start),true);
  });
  setOpen(expanded.has(start));
  return item;
}

// Work only on text nodes. Neither search terms nor transcript snippets are HTML.
function highlight(row, terms) {
  for (const field of row.querySelectorAll('.match')) {
    const text = field.textContent;
    const lower = text.toLowerCase();
    const ranges = [];
    for (const term of terms) {
      let pos = lower.indexOf(term);
      while (pos >= 0) {
        ranges.push([pos,pos+term.length]);
        pos = lower.indexOf(term,pos+term.length);
      }
    }
    if (!ranges.length && !field.childElementCount) continue;
    const parts = [];
    let end = 0;
    for (const [a,b] of ranges.sort((p,q) => p[0]-q[0] || q[1]-p[1])) {
      if (a < end) continue;
      parts.push(text.slice(end,a),el('mark','',text.slice(a,b)));
      end = b;
    }
    field.replaceChildren(...parts,text.slice(end));
  }
}
