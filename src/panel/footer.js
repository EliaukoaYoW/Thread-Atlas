function updateHint() {
  const job=tasks.get('fill'),active=pendingTask(job);
  const disabled=reviewActive===false || reviewPaused;
  hint.hidden=!!preview || (!job && (hintDismissed || !snapshot.missing));
  if (hint.hidden) return;
  hint.dataset.state=job?.state || 'idle';
  hint.toggleAttribute('data-active',!!active);
  $('#missingCount').textContent=job?.total ? '已补齐 '+job.count+' / '+job.total+' 轮' : snapshot.missing+' 轮为本地归纳';
  $('#dismissHint').hidden=!!active;
  fillToggle.hidden=job?.state==='saved';
  fillToggle.disabled=!!job?.sending || fillToggle.hidden;
  fillToggle.textContent=active?'取消':disabled?'开启后台模型':job?.state==='failed'?'重试补齐':'补齐摘要';
  fillToggle.title=active?'取消后续批次，保留已补齐的摘要':disabled?'在时间线设置中开启后台模型':
    '使用当前账号额度分批补齐历史摘要，保留已有摘要';
  fillStatus.textContent=active?taskLabel(job):job?.state==='failed'?job.message || '部分问答未能提炼，已有摘要已保留。':'';
}
fillToggle.onclick=()=>requestTask('fill');
$('#dismissHint').onclick=e=>{
  tasks.delete('fill');
  hintDismissed=hint.hidden=true;
  if (e.detail===0) $('footer summary').focus({preventScroll:true});
};
$('footer details').ontoggle=e=>{
  if (e.target.open && document.activeElement===$('footer summary')) $('#guide').scrollIntoView({block:'nearest'});
};
