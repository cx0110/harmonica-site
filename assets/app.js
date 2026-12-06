/* ============================================================
   口琴简谱引擎
   ------------------------------------------------------------
   曲库数据来自 assets/songs.js（window.SONGS）。
   当前曲目由页面通过 window.CURRENT_SONG 指定。
   ============================================================ */

/* ============================ 常量 ============================ */
const MAJ = {1:0,2:2,3:4,4:5,5:7,6:9,7:11};
const LETTER_PC = {C:0,D:2,E:4,F:5,G:7,A:9,B:11};
const PC_NAME  = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
/* 每个主音（1=X）的大调音名字母与调号内升降号 —— 简谱的度数音名由此推出
   [字母, 调号内升减值(-1/0/+1)] */
const SCALE_LETTERS = {
  0:[['C',0],['D',0],['E',0],['F',0],['G',0],['A',0],['B',0]],
  1:[['C',1],['D',1],['E',1],['F',1],['G',1],['A',1],['B',1]],
  2:[['D',0],['E',0],['F',1],['G',0],['A',0],['B',0],['C',1]],
  3:[['E',-1],['F',0],['G',0],['A',-1],['B',-1],['C',0],['D',0]],
  4:[['E',0],['F',1],['G',1],['A',0],['B',0],['C',1],['D',1]],
  5:[['F',0],['G',0],['A',0],['B',-1],['C',0],['D',0],['E',0]],
  6:[['F',1],['G',1],['A',1],['B',0],['C',1],['D',1],['E',1]],
  7:[['G',0],['A',0],['B',0],['C',0],['D',0],['E',0],['F',1]],
  8:[['A',-1],['B',-1],['C',-1],['D',-1],['E',-1],['F',0],['G',0]],
  9:[['A',0],['B',0],['C',1],['D',0],['E',0],['F',1],['G',1]],
  10:[['B',-1],['C',0],['D',0],['E',-1],['F',0],['G',0],['A',0]],
  11:[['B',0],['C',1],['D',1],['E',0],['F',1],['G',1],['A',1]]
};
/* 每个主音的「1」落在哪个字母上（决定度数的书面八度） */
const TONIC_LETTER = {0:'C',1:'C',2:'D',3:'E',4:'E',5:'F',6:'F',7:'G',8:'G',9:'A',10:'B',11:'B'};
const KEY_NAME = {0:'C',1:'C♯',2:'D',3:'E♭',4:'E',5:'F',6:'F♯',7:'G',8:'G♯',9:'A',10:'B♭',11:'B'};

/* ============================ 口琴布局 ============================
   半音阶口琴（带变音键/滑键）：
     · 不按键 = 自然音
     · 深  = 按住变音键 → 该孔自然音升高半音
     · 半  = 半压变音键 → 该孔自然音降低半音（簧片受压下弯）
   下表按孔位列出「吹 / 吸」相对「1 孔吹」的半音数。
   Solo   = 12 孔独奏布局（中文常用「135 吹 2467 吸」）
            吹 C E G C E G C E G C E G ／ 吸 D F A B D F A B D F A B
   Richter= 10 孔里希特布局（1 孔吹 = 中音 C）
            吹 C E G C E G C E G C ／ 吸 D G B D F A B D F A
            （注意 2 吸 = G 与 3 吹 = G 同音，这是里希特布局的固有特点） */
const LAYOUTS = {
  solo: {
    label: '12 孔 Solo（135 吹 2467 吸）',
    holes: 12,
    list: [
      {h:1,  blow:0,  draw:2},
      {h:2,  blow:4,  draw:5},
      {h:3,  blow:7,  draw:9},
      {h:4,  blow:12, draw:11},
      {h:5,  blow:16, draw:14},
      {h:6,  blow:19, draw:17},
      {h:7,  blow:24, draw:21},
      {h:8,  blow:28, draw:23},
      {h:9,  blow:31, draw:26},
      {h:10, blow:36, draw:29},
      {h:11, blow:40, draw:33},
      {h:12, blow:43, draw:35}
    ]
  },
  richter: {
    label: '10 孔里希特（Richter）',
    holes: 10,
    list: [
      {h:1,  blow:0,  draw:2},
      {h:2,  blow:4,  draw:7},
      {h:3,  blow:7,  draw:11},
      {h:4,  blow:12, draw:14},
      {h:5,  blow:16, draw:17},
      {h:6,  blow:19, draw:21},
      {h:7,  blow:24, draw:23},
      {h:8,  blow:28, draw:26},
      {h:9,  blow:31, draw:29},
      {h:10, blow:36, draw:33}
    ]
  }
};
/* 指法标记：不按键 / 深 / 半 */
const MODE_TAG = {plain:'', deep:'深', half:'半'};

