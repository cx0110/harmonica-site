/* 从 dwb2016.cn 抓简谱，转成本站的 raw 写法
   用法：node tools/import_dwb.js ode-to-joy happy-birthday
   输出的 raw 直接贴进 assets/songs.js；stat 是自检用的音数 / 小节数。

   dwb 的记谱约定：_ = 八分、* = 附点、' = 高八度、, = 低八度、- = 延 1 拍、| = 小节线
   本站记谱约定：  ( ) = 括号内按八分、. = 附点、' = 高八度、, = 低八度、- = 延 1 拍 */
const slugs = process.argv.slice(2);
if(!slugs.length){ console.error('用法：node tools/import_dwb.js <slug> [slug ...]'); process.exit(1); }

const NOTE_RE = /^([#b]?)([0-7])([._*',-]*)$/;

/* 解 HTML 实体：&#39; &#x2F; &amp; &lt; &gt; &nbsp; 等 */
function unescape(s){
  return s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
          .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
          .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
          .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
          .replace(/&nbsp;/g, ' ');
}

function convert(text){
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean);
  const scoreLines = lines.filter(l => /^[0-7#b| _*',().-]+$/.test(l) && /[0-7]/.test(l));
  const out = [];
  for(const line of scoreLines){
    const toks = line.split(/\s+/).filter(Boolean);
    const lineOut = [];
    let group = [];
    const flush = () => { if(group.length){ lineOut.push('(' + group.join(' ') + ')'); group = []; } };
    /* 减号要贴着数字写（2-），空格分隔本站解析器不认 */
    const addDash = () => {
      const last = lineOut[lineOut.length-1];
      if(last == null) return;
      if(last.startsWith('(')){
        const inner = last.slice(1,-1).split(' ');
        inner[inner.length-1] += '-';
        lineOut[lineOut.length-1] = '(' + inner.join(' ') + ')';
      } else lineOut[lineOut.length-1] = last + '-';
    };
    for(const tok of toks){
      if(/^\|+$/.test(tok)){ flush(); lineOut.push('|'); continue; }
      if(tok === '-'){ flush(); addDash(); continue; }   // dwb 里减号常写成独立一格
      const m = tok.match(NOTE_RE);
      if(!m){ flush(); lineOut.push(tok); continue; }
      const [, acc, digit, suf] = m;
      const eighth = suf.includes('_');
      let note = acc + digit;
      if(suf.includes('*')) note += '.';             // 附点
      if(suf.includes("'")) note += "'";              // 高八度
      if(suf.includes(',')) note += ',';              // 低八度
      const dash = (suf.match(/-/g) || []).length;
      if(eighth){ group.push(note); continue; }
      flush();
      note += '-'.repeat(dash);
      lineOut.push(note);
    }
    flush();
    out.push(lineOut.join(' '));
  }
  return out.join('\n');
}

/* 用本站的解析规则统计：音数、小节数、每小节拍数 */
function tokenize(raw){
  const toks = []; let depth = 0, cur = '';
  for(const ch of raw.replace(/\n/g, ' ')){
    if(ch === '('){ depth++; cur += ch; continue; }
    if(ch === ')'){ depth--; cur += ch; if(depth === 0){ toks.push(cur); cur = ''; } continue; }
    if(depth === 0 && /\s/.test(ch)){ if(cur){ toks.push(cur); cur = ''; } continue; }
    cur += ch;
  }
  if(cur) toks.push(cur);
  return toks;
}

function stats(raw){
  const tokens = tokenize(raw);
  const bars = [];
  let cur = 0, notes = 0;
  const dur = (t, base) => {
    let d = base;
    if(t.includes('.')) d *= 1.5;
    d += (t.match(/-/g) || []).length;
    return d;
  };
  for(const tok of tokens){
    if(/^\|+$/.test(tok)){ bars.push(+cur.toFixed(3)); cur = 0; continue; }
    if(tok.startsWith('(')){
      const inner = tok.slice(1, -1).split(' ').filter(Boolean);
      for(const t of inner){ cur += dur(t, 0.5); notes++; }
      continue;
    }
    cur += dur(tok, 1); notes++;
  }
  bars.push(+cur.toFixed(3));
  while(bars.length > 1 && bars[bars.length-1] === 0) bars.pop();   // 结尾的 || 不算一小节
  return {notes, bars: bars.length, perBar: bars};
}

for(const slug of slugs){
  const url = 'https://dwb2016.cn/music/score/' + slug;
  const res = await fetch(url);
  const html = await res.text();
  const pre = html.match(/<pre[^>]*ms-jianpu[^>]*>([\s\S]*?)<\/pre>/);
  const facts = html.match(/<ul[^>]*ms-facts[^>]*>([\s\S]*?)<\/ul>/);
  const titleM = html.match(/<title>([\s\S]*?)<\/title>/);
  if(!pre){ console.log('### ' + slug + ' 抓不到简谱 (' + res.status + ')'); continue; }
  const strip = s => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
  const jp = unescape(pre[1].replace(/<[^>]+>/g, ''));
  const raw = convert(jp);
  const st = stats(raw, 4);
  console.log('### ' + slug);
  console.log('URL    ' + url);
  console.log('TITLE  ' + (titleM ? strip(titleM[1]) : ''));
  console.log('FACTS  ' + (facts ? strip(facts[1]) : ''));
  console.log('STATS  ' + JSON.stringify(st));
  console.log('RAW');
  console.log(raw);
  console.log('');
}
