// Synthetic turns. Deliberately omit all model links and change titles at
// each stage so the example exercises the same recovery path as the plugin.
import { requestSignature } from '../plugins/thread-timeline/turn-data.mjs';

const steps=[
  ['解决导出报表重复提交','已为提交按钮增加防抖。','报表导出重复提交修复','为提交按钮增加防抖。','已处理'],
  ['换个方案优化一下','已改为按请求 ID 去重。','报表提交去重方案调整','按请求 ID 去重。','已处理'],
  ['帮我提个 PR','已提交 PR #42，等待评审。','代码提交与评审','','待跟进'],
  ['另外，给报表增加搜索功能','已增加全文搜索。搜索测试通过。','报表全文搜索','按标题和正文建立全文索引。','已验证'],
  ['PR #42 评审发现空请求也会被拦截，修复一下','已跳过空请求的去重检查。','空请求误拦截修复','跳过空请求的去重检查。','待跟进'],
  ['再测一次','首次回归测试通过。','报表导出回归验证','','已验证'],
  ['Review 发现 PR #42 空参数又报错了','评审发现空参数导致导出失败。','空参数评审意见处理','','已处理'],
  ['修复一下','已在读取参数前增加空值保护。','空值处理修正','在读取参数前增加空值保护。','已处理'],
  ['回归测试','重复提交、空请求和空参数三组回归测试通过。','边界条件回归测试','','已验证']
];
export const turns=steps.map(([question,answer],i)=>({
  question,answer,turnId:'pr-turn-'+i,time:'2026-12-26T06:'+String(10+i*4)+':00Z',pending:false,aborted:false
}));
export const notes=turns.map((t,i)=>({
  turnId:t.turnId,request:requestSignature(t),previous:null,kind:[2,3].includes(i)?'开发':'修复',
  question:steps[i][2],action:steps[i][3],outcome:t.answer,state:steps[i][4]
}));
