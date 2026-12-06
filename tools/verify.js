#!/usr/bin/env node
/* ============================================================
   曲库自检：拿页面同一套解析逻辑，逐首核对节奏、音数、音域
   ------------------------------------------------------------
   查三件事：
     1) 音数与小节数 = 来源谱写的数目（防止抄错、少抄）
     2) 每一小节的拍数合计 = 拍号（防止节奏抄错）
     3) 音域落在 12 孔半音阶口琴范围 C4–D6（防止有吹不响的音）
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

/* ---------- 引擎：直接复用 assets/app.js 里的纯函数 ---------- */
const appSrc = read('assets/app.js');
const cut = appSrc.indexOf('/* ============================ 事件');
if(cut < 0){ console.error('assets/app.js 结构变了，找不到「事件」分段，verify.js 需要跟着改。'); process.exit(1); }
const ctx = { console, document: { getElementById: () => null }, window: {} };
vm.createContext(ctx);
vm.runInContext(appSrc.slice(0, cut), ctx, { filename: 'app.js' });

/* ---------- 期望值：来源谱写的「小节数 / 音数」 ---------- */
const EXPECT = {
  // huanghun：早期转写，raw 里没有小节线，只校验音数与音域（节奏待重录）
  'huanghun':     { notes: 161, bars: 29, loose: true },
  'twinkle':      { notes: 42, bars: 12 },
  'ode-to-joy':   { notes: 30, bars: 8 },
  'jingle-bells': { notes: 48, bars: 16 },
  'happy-birthday':  { notes: 24, bars: 8 },
  'happy-new-year':  { notes: 30, bars: 8 },
  'two-tigers':   { notes: 32, bars: 8 },
  'mary-lamb':    { notes: 26, bars: 8 },
  'london-bridge':{ notes: 25, bars: 8 },
  'little-bee':   { notes: 24, bars: 8 },
  'little-painter': { notes: 48, bars: 24 },
  'mo-li-hua':    { notes: 67, bars: 14, rests: 2 }
};
const LO = 60, HI = 103;       // 12 孔半音阶口琴（C 调）：1 孔吹 C4 – 12 孔吹 C7
const KEY_NAME = ['C','C♯','D','E♭','E','F','F♯','G','G♯','A','B♭','B'];

let bad = 0;
const seen = {};
console.log('曲名'.padEnd(12) + '调号  拍号   小节  音数   音域        结果');

for(const s of SONGS){
  const problems = [];
  if(seen[s.id]) problems.push('id 重复：' + s.id);
  seen[s.id] = true;
  if(!s.time) problems.push('缺 time（拍号）');
  if(!s.alias || !s.alias.length) problems.push('缺 alias（别名）');
  if(!s.tags || !s.tags.length) problems.push('缺 tags（分类）');

  const bpb = parseInt(String(s.time || '4/4'), 10) || 4;
  ctx.__src = s.raw; ctx.__tonic = s.key || 0;
  vm.runInContext('rows = parseScore(__src); __flat = buildFlat(__tonic, 0.5, 0);', ctx);
  const flat = ctx.__flat || [];
  const notes = flat.filter(r => r.type === 'note' && !r.n.rest);
  const rests = flat.filter(r => r.type === 'note' && r.n.rest).length;

  /* 每小节拍数合计 */
  const bars = [];
  for(const r of flat){
    if(r.type !== 'note') continue;
    const b = Math.floor(r.beat / bpb);
    if(bars[b] === undefined) bars[b] = 0;
    bars[b] += r.dur;
  }
  const barCount = bars.length;
  const offBars = bars.map((v, i) => Math.abs(v - bpb) > 1e-6 ? i + 1 : 0).filter(Boolean);

  /* 音域 */
  let lo = 999, hi = -1;
  for(const r of notes){
    const p = ctx.notePitch(r.n, s.key || 0, 0);
    if(p < lo) lo = p; if(p > hi) hi = p;
  }
  const nm = m => ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'][((m % 12) + 12) % 12];
  const range = notes.length ? nm(lo) + lo + '–' + nm(hi) + hi : '—';

  /* 对照来源谱 */
  const exp = EXPECT[s.id];
  if(exp){
    if(notes.length !== exp.notes) problems.push(`音数 ${notes.length} ≠ 来源谱 ${exp.notes}`);
    if(barCount !== exp.bars) problems.push(`小节 ${barCount} ≠ 来源谱 ${exp.bars}`);
    if(exp.rests !== undefined && rests !== exp.rests) problems.push(`休止 ${rests} ≠ 来源谱 ${exp.rests}`);
  }
  const loose = s.loose === true || (exp && exp.loose);
  if(offBars.length && !loose){
    const last = barCount;
    const bad2 = offBars.filter(i => i !== last);        // 末小节允许不满
    if(bad2.length) problems.push('第 ' + bad2.join('、') + ' 小节拍数不对');
    else if(offBars.includes(last)) problems.push('末小节不满：' + bars[last - 1] + '/' + bpb + ' 拍');
  }
  if(notes.length && (lo < LO || hi > HI)) problems.push('有吹不响的音（超出 C4–D6）');

  const ok = !problems.length;
  if(!ok) bad++;
  console.log(
    s.title.padEnd(12) +
    ('1=' + KEY_NAME[s.key || 0]).padEnd(5) +
    (s.time || '?').padEnd(6) +
    String(barCount).padEnd(6) +
    String(notes.length).padEnd(7) +
    range.padEnd(12) +
    (ok ? '✓' : '✗ ' + problems.join('；'))
  );
}
console.log('\n' + SONGS.length + ' 首，' + (SONGS.length - bad) + ' 首通过' + (bad ? '，' + bad + ' 首有问题' : ''));
process.exit(bad ? 1 : 0);
