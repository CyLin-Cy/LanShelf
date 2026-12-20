'use strict';

/* Q-10 E1 (T-20261218-13): bounded asynchronous log queue and file sinks.

   Problem: log()/diag() used to call fs.writeSync on the calling stack. Every
   request line paid a synchronous disk write, and an unbounded burst could
   block the event loop (or grow memory without limit if a queue was added
   naively).

   Design:
     - createLogQueue({ sink, maxLines, maxBytes, maxBatchLines }):
       push(line) only appends to an in-memory ring (O(1), never blocks, never
       throws). A flush is scheduled with setImmediate; one sink write is in
       flight at a time. Lines produced while a write is in flight accumulate
       and are written as the next batch (up to maxBatchLines), which gives
       natural batching under load without adding latency to an idle server.
       When the queue is full (maxLines or maxBytes) the incoming line is
       dropped and counted (dropped / droppedBytes); already queued lines are
       kept. writeErrors / writeFailedLines count failed sink writes; a failed
       batch is not requeued (it would loop forever on a broken disk).
       flushSync() drains synchronously (process exit path). drainThen(cb, ms)
       waits for an in-flight write to finish (bounded by ms), then flushes
       what is left synchronously and calls cb.
       syncMode: true makes push drain immediately through sink.writeSync on
       the caller stack. Used only when stdout/stderr is a pipe or a character
       device (tests capturing stdout, `node server.js | ...`), where callers
       read the captured text right after an HTTP response and expect it to
       already be there; file/console channels stay asynchronous.

     - createOutSink({ fd: 1, logFile, rotatedFile, maxBytes, eol }):
       writes to the already-open fd 1 (tray Start-Process redirect, test
       stdio file, or a pipe when stdout is captured). File rotation copies
       the current file to server.out.1.log and truncates fd 1 in place
       (rename fails with EBUSY while the inherited handle is open). After a
       rotation writes use explicit positions, because ftruncate does not
       reset the inherited handle's file pointer.
       Rotation only happens when the file behind logFile is provably the one
       behind fd 1 (sizes equal); otherwise the sink keeps appending and
       counts rotateErrors. That keeps external appenders (tests that craft
       server.out.log by hand) from being clobbered or rotated away.

     - createDiagSink({ file, rotatedFile, maxBytes, eol }):
       node owns the descriptor (opened with 'a'). When the next batch would
       exceed maxBytes, the fd is closed, the file is renamed to .1 (over the
       previous one) and reopened lazily by the next write.

   admin-audit.log is NOT queued here: its strict append/ordering semantics
   (Q-08) stay synchronous in src/admin-audit.js. */

const fs = require('fs');
const path = require('path');

function toPositiveInt(v, def) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.floor(n);
}

