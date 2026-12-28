import { join } from 'node:path';
import { data, loadData, writeData } from './automatic.mjs';

// Restoring preferences must never change the background-model switch.
export const defaults=Object.freeze({quality:'balanced',grouping:'standard',frequency:'normal'});
export const qualityLevels={
  light:{question:320,answer:960,effort:'low',guide:'优先保留决定、实际采用的办法和最后结果，精简次要细节。'},
  balanced:{question:480,answer:1600,effort:'low',guide:'结合原因、有效方案和验证范围，概括关键取舍。'},
  deep:{question:800,answer:2600,effort:'medium',guide:'先核对讨论中先后修订的做法，区分被替换的尝试与最终选择。保留有依据的取舍、适用边界与未解决的风险，仍用短句表达。'}
};
// Durations in seconds. The two thresholds slow starts across all panels.
export const schedules={
  relaxed:{idle:60,spacing:300,hour:4,day:12,hourSpacing:900,daySpacing:1800},
  normal:{idle:15,spacing:90,hour:8,day:36,hourSpacing:480,daySpacing:900},
  frequent:{idle:8,spacing:75,hour:16,day:72,hourSpacing:300,daySpacing:600}
};
const options={quality:Object.keys(qualityLevels),grouping:['strict','standard','broad'],frequency:Object.keys(schedules)};
export const preferenceSchema={type:'object',required:Object.keys(options),additionalProperties:false,
  properties:Object.fromEntries(Object.entries(options).map(([key,values])=>[key,{type:'string',enum:values}]))};
const file=join(data,'preferences.json');
const valid=value=>value && typeof value==='object' && !Array.isArray(value) &&
  Object.keys(value).length===3 && Object.entries(options).every(([k,choices])=>choices.includes(value[k]));
export async function preferences() {
  const value=await loadData(file,null).catch(()=>null);
  return valid(value) ? value : defaults;
}
export async function updatePreferences(change) {
  if (!change || typeof change!=='object' || Array.isArray(change)) throw Error('设置格式无效。');
  const current=await preferences();
  if (Object.keys(change).length===0) return current;
  const {values,previous}=change;
  if (Object.keys(change).length!==2 || !valid(values) || !valid(previous)) throw Error('请为三项设置各选择一个有效选项。');
  if (Object.keys(defaults).some(k=>current[k]!==previous[k])) throw Error('设置已在其他面板更新，请关闭后重新打开。');
  const next={quality:values.quality,grouping:values.grouping,frequency:values.frequency};
  await writeData(file,next);
  return next;
}
