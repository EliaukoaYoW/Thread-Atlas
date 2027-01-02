const preview = null;
const $ = selector => document.querySelector(selector);
const list = $('#entries'), search = $('input'), feedback = $('#feedback');
// Keep the full view's open indexes while browsing the compact list.
const expanded = new Set(), folded = new Set(), requests = new Map();
let snapshot = null, seq = resume?.seq || 0, timer = null;
let confirmingOpen = false;
let failedBuild='',composing=false;
const currentBuild=()=>document.documentElement.dataset.build;
const currentVersion=()=>currentBuild().split('-')[0];
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
}
function send(packet) {
  window.parent.postMessage({ jsonrpc: '2.0', ...packet }, '*');
}
function rpc(method, params) {
  return new Promise((resolve,reject) => {
    const id = ++seq;
    const timeout = setTimeout(() => {
      requests.delete(id);
      reject(new Error(method === 'ui/initialize' || params?.name === 'timeline_refresh'
        ? '读取超时，请点右上角刷新。若仍无响应，请重新打开时间线。' : '连接超时，请重新打开对话时间线。'));
    }, params?.arguments?.update?.action==='install' ? 120000 : 12000);
    requests.set(id, packet => {
      clearTimeout(timeout);
      packet.error ? reject(new Error(packet.error.message)) : resolve(packet.result);
    });
    send({ id, method, params });
  });
}
function unpack(result) {
  const data = result?._meta?.timeline;
  if (!data || data.error) throw new Error(data?.error || result?.content?.[0]?.text || '暂时无法读取当前会话。');
  return data;
}
async function tool(name, args) {
  return unpack(await rpc('tools/call', { name, arguments: args }));
}
function stamp(iso) {
  const d = new Date(iso), now = new Date(), yesterday = new Date();
  yesterday.setDate(now.getDate() - 1);
  if (isNaN(d)) return '';
  const day = d.toDateString() === now.toDateString() ? '今天' : d.toDateString() === yesterday.toDateString()
    ? '昨天' : (d.getFullYear() === now.getFullYear() ? '' : d.getFullYear() + '年') + (d.getMonth()+1) + '月' + d.getDate() + '日';
  return day + ' ' + d.toTimeString().slice(0,5);
}
// The rendered card and the execution a user sees need not be one-to-one.
const cardKey=note=>note.cardId ?? note.start;
function roundLabel({start,end,rounds}) {
  if (!rounds) return '第 '+start+(start===end?'':'–'+end)+' 轮';
  const parts=[];
  for (let i=0;i<rounds.length;) {
    const first=rounds[i++];
    while (i<rounds.length && rounds[i]===rounds[i-1]+1) i++;
    const last=rounds[i-1];
    parts.push(first===last ? String(first) : first+'–'+last);
  }
  return '第 '+parts.join('、')+' 轮';
}
function includesRound(note,n) {
  return note && (note.rounds ? note.rounds.includes(n) : n>=note.start && n<=note.end);
}
const hint=$('#hint'), fillToggle=$('#fillToggle'), fillStatus=$('#fillStatus');
let hintDismissed=false,reviewActive=null;
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,'0')).join('');
const tasks=new Map();
const pendingTask=t=>t && !['saved','failed','cancelled'].includes(t.state);
const hasTasks=()=>[...tasks.values()].some(pendingTask);
function countdown(ms) {
  if (ms<=0) return '即将继续…';
  const minutes=Math.ceil(ms/60000), hours=Math.floor(minutes/60);
  const duration=ms<=120000 ? Math.ceil(ms/1000)+' 秒' :
    [hours && hours+' 小时',minutes%60 && minutes%60+' 分钟'].filter(Boolean).join(' ');
  return '约 '+duration+'后继续';
}
function taskLabel(t) {
  if (t.state==='waiting') return '等待对话空闲';
  if (t.state==='queued') return '已排队';
  if (t.state==='limited' && t.reason==='active') return '等待上一批完成';
  if (t.state==='limited') return (t.reason==='rate'?'服务限流，':'')+countdown(t.until-Date.now());
  if (t.state==='cancelling') return '正在取消…';
  return t.action==='refine'?'正在重新提炼…':'正在补齐…';
}
// Refine receipts can arrive without a snapshot revision. Track the actual
// control, including when one card is temporarily detached by a filter.
const refineViews=new WeakMap();
function drawRefine(button) {
  const current=tasks.get('refine');
  const task=current?.start===Number(button.dataset.refineStart)?current:null;
  const busy=pendingTask(task),saved=task?.state==='saved',failed=task?.state==='failed';
  const disabled=reviewActive===false || reviewPaused;
  const locked=!!(saved || task?.sending || (!task && pendingTask(current)));
  const status=busy ? taskLabel(task)+'  取消' : saved ? '摘要已更新' :
    disabled ? '开启后台模型' : failed ? '重试提炼' : '重新提炼';
  const message=failed ? task.message || '未能核对新摘要，已保留原摘要。' : '';
  const view=JSON.stringify([task?.state,locked,disabled,status,message]);
  const label=button.querySelector('span');
  if (refineViews.get(button)===view && label.textContent===status) return;
  refineViews.set(button,view);
  button.disabled=locked;
  button.classList.toggle('success',!!saved);
  button.classList.toggle('working',task?.state==='running');
  button.querySelector('use').setAttribute('href',saved?'#i-check':'#i-retry');
  if (label.textContent!==status) label.textContent=status;
  button.title=busy?'取消本条提炼':disabled?'在时间线设置中开启后台模型':
    (button.dataset.local?'当前为本地归纳。':'')+'仅在后台深入提炼本条关联问答，使用当前账号额度';
  if (button.nextElementSibling.textContent!==message) button.nextElementSibling.textContent=message;
}
function refine(box,note) {
  if (note.state==='已中断') return;
  const button=el('button','refine');
  button.dataset.refineStart=cardKey(note);
  if (!note.curated && !note.automatic) button.dataset.local='true';
  button.innerHTML='<svg width="14" height="14" aria-hidden="true"><use href="#i-retry"/></svg><span></span>';
  button.onclick=()=>requestTask('refine',cardKey(note));
  const message=el('span','taskError');
  message.setAttribute('role','status');
  box.append(button,message);
  drawRefine(button);
}
// One display clock for both controls. Only the normal heartbeat can run work.
let taskClock;
function syncTaskClock() {
  clearTimeout(taskClock);
  if (document.hidden || suspended || signal.aborted) return;
  let delay=Infinity;
  const now=Date.now();
  for (const t of tasks.values()) {
    if (t.state!=='limited') continue;
    const left=t.until-now;
    if (left>0) delay=Math.min(delay,left<=120000 ? left%1000 || 1000 : Math.min(15000,left-120000));
  }
  if (Number.isFinite(delay)) taskClock=setTimeout(()=>{
    if (document.hidden || suspended || signal.aborted) return;
    const fill=tasks.get('fill'), refine=tasks.get('refine');
    if (fill?.state==='limited') fillStatus.textContent=taskLabel(fill);
    if (refine?.state==='limited') {
      const label=list.querySelector('.refine[data-refine-start="'+refine.start+'"] span');
      if (label) label.textContent=taskLabel(refine)+'  取消';
    }
    syncTaskClock();
  },delay);
}
function paintTasks() {
  list.querySelectorAll('.refine').forEach(drawRefine);
  if (snapshot) updateHint();
  syncTaskClock();
}
function acceptTasks(receipts) {
  if (!Array.isArray(receipts)) return;
  for (const [action,old] of tasks) {
    if (!pendingTask(old) || old.sending) continue;
    const receipt=receipts.find(t=>t.action===action && t.key===old.key);
    if (!receipt) { tasks.delete(action); continue; }
    tasks.set(action,receipt.state==='limited' ?
      {...receipt,until:Date.now()+Math.max(0,receipt.wait || 0)} : receipt);
    if (receipt.state==='saved' || receipt.state==='cancelled') {
      if (receipt.state==='cancelled') tasks.delete(action);
      else {
        if (!activeJump) announce.textContent=action==='refine'?'摘要已更新':'已补齐历史摘要';
        setTimeout(()=>{
          if (!signal.aborted && tasks.get(action)===receipt) {
            tasks.delete(action);
            paintTasks();
          }
        },2200);
      }
    }
  }
  paintTasks();
}
async function requestTask(action,start) {
  if (preview || !snapshot || suspended || document.hidden || signal.aborted) return;
  const old=tasks.get(action),cancel=pendingTask(old);
  if (old?.sending || (cancel && old.start!==start)) return;
  if (!cancel && (reviewActive===false || reviewPaused)) return openSettings();
  const key=cancel?old.key:token();
  const task=cancel?{key,action:'cancel'}:{key,action,...(start && {start})};
  const intent={key,action,start,state:cancel?'cancelling':'queued',sending:true};
  if (cancel) Object.assign(intent,{count:old.count,total:old.total});
  tasks.set(action,intent);
  watching=true;
  paintTasks();
  schedulePoll();
  try {
    const result=await tool('timeline_refresh',{panelBuild:currentBuild(),watch:watchId,revision:snapshot.revision,task});
    if (signal.aborted || suspended || tasks.get(action)!==intent) return;
    const receipt=result.tasks?.find(t=>t.key===key);
    if (!receipt && !cancel) throw Error('请刷新后重试。');
    intent.sending=false;
    acceptTasks(result.tasks || []);
    refresh();
  } catch(error) {
    if (tasks.get(action)!==intent || signal.aborted) return;
    // A lost acknowledgement must not turn a failed click into a paid job.
    if (!cancel) send({id:-(++seq),method:'tools/call',params:{name:'timeline_refresh',
      arguments:{panelBuild:currentBuild(),revision:snapshot.revision,watch:watchId,task:{action:'cancel',key}}}});
    if (cancel) tasks.set(action,old);
    else if (/^编辑记录尚不完整|^找不到编辑前的会话边界/.test(error.message)) {
      // This is a transcript read error, not a model failure. The next
      // successful refresh clears it without retrying a paid task.
      tasks.delete(action);
      refreshFailed(error);
    } else tasks.set(action,{...intent,state:'failed',sending:false,message:error.message});
    if (cancel) refreshError.textContent='未确认取消，请重试。';
    paintTasks();
  }
}
// A hot upgrade should not restart paid work paused in an older tab.
const reviewPaused=resume?.reviewPaused===true;
