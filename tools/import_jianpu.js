#!/usr/bin/env node
/* 从 jianpu.space 抓简谱 → 转成本站 assets/songs.js 的 raw
 *
 * 用法：
 *   node tools/import_jianpu.js 79                 # 打印解析结果
 *   node tools/import_jianpu.js 79 --emit          # 打印可直接粘进 songs.js 的对象
 *   node tools/import_jianpu.js 79 --raw           # 只打印 raw
 *
 * 源站记谱（见其 /javascripts/je.js）：
 *   _  八分音符          =  十六分音符        -  增时线（每个再加一份时值）
 *   .  附点              '  高八度            ,  低八度
 *   #/b 升降号           |  小节线            0  休止
 *   /key(C4)  调号       ｂｐｍ120  速度       L:  歌词
 */
const {execFile} = require('child_process');

/* 先看本地缓存（/tmp/jp/jp_<id>.html），没有再联网 —— 避免重复抓同一页被限流 */
function fetchPage(id){
  const fs = require('fs');
  const cache = `/tmp/jp/jp_${id}.html`;
  if(fs.existsSync(cache)){
    const html = fs.readFileSync(cache, 'utf8');
    if(html.includes('jianpuOut')) return Promise.resolve(html);
  }
  const url = `https://jianpu.space/zh-tw/songList/${id}`;
  return new Promise((resolve, reject) => {
    execFile('curl', ['-sS', '--max-time', '20', '-A',
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      url], {maxBuffer: 16 << 20, encoding: 'utf8'}, (err, stdout) => {
      if(err) return reject(err);
      if(!stdout || !stdout.includes('jianpuOut')) return reject(new Error('页面里没有 jianpuOut：' + url));
      resolve(stdout);
    });
  });
}

const ENT = {'&#39;':"'", '&#x2F;':'/', '&amp;':'&', '&lt;':'<', '&gt;':'>', '&quot;':'"', '&#x27;':"'"};
function unescapeHTML(s){
  return s.replace(/&#x?[0-9a-fA-F]+;|&(?:amp|lt|gt|quot);/g, m => ENT[m] || m)
          .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(+d))
          .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function extract(html){
  const box = /id="jianpuOut"[^>]*>([\s\S]*?)<\/div>/.exec(html);
  if(!box) throw new Error('找不到 div#jianpuOut');
  const text = unescapeHTML(box[1].replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ''));
  const title = (/<h1[^>]*>([\s\S]*?)<\/h1>/.exec(html) || [,''])[1].replace(/<[^>]+>/g, '').replace(/^歌曲\s*/, '').trim();
  const singer = (/歌手[：:]\s*([^<]+)/.exec(html) || [,''])[1].trim();
  const lang = (/語言[：:]\s*([^<]+)/.exec(html) || [,''])[1].trim();
  return {text, title, singer, lang};
}

