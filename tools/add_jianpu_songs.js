#!/usr/bin/env node
/* 从 jianpu.space 抓谱 → 直接生成可粘进 assets/songs.js 的条目
 *
 * 用法: node tools/add_jianpu_songs.js <id>[:tag] ...
 *   node tools/add_jianpu_songs.js 112 79 651455a390e1087b5a0c2c4f
 *
 * 音高换算：本站 notePitch = 60 + keyPc + MAJ[级数] + 升降 + oct*12
 * 源站 /key(Xn) 的 n 只决定源记谱的绝对八度；这里统一按「本站 key=源调号」
 * 渲染后计算实际音域，再挑整体八度平移，把音域压进 60(C4)–86(D6)。
 */
const {fetchPage, extract, parseSource} = require('./import_jianpu.js');

const MAJ = {1:0, 2:2, 3:4, 4:5, 5:7, 6:9, 7:11};
const LOW = 60, HIGH = 96;   // 12 孔半音阶实际音域 C4–C7
const ACC = {'#':1, 'b':-1, '##':2, 'bb':-2, '':0, 'n':0};

const tagOf = {
  '6666bf5f1e85a6493d60e8b8': ['流行金曲', '热血'],
  '651455a390e1087b5a0c2c4f': ['流行金曲', '周杰伦'],
  '650f084690e1087b5a0c2c45': ['流行金曲', '周杰伦'],
  '654a62cfbbc8d3f848b6a70f': ['流行金曲', '怀旧'],
  '112': ['流行金曲', '励志'],
  '87': ['流行金曲', '五月天'],
  '643b8ac73ac403ab8420f6c8': ['流行金曲', '林俊杰'],
  '65086cad90e1087b5a0c2c35': ['流行金曲', '周杰伦'],
  '636e77e15f5c0ffe94aec4f2': ['流行金曲', '五月天'],
  '63552d766e8f5d98d60ff1ec': ['流行金曲', '怀旧'],
  '83': ['流行金曲', '梁静茹'],
  '68c6faf98989a2a93c94ae74': ['流行金曲', '邓紫棋'],
  '64a59a633ec51ba7274d31f3': ['流行金曲', '邓紫棋'],
  '65df55bc2cce837239c1fbe2': ['流行金曲'],
  '79': ['流行金曲', '卢广仲'],
};

function beats(n){
  return Math.pow(0.5, n.type) * (1 + n.dash) * (2 - Math.pow(0.5, n.dots)) + (n.hold || 0);
}
function fmt(t){ return String(+t.toFixed(4)); }

function siteMidi(n, keyPc, shift){
  return 60 + keyPc + MAJ[n.digit] + (ACC[n.acc] || 0) + (n.oct + shift) * 12;
}

function chooseShift(notes, keyPc){
  let best = 0, bestScore = -1e9;
  for(let k = -2; k <= 2; k++){
    const vs = notes.map(n => siteMidi(n, keyPc, k));
    const inside = vs.filter(v => v >= LOW && v <= HIGH).length / vs.length;
    const over = Math.max(0, Math.max(...vs) - HIGH), under = Math.max(0, LOW - Math.min(...vs));
    const score = inside * 100 - over * 4 - under * 4 - Math.abs(k) * 0.5;
    if(score > bestScore){ bestScore = score; best = k; }
  }
  return best;
}

function emitRaw(parsed, shift){
  const lines = [];
  for(const bar of parsed.bars){
    const toks = bar.syl.map(n => {
      let s = (n.digit === 0 || n.acc === 'n' ? '' : n.acc) + n.digit;
      const oct = n.oct + shift;
      if(oct > 0) s += "'".repeat(oct);
      if(oct < 0) s += ','.repeat(-oct);
      const b = beats(n);
      if(Math.abs(b - 1) > 1e-6) s += '@' + fmt(b);
      return s;
    });
    if(toks.length) lines.push(toks.join(' '));
  }
  return lines;
}

function bpmOf(parsed){
  return parsed.bpm || null;
}

(async () => {
  const out = [];
  for(const arg of process.argv.slice(2)){
    const id = arg.split(':')[0];
    try{
      const html = await fetchPage(id);
      const {text, title, singer, lang} = extract(html);
      const parsed = parseSource(text);
      if(!parsed.bars.length || parsed.key == null){ console.log(`// ${id} 跳过：无谱或无调号`); continue; }
      const keyPc = parsed.key.pc;
      const notes = parsed.bars.flatMap(b => b.syl).filter(n => n.digit);
      const shift = chooseShift(notes, keyPc);
      const vs = notes.map(n => siteMidi(n, keyPc, shift));
      const rawLines = emitRaw(parsed, shift);
      const totalBars = rawLines.length;
      const notesN = notes.length;

      const slug = id.length > 12 ? 'jp' + id.slice(0, 8) : 'jp' + id;
      const tags = tagOf[id] || ['流行金曲'];
      const bpm = bpmOf(parsed) || 80;

      out.push(`  /* ${title} · ${singer || '—'} · ${lang || ''} — 谱源 jianpu.space/${id} */
  {
    id: ${JSON.stringify(slug)},
    title: ${JSON.stringify(title)},
    artist: ${JSON.stringify(singer || '佚名')},
    credits: '简谱来源：簡譜空間（jianpu.space）',
    key: ${keyPc},
    bpm: ${bpm},
    cmp: null,
    harm: 'key',
    time: '4/4',
    loose: true,
    tags: ${JSON.stringify(tags)},
    alias: [${JSON.stringify(singer || '')}],
    raw: \`${rawLines.join('\n')}\`,
    info: [
      '这首谱转自 <a href="https://jianpu.space/zh-tw/songList/${id}" target="_blank" rel="noopener">簡譜空間</a>，只作个人练习用；版权归词曲作者与演唱者所有。',
      '共 ${totalBars} 小节、${notesN} 个音。'
    ]
  },`);
      console.log(`// ${title}  ${singer}  key=${keyPc} 移${shift} 八度  音域 ${Math.min(...vs)}–${Math.max(...vs)}  小节${totalBars} 音${notesN}`);
    }catch(e){ console.log(`// ${id} 失败: ${e.message}`); }
  }
  console.log('\n' + out.join('\n'));
})();