/* ============================ 解析 ============================ */
function parseScore(text){
  const lines = text.replace(/\r/g,'').split('\n');
  const rows = [];
  for(const raw of lines){
    const s = raw.replace(/（/g,'(').replace(/）/g,')').trim();
    if(!s) continue;
    const row = []; let i = 0;
    while(i < s.length){
      const c = s[i];
      if(c === ' '){ row.push({type:'space'}); i++; continue; }
      if(c === '('){
        i++; const g = [];
        while(i < s.length && s[i] !== ')'){
          const n = readNote(s, i);
          if(n.note){ g.push(n.note); i = n.next; } else i++;
        }
        i++;                                    // 跳过 ')'
        row.push({type:'group', notes:g, paren:true});
        continue;
      }
      if(c === ')'){ i++; continue; }
      const n = readNote(s, i);
      if(n.note){ row.push({type:'note', notes:[n.note], paren:false}); i = n.next; }
      else i++;
    }
    rows.push(row);
  }
  return rows;
}
function readNote(s, i){
  let j = i, acc = '';
  while(j < s.length && (s[j] === '#' || s[j] === 'b')){ acc += s[j]; j++; }
  if(j < s.length && s[j] >= '1' && s[j] <= '7'){
    const digit = +s[j]; j++;
    let oct = 0, dash = 0, dot = false, us = 0, abs = 0;
    while(j < s.length){
      if(s[j] === '.'){ dot = true; j++; }                    // 附点（时值 ×1.5）
      else if(s[j] === '\'' || s[j] === '·'){ oct++; j++; }    // 高八度点
      else if(s[j] === ','){ oct--; j++; }                     // 低八度点
      else if(s[j] === '-'){ dash++; j++; }                    // 增时线：每个 +1 拍
      else if(s[j] === '_'){ us++; j++; }                      // 减时线：每条减半（1 条=八分）
      else if(s[j] === '@'){                                   // 绝对时值（拍），如 5@0.75
        let k = j + 1, t = '';
        while(k < s.length && /[0-9.]/.test(s[k])){ t += s[k]; k++; }
        if(t){ abs = parseFloat(t); j = k; } else j++;
      }
      else break;
    }
    const f = Math.pow(0.5, us);
    return {note:{digit, acc, oct, dash, dot, f, abs, rest:false}, next:j};
  }
  if(j < s.length && s[j] === '0'){
    j++;
    let dash = 0, dot = false, us = 0, abs = 0;
    while(j < s.length){
      if(s[j] === '.'){ dot = true; j++; }
      else if(s[j] === '-'){ dash++; j++; }
      else if(s[j] === '_'){ us++; j++; }
      else if(s[j] === '@'){
        let k = j + 1, t = '';
        while(k < s.length && /[0-9.]/.test(s[k])){ t += s[k]; k++; }
        if(t){ abs = parseFloat(t); j = k; } else j++;
      }
      else break;
    }
    const f = Math.pow(0.5, us);
    return {note:{digit:0, acc:'', oct:0, dash, dot, f, abs, rest:true}, next:j};
  }
  return {note:null, next:j};
}

