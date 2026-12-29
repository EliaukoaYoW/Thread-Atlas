import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';

const html=await readFile(new URL('../plugins/timeline/panel.html',import.meta.url),'utf8');
const settings=new Script(html.slice(html.indexOf('const reviewDialog='),html.indexOf('function updateHint('))+
  '\noptions={enabled:false,values:{}};setDialogTask("");\n'+
  '({changeAssistant,dialogLocked})');

function fixture() {
  const controls=new Map();
  const $=id=>{
    if (!controls.has(id)) controls.set(id,{classList:{toggle(){}},addEventListener(){},setAttribute(){},removeAttribute(){}});
    return controls.get(id);
  };
  const form=$('#reviewForm'),dialog=$('#reviewDialog'),version=$('#versionAction');
  const buttons=['#closeSettings','#cancelSettings','#saveSettings','#versionAction'].map($);
  form.elements=buttons;
  dialog.open=true;
  dialog.close=()=>{dialog.open=false;};
  dialog.getBoundingClientRect=()=>({left:10,right:300,top:10,bottom:400});
  const backdrop={target:dialog,clientX:1,clientY:20};
  const calls=[];
  const tool=(_,args)=>new Promise((resolve,reject)=>calls.push({args,resolve,reject}));
  const api=settings.runInNewContext({$,tool,clearTimeout,preview:false,signal:{},document:{addEventListener(){}},
    currentBuild:()=>'test',FormData:class extends Map{constructor(){super();}}});
  const submit=()=>form.onsubmit({preventDefault(){}});
  return {...api,buttons,dialog,version,backdrop,calls,submit};
}

for (const task of ['check','install','save','connect']) {
  test('settings guard every exit and reject overlapping actions during '+task,async()=>{
    const {dialog,buttons,version,backdrop,calls,changeAssistant,dialogLocked,submit}=fixture();
    if (task==='install') {
      const check=version.onclick({detail:1});
      calls.shift().resolve({status:'available',current:'0.31.4',latest:'0.32.0',ticket:'test'});
      await check;
    }
    const pending=task==='save'?submit():task==='connect'?changeAssistant('connect'):version.onclick({detail:1});
    assert.equal(calls.length,1);
    const {args}=calls[0];
    assert.equal(args.settings?'save':args.assistant?.action || args.update.action,task);
    assert.ok(dialogLocked());
    assert.ok(buttons.every(b=>b.disabled));
    let prevented=false;
    dialog.oncancel({preventDefault(){prevented=true;}});
    assert.ok(prevented);
    buttons[0].onclick();
    buttons[1].onclick();
    dialog.onpointerdown(backdrop);
    dialog.onclick(backdrop);
    assert.ok(dialog.open);
    submit();
    version.onclick({detail:1});
    changeAssistant('connect');
    assert.equal(calls.length,1);
    // A press begun while locked must not dismiss on release after a failure.
    dialog.onpointerdown(backdrop);
    calls[0].reject(Error('offline'));
    await pending;
    assert.ok(!dialogLocked());
    assert.ok(buttons.every(b=>!b.disabled));
    dialog.onclick(backdrop);
    assert.ok(dialog.open);
    dialog.oncancel({preventDefault(){assert.fail('Esc still blocked');}});
    dialog.onpointerdown(backdrop);
    dialog.onclick(backdrop);
    assert.ok(!dialog.open);
  });
}
