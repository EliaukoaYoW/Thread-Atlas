import { closeSync, constants, createReadStream, fstatSync, openSync, readSync } from 'node:fs';
import { attachment, fullTurn, requestSignature, turnSignature, prefixId, questionStamp } from './turn-data.mjs';
import { skipRecording, unsafe } from './semantics.mjs';
import { appendReport, indexSegments, traceStamp } from './intents.mjs';
import { lstat } from 'node:fs/promises';
import { history, isEdit, locate } from './rollout.mjs';
import { join, resolve } from 'node:path';
import { homedir } from 'node:os';

// Local stdio servers may receive PLUGIN_DATA but not the parent's CODEX_HOME.
const data = process.env.PLUGIN_DATA || '';
const installedHome = /[/\\]plugins[/\\]data[/\\]agent-plugins[/\\][^/\\]+$/.test(data)
  ? resolve(data, '../../../..') : null;
export const home = process.env.CODEX_HOME || installedHome || join(homedir(), '.codex');
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

// Only the host can select the thread. Never take a path or session from tool arguments.
export function threadId(meta = {}) {
  let turn = meta?.['x-codex-turn-metadata'];
  if (typeof turn === 'string') {
    try { turn = JSON.parse(turn); } catch { turn = null; }
  }
  const ids = [meta?.threadId, meta?.['openai/threadId'], turn?.thread_id].filter(Boolean);
  if (!ids.length || ids.some(id => typeof id !== 'string' || !uuid.test(id) || id !== ids[0])) {
    throw new Error('没有收到唯一的本地会话标识。请在目标 Codex 会话里打开时间线。');
  }
  return ids[0].toLowerCase();
}

function messageText(item) {
  return (item.content || []).filter(c => c.type?.toLowerCase() === 'text')
    .map(c => c.text).join('\n').trim();
}