/* ============================ 音高换算 ============================ */
function notePitch(n, tonicPc, octShift){
  if(n.rest) return null;
  let semi = MAJ[n.digit];
  if(n.acc === '#') semi++;
  if(n.acc === 'b') semi--;
  return 60 + tonicPc + semi + n.oct*12 + octShift*12;
}
function accOffset(n){ return n.acc === '#' ? 1 : (n.acc === 'b' ? -1 : 0); }
function accMark(v){
  if(v === 0) return '';
  if(v === 1) return '♯';
  if(v === -1) return '♭';
  if(v === 2) return '𝄪';
  if(v === -2) return '𝄫';
  return v > 0 ? '♯'.repeat(v) : '♭'.repeat(-v);
}
/* 简谱度数的书面音名与八度：音名字母取自调号音阶，八度由「1」的字母位置往后数 */
function noteOctave(n, tonicPc){
  const scale = SCALE_LETTERS[tonicPc];
  const letter = scale[n.digit-1][0];
  const L = 'CDEFGAB'.indexOf(letter), T = 'CDEFGAB'.indexOf(TONIC_LETTER[tonicPc]);
  const steps = (L === T) ? 0 : (L < T ? 1 : 0);
  return 4 + steps + n.oct;
}
/* 谱面「照写」的音名：#3 在 1=B 下就是 D𝄪 */
function noteWritten(n, tonicPc){
  if(n.rest) return '—';
  const [letter, keyAcc] = SCALE_LETTERS[tonicPc][n.digit-1];
  return letter + accMark(keyAcc + accOffset(n)) + noteOctave(n, tonicPc);
}
/* 显示用音名：遇到重升/重降（D𝄪 / C𝄫）改用同调里的等音名，更好读也好吹 */
function noteSpelled(n, tonicPc, octShift){
  if(n.rest) return '—';
  const [letter, keyAcc] = SCALE_LETTERS[tonicPc][n.digit-1];
  const total = keyAcc + accOffset(n);
  const oct = noteOctave(n, tonicPc);
  if(total === 2 || total === -2){
    const midi = notePitch(n, tonicPc, octShift);
    const pc = ((midi % 12) + 12) % 12;
    return spellPc(pc, tonicPc) + oct;
  }
  return letter + accMark(total) + oct;
}
/* 实际发声音名（用于提示；与书面音名可能差一个等音） */
function soundingName(midi){
  if(midi == null) return '';
  const pc = ((midi % 12) + 12) % 12;
  return PC_NAME[pc] + (Math.floor(midi/12)-1);
}
/* ============================ 选孔与拼写 ============================
   半音阶口琴三种奏法对应的音名拼写：
     plain（不按键）→ 该孔的自然音名
     deep （按住变音键）→ 自然音升半音
     half （半压变音键）→ 自然音降半音，可记作「原字母+♭」或「低一级的字母+♯」
   选孔时先看「拼写能不能对上」：谱面写 F♯，就选能吹出 F♯ 的孔；
   对不上再看哪种奏法最省事（自然音优先不按键）。这样 B 调口琴上的 C♯5
   会落在「吸1」（该琴的天然音），而不是硬按变音键。 */
function splitSpelling(name){
  const m = /^([A-G])(♯|♭)?/.exec(name || '');
  return m ? {letter:m[1], acc:m[2]||''} : {letter:'', acc:''};
}
/* 某音高按某把位的音阶该叫什么名字 */
function scaleName(harmPc, pc){
  const scale = SCALE_LETTERS[harmPc] || SCALE_LETTERS[0];
  for(const [letter, keyAcc] of scale){
    if((((LETTER_PC[letter] + keyAcc) % 12) + 12) % 12 === pc) return letter + accMark(keyAcc);
  }
  const BASE = ['C','D','E','F','G','A','B'];
  for(const L of BASE) if(LETTER_PC[L] === pc) return L;
  for(const L of BASE) if((LETTER_PC[L]+1)%12 === pc) return L + '♯';
  for(const L of BASE) if((LETTER_PC[L]+11)%12 === pc) return L + '♭';
  return PC_NAME[pc];
}
/* 12 个半音各自的常用拼写（重音两种都列出，匹配时任一种对上即可） */
const CHROMATIC = [
  ['C'], ['C♯','D♭'], ['D'], ['D♯','E♭'], ['E'], ['F'],
  ['F♯','G♭'], ['G'], ['G♯','A♭'], ['A'], ['A♯','B♭'], ['B']
];
function pcSpellings(pc){ return CHROMATIC[((pc % 12) + 12) % 12]; }
/* 选孔：先看「拼写能不能对上」——谱面写 F♯，就选能吹出 F♯ 的孔；
   对不上再按 ♯→深、♭→半、自然音→不按键 的常规奏法排序。
   这样 B 调口琴上的 C♯5 会落在「吸1」（该琴的天然音），不用硬按变音键。 */
