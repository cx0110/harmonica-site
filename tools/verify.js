#!/usr/bin/env node
/* ============================================================
   曲库自检
   ------------------------------------------------------------
   用页面同一套转换逻辑（assets/score-core.js）把 raw 转成 jpFun 源码，
   再用 assets/vendor/jpfun.min.js 编译 + 出播放计划，逐首核对：
     1) 音数 / 小节数 = 来源谱（防止抄错、少抄）
     2) 没有 E_ 级诊断（记谱语法、满拍校验）
     3) 每个写出来的音都进了播放计划（音数 = note-on 数）
     4) 播放总时长 = 各音时值之和
     5) 指法行 token 数 = 音符 + 增时线（歌词槽对齐）
     6) 音域落在 12 孔半音阶口琴范围
   用法：node tools/verify.js
   ============================================================ */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');

/* ---------- 曲库数据 ---------- */
const songSandbox = { window: {} };
vm.createContext(songSandbox);
vm.runInContext(read('assets/songs.js'), songSandbox, { filename: 'songs.js' });
const SONGS = songSandbox.window.SONGS || [];

/* ---------- 转换核心与 jpFun 引擎 ---------- */
const core = require(path.join(ROOT, 'assets', 'score-core.js'));
const jpfunSandbox = {};
vm.createContext(jpfunSandbox);
vm.runInContext(read('assets/vendor/jpfun.min.js'), jpfunSandbox, { filename: 'jpfun.min.js' });
const jpfun = jpfunSandbox.jpfun;

/* ---------- 期望值：来源谱写的「音数 / 小节数」 ---------- */
const EXPECT = {
  // huanghun：早期转写，raw 里没有小节线，只校验音数与音域（节奏待重录）
  'huanghun': { notes: 161, bars: 29, loose: true },
  'twinkle': { notes: 42, bars: 12 },
  'ode-to-joy': { notes: 30, bars: 8 },
  'jingle-bells': { notes: 48, bars: 16 },
  'happy-birthday': { notes: 24, bars: 8 },
  'happy-new-year': { notes: 30, bars: 8 },
  'two-tigers': { notes: 32, bars: 8 },
  'mary-lamb': { notes: 26, bars: 8 },
  'london-bridge': { notes: 25, bars: 8 },
  'little-bee': { notes: 24, bars: 8 },
  'little-painter': { notes: 48, bars: 24 },
  'mo-li-hua': { notes: 67, bars: 14, rests: 2 }
};
const LO = 60, HI = 103; // 12 孔半音阶口琴（C 调）：1 孔吹 C4 – 12 孔吹 C7
const KEY_NAME = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
const NOTE_NAME = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];

const frac = text => {
  const s = String(text);
  if (s.indexOf('/') < 0) return Number(s);
  const parts = s.split('/');
  return Number(parts[0]) / Number(parts[1]);
};

let bad = 0;
const seen = {};
console.log('曲名'.padEnd(14) + '调号  拍号   小节  音数   音域        结果');