function requestText(text) {
  // A response annotation quotes the assistant. The request starts after that
  // quote. A choice dialog similarly contains generated prompts and opaque IDs.
  const raw = text.trim();
  const choice = raw.match(/^<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>$/);
  if (choice) {
    try {
      const replies = JSON.parse(choice[1]);
      if (Array.isArray(replies)) {
        const answers = replies.map(r => r?.answer).filter(a => typeof a === 'string' && a.trim());
        if (answers.length) {
          // The AX bubble contains the dialog prompt as well. Never retain
          // those prompts or IDs in summaries, the index or worker inputs.
          const message={question:answers.join('\n'),choice:true};
          if (replies.every(r=>typeof r?.question==='string' && r.question.trim() &&
              typeof r.answer==='string' && r.answer.trim())) {
            const row=replies.map(r=>r.question+r.answer).join('');
            if (row.length<=8192 && !unsafe.test(row) && !skipRecording(row))
              message.row={prefix:prefixId(row),stamp:questionStamp(row)};
          }
          return message;
        }
      }
    } catch { /* Preserve ordinary text that only resembles an envelope. */ }
  }
  const question=raw.replace(/^# Files mentioned by the user:[\s\S]*?## My request:\s*/i, '')
    .replace(/^# Context from my IDE setup:[\s\S]*?## My request for Codex:\s*/i, '')
    .replace(/^# Response annotations:[\s\S]*?<\/response-annotations>\s*## My request:\s*/i,'').trim();
  return {question:question || attachment,choice:false};
}

// Materialise only the JSONL records contributing to this turn. A complete
// signature is checked before any text is used, including after file rotation.
function materialize(source,spans,turnId,signature,stamp) {
  const stale = '这轮问答已变化，请刷新时间线。';
  const fd = openSync(source.file,constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (fstatSync(fd).ino !== source.ino) throw new Error(stale);
    const log = new Transcript(source.id);
    log.verified = true;
    log.activeId = turnId;
    for (const [offset,length] of spans) {
      const buffer = Buffer.allocUnsafe(length);
      for (let pos=0;pos<length;) {
        const n = readSync(fd,buffer,pos,length-pos,offset+pos);
        if (!n) throw new Error(stale);
        pos += n;
      }
      log.ingest(JSON.parse(buffer.toString('utf8')));
    }
    // An indexed span is sealed even if the next task was its only boundary.
    if (log.current) log.compact();
    const item = log.turns[0];
    if (!item || turnSignature(item)!==signature || traceStamp(item)!==stamp) throw new Error(stale);
    return item;
  } finally { closeSync(fd); }
}

// V8 substring views can pin the whole input string. Detach the small
// extraction windows and never close over raw event objects.
function windowText(text,limit) {
  const head = Math.floor(limit*0.65);
  const value = text.length <= limit ? text :
    text.slice(0,head)+'\n…\n'+text.slice(head+3-limit);
  return Buffer.from(value).toString('utf8');
}
function makeLoader(source,spans,turnId,signature,stamp) {
  return ()=>materialize(source,spans,turnId,signature,stamp);
}

const questionLimit = 240;
function pendingTurn(time,question,turnId,choice=false) {
  const turn = {time,question,answer:'',pending:true};
  // Host IDs are internal and must not change the shape of manual notes.
  Object.defineProperty(turn,'trace',{value:[{offset:0,length:question.length,choice}]});
  Object.defineProperty(turn,'promptCount',{value:1,writable:true});
  Object.defineProperty(turn,'turnId',{value:turnId});
  return turn;
}

// Accept user-visible events only. Deliberately ignore response_item (including
// environment instructions), private reasoning and command output. A visible
// completion report is kept separately from the final answer, never as a draft.
export class Transcript {
  turns = [];
  current = null;
  activeId = null;
  interrupted = null;
  verified = false;
  constructor(id,source=null) {
    this.id = id;
    this.source = source;
    // A turn can be active before its first visible message and after its
    // final answer, until the host commits task_complete.
    Object.defineProperty(this.turns,'busy',{get:()=>!!(this.activeId || this.current)});
  }

  compact(end) {
    const t = this.current;
    // A new execution can be the only end marker in an incomplete log.
    if (t?.answer) t.pending=false;
    if (!this.source || !t) return;
    const signature = turnSignature(t);
    const request = requestSignature(t);
    const sensitive = skipRecording(t.question) || unsafe.test(t.question) || unsafe.test(t.answer);
    const spans = [...this.prompts,this.reply,end].filter(Boolean);
    // Replay starts at the original prompt, even if later attempts have new IDs.
    const stamp=traceStamp(t);
    const load = makeLoader(this.source,spans,this.initialTurnId,signature,stamp);
    const bytes = spans.reduce((sum,span)=>sum+span[1],0);
    Object.defineProperty(t,'index',{value:{signature,request,sensitive,load,bytes,stamp}});
    if (!sensitive) {
      indexSegments(t,windowText,questionLimit);
      if (t.trace.length>1) for (const p of t.trace)
        p.preview=windowText(t.question.slice(p.offset,p.offset+p.length),questionLimit);
    }
    t.question = windowText(t.question,questionLimit);
    t.answer = windowText(t.answer,960);
    this.prompts = this.reply = null;
  }

  preserveReply(next) {
    const {answer}=this.current;
    if (answer && answer!==next && appendReport(this.current,answer) && this.reply)
      this.prompts.push(this.reply);
  }

  ingest({ type, timestamp, payload: p },span) {
    if (type === 'session_meta') {
      if ((p.id || p.session_id) !== this.id) throw new Error('记录与会话标识不匹配。');
      if (this.source) {
        for (const key of ['creator_user_id','creator_account_id']) {
          if (p[key] && this[key] && p[key]!==this[key]) throw new Error('编辑记录与会话归属不匹配。');
          if (p[key]) this[key]=p[key];
        }
      }
      this.verified = true;
      return;
    }
    if (type !== 'event_msg' || !this.verified) return;
    if (p.type === 'thread_rolled_back') {
      if (Number.isSafeInteger(p.num_turns) && p.num_turns > 0) this.turns.splice(-p.num_turns);
      this.current = null;
      this.activeId = null;
      this.interrupted = null;
      return;
    }
    if (p.type === 'task_started') {
      this.compact();
      this.current = null;
      this.activeId = p.turn_id;
      // A client restart can resume a task without another UserMessage. Only
      // the next task may claim the interrupted turn, and only by host signal.
      const saved = this.interrupted;
      this.interrupted = null;
      const last = this.turns.at(-1);
      const attr = p.turn_attribution;
      if (saved && last?.aborted && p.turn_id && attr?.turn_trigger==='resume_interrupted_task' &&
          (!attr.turn_id || attr.turn_id===p.turn_id) &&
          (!attr.parent_turn_id || attr.parent_turn_id===last.turnId)) {
        const question = saved.clipped ? fullTurn(last).question : last.question;
        this.current = pendingTurn(last.time,question,p.turn_id);
        this.current.promptCount=last.promptCount;
        this.current.trace.length=0;
        for (const {offset,length,choice,row} of last.trace) this.current.trace.push({offset,length,choice,...(row && {row})});
        if (last.firstPromptLength) Object.defineProperty(this.current,'firstPromptLength',{value:last.firstPromptLength});
        if (last.hasImage) Object.defineProperty(this.current,'hasImage',{value:true});
        this.turns[this.turns.length-1] = this.current;
        // Keep only prompt and transition offsets. Never promote a draft or
        // final message from an abandoned attempt into the resumed answer.
        this.prompts = saved.prompts;
        this.prompts.push(saved.end,span);
        this.reply = null;
      }
      return;
    }
    const item = p.type === 'item_completed' ? p.item : null;
    if (item?.type === 'UserMessage' || p.type === 'user_message') {
      if (p.turn_id && this.activeId && p.turn_id!==this.activeId) return;
      const raw=item ? messageText(item) : p.message || '';
      const {question,choice,row}=requestText(raw);
      const hasImage = item ? item.content?.some(c=>/^(?:local_?|input_?)?image$/i.test(c.type)) :
        [p.images,p.local_images,p.localImages].some(list=>Array.isArray(list) && list.length>0);
      if (!this.current) {
        this.interrupted = null;
        this.prompts = [span];
        this.reply = null;
        this.initialTurnId = p.turn_id || this.activeId;
        this.current = pendingTurn(timestamp,question,this.initialTurnId,choice);
        if (row) this.current.trace[0].row=row;
        this.turns.push(this.current);
      } else if (this.current.question.slice(this.current.trace.at(-1).offset)!==question) {
        // Only collapse duplicate host events, not a shorter follow-up which
        // happens to be a suffix of the previous user message.
        this.preserveReply();
        this.prompts.push(span);
        this.reply = null;
        this.current.trace.push({offset:this.current.question.length+1,length:question.length,choice,...(row && {row})});
        // The host renders steering separately. Keep the original bubble length
        // for old links, even when a later prompt opens a different issue.
        if (!this.current.firstPromptLength)
          Object.defineProperty(this.current,'firstPromptLength',{value:this.current.question.length});
        this.current.promptCount++;
        this.current.question += '\n' + question;
        // A choice or correction can arrive after an intermediate answer.
        // Wait for the updated answer before treating this as a finished turn.
        this.current.answer = '';
        this.current.pending = true;
      }
      // A legacy user_message may duplicate the text but be the only event
      // carrying image metadata. Keep its offset for on-demand replays.
      if (hasImage && !this.current.hasImage && (!p.turn_id || p.turn_id===this.current.turnId)) {
        Object.defineProperty(this.current,'hasImage',{value:true});
        if (this.prompts.at(-1)!==span) this.prompts.push(span);
      }
      return;
    }
    if (!this.current) {
      if (['task_complete','turn_aborted'].includes(p.type) && (!p.turn_id || p.turn_id===this.activeId))
        this.activeId=null;
      return;
    }
    if (p.turn_id && this.current.turnId && p.turn_id !== this.current.turnId) return;
    if ((item?.type==='AgentMessage' && item.phase==='commentary') ||
        (p.type==='agent_message' && p.phase==='commentary')) {
      if (appendReport(this.current,item ? messageText(item) : p.message) && span) this.prompts.push(span);
    } else if ((item?.type==='AgentMessage' && item.phase==='final_answer') ||
        (p.type==='agent_message' && (!p.phase || p.phase==='final_answer'))) {
      const answer=item ? messageText(item) : p.message || '';
      this.preserveReply(answer);
      this.reply = span;
      this.current.answer = answer;
      // A clarification dialog can emit final_answer mid-execution.
      // Legacy transcripts without task_started still settle on the reply.
      this.current.pending = !!this.activeId;
    } else if (p.type === 'task_complete' || p.type === 'turn_aborted') {
      if (p.type === 'task_complete' && p.last_agent_message) {
        this.preserveReply(p.last_agent_message);
        this.current.answer = p.last_agent_message;
        this.reply = null;
      }
      this.current.aborted = p.type === 'turn_aborted';
      if (this.current.aborted) {
        this.interrupted = {prompts:this.prompts,end:span,clipped:this.current.question.length>questionLimit};
      }
      Object.defineProperty(this.current,'completedAt',{value:Date.parse(timestamp)});
      this.current.pending = false;
      this.compact(span);
      this.current = null;
      this.activeId = null;
    }
  }
}

// Read only the inherited prefix. Each compact turn keeps the offsets and
// inode of its own segment, including when a later edit replaces the tail.
async function inherit(previous,cache,base,depth) {
  const {log}=cache;
  const {thread_id,end_byte_offset:end,end_ordinal_exclusive:count}=base ?? {};
  const invalid='编辑记录尚不完整，请稍后刷新时间线。';
  if (typeof thread_id!=='string' || !uuid.test(thread_id) || !Number.isSafeInteger(end) || !Number.isSafeInteger(count) ||
      end<0 || count<0 || (!end)!==(!count) || depth>=64) throw new Error(invalid);
  if (!end) {
    if (thread_id!==log.id) throw new Error(invalid);
    return 0;
  }
  const parent=await previous(thread_id,end);
  const source=log.source;
  log.source={file:parent.file,ino:parent.ino,id:log.id};
  const rows=await append(previous,Object.assign(parent,{log}),end,depth+1);
  if (rows!==count || parent.offset!==end || !log.verified || log.turns.busy) throw new Error(invalid);
  log.interrupted=null;
  log.source=source;
  log.verified=false;
  return rows;
}

async function append(previous,cache,size,depth=0) {
  const {file,log}=cache;
  const {id}=log;
  let rows=0,inherited=0;
  let tail = [];
  let skipped = 0;
  // Large attachments and internal responses frequently occupy a single
  // line. Discard their chunks before constructing a complete JSON string.
  const ignore = bytes => /^\s*\{\s*(?:"timestamp"\s*:\s*"[^"]+"\s*,\s*)?"type"\s*:\s*"(?:response_item|turn_context|compacted)"/.test(bytes.toString('utf8',0,144));
  for await (const chunk of createReadStream(file, { flags:constants.O_RDONLY | constants.O_NOFOLLOW, start: cache.offset, end: size - 1 })) {
    let start = 0;
    for (let end; (end = chunk.indexOf(10, start)) !== -1; start = end + 1) {
      rows++;
      if (skipped) {
        cache.offset += skipped+end-start+1;
        skipped = 0;
        continue;
      }
      const line = tail.length ? Buffer.concat([...tail, chunk.subarray(start, end)]) : chunk.subarray(start, end);
      tail = [];
      const offset = cache.offset;
      cache.offset += line.length + 1;
      const branch=rows===1 && offset===0 && isEdit(file);
      if (ignore(line) && !branch) continue;
      let event;
      try { event = JSON.parse(line.toString()); }
      catch { if (branch) throw new Error('无法读取编辑记录。'); continue; }
      if (branch) {
        if (event.type!=='session_meta' || (event.payload.id || event.payload.session_id)!==id)
          throw new Error('编辑记录与会话标识不匹配。');
        inherited=await inherit(previous,cache,event.payload.history_base,depth);
      }
      log.ingest(event,[offset,line.length]);
    }
    if (start < chunk.length) {
      const rest = chunk.subarray(start);
      if (skipped) skipped += rest.length;
      else if (!tail.length && ignore(rest)) skipped = rest.length;
      else if (tail.length===1 && tail[0].length<144 && ignore(Buffer.concat([tail[0],rest.subarray(0,144)]))) {
        skipped = tail[0].length+rest.length;
        tail = [];
      } else tail.push(rest);
    }
  }
  // Bytes are local to this segment, but the exclusive ordinal counts
  // every record retained from its ancestors, including their headers.
  return inherited+rows;
}

function currentFile(root,id,file) {
  return async()=>await locate(id,root)===file;
}

// The session can be very large. Only parse complete appended lines, retaining
// the byte offset of the last newline so a partial UTF-8 write can be retried.
export function createReader(root = home) {
  const recent = new Map();
  async function read(id,{force=false}={}) {
    if (!uuid.test(id)) throw new Error('会话标识无效。');
    const previous = recent.get(id);
    const file = await locate(id, root);
    let info;
    try { info=await lstat(file); }
    catch (error) {
      // Re-resolve the thread after the watched file has moved.
      if (!force && previous && error.code==='ENOENT') return read(id,{force:true});
      throw error;
    }
    if (!info.isFile()) throw new Error('会话文件无效。');
    const {ino,size,mtimeMs}=info;
    const cache = !force && previous?.file===file && previous.ino === ino && (previous.size < size || (previous.size === size && previous.mtimeMs === mtimeMs))
      ? previous : { file, ino, offset: 0, log: new Transcript(id,{file,ino,id}) };
    if (cache.offset < size) await append(history(root,id,file),cache,size);
    if (!cache.log.verified) throw new Error('尚未读到当前会话的有效记录。');
    if (previous && cache!==previous) clearTimeout(previous.timer);
    recent.delete(id);
    recent.set(id, Object.assign(cache, { size, mtimeMs }));
    clearTimeout(cache.timer);
    cache.timer = setTimeout(()=>{ if (recent.get(id)===cache) recent.delete(id); },5*60*1000);
    cache.timer.unref();
    // Bound idle memory even when a single server handles multiple chats.
    if (recent.size > 2) {
      const oldest = recent.keys().next().value;
      clearTimeout(recent.get(oldest).timer);
      recent.delete(oldest);
    }
    return cache.log.turns;
  }
  // A sleeping panel may outlive the five-minute reader cache. Give it
  // only a file identity, never a reference to the transcript or its turns.
  read.stamp=id=>{
    const cached=recent.get(id);
    if (!cached) return;
    // Edits usually follow an interruption immediately. Keep normal refresh
    // timing briefly instead of putting the abandoned file to sleep.
    const last=cached.log.turns.at(-1);
    if (last?.aborted && Date.now()-last.completedAt<60_000) return;
    const {file,ino,size,mtimeMs}=cached;
    return {file,ino,size,mtimeMs,isCurrent:currentFile(root,id,file)};
  };
  read.clear=()=>{
    for (const cached of recent.values()) clearTimeout(cached.timer);
    recent.clear();
  };
  return read;
}
