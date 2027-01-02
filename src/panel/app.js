// Keep the host's iframe, theme, RPC sequence and resource URI stable.
// Only this shell is tied to the first install. New views reuse its bridge.
(()=>{
  const root=document.documentElement, shell=document.currentScript;
  const style=document.getElementById('timeline-style');
  let view=document.getElementById('timeline-view');
  let icons=document.getElementById('timeline-icons'),main=document.querySelector('main');
  let markup=icons.outerHTML+main.outerHTML;
  function start(script,resume) {
    const life=new AbortController();
    const stop=()=>life.abort();
    try {
      script.mount({resume,signal:life.signal,stop,upgrade});
      return stop;
    } catch (e) {
      stop();
      throw e;
    }
  }
  function upgrade({build,html},resume) {
    if (!/^\d+\.\d+\.\d+-[a-f0-9]{20}$/.test(build) || typeof html!=='string' || html.length>1024*1024)
      throw Error('invalid release');
    const doc=new DOMParser().parseFromString(html,'text/html');
    const css=doc.getElementById('timeline-style'),code=doc.getElementById('timeline-view');
    const nextIcons=doc.getElementById('timeline-icons'),nextMain=doc.querySelector('main');
    if (doc.documentElement.dataset.build!==build || !css?.textContent || !code?.textContent ||
        doc.getElementById('timeline-shell')?.textContent!==shell.textContent ||
        !nextIcons || !nextMain?.querySelector('#entries')) throw Error('incompatible release');
    const nextMarkup=nextIcons.outerHTML+nextMain.outerHTML;
    const changed=code.textContent!==view.textContent;
    if (!changed && nextMarkup===markup) {
      style.textContent=css.textContent;
      root.dataset.build=build;
      return false;
    }
    // Stage the new factory before detaching anything. A host blocking
    // dynamic scripts retains the working view. No eval or page navigation.
    let script=view;
    if (changed) {
      script=document.createElement('script');
      script.textContent=code.textContent;
      view.after(script);
      if (typeof script.mount!=='function') {
        script.remove();
        throw Error('view unavailable');
      }
    }
    const prior={style:style.textContent,build:root.dataset.build,scroll:scrollY,focus:document.activeElement};
    icons.replaceWith(nextIcons);
    main.replaceWith(nextMain);
    style.textContent=css.textContent;
    root.dataset.build=build;
    let stopNext;
    try {
      stopNext=start(script,resume);
    } catch (e) {
      nextMain.replaceWith(main);
      nextIcons.replaceWith(icons);
      style.textContent=prior.style;
      root.dataset.build=prior.build;
      if (changed) script.remove();
      scrollTo(0,prior.scroll);
      prior.focus?.focus({preventScroll:true});
      throw e;
    }
    stopCurrent();
    stopCurrent=stopNext;
    if (changed) {
      view.remove();
      view=script;
      view.id='timeline-view';
    }
    main=nextMain;
    icons=nextIcons;
    markup=nextMarkup;
    return true;
  }
  let stopCurrent=start(view);
})();