function fingering(midi, harmPc, sameKey, layoutKey, targetName){
  if(midi == null) return null;
  const L = LAYOUTS[layoutKey] || LAYOUTS.solo;
  const root = 60 + harmPc;                     // 该口琴「1 孔吹」所在音高
  const shifts = sameKey ? [0,-12,12] : [0];    // 同调口琴可整体挪八度取位
  const tgt = splitSpelling(targetName);
  const modeRank = tgt.acc === '♯' ? {plain:0, deep:1, half:2}
               : tgt.acc === '♭' ? {half:0, plain:1, deep:2}
               : {plain:0, half:1, deep:2};
  const cands = [];
  for(const hole of L.list){
    for(const type of ['blow','draw']){
      const o = hole[type], cn = type === 'blow' ? '吹' : '吸';
      for(const sh of shifts){
        const natural = root + o + sh;
        const natPc = ((natural % 12) + 12) % 12;
        const names = {
          plain: pcSpellings(natPc),
          deep:  pcSpellings(natPc + 1),
          half:  pcSpellings(natPc - 1)
        };
        const hits = {plain: natural === midi, deep: natural + 1 === midi, half: natural - 1 === midi};
        for(const mode of ['plain','deep','half']){
          if(!hits[mode]) continue;
          const match = names[mode].some(nm => nm === tgt.letter + tgt.acc);
          cands.push({type:cn, hole:hole.h, mode, match:match ? 0 : 1,
                      rank:modeRank[mode], sh:Math.abs(sh), o});
        }
      }
    }
  }
  if(!cands.length) return {type:'—', hole:null, mode:'none', warn:true};
  cands.sort((a,b) => a.match - b.match || a.rank - b.rank || a.sh - b.sh || a.o - b.o || a.hole - b.hole);
  const c = cands[0];
  return {type:c.type, hole:c.hole, mode:c.mode, warn:false};
}
/* 指法文字：吹3 / 深吹3 / 半吹3 */
function fingLabel(fg){
  if(!fg || !fg.hole) return '—';
  return (MODE_TAG[fg.mode] || '') + fg.type + fg.hole;
}
/* 指法行用的紧凑写法：只写「吹3 / 吸3」，深/半靠颜色区分（见指法图例），
   这样八分音符密集的一小节里也不会挤成一团 */
function fingCell(fg){
  if(!fg || !fg.hole) return '—';
  return fg.type + fg.hole;
}

/* ============================ 渲染 ============================ */
let rawText = '';
let rows = [];
let flat = [];                                  // 展开后的音符（用于播放）
let allNotes = [];

function buildFlat(tonicPc, parenBeats, octShift){
  const out = []; let beat = 0;
  rows.forEach((row, li) => {
    row.forEach(cell => {
      if(cell.type === 'space'){ out.push({type:'space', line:li}); return; }
      cell.notes.forEach((n, idx) => {
        let dur = (cell.paren ? parenBeats : 1) * (n.f || 1);   // f：减时线系数
        if(n.abs) dur = n.abs;                   // @ 绝对时值（拍）
        if(n.dot) dur *= 1.5;                    // 附点
        if(n.dash) dur += n.dash;                // 增时线：每个 - 再延一拍
        const rec = {type:'note', n, line:li, beat, dur, paren:cell.paren, idx,
                     gfirst: cell.paren && idx === 0,
                     glast:  cell.paren && idx === cell.notes.length - 1};
        beat += dur; out.push(rec);
      });
    });
  });
  return out;
}