/* ---------- 解析源站文本 ---------- */
function parseSource(text){
  const bars = [];
  let key = null, bpm = null;
  let syl = [], curLyric = null;
  const flush = () => { if(syl.length){ bars.push({syl, lyrics: curLyric}); syl = []; } };

  for(const raw of text.split('\n')){
    const line = raw.trim();
    if(!line) continue;
    if(line.startsWith('L:')){ curLyric = line.slice(2).trim(); continue; }

    const mKey = /^\/key\(([A-Ga-g])([#b]?)(\d?)\)/.exec(line);
    if(mKey){
      const p = {C:0, D:2, E:4, F:5, G:7, A:9, B:11}[mKey[1].toUpperCase()];
      const acc = mKey[2] === '#' ? 1 : mKey[2] === 'b' ? -1 : 0;
      const oct = mKey[3] === '' ? (['G','A','B'].includes(mKey[1].toUpperCase()) ? 3 : 4) : +mKey[3];
      key = {pc: ((p + acc) % 12 + 12) % 12, oct};
      continue;
    }
    const mBpm = /^[ｂＢ]\s*[ｐＰ]\s*[ｍＭ]\s*([\d.]+)/.exec(line);
    if(mBpm){ bpm = Math.round(parseFloat(mBpm[1])); continue; }
    if(!/[0-7]/.test(line)) continue;            // 没有数字的忽略（说明、标题等）

    let i = 0;
    while(i < line.length){
      const ch = line[i];
      if(ch === '|'){ flush(); i++; continue; }
      if(/\s/.test(ch)){ i++; continue; }

      /* 独立的 - ：源站用它当「延音占位」，时值加在上一个音上（不产生新音）
       * 一个 - 加一拍；后面跟 _ 则减半（-_ 加半拍），-- 加两拍。 */
      if(ch === '-'){
        let mul = 0;
        while(line[i] === '-'){ mul++; i++; }
        let t = 0;
        while(line[i] === '='){ t += 2; i++; }
        if(line[i] === '_'){ t += 1; i++; }
        while(line[i] === '.'){ i++; }
        const dur = mul * Math.pow(0.5, t);
        const last = syl[syl.length - 1];
        if(last) last.hold = (last.hold || 0) + dur;
        continue;
      }

      let acc = '';
      while(i < line.length && (line[i] === '#' || line[i] === 'b' || line[i] === 'n')){
        acc = line[i] === 'n' ? 'n' : acc + line[i];
        i++;
      }
      if(i >= line.length || !/[0-7]/.test(line[i])){ i++; continue; }
      const digit = +line[i]; i++;
      let oct = 0, type = 0, dash = 0, dots = 0;
      while(i < line.length && (line[i] === "'" || line[i] === ',')){ oct += line[i] === "'" ? 1 : -1; i++; }   // 先八度
      if(line[i] === '-'){                       // 再时值：5- 增时线
        let mul = 1;
        while(line[i] === '-'){ mul += 1; i++; }
        dash = mul - 1;
      } else {
        while(line[i] === '='){ type += 2; i++; }
        if(line[i] === '_'){ type += 1; i++; }
      }
      while(line[i] === '.'){ dots++; i++; }     // 最后附点
      syl.push({digit, acc, oct, type, dash, dots, hold: 0});
    }
    flush();
  }
  return {bars, key, bpm};
}

/* ---------- 转成本站 raw ----------
 * 时值用 @<拍数> 精确写出（0.25=十六分、0.5=八分、1=四分…），
 * 增时线 - 与附点 . 已被吸收进 @，不再另写，保证与源站节奏逐拍一致。
 */
function beatOf(n){
  // 基础时值（含增时线与附点）+ 独立 '-' 占位带来的额外拍数（hold 是绝对拍数）
  return Math.pow(0.5, n.type) * (1 + n.dash) * (2 - Math.pow(0.5, n.dots)) + (n.hold || 0);
}
function fmt(t){ return String(+t.toFixed(4)); }

function toRaw(parsed){
  const out = [];
  for(const section of parsed.bars){
    const toks = section.syl.map(n => {
      let s = (n.digit === 0 || n.acc === 'n' ? '' : n.acc) + n.digit;
      if(n.oct > 0) s += "'".repeat(n.oct);
      if(n.oct < 0) s += ','.repeat(-n.oct);
      const b = beatOf(n);
      if(Math.abs(b - 1) > 1e-6) s += '@' + fmt(b);
      return s;
    });
    if(toks.length) out.push(toks.join(' '));
  }
  return out.join(' | ');
}

/* ---------- 统计 ---------- */
function stats(parsed){
  const bars = parsed.bars.map(s => {
    let beats = 0;
    for(const n of s.syl){
      beats += beatOf(n);
    }
    return {n: s.syl.length, beats: +beats.toFixed(3)};
  });
  return {bars: bars.length, notes: parsed.bars.reduce((a, s) => a + s.syl.length, 0), barBeats: bars.map(b => b.beats)};
}

module.exports = {fetchPage, extract, parseSource, toRaw, stats};

if(require.main === module){
  const id = process.argv[2];
  if(!id){ console.error('用法: node tools/import_jianpu.js <songId> [--emit|--raw]'); process.exit(1); }
  fetchPage(id).then(html => {
    const {text, title, singer, lang} = extract(html);
    const parsed = parseSource(text);
    const st = stats(parsed);
    if(process.argv.includes('--raw')){ console.log(toRaw(parsed)); return; }
    console.log(`《${title}》 ${singer} ${lang}`);
    console.log(`调号: ${parsed.key ? parsed.key.pc : '?'} 八度 ${parsed.key ? parsed.key.oct : '?'}  BPM: ${parsed.bpm || '?'}`);
    console.log(`小节: ${st.bars}  音数: ${st.notes}`);
    console.log('每小节拍数:', st.barBeats.join(' '));
    if(process.argv.includes('--emit')){
      console.log('\n---- raw ----\n' + toRaw(parsed));
      console.log('\n---- 歌词首句 ----\n' + (parsed.bars[0] && parsed.bars[0].lyrics || ''));
    }
  }).catch(e => { console.error('失败:', e.message); process.exit(1); });
}