for (const s of SONGS) {
  const problems = [];
  if (seen[s.id]) problems.push('id 重复：' + s.id);
  seen[s.id] = true;
  if (!s.time) problems.push('缺 time（拍号）');
  if (!s.alias || !s.alias.length) problems.push('缺 alias（别名）');
  if (!s.tags || !s.tags.length) problems.push('缺 tags（分类）');

  const rows = core.parseScore(s.raw);
  const flat = core.buildFlat(rows, 0.5);
  const opts = {
    keyIndex: s.key || 0,
    bpm: s.bpm || 100,
    time: s.time || '4/4',
    barsPerRow: 4,
    octShift: 0,
    harmPc: s.harm === 'key' ? (s.key || 0) : 0,
    sameKey: s.harm === 'key',
    layout: 'solo',
    showFing: true,
    showNames: true,
    width: 760
  };
  const built = core.buildScore(flat, opts);

  let compiled, plan;
  try {
    compiled = jpfun.compileScore(built.source);
    plan = jpfun.compilePlayback(compiled.lowering);
  } catch (e) {
    console.log(s.title.padEnd(14) + '✗ 编译抛错：' + (e && e.message ? e.message : e));
    bad++;
    continue;
  }

  const errors = compiled.diagnostics.filter(d => d.code.indexOf('E_') === 0);
  if (errors.length) problems.push('诊断：' + errors.map(d => d.code + ' ' + d.message).join('；'));

  const sounding = built.notes.filter(e => !e.n.rest);
  const rests = built.notes.length - sounding.length;
  const ons = plan.events.filter(e => e.kind === 'note-on');

  /* 音数 */
  if (ons.length !== sounding.length) problems.push('播放音数 ' + ons.length + ' ≠ 写出的音 ' + sounding.length);

  /* 每个音的起拍 / 时值都要对上（连音线切开的音会合并成一个声音） */
  let offByNote = {};
  plan.events.forEach(e => { if (e.kind === 'note-off') offByNote[e.noteId] = frac(e.at); });
  for (let i = 0; i < sounding.length; i++) {
    const on = ons[i];
    if (!on) break;
    const start = frac(on.at);
    const off = offByNote[on.noteId];
    if (Math.abs(start - sounding[i].beat) > 1e-6) problems.push('第 ' + (i + 1) + ' 个音起拍 ' + start + ' ≠ ' + sounding[i].beat);
    if (off != null && Math.abs((off - start) - sounding[i].dur) > 1e-6) problems.push('第 ' + (i + 1) + ' 个音时值 ' + (off - start) + ' ≠ ' + sounding[i].dur);
    if (problems.length > 4) break;
  }

  /* 指法行槽位对齐：所有 L: 行的 {} token 数 = 2 ×（音符段 + 增时线） */
  const lLines = built.source.split('\n').filter(l => l.indexOf('L: ') === 0);
  const slots = lLines.reduce((a, l) => a + (l.match(/\{[^}]*\}/g) || []).length, 0);
  let dashCount = 0;
  for (const seg of built.segments) dashCount += core.encodeDuration(seg.dur).dashes.length;
  const expectedSlots = 2 * (built.segments.length + dashCount);
  if (slots !== expectedSlots) problems.push('指法槽位 ' + slots + ' ≠ ' + expectedSlots);

  /* 音域 */
  let lo = 999, hi = -1;
  for (const e of sounding) {
    if (e.midi < lo) lo = e.midi;
    if (e.midi > hi) hi = e.midi;
  }
  const nm = m => NOTE_NAME[((m % 12) + 12) % 12];
  const range = sounding.length ? nm(lo) + lo + '–' + nm(hi) + hi : '—';

  /* 对照来源谱 */
  const exp = EXPECT[s.id];
  if (exp) {
    if (sounding.length !== exp.notes) problems.push('音数 ' + sounding.length + ' ≠ 来源谱 ' + exp.notes);
    if (built.bars !== exp.bars) problems.push('小节 ' + built.bars + ' ≠ 来源谱 ' + exp.bars);
    if (exp.rests !== undefined && rests !== exp.rests) problems.push('休止 ' + rests + ' ≠ 来源谱 ' + exp.rests);
  }
  const loose = s.loose === true || (exp && exp.loose);
  if (sounding.length && (lo < LO || hi > HI)) problems.push('有吹不响的音（超出 C4–C7）');

  const ok = !problems.length || (loose && problems.every(p => p.indexOf('小节') === 0));
  if (!ok) bad++;
  console.log(
    s.title.padEnd(14) +
    ('1=' + KEY_NAME[s.key || 0]).padEnd(5) +
    (s.time || '?').padEnd(6) +
    String(built.bars).padEnd(6) +
    String(sounding.length).padEnd(7) +
    range.padEnd(12) +
    (ok ? '✓' : '✗ ' + problems.join('；'))
  );
}
console.log('\n' + SONGS.length + ' 首，' + (SONGS.length - bad) + ' 首通过' + (bad ? '，' + bad + ' 首有问题' : ''));
process.exit(bad ? 1 : 0);
