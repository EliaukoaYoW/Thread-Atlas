import assert from 'node:assert/strict';
import { createHash, createHmac, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { chooseAnchor, locateRound, references, rendered } from '../plugins/timeline/navigate.mjs';
import { remoteRoute } from '../plugins/timeline/navigator.mjs';

const source=await readFile(new URL('../plugins/timeline/reveal-mac.js',import.meta.url),'utf8');
const ax=runInNewContext(source+'\n({wholeQuestion,prefixId,userPrefix})');
const question='请在 \\\x60code\\\x60 检查转义符号\\\n1\\. \\*\\*bold\\*\\* 继续核对侧栏第一行标题与第二行之间的间距。';
const literal='请在 \x60code\x60 检查转义符号\n1. **bold** 继续核对侧栏第一行标题与第二行之间的间距。';
const plain=literal.replace(/[\x60*]/g,'');
const screens=[literal,plain,plain.replace('1. ','')];
const rows=[{question:'检查上一轮定位是否正确',answer:'完成'},{question,answer:'完成'}];
const link=(turns,n)=>references('chat',turns,n,n)[0];

test('escaped delimiters survive literal rendering, real inline code and hard breaks stay distinct',()=>{
  assert.equal(rendered(question),literal);
  assert.equal(rendered('**强调** \x60foo\x60 与 \\\x60foo\\\x60'),'强调 foo 与 \x60foo\x60');
  assert.equal(rendered('C:\\Users\\me\\docs\\\r\n\\# \\> \\[x\\] \\+ \\_ \\\\.'),'C:\\Users\\me\\docs\r\n# > [x] + _ \\.');
  assert.equal(rendered('\x60a\\*b\x60 和 \\*'),'a\\*b 和 *');
  assert.equal(rendered('[链接](https://example.org/a\\_b) \\!'),'链接 !');
});

test('raw and rendered prefixes agree across AX nodes, with no short or duplicate marker accepted',async()=>{
  const read=(node,key)=>node[key],children=node=>node.children||[];
  const node={children:['请在 \\\x60code\\\x60 检查转义','符号'].map(AXValue=>({AXRole:'AXStaticText',AXValue}))};
  const prefix=ax.prefixId(literal);
  assert.equal(ax.userPrefix(node,read,children),prefix);
  assert.equal(ax.prefixId(question),prefix);
  assert.equal(ax.prefixId('a\\b\\c\\d'),0);
  const numbered='1\\. \\*\\*bold\\*\\* 后面还有足够长的定位文字';
  const turns=[...rows,{question:numbered,answer:'完成'}];
  await locateRound('chat',turns,link(turns,1),(_,guide)=>{
    for (const screen of screens) assert.equal(guide.markers[ax.prefixId(screen)],2);
    for (const screen of ['1. **bold** 后面还有足够长的定位文字','bold 后面还有足够长的定位文字'])
      assert.equal(guide.markers[ax.prefixId(screen)],3);
    return 'revealed';
  });
  turns.push({question:plain,answer:'完成'});
  await locateRound('chat',turns,link(turns,1),(_,guide)=>{
    assert.equal(guide.markers[prefix],undefined);
    return 'revealed';
  });
  assert.ok(!chooseAnchor(turns,2)?.question);
});

test('the literal phrase and the exact whole bubble are both required after Markdown unescaping',()=>{
  const a=chooseAnchor(rows,2);
  assert.ok(a.question);
  for (const screen of [question,...screens]) {
    assert.ok(ax.wholeQuestion(screen,a.phrase,a.question));
    assert.ok(!ax.wholeQuestion(screen+'（另一条消息）',a.phrase,a.question));
    assert.ok(!ax.wholeQuestion(screen,'不存在的定位词',a.question));
  }
  assert.equal(chooseAnchor([{question:'核对敏感输入 password\\=example',answer:'完成'}],1),null);
  const punctuation=chooseAnchor([{question:'请复测 foo\\.bar',answer:'完成'}],1);
  assert.ok(ax.wholeQuestion('请复测 foo.bar',punctuation.phrase,punctuation.question));
});

test('remote signed routes match both rendered prefixes and exact targets, even with clipped previews',()=>{
  const pair={secret:randomBytes(32).toString('hex'),expires:Date.now()+60000};
  const reads=[];
  const turns=[rows[0],{...rows[1],question:question.slice(0,-4)+'…',
    index:{signature:'two',load(){reads.push(2);return rows[1];}}}];
  for (const n of [1,2]) {
    const packet=remoteRoute('chat',turns,link(turns,n),pair);
    assert.equal(packet.status,'route');
    const {wire,signature}=packet;
    const nonce=wire.split('-')[1];
    const digest=s=>createHash('sha256').update(nonce+'|'+s).digest('hex').slice(0,32);
    assert.equal(signature,createHmac('sha256',Buffer.from(pair.secret,'hex')).update(wire).digest('hex'));
    for (const screen of screens) {
      const text=screen.replace(/\s/g,'');
      assert.ok(wire.includes('atp-2-'+digest(Array.from(text).slice(0,28).join(''))));
      assert.equal(wire.includes('atq-2-'+digest(text)),n===2);
      assert.ok(!wire.includes('atq-2-'+digest(text+'额外文字')));
    }
    assert.ok(!wire.includes('检查转义符号'));
  }
  assert.deepEqual(reads,[2]);
  const duplicate=[...rows,{question:plain,answer:'完成'}];
  assert.equal(remoteRoute('chat',duplicate,link(duplicate,2),pair).status,'ambiguous');
});
