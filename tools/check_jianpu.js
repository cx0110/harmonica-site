#!/usr/bin/env node
/* 批量体检 jianpu.space 的候选曲：小节是否规整 4 拍、音域是否适合 12 孔半音阶口琴（C4–D6）
 * 用法: node tools/check_jianpu.js <id> [id...]
 */
const {fetchPage, extract, parseSource, stats, toRaw} = require('./import_jianpu.js');

const MAJ = {1:0, 2:2, 3:4, 4:5, 5:7, 6:9, 7:11};

function noteMidi(n, keyPc){
  if(!n.digit) return null;
  const acc = n.acc === '#' ? 1 : n.acc === 'b' ? -1 : n.acc === '##' ? 2 : n.acc === 'bb' ? -2 : 0;
  return 60 + keyPc + MAJ[n.digit] + acc + n.oct * 12;
}

function shiftMarks(syl, k){
  if(k === 0) return syl;
  return syl.map(n => ({...n, oct: n.oct + k}));
}

(async () => {
  for(const id of process.argv.slice(2)){
    try{
      const html = await fetchPage(id);
      const {text, title, singer} = extract(html);
      const parsed = parseSource(text);
      const st = stats(parsed);
      if(!parsed.bars.length){ console.log(`${id.padEnd(28)} ${(title||'').padEnd(14)} 无谱`); continue; }

      const notes = parsed.bars.flatMap(b => b.syl).filter(n => n.digit);
      const keyPc = parsed.key ? parsed.key.pc : 0;
      const octBase = parsed.key ? parsed.key.oct : 4;
      // 源 key 八度与本站 60+pc 的差
      const keyShift = (octBase - 4);
      const midis0 = notes.map(n => noteMidi(n, keyPc) + keyShift * 12).filter(v => v != null);
      const lo0 = Math.min(...midis0), hi0 = Math.max(...midis0);

      // 找一个整体八度平移，让音域最贴合 60..86
      let best = 0, bestScore = -1e9;
      for(let k = -2; k <= 2; k++){
        const lo = lo0 + k * 12, hi = hi0 + k * 12;
        const inside = midis0.filter(m => { const v = m + k * 12; return v >= 60 && v <= 86; }).length / midis0.length;
        const score = inside * 100 - Math.max(0, 60 - lo) * 3 - Math.max(0, hi - 86) * 3 - Math.abs(k);
        if(score > bestScore){ bestScore = score; best = k; }
      }

      const barBeats = st.barBeats;
      const full = barBeats.filter(b => Math.abs(b - 4) < 1e-6).length;
      const near = barBeats.filter(b => Math.abs(b - 4) < 0.51).length;
      console.log(`${id.padEnd(28)} ${(title || '').slice(0,14).padEnd(15)} ${(singer||'').slice(0,6).padEnd(7)} key=${keyPc}${parsed.bpm?' bpm'+parsed.bpm:''} 小节${st.bars} 音${st.notes} | 整4拍 ${full}/${st.bars} 近4拍 ${near}/${st.bars} | 音域 ${lo0}–${hi0} -> 建议移 ${best} 八度 = ${lo0+best*12}–${hi0+best*12}`);
    }catch(e){ console.log(`${id.padEnd(28)} 失败: ${e.message}`); }
  }
})();
