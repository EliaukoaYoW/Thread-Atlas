const reviewDialog=$('#reviewDialog'), form=$('#reviewForm'), controlsBox=$('#preferenceFields');
const gear=$('#reviewSettings'), saveSettings=$('#saveSettings'), resetSettings=$('#defaultSettings');
const closeSettings=$('#closeSettings'), cancelSettings=$('#cancelSettings');
const scope=$('#settingsScope'), settingsError=$('#settingsError');
const modelEnabled=$('#modelEnabled');
const titleAccess=$('#titleAccess');
const accessHelp=$('#accessHelp'),accessDisclosure=accessHelp.textContent;
function describeMode() {
  $('#accessBox').hidden=typeof options?.titleAccess!=='boolean';
  titleAccess.disabled=!modelEnabled.checked || $('#accessBox').hidden;
  accessHelp.textContent=modelEnabled.checked ? accessDisclosure
    : '当前只在本机归类。开启「使用后台模型」后，可单独设置本会话。';
  scope.textContent=(modelEnabled.checked
    ? '面板可见、对话空闲时，用当前账号额度自动整理。重新提炼和补齐也在后台完成，不向主对话发消息。'
    : '关闭后只在本地归纳，不消耗后台模型额度。')+'设置适用于本机所有会话，保留已有摘要。';
}
modelEnabled.onchange=describeMode;
// This cache belongs only to the current panel and its thread.
let options,cachedOptions,opening=0,edited=false;
let dialogTask='',backdropPress=false;
const dialogLocked=()=>dialogTask!=='';
function reviewRunning(running) {
  gear.classList.toggle('running',running);
  gear.title=running ? '后台摘要整理中…' : '时间线设置';
}
gear.hidden=!!preview;
const seconds=n=>n%60 ? n+' 秒' : n/60+' 分钟';
function drawSettings(values) {
  const groups=[
    ['quality','摘要质量',{
      light:['轻量','读取较短的摘录，优先说明采用的办法和结果，节省额度。'],
      balanced:['均衡','说明原因、方案取舍和验证范围，适合日常回顾。'],
      deep:['深入','读取更长的摘录，仔细核对方案取舍和遗留风险。耗时和用量可能增加。']
    }],
    ['grouping','问题归并程度',{
      strict:['谨慎','仅合并有明确关联的轮次，便于分开查看相似问题。'],
      standard:['适中','合并同一问题的追问、修改和复测，保留每轮记录。'],
      broad:['宽松','相邻讨论的具体对象高度重合时也会合并。相似需求可能被归到一起。']
    }],
    ['frequency','调度频率',Object.fromEntries(Object.entries({relaxed:'低频',normal:'常规',frequent:'高频'}).map(([key,name])=>{
      const rate=options.schedules[key];
      return [key,[name,'自动整理和手动补齐都先处理较早的轮次，每批最多 '+options.reviewBatchSize+' 轮。'+
        '自动整理在空闲 '+seconds(rate.idle)+'后开始，批次间隔至少 '+seconds(rate.spacing)+'。'+
        '近期普通问答最多暂缓 '+seconds(rate.recent)+'，有后续完整回答可提前。'+
        '近 1 小时满 '+rate.hour+' 批或 24 小时满 '+rate.day+' 批后，自动间隔分别延长到 '+seconds(rate.hourSpacing)+' 或 '+seconds(rate.daySpacing)+'。'+
        '手动提炼首批防连点 3 秒，连续补齐至少间隔 15 秒。服务限流时按提示等待。']];
    }))]
  ];
  controlsBox.replaceChildren();
  for (const [key,title,choices] of groups) {
    const group=el('fieldset'), buttons=el('div','choices'), help=el('p');
    help.id=key+'Help';
    help.setAttribute('aria-live','polite');
    help.textContent=choices[values[key]][1];
    for (const [value,[name,description]] of Object.entries(choices)) {
      const label=el('label','',name), input=el('input');
      input.type='radio';
      input.name=key;
      input.value=value;
      input.checked=value===values[key];
      input.setAttribute('aria-describedby',help.id);
      input.onchange=()=>{help.textContent=description;};
      label.append(input);
      buttons.append(label);
    }
    group.append(el('legend','',title),buttons,help);
    controlsBox.append(group);
  }
}
const settingsCall=settings=>tool('timeline_refresh',{settings,panelBuild:currentBuild()});
const assistantInfo=$('#assistantInfo'),assistantBody=$('#assistantBody'),assistantMessage=$('#assistantMessage');
const assistantCall=(action,params={})=>tool('timeline_refresh',{assistant:{action,...params},panelBuild:currentBuild()});
let assistantTimer,verifyIdentity=false;
function assistantView(info) {
  clearTimeout(assistantTimer);
  const onMac=/Mac/i.test(navigator.platform);
  const mac=onMac && info?.platform==='darwin';
  // Starting, shared and ready helpers need no user action. Keep checking
  // a pending start quietly so permission failures can still be resolved.
  if (mac && ['starting','recovering'].includes(info.state))
    assistantTimer=setTimeout(()=>{if (reviewDialog.open && !signal.aborted) changeAssistant('status');},750);
  const messages={
    off:'开启后可从 Linux 会话跳到主对话。',
    permission:'需要辅助功能权限。授权后点「重试」。',failed:'定位启动失败，请重试。',
    'codex-inactive':'没有检测到 Codex 桌面窗口。',incompatible:'请从完整安装包更新后重试。'
  };
  const localIssue=mac && Object.hasOwn(messages,info.state);
  // A fresh Linux profile uses first-use enrollment. Only an explicit
  // disconnect or a blocked navigation request needs recovery controls.
  const disconnected=info?.enabled===false && info.automatic===false;
  const recovery=onMac && info?.platform==='linux' && (verifyIdentity || disconnected);
  assistantInfo.hidden=!(localIssue || recovery);
  if (assistantInfo.hidden) {
    assistantBody.replaceChildren();
    return;
  }
  const head=el('div','versionRow'),buttons=el('div','versionRow');
  head.append(el('h3','',mac?'远程定位不可用':'在 Mac 上定位'),buttons);
  assistantBody.replaceChildren(head);
  function action(title,op,primary=false) {
    const b=el('button',primary?'primary':'',title);
    b.type='button';
    b.onclick=()=>changeAssistant(op);
    buttons.append(b);
  }
  if (!mac) {
    action(disconnected?'重新连接':'核对身份','connect',true);
    assistantBody.append(el('p','',disconnected?'自动定位已断开。重新连接时请核对两边的识别码。':
      '请先确认服务器变更的原因。只有两边的识别码一致时才确认。'));
    return;
  }
  if (info.enabled) {
    if (info.state==='permission') action('去授权','permission',true);
    action('重试','retry');
  } else action('开启','enable',true);
  assistantBody.append(el('p','',messages[info.state]));
}
// Chromium can coalesce focus notifications when a turn replaces another
// one. Reannounce an unanswered request only while it still owns focus.
// Reuse its nonce so the receiver cannot perform the same jump twice.
function announceRequest(group,mark,pending) {
  let restore;
  group.tabIndex=-1;
  const live=()=>group.isConnected && document.hasFocus() && !document.hidden && pending();
  const again=()=>{
    if (!live() || document.activeElement!==mark) return;
    group.focus({preventScroll:true});
    restore=setTimeout(()=>{
      if (live() && document.activeElement===group) mark.focus({preventScroll:true});
    },55);
  };
  const retry=setTimeout(again,750);
  mark.focus({preventScroll:true});
  return ()=>{clearTimeout(retry);clearTimeout(restore);};
}
// A signed enrollment only opens a confirmation on the desktop. The remote
// account cannot write the Mac allowlist or start the desktop process.
function confirmHost(packet) {
  const {wire,signature,code,publicKey}=packet;
  const join=wire?.match(/^atjoin2-([a-f0-9]{32})-\d+-([a-f0-9]{64})-[a-f0-9]{32}$/);
  if (!join || join[2]!==publicKey || !/^[a-f0-9]{128}$/.test(signature)) throw Error('无法确认服务器身份。');
  const nonce=join[1];
  return new Promise(resolve=>{
    const group=el('div','atlas-join-'+nonce);
    group.setAttribute('role','group');
    group.setAttribute('aria-label','远程定位配对');
    let timeout,accepted=false,stopAnnouncing;
    const done=result=>{
      stopAnnouncing?.();
      clearTimeout(timeout);
      reviewDialog.removeEventListener('close',cancel);
      signal.removeEventListener('abort',cancel);
      group.remove();resolve(result);
    };
    const cancel=()=>done('cancelled');
    reviewDialog.addEventListener('close',cancel,{once:true});
    signal.addEventListener('abort',cancel,{once:true});
    for (const s of ['accepted','connected','declined']) {
      const b=el('button',s==='accepted'?wire+' atsig-'+signature:'atresult-'+nonce+'-'+s,
        s==='accepted'?'确认连接 '+code:'定位回执 '+s);
      b.type='button';b.tabIndex=-1;
      b.onclick=e=>{
        if (!e.isTrusted || !e.detail) return;
        if (s==='accepted' && !accepted) {
          accepted=true;
          clearTimeout(timeout);
          timeout=setTimeout(()=>done('timeout'),50000);
        } else if (accepted && s!=='accepted') done(s);
      };
      group.append(b);
    }
    assistantMessage.textContent='请在 Mac 弹窗中核对识别码 '+code;
    assistantInfo.append(group);
    timeout=setTimeout(()=>done('unavailable'),3500);
    stopAnnouncing=announceRequest(group,group.firstChild,()=>!accepted && reviewDialog.open);
  });
}
async function changeAssistant(action) {
  if (dialogLocked()) return;
  // A quiet status poll can be dismissed or superseded by a user action.
  const passive=action==='status';
  const ticket=passive ? opening : ++opening;
  if (!passive) setDialogTask('pair');
  clearTimeout(assistantTimer);
  const current=()=>reviewDialog.open && !signal.aborted && ticket===opening;
  assistantMessage.textContent=passive?'':'正在处理…';
  let info;
  try {
    info=await assistantCall(action);
    if (!current()) return;
    if (action==='connect') {
      const result=await confirmHost(info);
      if (!current()) return;
      if (result!=='connected') throw Error(result==='declined'?'已取消连接。':'未收到确认。请检查 Mac 本地助手和辅助功能权限后重试。');
      info=await assistantCall('confirm',{publicKey:info.publicKey});
    }
    if (!current()) return;
    if (cachedOptions) cachedOptions.assistant=info;
    assistantMessage.textContent='';
    if (action==='connect') {
      verifyIdentity=false;
      announce.textContent='已连接，点轮次即可定位。';
      if (!edited) reviewDialog.close();
      refresh(false,true);
    }
  } catch (e) {if (current()) assistantMessage.textContent=e.message || '请重新打开设置。';}
  finally {
    if (!passive) setDialogTask('');
    if (current() && info) assistantView(info);
  }
}
reviewDialog.addEventListener('close',()=>{backdropPress=false;clearTimeout(assistantTimer);},{signal});
const versionAction=$('#versionAction'),versionStatus=$('#versionStatus');
let offer=null;
function versionLabel(info) {
  $('#versionLabel').textContent='对话时间线 v'+(info?.current || currentVersion());
  const platform=({darwin:'macOS',linux:'Linux',win32:'Windows'})[info?.platform] || '当前环境';
  $('#versionSource').textContent=platform+(info?.development?'（开发版）':'');
}
function updateNotice(text='',state='') {
  versionStatus.className=state;
  versionStatus.textContent=text;
}
function setDialogTask(task) {
  const freeze=task==='save' || task==='install';
  if (freeze || dialogTask==='save' || dialogTask==='install') {
    for (const control of form.elements) control.disabled=freeze;
    if (!freeze) describeMode();
  }
  dialogTask=task;
  backdropPress=false;
  const locked=dialogLocked(),installing=task==='install',checking=task==='check';
  closeSettings.disabled=cancelSettings.disabled=versionAction.disabled=locked;
  saveSettings.disabled=locked || !options;
  resetSettings.disabled=freeze || !options;
  assistantBody.inert=locked;
  versionAction.classList.toggle('install',!!offer);
  versionAction.textContent=installing?'更新中…':checking?'检查中…':offer?'更新至 v'+offer.latest:'检查更新';
  versionAction.title=offer?'下载并校验发行包，仅更新当前环境':'从 GitHub 检查 Thread Atlas 正式版';
  if (checking || installing) versionAction.setAttribute('aria-busy','true');
  else versionAction.removeAttribute('aria-busy');
}
versionAction.onclick=async event=>{
  if (dialogLocked() || (offer && event.detail>1)) return;
  if (offer && edited) return updateNotice('请先保存或取消本次设置更改，再更新插件。');
  const ticket=++opening;
  const installing=!!offer;
  setDialogTask(installing?'install':'check');
  updateNotice(installing?'正在校验并安装，保留现有摘要和设置。':'');
  let applied=false;
  try {
    const update=offer?{action:'install',ticket:offer.ticket}:{action:'check'};
    const result=await tool('timeline_refresh',{update,panelBuild:currentBuild()});
    if (ticket!==opening || signal.aborted || !reviewDialog.open) return;
    if (installing) {
      if (result.status!=='installed' || result.version!==offer.latest) throw Error('未确认安装结果，请刷新后检查版本。');
      applied=true;
      cachedOptions=null;
      reviewDialog.close();
    } else {
      versionLabel(result);
      const v='v'+result.latest;
      if (result.development) {
        const relation={current:'与正式版版本号相同',ahead:'当前版本高于正式版 '+v,available:'发现正式版 '+v};
        updateNotice(relation[result.status]+'。开发版仅检查版本，保留原安装来源。');
      }
      else if (result.status==='current') updateNotice('已是最新版本。','ok');
      else if (result.status==='ahead') updateNotice('当前版本高于正式版 '+v+'，无需降级。');
      else if (result.ticket) {
        offer=result;
        updateNotice('发现新版。确认后仅更新当前环境，保留摘要和设置。');
      } else updateNotice('发现正式版 '+v+'，请从原安装来源更新。');
    }
  } catch(error) {
    if (ticket===opening && !signal.aborted) {
      offer=null;
      updateNotice(error.message || '检查失败，请稍后重试。','error');
    }
  } finally {
    if (applied) offer=null;
    setDialogTask('');
    if (applied && !signal.aborted) refresh(true);
  }
};
function settingsFailure(error) {
  settingsError.textContent=error.message || '设置暂时不可用，请重试。';
  settingsError.hidden=false;
}
$('#dismissNotice').onclick=()=>{$('#modelNotice').hidden=true;};
$('#noticeSettings').onclick=()=>gear.click();
function populateSettings(data) {
  options=data;
  assistantView(data.assistant);
  versionLabel(data.release);
  modelEnabled.checked=data.enabled;
  titleAccess.checked=data.titleAccess===true;
  $('#modelChoice').hidden=false;
  describeMode();
  drawSettings(data.values);
  resetSettings.disabled=saveSettings.disabled=false;
}
function cancelFirstRead() {
  if (!gear.hasAttribute('aria-busy')) return;
  ++opening;
  gear.removeAttribute('aria-busy');
}
document.addEventListener('pointerdown',e=>{
  if (!gear.contains(e.target)) cancelFirstRead();
},{signal});
gear.onclick=()=>openSettings();
async function openSettings(verify=false) {
  if (reviewDialog.open || dialogLocked() || gear.hasAttribute('aria-busy')) return;
  verifyIdentity=verify;
  const showDialog=()=>{
    reviewDialog.showModal();
    if (verify && !assistantInfo.hidden) assistantInfo.scrollIntoView({block:'nearest'});
    else reviewDialog.scrollTop=0;
  };
  $('#modelNotice').hidden=true;
  const ticket=++opening, cached=cachedOptions;
  options=cached;
  assistantMessage.textContent='';
  offer=null;
  versionLabel(cached?.release);
  updateNotice();
  setDialogTask('');
  settingsError.hidden=true;
  edited=false;
  // Don't open a short loading dialog. On the first read the gear stays
  // responsive to cancellation. Later opens render the last confirmed form.
  if (cached) {
    populateSettings(cached);
    showDialog();
  } else gear.setAttribute('aria-busy','true');
  const current=()=>opening===ticket && !signal.aborted && (!cached || reviewDialog.open);
  try {
    const data=await settingsCall({});
    if (!current()) return;
    if (!data?.values || !data.schedules || typeof data.enabled!=='boolean')
      throw Error('请刷新时间线后再打开设置。');
    // Keep the original save baseline if the user started editing. The
    // server checks it for conflicts with changes made in another panel.
    cachedOptions=data;
    assistantView(data.assistant);
    if (!edited && (!cached || cached.enabled!==data.enabled || cached.titleAccess!==data.titleAccess ||
        Object.keys(data.values).some(k=>data.values[k]!==cached.values[k]))) populateSettings(data);
    if (!cached) showDialog();
  } catch(error) {
    if (!current()) return;
    settingsFailure(error);
    if (!cached) {
      resetSettings.disabled=saveSettings.disabled=true;
      showDialog();
    }
  } finally {
    if (ticket===opening) gear.removeAttribute('aria-busy');
  }
}
form.oninput=()=>{edited=true;};
resetSettings.onclick=()=>{edited=true;drawSettings(options.defaults);};
function dismissSettings() {
  if (reviewDialog.open && !dialogLocked()) reviewDialog.close();
}
closeSettings.onclick=cancelSettings.onclick=dismissSettings;
reviewDialog.oncancel=e=>{if (dialogLocked()) e.preventDefault();};
// A click on the border or a drag that began inside the form isn't a dismissal.
function outsideDialog(e) {
  if (e.target!==reviewDialog) return false;
  const r=reviewDialog.getBoundingClientRect();
  return e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom;
}
reviewDialog.onpointerdown=e=>{backdropPress=!dialogLocked() && outsideDialog(e);};
reviewDialog.onpointercancel=()=>{backdropPress=false;};
reviewDialog.onclick=e=>{
  if (backdropPress && outsideDialog(e)) dismissSettings();
  backdropPress=false;
};
form.onsubmit=async e=>{
  e.preventDefault();
  if (dialogLocked() || saveSettings.disabled) return;
  const values=Object.fromEntries(new FormData(form));
  ++opening;
  setDialogTask('save');
  settingsError.hidden=true;
  saveSettings.textContent='保存中';
  try {
    const switching=modelEnabled.checked!==options.enabled;
    const share=titleAccess.checked;
    const changedAccess=typeof options.titleAccess==='boolean' && (!share || modelEnabled.checked) && share!==options.titleAccess;
    const result=await settingsCall({values,previous:options.values,
      ...(changedAccess && {titleAccess:share,previousAccess:options.titleAccess}),
      ...(switching && {enabled:modelEnabled.checked,previousEnabled:options.enabled})});
    if (!result?.values || (changedAccess && result.titleAccess!==share) || (switching && result.enabled!==modelEnabled.checked) ||
        Object.keys(values).some(k=>result.values[k]!==values[k]))
      throw Error('未能确认设置，请重新打开查看。');
    cachedOptions=result;
    reviewActive=result.enabled;
    if (!result.enabled || changedAccess) tasks.clear();
    paintTasks();
    if (!result.enabled || changedAccess) reviewRunning(false);
    reviewDialog.close();
    announce.textContent='已保存后台摘要设置。';
    if (switching || changedAccess || values.grouping!==options.values.grouping) refresh(false,true);
  } catch(error) { settingsFailure(error); }
  finally {
    saveSettings.textContent='保存';
    setDialogTask('');
  }
};
