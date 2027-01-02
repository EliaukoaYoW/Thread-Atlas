import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the DOM ordering algorithm without a browser dependency. The
// browser suite also measures Selection, actual layout and event handlers.
const source=readFileSync(new URL('../src/panel/render.js',import.meta.url),'utf8');
const patch=source.slice(source.indexOf('function patchList('),source.indexOf('function render('));

function fixture() {
  const children=[],writes=[];
  const list={
    children,
    get firstElementChild(){return children[0] || null;},
    insertBefore(row,before) {
      assert.ok(!before || children.includes(before));
      if (row.parentNode) children.splice(children.indexOf(row),1);
      children.splice(before ? children.indexOf(before) : children.length,0,row);
      row.parentNode=this;
      writes.push(row);
    }
  };
  function node(key) {
    return {
      dataset:{start:String(key)},parentNode:null,
      get nextElementSibling(){return children[children.indexOf(this)+1] || null;},
      remove(){
        children.splice(children.indexOf(this),1);
        this.parentNode=null;
        writes.push(this);
      }
    };
  }
  const apply=runInNewContext(patch+'\npatchList',{list});
  const initial=Array.from({length:240},(_,i)=>node(i+1));
  apply(initial,false);
  writes.length=0;
  return {apply,children,initial,node,writes};
}

test('refresh changes only the five replaced rows and a no-op does not touch the list',()=>{
  const {apply,children,initial,node,writes}=fixture();
  const next=initial.map((row,i)=>[0,11,112,184,239].includes(i) ? node(row.dataset.start) : row);
  apply(next,false);
  assert.equal(writes.length,10);
  assert.equal(children.length,next.length);
  children.forEach((row,i)=>assert.equal(row,next[i]));
  writes.length=0;
  apply(next,false);
  assert.equal(writes.length,0);
});

test('reordering around a selected row never detaches it without moveBefore support',()=>{
  const {apply,children,initial,node,writes}=fixture();
  const pinned=initial[119], sibling=node(2**32+120);
  for (const index of [0,239,51,88]) {
    const next=initial.filter(row=>row!==pinned);
    next.splice(index,0,pinned,sibling);
    apply(next,true,pinned);
    assert.ok(!writes.includes(pinned));
    children.forEach((row,i)=>assert.equal(row,next[i]));
    assert.equal(children.length,next.length);
    assert.equal(+pinned.dataset.position,index+1);
  }
});