function renderInto(container, tonicPc, opts){
  const {showNames, showFing, parenBeats, octShift, harmPc, sameKey, layout} = opts;
  const bpb = opts.bpb || 4;                              // 每小节拍数（4/4、3/4、2/4…）
  const barsPerRow = Math.max(1, opts.barsPerRow || 4);   // 一行放几小节
  const flatNotes = buildFlat(tonicPc, parenBeats, octShift);
  const notes = flatNotes.filter(r => r.type === 'note');
  if(!notes.length){ container.innerHTML = ''; return {barCount:0, totalBeats:0}; }

  /* 按小节重新排行：一行 = barsPerRow 个小节，行末收一条小节线（跟正式简谱一样） */
  const barOf = rec => Math.floor(rec.beat / bpb);
  const rowOf = rec => Math.floor(barOf(rec) / barsPerRow);
  const rowCount = Math.max.apply(null, notes.map(rowOf)) + 1;
  const lineHTML = new Array(rowCount).fill('');
  const nameHTML = new Array(rowCount).fill('');
  const fingHTML = new Array(rowCount).fill('');

  let prevBar = -1, prevRow = -1;
  notes.forEach(rec => {
    const n = rec.n;
    const bar = barOf(rec), row = rowOf(rec);
    if(bar !== prevBar && row === prevRow) lineHTML[row] += '<span class="bar"></span>';  // 同一行里的小节线
    prevBar = bar; prevRow = row;
    const midi = notePitch(n, tonicPc, octShift);
    const named = noteSpelled(n, tonicPc, octShift);
    const written = noteWritten(n, tonicPc);
    const fg = fingering(midi, harmPc, sameKey, layout, named);
    let lines2 = 0, dot = false, holds = 0;
    if(!n.rest){
      const fr = rec.dur - Math.floor(rec.dur - 1e-9);        // 时值的小数部分
      if(rec.dur < 1){                                        // 八分/十六分/三十二分（及附点）
        const table = [[0.5,1],[0.25,2],[0.125,3],[0.0625,4]];
        for(const [v,k] of table){
          if(Math.abs(rec.dur - v) < 1e-6){ lines2 = k; break; }
          if(Math.abs(rec.dur - v*1.5) < 1e-6){ lines2 = k; dot = true; break; }
        }
      }
      else if(Math.abs(fr - 0.5) < 1e-6){ dot = true; holds = Math.max(0, Math.floor(rec.dur) - 1); }
      else if(Math.abs(fr) < 1e-6 && rec.dur >= 2) holds = rec.dur - 1;   // 二分/全音符画延音线
    }
    const durs = lines2 ? Array.from({length:lines2}, () => '<i></i>').join('') : '';
    const cls = 'note' + (rec.paren?' grp':'') + (rec.gfirst?' gfirst':'') + (rec.glast?' glast':'');
    const snd = soundingName(midi);
    const tip = midi == null ? '休止'
          : (named + (snd && snd !== named ? '（发 ' + snd + '）' : '')
             + (written && written !== named ? '（谱面记作 ' + written + '）' : '')
             + ' · ' + (fg && fg.hole
                ? fingLabel(fg) + ' 孔' + (fg.mode==='deep' ? '（按住变音键，升半音）' : fg.mode==='half' ? '（半压变音键，降半音）' : '')
                : '这把位吹不出'));
    const slots = Math.max(1, rec.dur);          // 延音线要占位置，别跟下一个音挤上
    let html = '';
    html += `<span class="${cls}" style="--n:${slots}" title="${tip}" data-b="${rec.beat}" data-d="${rec.dur}" data-m="${midi==null?'':midi}">
        <span class="up">${n.oct>0?'<i></i>':''}</span>
        <span class="mid">${n.acc?`<span class="acc">${n.acc==='#'?'♯':'♭'}</span>`:''}<span class="num">${n.rest?'0':n.digit}</span>${dot?'<span class="rdot">·</span>':''}${holds?`<span class="hold">${'-'.repeat(holds)}</span>`:''}</span>
        <span class="bot"><span class="durs">${durs}</span><span class="dn">${n.oct<0?'<i></i>':''}</span></span>
      </span>`;
    lineHTML[row] += html;
    if(showNames) nameHTML[row] += `<span class="cell" style="--n:${slots}">${named}</span>`;
    if(showFing){
      const fcls = fg && fg.hole ? (fg.mode==='deep' ? ' deep' : fg.mode==='half' ? ' half' : '') : (fg && fg.warn ? ' warn' : '');
      fingHTML[row] += `<span class="cell${fcls}" style="--n:${slots}" title="${fingLabel(fg)}">${fingCell(fg)}</span>`;
    }
    allNotes.push({el:null, rec, midi, named, fg});
  });
  /* 行末收一条小节线 */
  for(let i = 0; i < rowCount; i++) lineHTML[i] += '<span class="bar end"></span>';

  let out = '';
  for(let i = 0; i < rowCount; i++){
    out += `<div class="row">${lineHTML[i]}</div>`;
    if(showNames) out += `<div class="lr"><span class="tag">音名</span>${nameHTML[i]}</div>`;
    if(showFing)  out += `<div class="lr"><span class="tag">指法</span>${fingHTML[i]}</div>`;
  }
  container.innerHTML = out;
  const els = container.querySelectorAll('.note');
  for(let i = 0; i < els.length && i < allNotes.length; i++) allNotes[i].el = els[i];
  const totalBeats = notes.reduce((a, r) => a + r.dur, 0);
  return {barCount: barOf(notes[notes.length-1]) + 1, totalBeats};
}

