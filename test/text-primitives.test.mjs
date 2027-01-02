import test from 'node:test';
import assert from 'node:assert/strict';
import * as text from '../plugins/timeline/text-primitives.mjs';
import * as semantics from '../plugins/timeline/semantics.mjs';

test('shared privacy checks keep the distinct turn, caption and code rules', () => {
  for (const name of ['unsafe','skipRecording','optedOut','isBatchRequest','management',
                       'tableRow','prose','conjecture','suggestion'])
    assert.equal(semantics[name], text[name]);
  assert.ok(text.unsafeTurn({question:'普通提问', answer:'token: sample'}));
  assert.ok(text.unsafeTurn({index:{sensitive:true}, question:'', answer:''}));
  for (const value of ['cookie=sample','密钥: sample','Bearer abcdefgh']) {
    assert.ok(text.protectedCode(value));
    assert.ok(text.protectedText(value));
  }
  assert.ok(text.protectedText('不要记录这一轮'));
  assert.ok(text.protectedText('请打开当前会话时间线'));
  assert.ok(!text.protectedCode('请打开当前会话时间线'));
  const data='https://example.org/post A@example.org C:\\sample.txt';
  assert.equal(text.redactCaption(data),'[路径] [邮箱] [路径]');
  assert.equal(text.redactExcerpt('![图](photo.png) '+data),'[图片] [链接或路径] [邮箱] [链接或路径]');
});

test('fence handling preserves clipped history and the boundaries of decision evidence', () => {
  assert.equal(text.withoutHistoryCode('开始~~~~隐藏~~~仍隐藏'), '开始\n');
  assert.equal(text.replaceFences('开始~~~隐藏',' '),'开始 ');
  assert.equal(text.replaceClosedCode('开始~~~隐藏',' '),'开始~~~隐藏');
  assert.equal(text.replaceClosedCode('开始\x60\x60\x60隐藏\x60\x60\x60结束',' '),'开始 结束');
  const sample='**已采用**\n| 测试 | 3/3 |\n> 引用\n[代码或日志]日志[/代码或日志]\n结论';
  assert.equal(text.verificationProse(sample),'**已采用**\n| 测试 | 3/3 |\n\n\n结论');
  const decision=text.decisionProse(sample);
  assert.doesNotMatch(decision,/测试|引用|日志|\*/);
  assert.match(decision,/已采用\n+…\n/);
  assert.ok(decision.endsWith('结论'));
});

test('table cleanup preserves prose, inline pipelines, escaped pipes and logical OR', () => {
  const inline='运行 \x60a | b\x60 或 a || b 以及 a \\| b';
  assert.equal(text.tableRow(inline),false);
  assert.equal(text.prose(inline+'\n结论。半截 | 任意内容 |\n| 表格 |'),inline+'\n结论。');
  assert.deepEqual(text.tableCells('| **项目** | \x60值\x60 |').map(text.cellText),['项目','值']);
  assert.deepEqual(text.tableCells('| 名称 | | 数量 |'),['名称','','数量']);
});

test('hypotheses, negation and completed withdrawals remain distinct', () => {
  for (const s of ['假如更换方案','比如采用缓存','建议继续验证','would this work?']) {
    assert.ok(text.uncertainClaim(s));
    assert.ok(text.uncertainDecision(s));
  }
  assert.ok(text.uncertainDecision('准备撤回旧版'));
  assert.ok(!text.uncertainDecision('已撤回旧版'));
  assert.ok(text.conjecture('已撤回旧版'));
  assert.ok(!text.negatedDecision('已撤回旧版'));
  assert.ok(text.negatedDecision('并未回滚'));
  assert.ok(!text.negatedDecision('已回滚'));
  assert.ok(text.conjecture('未部署'));
  assert.ok(!text.negatedDecision('未部署'));
  assert.ok(text.speculativeRequest('目标\n  > 样例'));
  const input='改动（保留已有配置）和功能（避免重复请求）';
  assert.deepEqual([...text.constraints(input)].map(m=>m[1]),['保留已有配置','避免重复请求']);
});