/* 统计里的错误文本不能带服务器路径 (statscheck 断言 /api/stats 不含盘符或反斜杠). */
function safeErrText(e) {
  let s = String((e && e.message) || e || '');
  s = s.replace(/[A-Za-z]:[\\/][^\s,']*/g, '<path>');
  s = s.replace(/\\/g, '/');
  return s.slice(0, 200);
}

function encodeLines(lines, eol) {
  return Buffer.from(lines.join(eol) + eol, 'utf8');
}

/* 把整个 buf 写完: 允许部分写, 逐次推进 offset. cb(err, writtenBytes). */
function writeAllAsync(fd, buf, position, cb) {
  let off = 0;
  const next = () => {
    const p = position === null ? null : position + off;
    fs.write(fd, buf, off, buf.length - off, p, (err, n) => {
      if (err) return cb(err, off);
      if (!(n > 0)) return cb(new Error('short write'), off);
      off += n;
      if (off < buf.length) return next();
      return cb(null, off);
    });
  };
  next();
}

function writeAllSync(fd, buf, position) {
  let off = 0;
  while (off < buf.length) {
    const p = position === null ? null : position + off;
    const n = fs.writeSync(fd, buf, off, buf.length - off, p);
    if (!(n > 0)) throw new Error('short write');
    off += n;
  }
  return off;
}

/* ---------------------------------------------------------------- queue */

function createLogQueue(opts) {
  const o = opts || {};
  const sink = o.sink;
  if (!sink || typeof sink.write !== 'function' || typeof sink.writeSync !== 'function') {
    throw new TypeError('createLogQueue: sink must provide write(lines, cb) and writeSync(lines)');
  }
  const maxLines = toPositiveInt(o.maxLines, 4000);
  const maxBytes = toPositiveInt(o.maxBytes, 4 * 1024 * 1024);
  const maxBatchLines = Math.min(maxLines, toPositiveInt(o.maxBatchLines, 200));
  const onWriteError = typeof o.onWriteError === 'function' ? o.onWriteError : null;
  const onFlush = typeof o.onFlush === 'function' ? o.onFlush : null;
  const syncMode = o.syncMode === true;
  const eolBytes = Math.max(1, toPositiveInt(o.eolBytes, 1));
  const scheduleFlush = typeof o.setImmediate === 'function' ? o.setImmediate : setImmediate;
  const cancelFlush = typeof o.clearImmediate === 'function' ? o.clearImmediate
    : (scheduleFlush === setImmediate ? clearImmediate : null);

  let lines = [];
  let bytes = 0;
  let imm = null;
  let writing = false;
  let closing = false;
  const waiters = [];
  const st = {
    enqueued: 0, flushed: 0, dropped: 0, droppedBytes: 0,
    writeErrors: 0, writeFailedLines: 0, batches: 0,
    peakLines: 0, peakBytes: 0, lastWriteMs: 0, lastError: '',
  };

  function pendingBytesOf(batch) {
    let b = 0;
    for (let i = 0; i < batch.length; i++) b += Buffer.byteLength(batch[i], 'utf8') + eolBytes;
    return b;
  }

  function notifyFlush() {
    if (!onFlush) return;
    try { onFlush(); } catch { /* 回调失败不影响队列 */ }
  }

  function reportError(err, batchLen) {
    st.writeErrors++;
    st.writeFailedLines += batchLen;
    st.lastError = safeErrText(err);
    if (onWriteError) { try { onWriteError(err); } catch { /* ignore */ } }
  }

  function drainSyncNow() {
    let wrote = false;
    while (lines.length) {
      const batch = lines.splice(0, maxBatchLines);
      bytes = Math.max(0, bytes - pendingBytesOf(batch));
      try {
        sink.writeSync(batch);
        st.flushed += batch.length;
        st.batches++;
        wrote = true;
      } catch (e) {
        reportError(e, batch.length);
      }
    }
    if (wrote) notifyFlush();
  }

  function schedule() {
    if (imm || writing || closing || !lines.length) return;
    imm = scheduleFlush(() => {
      imm = null;
      pump();
    });
  }

  function cancelScheduled() {
    if (!imm) return;
    const h = imm;
    imm = null;
    try {
      if (cancelFlush) cancelFlush(h);
      else if (h && typeof h.cancel === 'function') h.cancel();
    } catch { /* ignore */ }
  }

  function pump() {
    if (writing || closing || !lines.length) return;
    const batch = lines.splice(0, maxBatchLines);
    bytes = Math.max(0, bytes - pendingBytesOf(batch));
    writing = true;
    const t0 = Date.now();
    let doneCalled = false;
    const done = (err) => {
      if (doneCalled) return;
      doneCalled = true;
      writing = false;
      st.lastWriteMs = Date.now() - t0;
      if (err) reportError(err, batch.length);
      else { st.flushed += batch.length; st.batches++; notifyFlush(); }
      if (closing) {
        const ws = waiters.splice(0);
        for (const w of ws) { try { w(); } catch { /* ignore */ } }
        return;
      }
      if (lines.length) {
        if (lines.length >= maxBatchLines) pump();
        else schedule();
      }
    };
    try { sink.write(batch, done); } catch (e) { done(e); }
  }

  /** 入队一行 (不带换行). 队列满时丢弃本行并计数; 从不抛错. */
  function push(line) {
    const s = String(line);
    const b = Buffer.byteLength(s, 'utf8') + eolBytes;
    if (lines.length >= maxLines || bytes + b > maxBytes) {
      st.dropped++;
      st.droppedBytes += b;
      return false;
    }
    lines.push(s);
    bytes += b;
    st.enqueued++;
    if (lines.length > st.peakLines) st.peakLines = lines.length;
    if (bytes > st.peakBytes) st.peakBytes = bytes;
    if (syncMode) {
      drainSyncNow();
      return true;
    }
    schedule();
    return true;
  }

  /** 立即触发一次异步刷盘 (测试/调试用; 正常由 push 自动调度). */
  function flush() {
    cancelScheduled();
    pump();
  }

  /** 同步排空当前排队行 (退出路径; 不等待在途异步写). */
  function flushSync() {
    cancelScheduled();
    if (!lines.length) return;
    drainSyncNow();
  }

  /** 退出前收尾: 等待在途异步写 (最多 timeoutMs), 然后同步排空剩余行并回调 cb. */
  function drainThen(cb, timeoutMs) {
    closing = true;
    cancelScheduled();
    let finished = false;
    let to = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (to) { clearTimeout(to); to = null; }
      flushSync();
      try { if (typeof cb === 'function') cb(); } catch { /* ignore */ }
    };
    if (!writing) { finish(); return; }
    to = setTimeout(finish, toPositiveInt(timeoutMs, 300));
    waiters.push(finish);
  }

  function stats() {
    let sk = null;
    if (typeof sink.stats === 'function') { try { sk = sink.stats(); } catch { sk = null; } }
    return {
      maxLines, maxBytes, maxBatchLines, syncMode, eolBytes,
      depth: lines.length, bytes,
      inFlight: writing ? 1 : 0,
      closing,
      enqueued: st.enqueued, flushed: st.flushed,
      dropped: st.dropped, droppedBytes: st.droppedBytes,
      writeErrors: st.writeErrors, writeFailedLines: st.writeFailedLines,
      batches: st.batches, peakLines: st.peakLines, peakBytes: st.peakBytes,
      lastWriteMs: st.lastWriteMs, lastError: st.lastError,
      sink: sk,
    };
  }

  return { push, flush, flushSync, drainThen, stats };
}

/* ---------------------------------------------------------------- out sink (fd 1) */

function createOutSink(opts) {
  const o = opts || {};
  const fd = Number.isInteger(o.fd) ? o.fd : 1;
  const isTTY = !!o.isTTY;
  const eol = o.eol || '\n';
  const logFile = o.logFile || '';
  const rotatedFile = o.rotatedFile || (logFile ? logFile.replace(/\.log$/i, '.1.log') : '');
  const maxBytes = toPositiveInt(o.maxBytes, 5 * 1024 * 1024);
  const consoleLog = typeof o.consoleLog === 'function' ? o.consoleLog : console.log.bind(console);
  const st = {
    fd, maxBytes, rotations: 0, rotateErrors: 0, bytesWritten: 0, writeErrors: 0,
    size: 0, positional: false, isFile: false, isTTY, lastRotateError: '',
  };
  let isFile = false;
  let pos = 0;
  let positional = false;
  if (!isTTY) {
    try {
      const fst = fs.fstatSync(fd);
      isFile = !!fst.isFile();
      pos = isFile ? fst.size : 0;
    } catch { isFile = false; pos = 0; }
  }
  st.isFile = isFile;
  st.size = pos;

  /* 只有 logFile 与 fd 1 背后是同一个文件时才轮转 (大小吻合). 外部追加过内容的
     文件不轮转: 既不会覆盖外部内容, 也不会把测试手工构造的日志搬走. */
  function rotateIfNeeded(nextBytes) {
    if (!isFile || !maxBytes || pos <= 0 || pos + nextBytes <= maxBytes) return;
    let tmp = '';
    try {
      if (!logFile || !rotatedFile) throw new Error('no log path');
      const dst = fs.statSync(logFile);
      if (!dst.isFile() || dst.size !== pos) throw new Error('log file size mismatch');
      tmp = rotatedFile + '.tmp';
      fs.copyFileSync(logFile, tmp);
      /* 先把完整副本放到 .1, 再截断当前文件: 即使截断失败, 旧内容仍保留在 .1 里. */
      fs.renameSync(tmp, rotatedFile);
      tmp = '';
      /* 继承来的句柄在 Windows 上有两种: Start-Process 重定向 (普通写句柄,
         ftruncateSync(fd) 可用, 截断后文件指针仍停在旧位置 -> 之后必须用显式位置写);
         父进程用 fs.openSync(..., 'a') 打开的追加句柄 (ftruncateSync 报 EPERM,
         按路径 truncateSync 可用, 追加句柄之后每次写都落到 EOF -> 不需要位置). */
      let appendFd = false;
      try { fs.ftruncateSync(fd, 0); }
      catch (e1) {
        fs.truncateSync(logFile, 0);
        appendFd = true;
      }
      pos = 0;
      st.size = 0;
      st.rotations++;
      positional = !appendFd;
      st.positional = positional;
    } catch (e) {
      st.rotateErrors++;
      st.lastRotateError = safeErrText(e);
      if (tmp) { try { fs.unlinkSync(tmp); } catch { /* ignore */ } }
    }
  }

  function write(lines, cb) {
    if (isTTY) {
      try { for (let i = 0; i < lines.length; i++) consoleLog(lines[i]); cb(null); }
      catch (e) { cb(e); }
      return;
    }
    let buf;
    try { buf = encodeLines(lines, eol); } catch (e) { cb(e); return; }
    rotateIfNeeded(buf.length);
    if (isFile && positional) {
      const startPos = pos;
      writeAllAsync(fd, buf, startPos, (err, n) => {
        if (err) { st.writeErrors++; return cb(err); }
        pos = startPos + n; st.size = pos; st.bytesWritten += n;
        return cb(null);
      });
    } else {
      writeAllAsync(fd, buf, null, (err, n) => {
        if (err) { st.writeErrors++; return cb(err); }
        st.bytesWritten += n;
        if (isFile) { pos += n; st.size = pos; }
        return cb(null);
      });
    }
  }

  function writeSync(lines) {
    if (isTTY) {
      for (let i = 0; i < lines.length; i++) { try { consoleLog(lines[i]); } catch { /* ignore */ } }
      return;
    }
    const buf = encodeLines(lines, eol);
    rotateIfNeeded(buf.length);
    if (isFile && positional) {
      const n = writeAllSync(fd, buf, pos);
      pos += n; st.size = pos; st.bytesWritten += n;
    } else {
      const n = writeAllSync(fd, buf, null);
      st.bytesWritten += n;
      if (isFile) { pos += n; st.size = pos; }
    }
  }

  function stats() {
    return {
      fd, isFile, isTTY, maxBytes, size: st.size, bytesWritten: st.bytesWritten,
      rotations: st.rotations, rotateErrors: st.rotateErrors, positional: st.positional,
      lastRotateError: st.lastRotateError,
    };
  }

  return { write, writeSync, stats };
}

/* ---------------------------------------------------------------- diag sink (node-owned file) */

function createDiagSink(opts) {
  const o = opts || {};
  const file = o.file;
  if (!file) throw new TypeError('createDiagSink: file is required');
  const rotatedFile = o.rotatedFile || (file + '.1');
  const eol = o.eol || '\n';
  const maxBytes = toPositiveInt(o.maxBytes, 20 * 1024 * 1024);
  const st = {
    maxBytes, rotations: 0, rotateErrors: 0, bytesWritten: 0, writeErrors: 0,
    openErrors: 0, size: 0, lastRotateError: '',
  };
  let fd = -1;
  let size = 0;

  function ensureOpen() {
    if (fd >= 0) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fd = fs.openSync(file, 'a');
    try { size = fs.fstatSync(fd).size; } catch { size = 0; }
    st.size = size;
  }

  function rotate() {
    if (fd >= 0) { try { fs.closeSync(fd); } catch { /* ignore */ } fd = -1; }
    try {
      fs.renameSync(file, rotatedFile);
      st.rotations++;
    } catch (e) {
      if (!e || e.code !== 'ENOENT') {
        st.rotateErrors++;
      st.lastRotateError = safeErrText(e);
      }
    }
    size = 0;
    st.size = 0;
  }

  function rotateIfNeeded(nextBytes) {
    if (size > 0 && size + nextBytes > maxBytes) rotate();
  }

  function write(lines, cb) {
    let buf;
    try { buf = encodeLines(lines, eol); } catch (e) { cb(e); return; }
    try { ensureOpen(); rotateIfNeeded(buf.length); if (fd < 0) ensureOpen(); }
    catch (e) { st.openErrors++; st.writeErrors++; return cb(e); }
    writeAllAsync(fd, buf, null, (err, n) => {
      if (err) { st.writeErrors++; return cb(err); }
      size += n; st.size = size; st.bytesWritten += n;
      return cb(null);
    });
  }

  function writeSync(lines) {
    const buf = encodeLines(lines, eol);
    try { ensureOpen(); rotateIfNeeded(buf.length); if (fd < 0) ensureOpen(); }
    catch (e) { st.openErrors++; st.writeErrors++; throw e; }
    const n = writeAllSync(fd, buf, null);
    size += n; st.size = size; st.bytesWritten += n;
  }

  function stats() {
    return {
      maxBytes, size: st.size, bytesWritten: st.bytesWritten,
      rotations: st.rotations, rotateErrors: st.rotateErrors, openErrors: st.openErrors,
      writeErrors: st.writeErrors, lastRotateError: st.lastRotateError,
    };
  }

  return { write, writeSync, stats };
}

module.exports = { createLogQueue, createOutSink, createDiagSink };