/* ============================ 主流程 ============================ */
const el = id => document.getElementById(id);
function currentKey(){ const v = parseInt(el('keySel').value, 10); return (v>=0 && v<=11) ? v : 0; }
function currentHarmPc(){ return el('harmSel').value === 'key' ? currentKey() : 0; }
function currentLayout(){ const v = el('layoutSel').value; return (v === 'richter') ? 'richter' : 'solo'; }
/* 拍号：曲目自带（4/4、3/4、2/4…），工具栏不改 */
function songTime(){
  const t = String((window.CURRENT_SONG || {}).time || '4/4').replace(/\s/g,'');
  return /^[2-9]\/[2-9]$/.test(t) ? t : '4/4';
}
function songBpb(){ return parseInt(songTime(), 10) || 4; }
/* 一行放几小节（工具栏可调） */
function barsPerRow(){ const v = parseInt(el('barsSel').value, 10); return (v >= 1) ? v : 4; }
function parenBeats(){ const v = parseFloat(el('rhythmSel').value); return (v>0) ? v : 0.5; }

function renderAll(){
  const tonic = currentKey();
  const opts = {
    showNames: el('showNames').checked,
    showFing: el('showFing').checked,
    parenBeats: parenBeats(),
    octShift: parseInt(el('octSel').value, 10),
    harmPc: currentHarmPc(),
    sameKey: el('harmSel').value === 'key',
    layout: currentLayout(),
    bpb: songBpb(),
    barsPerRow: barsPerRow()
  };
  allNotes = [];
  const r = renderInto(el('score'), tonic, opts);
  el('mKey').textContent = '1=' + KEY_NAME[tonic];
  el('mTime').textContent = songTime();
  el('mBpm').textContent = el('bpm').value;
  el('mBar').textContent = r.barCount;
  el('harmKeyName').textContent = KEY_NAME[opts.harmPc];
  // 对照区：同一串数字在另一个调号下的音名
  const cmp = el('cmpSel').value;
  const cbox = el('compare');
  if(cmp === ''){ cbox.classList.add('hidden'); }
  else{
    const cpc = parseInt(cmp,10);
    cbox.classList.remove('hidden');
    const linesOut = [];
    rows.forEach((row, ri) => {
      const names = [];
      row.forEach(cell => {
        if(cell.type === 'space') return;
        cell.notes.forEach(n => names.push(noteSpelled(n, cpc, opts.octShift)));
      });
      if(names.length) linesOut.push(`<div class="cline"><span class="ln">${ri+1}</span>${names.join(' · ')}</div>`);
    });
    cbox.innerHTML = `<div class="sheet-head"><div class="sheet-title" style="font-size:17px">同一串数字在 1=${KEY_NAME[cpc]} 下读作</div>
        <div class="meta"><div><b>1=${KEY_NAME[cpc]}</b></div><div style="max-width:420px;color:var(--sub)">数字（级数）不变，只是实际音高与音名变了</div></div></div>
      <div class="clines">${linesOut.join('')}</div>`;
  }
  buildFingTable();
  buildRef();
  buildLyrics();
}

