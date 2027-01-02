// A bookmark follows the first visible topic. Screen coordinates alone drift
// when earlier summaries change height or a follow-up joins the previous topic.
const header = $('header'), jump = $('#jump'), main = $('main');
const rowsByKey = new Map();
let lastQuery = '', searchOrigin = null, targetRound = 0, unseen = false;
const filter=$('#filter'), menu=$('#states'), matches=$('#matches'), removeState=$('#removeState');
const previousResult=$('#prevResult'), nextResult=$('#nextResult'), returnBar=$('#returnBar');
let filterBy='',lastState='',selectedRow=null,back=null;
const filtering=()=>Boolean(lastQuery || lastState || lastTopic);
const statusOrder=['待跟进','进行中','已验证','已处理','已答复','仅建议','已中断'];
let stateCounts=new Map();
// The overview is an index into this snapshot. It holds only references to
// existing entries and never calls the model or fetches original messages.
const brief=$('#sessionBrief'),briefToggle=$('#briefToggle'),briefBody=$('#briefBody');
const briefRows=$('#briefRows'),moreTopics=$('#moreTopics'),toBrief=$('#toBrief');
const topicBar=$('#topicBar'),clearTopic=$('#clearTopic');
const topicNames=new Map();
let topics=[],topic='',lastTopic='',allTopics=false,collapseChoice,collapseChanges=0;
const briefVisible=()=>!brief.hidden && !filtering() && !main.classList.contains('compact');
const pendingNote=n=>n.state==='待跟进' && !!n.remaining;
const shortText=s=>s?.replace(/\s+/g,' ').trim() || '';
function topicSummary(group) {
  const {notes,pending}=group,latest=notes.at(-1);
  if (notes.length===1) {
    const view=presentation(latest);
    return shortText(latest.remaining || view.action || view.outcome || latest.attempt || view.brief);
  }
  // Show a result alongside the outstanding work, even when an older issue
  // is still open. Keep whole sentences and never combine conflicting methods.
  const focus=pending || latest;
  const other=notes.findLast(n=>n!==focus && n.state!=='仅建议' && !pendingNote(n) && n.outcome);
  const sentence=s=>shortText(s).split(/(?<=[。！？!?])/u)[0];
  const view=presentation(focus);
  const lead=sentence(focus.remaining || view.outcome || view.action || focus.attempt || view.brief);
  const second=other && sentence(presentation(other).outcome);
  if (!second || !lead || second===lead) return lead || second;
  return lead+(/[。！？…，；：]$/.test(lead) ? '' : /[.!?,;:]$/.test(lead) ? ' ' : '。')+second;
}
function openSource(note) {
  const item=rowsByKey.get(cardKey(note));
  if (!item?.row.isConnected) return;
  showBack('返回概览');
  back.brief=true;
  item.setOpen(true);
  focusLocation(item.row);
}
function drawFacts(group) {
  const first=group.notes[0],latest=group.notes.at(-1);
  function fact(label,text,note) {
    if (!text) return;
    const button=el('button','briefRow briefFact');
    const range=roundLabel(note);
    button.append(el('span','briefKey',label),el('span','briefValue',shortText(text)),
      el('span','briefRound',range.length>11 ? '第 '+note.end+' 轮' : range));
    button.title='查看'+range+'的摘要';
    button.onclick=()=>openSource(note);
    briefRows.append(button);
  }
  fact('目标',first.question,first);
  // A separate verification can coexist with a decision. Never reintroduce
  // a choice that a later rollback, negative test or reversal invalidated.
  const decision=latest.kind==='排查' ? group.notes.findLast(n=>n.action && n.kind!=='排查') : null;
  const withdrawn=decision && group.notes.slice(group.notes.indexOf(decision)+1).some(n=>
    /撤销|放弃|撤回|撤掉|回滚|已弃用|未采用|已失效|已取消|已否决|不再使用|推翻|reverted|rolled back/i.test([n.action,n.outcome,n.remaining].join(' ')));
  const view=presentation(latest);
  if (decision && !withdrawn) fact('已定',presentation(decision).action || decision.action,decision);
  else if (view.action) fact(latest.kind==='排查'?'方法':'已定',view.action,latest);
  else if ((view.outcome || view.brief) && latest.outcome!==latest.remaining)
    fact(latest.state==='仅建议'?'建议':'结论',view.outcome || view.brief,latest);
  if (group.pending?.remaining) fact('下一步',group.pending.remaining,group.pending);
  else if (group.pending?.outcome && (latest!==group.pending || latest.action))
    fact('未决',group.pending.outcome,group.pending);
}
function topicLayout(groups) {
  if (groups.length<=3) return {primary:groups,other:[]};
  const primary=groups.filter(g=>g.notes.length>1).sort((a,b)=>b.notes.length-a.notes.length).slice(0,10);
  if (!primary.length) primary.push(...groups.slice(0,3));
  return {primary,other:groups.filter(g=>!primary.includes(g))};
}
function drawTopics({primary,other}=topicLayout(topics)) {
  briefRows.replaceChildren();
  moreTopics.hidden=!other.length;
  moreTopics.setAttribute('aria-expanded',String(allTopics));
  moreTopics.firstChild.textContent=allTopics?'收起其他讨论':'其他讨论（'+other.length+'）';
  if (briefBody.hidden || !topics.length) return;
  if (topics.length===1) return drawFacts(topics[0]);
  for (const group of allTopics ? primary.concat(other) : primary) {
    const button=el('button','briefRow topicRow');
    const status=group.pending?'待跟进':group.notes.every(n=>n.state==='已验证')?'已验证':'';
    button.classList.toggle('pending',!!group.pending);
    button.classList.toggle('verified',status==='已验证');
    const amount=el('span','topicAmount',group.notes.length+' 个问题');
    amount.insertAdjacentHTML('beforeend','<svg width="13" height="13" aria-hidden="true"><use href="#i-chevron"/></svg>');
    const brief=topicSummary(group);
    button.append(el('span','topicName',group.name),amount,el('span','topicText',brief));
    button.setAttribute('aria-label','筛选主题「'+group.name+'」，'+group.notes.length+' 个问题'+(status?'，'+status:''));
    button.title=(status && brief ? status+'，' : status)+brief;
    button.onclick=()=>{
      topic=group.name;
      searchChanged();
      clearTopic.focus({preventScroll:true});
    };
    briefRows.append(button);
  }
}
function drawBrief() {
  brief.hidden=!topics.length;
  const {primary,other}=topicLayout(topics);
  const collapsed=collapseChoice ?? primary.length>8;
  briefToggle.setAttribute('aria-expanded',String(!collapsed));
  briefBody.hidden=collapsed;
  const open=topics.reduce((sum,g)=>sum+g.notes.filter(pendingNote).length,0);
  $('#briefCount').textContent=primary.length+(other.length?' 个主要话题':' 个主题')+(open?'，'+open+' 项待跟进':'');
  drawTopics({primary,other});
}
function indexBrief(data,byStart) {
  const prior=topics.find(g=>g.name===topic);
  topics=[];
  topicNames.clear();
  for (const row of data.topics || []) {
    const notes=row.starts.map(n=>byStart.get(n)).filter(Boolean);
    for (const n of notes) topicNames.set(cardKey(n),row.name);
    if (notes.length) topics.push({name:row.name,notes,pending:notes.findLast(pendingNote)});
  }
  if (topic && !topics.some(g=>g.name===topic)) {
    // A missing topic may have been renamed during refinement. Follow only
    // the same indexed turn, not a new turn occupying its number after undo.
    const anchor=prior?.notes.at(-1)?.links?.[0]?.key;
    topic=anchor && topics.find(g=>g.notes.some(n=>n.links?.[0]?.key===anchor))?.name || '';
  }
  if (!collapseChanges && data.overviewCollapsed!==undefined) collapseChoice=data.overviewCollapsed;
  drawBrief();
}
briefToggle.onclick=async()=>{
  collapseChoice=!briefBody.hidden;
  const change=++collapseChanges;
  drawBrief();
  updateJump();
  if (preview) return;
  try {
    const saved=await tool('timeline_refresh',{panelBuild:currentBuild(),overviewCollapsed:collapseChoice});
    if (change===collapseChanges && saved.overviewCollapsed!==collapseChoice) throw Error();
  } catch {
    if (change===collapseChanges && !signal.aborted) refreshError.textContent='概览状态只在当前标签页生效，未能保存。';
  }
};
moreTopics.onclick=()=>{
  allTopics=!allTopics;
  drawTopics();
  if (!allTopics) briefToggle.scrollIntoView({block:'nearest'});
  updateJump();
};
clearTopic.onclick=()=>{
  const name=topic;
  topic='';
  searchChanged();
  const origin=[...briefRows.children].find(b=>b.querySelector('.topicName')?.textContent===name);
  (filtering()?search:origin || briefToggle).focus({preventScroll:true});
};
function returnToBrief(top=0) {
  hideBack();
  scrollToOffset(top,navigationBehavior());
  briefToggle.focus({preventScroll:true});
  updateJump();
}
toBrief.onclick=()=>returnToBrief();