/* 把一个音高拼成该调里的音名（升号优先，其次降号） */
function spellPc(pc, tonicPc){
  const scale = SCALE_LETTERS[tonicPc] || SCALE_LETTERS[0];
  const naturals = scale.filter(x => x[1] === 0);
  for(const [letter] of naturals){ if(LETTER_PC[letter] === pc) return letter; }
  for(const [letter] of naturals){ if((LETTER_PC[letter]+1)%12 === pc) return letter + '♯'; }
  for(const [letter] of naturals){ if((LETTER_PC[letter]+11)%12 === pc) return letter + '♭'; }
  return PC_NAME[pc];
}
function pitchName(midi, tonicPc){
  const pc = (midi%12+12)%12, oct = Math.floor(midi/12)-1;
  return spellPc(pc, tonicPc) + oct;
}
function buildFingTable(){
  const L = LAYOUTS[currentLayout()];
  const root = 60 + currentHarmPc();               // 该口琴 1 孔吹的音高
  let html = `<div class="frow fhead"><span>孔位</span><span>不按键</span><span>按键（深）</span><span>半键（半）</span></div>`;
  for(const hole of L.list){
    for(const type of [['blow','吹'],['draw','吸']]){
      const nat = root + hole[type[0]];
      html += `<div class="frow"><span class="fh">${hole.h} ${type[1]}</span>`
            + `<span>${pitchName(nat, currentHarmPc())}</span>`
            + `<span class="deep">${pitchName(nat+1, currentHarmPc())}</span>`
            + `<span class="half">${pitchName(nat-1, currentHarmPc())}</span></div>`;
    }
  }
  el('fingTable').innerHTML = html;
  el('fingTitle').textContent = KEY_NAME[currentHarmPc()] + ' 调口琴指法对照 · ' + L.label;
  el('fingHint').innerHTML = '变音键按到底＝<b class="deep">深</b>（该孔自然音升半音），按一半＝<b class="half">半</b>（簧片受压，音降半音）。'
    + (currentLayout()==='solo'
        ? ' 12 孔 Solo 布局，C 大调第一把位＝<b>1 吹 2 吸 3 吹 4 吸 5 吹 6 吸 7 吹</b>（口诀 135 吹 2467 吸）。'
        : ' 10 孔里希特布局，1 孔吹＝中音 C，吸 1＝D、吸 2＝G、吸 3＝B、吸 4＝D、吸 5＝F、吸 6＝A、吸 7＝B、吸 8＝D、吸 9＝F、吸 10＝A（2 吸与 3 吹同为 G，是里希特布局的固有特点）。');
  el('fingLegend').innerHTML = '<b>指法读法</b>：<span class="plain">吹3</span> 直接吹 · '
    + '<span class="deep">深吹3</span> 按住变音键，音升半音 · '
    + '<span class="half">半吹3</span> 半压变音键，音降半音 · '
    + '<span class="warn">—</span> 这把位实在吹不出的音'
    + '<br><b>谱面下方「指法」行</b>为了排得下，只写「吹3 / 吸3」这样的短写法，'
    + '按住变音键的用<span class="deep">蓝色</span>、半压的用<span class="half">橙色</span>标出来，鼠标停在音符上也有完整写法。';
}
function buildRef(){
  const s = window.CURRENT_SONG || {};
  el('ref').textContent = s.ref || '';
  el('refTitle').textContent = s.refTitle || '原版对照';
  const src = el('refSource');
  if(src) src.textContent = s.refSource || '';
}
function buildLyrics(){ el('lyrics').innerHTML = (window.CURRENT_SONG || {}).lyrics || ''; }

/* ============================ 播放 ============================ */
let ctx = null, playing = false, playTimer = null, playEls = [], activeOsc = [];
function stop(){
  playing = false;
  if(playTimer){ cancelAnimationFrame(playTimer); playTimer = null; }
  /* 关键：把已经排进音频时间线的振荡器掐掉，否则「停止」只是画面停，声音还在放 */
  activeOsc.forEach(o => { try{ o.stop(); }catch(e){} try{ o.disconnect(); }catch(e){} });
  activeOsc = [];
  playEls.forEach(e => e.classList.remove('playing'));
  playEls = [];
}
function play(){
  stop();
  if(!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
  if(ctx.state === 'suspended') ctx.resume();
  const bpm = parseInt(el('bpm').value, 10);
  const spb = 60/bpm;
  const seq = allNotes.filter(n => n.rec);          // 含休止，休止也占时间，节奏才准
  const t0 = ctx.currentTime + 0.12;
  let t = t0;
  const sounded = [];
  seq.forEach(n => {
    if(n.midi != null){
      const dur = Math.max(0.08, n.rec.dur * spb * 0.92);
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 440 * Math.pow(2, (n.midi - 69)/12);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.02);
      g.gain.setValueAtTime(0.22, t + dur*0.6);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(g).connect(ctx.destination);
      osc.start(t); osc.stop(t + dur + 0.05);
      activeOsc.push(osc);
      n.t0 = t; n.t1 = t + n.rec.dur * spb;
      sounded.push(n);
    }
    t += n.rec.dur * spb;
  });
  const end = t;
  playing = true;
  playEls = sounded.map(n => n.el).filter(Boolean);
  function tick(){
    if(!playing) return;
    const now = ctx.currentTime;
    let act = null;
    sounded.forEach(n => { if(now >= n.t0 && now < n.t1) act = n; });
    playEls.forEach(e => e.classList.remove('playing'));
    if(act && act.el){
      act.el.classList.add('playing');
      const box = act.el.closest('.sheet');
      if(box){
        const top = act.el.offsetTop, bot = top + act.el.offsetHeight;
        if(bot < box.scrollTop + 40 || top > box.scrollTop + box.clientHeight - 40)
          box.scrollTop = top - box.clientHeight/2;
      }
    }
    if(now > end + 0.15){ stop(); return; }
    playTimer = requestAnimationFrame(tick);
  }
  playTimer = requestAnimationFrame(tick);
}

/* ============================ 事件 ============================ */
['keySel','cmpSel','rhythmSel','harmSel','layoutSel','octSel','barsSel','showNames','showFing'].forEach(id => {
  el(id).addEventListener('change', () => { stop(); renderAll(); });
});
el('bpm').addEventListener('input', () => { el('bpmVal').textContent = el('bpm').value; el('mBpm').textContent = el('bpm').value; });
el('bpm').addEventListener('change', () => { stop(); });
el('play').addEventListener('click', () => { playing ? stop() : play(); });
el('stop').addEventListener('click', stop);
document.addEventListener('keydown', e => { if(e.code === 'Space' && e.target.tagName !== 'TEXTAREA'){ e.preventDefault(); playing ? stop() : play(); } });
el('editBtn').addEventListener('click', () => {
  const c = el('editCard');
  c.classList.toggle('hidden');
  if(!c.classList.contains('hidden')){ el('editor').value = rawText; el('editor').focus(); }
});
el('editor').addEventListener('input', () => {
  rawText = el('editor').value;
  rows = parseScore(rawText);
  stop(); renderAll();
});
el('printBtn').addEventListener('click', () => { stop(); window.print(); });
el('restore').addEventListener('click', () => {
  rawText = (window.CURRENT_SONG || {}).raw || '';
  el('editor').value = rawText;
  rows = parseScore(rawText);
  stop(); renderAll();
});

/* ============================ 初始化 ============================ */
(function init(){
  const s = window.CURRENT_SONG || {};
  rawText = s.raw || '';
  rows = parseScore(rawText);
  el('editor').value = rawText;
  if(s.key != null) el('keySel').value = String(s.key);
  if(s.bpm != null) el('bpm').value = String(s.bpm);
  if(s.harm) el('harmSel').value = s.harm;
  if(s.cmp != null) el('cmpSel').value = String(s.cmp);
  el('bpmVal').textContent = el('bpm').value;
  renderAll();
})();
