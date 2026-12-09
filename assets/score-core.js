/* ============================================================
   口琴简谱核心（无 DOM）
   ------------------------------------------------------------
   把 assets/songs.js 里的 raw 记谱转成 jpFun 源码，并算音名 / 指法。
   浏览器里挂在 window.ScoreCore；node 里可以直接 require（自检脚本用）。
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ScoreCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  /* ============================ 常量 ============================ */
  const MAJ = { 1: 0, 2: 2, 3: 4, 4: 5, 5: 7, 6: 9, 7: 11 };
  const LETTER_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const PC_NAME = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
  /* 每个主音（1=X）的大调音名字母与调号内升降号 —— 简谱的度数音名由此推出 */
  const SCALE_LETTERS = {
    0: [['C', 0], ['D', 0], ['E', 0], ['F', 0], ['G', 0], ['A', 0], ['B', 0]],
    1: [['C', 1], ['D', 1], ['E', 1], ['F', 1], ['G', 1], ['A', 1], ['B', 1]],
    2: [['D', 0], ['E', 0], ['F', 1], ['G', 0], ['A', 0], ['B', 0], ['C', 1]],
    3: [['E', -1], ['F', 0], ['G', 0], ['A', -1], ['B', -1], ['C', 0], ['D', 0]],
    4: [['E', 0], ['F', 1], ['G', 1], ['A', 0], ['B', 0], ['C', 1], ['D', 1]],
    5: [['F', 0], ['G', 0], ['A', 0], ['B', -1], ['C', 0], ['D', 0], ['E', 0]],
    6: [['F', 1], ['G', 1], ['A', 1], ['B', 0], ['C', 1], ['D', 1], ['E', 1]],
    7: [['G', 0], ['A', 0], ['B', 0], ['C', 0], ['D', 0], ['E', 0], ['F', 1]],
    8: [['A', -1], ['B', -1], ['C', -1], ['D', -1], ['E', -1], ['F', 0], ['G', 0]],
    9: [['A', 0], ['B', 0], ['C', 1], ['D', 0], ['E', 0], ['F', 1], ['G', 1]],
    10: [['B', -1], ['C', 0], ['D', 0], ['E', -1], ['F', 0], ['G', 0], ['A', 0]],
    11: [['B', 0], ['C', 1], ['D', 1], ['E', 0], ['F', 1], ['G', 1], ['A', 1]]
  };
  const TONIC_LETTER = { 0: 'C', 1: 'C', 2: 'D', 3: 'E', 4: 'E', 5: 'F', 6: 'F', 7: 'G', 8: 'G', 9: 'A', 10: 'B', 11: 'B' };
  const KEY_NAME = { 0: 'C', 1: 'C♯', 2: 'D', 3: 'E♭', 4: 'E', 5: 'F', 6: 'F♯', 7: 'G', 8: 'G♯', 9: 'A', 10: 'B♭', 11: 'B' };
  const KEY_ASCII = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'G#', 'A', 'Bb', 'B'];

  /* 半音阶口琴布局：按孔位列出「吹 / 吸」相对「1 孔吹」的半音数 */
  const LAYOUTS = {
    solo: {
      label: '12 孔 Solo（135 吹 2467 吸）',
      holes: 12,
      list: [
        { h: 1, blow: 0, draw: 2 }, { h: 2, blow: 4, draw: 5 }, { h: 3, blow: 7, draw: 9 },
        { h: 4, blow: 12, draw: 11 }, { h: 5, blow: 16, draw: 14 }, { h: 6, blow: 19, draw: 17 },
        { h: 7, blow: 24, draw: 21 }, { h: 8, blow: 28, draw: 23 }, { h: 9, blow: 31, draw: 26 },
        { h: 10, blow: 36, draw: 29 }, { h: 11, blow: 40, draw: 33 }, { h: 12, blow: 43, draw: 35 }
      ]
    },
    richter: {
      label: '10 孔里希特（Richter）',
      holes: 10,
      list: [
        { h: 1, blow: 0, draw: 2 }, { h: 2, blow: 4, draw: 7 }, { h: 3, blow: 7, draw: 11 },
        { h: 4, blow: 12, draw: 14 }, { h: 5, blow: 16, draw: 17 }, { h: 6, blow: 19, draw: 21 },
        { h: 7, blow: 24, draw: 23 }, { h: 8, blow: 28, draw: 26 }, { h: 9, blow: 31, draw: 29 },
        { h: 10, blow: 36, draw: 33 }
      ]
    }
  };
  const MODE_TAG = { plain: '', deep: '深', half: '半' };
  const PAREN_COLOR = '#8c8c8c';

  /* ============================ 解析 ============================ */
  function parseScore(text) {
    const lines = String(text || '').replace(/\r/g, '').split('\n');
    const rows = [];
    for (const raw of lines) {
      const s = raw.replace(/（/g, '(').replace(/）/g, ')').trim();
      if (!s) continue;
      const row = [];
      let i = 0;
      while (i < s.length) {
        const c = s[i];
        if (c === ' ') { i++; continue; }
        if (c === '|') { row.push({ type: 'bar' }); i++; continue; }
        if (c === '(') {
          i++;
          const g = [];
          while (i < s.length && s[i] !== ')') {
            const n = readNote(s, i);
            if (n.note) { g.push(n.note); i = n.next; } else i++;
          }
          i++;
          row.push({ type: 'group', notes: g, paren: true });
          continue;
        }
        if (c === ')') { i++; continue; }
        const n = readNote(s, i);
        if (n.note) { row.push({ type: 'note', notes: [n.note], paren: false }); i = n.next; }
        else i++;
      }
      if (row.length) rows.push(row);
    }
    return rows;
  }

  function readNote(s, i) {
    let j = i, acc = '';
    while (j < s.length && (s[j] === '#' || s[j] === 'b')) { acc += s[j]; j++; }
    if (j < s.length && s[j] >= '1' && s[j] <= '7') {
      const digit = +s[j]; j++;
      let oct = 0, dash = 0, dot = false, us = 0, abs = 0;
      while (j < s.length) {
        if (s[j] === '.') { dot = true; j++; }
        else if (s[j] === "'" || s[j] === '·') { oct++; j++; }
        else if (s[j] === ',') { oct--; j++; }
        else if (s[j] === '-') { dash++; j++; }
        else if (s[j] === '_') { us++; j++; }
        else if (s[j] === '@') {
          let k = j + 1, t = '';
          while (k < s.length && /[0-9.]/.test(s[k])) { t += s[k]; k++; }
          if (t) { abs = parseFloat(t); j = k; } else j++;
        }
        else break;
      }
      return { note: { digit, acc, oct, dash, dot, f: Math.pow(0.5, us), abs, rest: false }, next: j };
    }
    if (j < s.length && s[j] === '0') {
      j++;
      let dash = 0, dot = false, us = 0, abs = 0;
      while (j < s.length) {
        if (s[j] === '.') { dot = true; j++; }
        else if (s[j] === '-') { dash++; j++; }
        else if (s[j] === '_') { us++; j++; }
        else if (s[j] === '@') {
          let k = j + 1, t = '';
          while (k < s.length && /[0-9.]/.test(s[k])) { t += s[k]; k++; }
          if (t) { abs = parseFloat(t); j = k; } else j++;
        }
        else break;
      }
      return { note: { digit: 0, acc: '', oct: 0, dash, dot, f: Math.pow(0.5, us), abs, rest: true }, next: j };
    }
    return { note: null, next: j };
  }

  /* 把解析结果摊平成时间轴：note（含时长、小节标记）与 bar 事件 */
  function buildFlat(rows, parenBeats) {
    const out = [];
    let beat = 0;
    for (let li = 0; li < rows.length; li++) {
      const row = rows[li];
      for (const cell of row) {
        if (cell.type === 'bar') { out.push({ type: 'bar', beat }); continue; }
        cell.notes.forEach(function (n, idx) {
          let dur = (cell.paren ? (parenBeats || 0.5) : 1) * (n.f || 1);
          if (n.abs) dur = n.abs;
          if (n.dot) dur *= 1.5;
          if (n.dash) dur += n.dash;
          out.push({
            type: 'note', n, beat, dur, paren: !!cell.paren, idx, line: li,
            gfirst: cell.paren && idx === 0,
            glast: cell.paren && idx === cell.notes.length - 1
          });
          beat += dur;
        });
      }
    }
    return out;
  }

  /* ============================ 音高 ============================ */
  function notePitch(n, tonicPc, octShift) {
    if (n.rest) return null;
    let semi = MAJ[n.digit];
    if (n.acc === '#') semi++;
    if (n.acc === 'b') semi--;
    return 60 + tonicPc + semi + n.oct * 12 + octShift * 12;
  }
  function accOffset(n) { return n.acc === '#' ? 1 : (n.acc === 'b' ? -1 : 0); }
  function accMark(v) {
    if (v === 0) return '';
    if (v === 1) return '♯';
    if (v === -1) return '♭';
    if (v === 2) return '𝄪';
    if (v === -2) return '𝄫';
    return v > 0 ? '♯'.repeat(v) : '♭'.repeat(-v);
  }
  function noteOctave(n, tonicPc) {
    const scale = SCALE_LETTERS[tonicPc];
    const letter = scale[n.digit - 1][0];
    const L = 'CDEFGAB'.indexOf(letter), T = 'CDEFGAB'.indexOf(TONIC_LETTER[tonicPc]);
    const steps = (L === T) ? 0 : (L < T ? 1 : 0);
    return 4 + steps + n.oct;
  }
  function noteWritten(n, tonicPc) {
    if (n.rest) return '—';
    const pair = SCALE_LETTERS[tonicPc][n.digit - 1];
    return pair[0] + accMark(pair[1] + accOffset(n)) + noteOctave(n, tonicPc);
  }
  function noteSpelled(n, tonicPc, octShift) {
    if (n.rest) return '—';
    const pair = SCALE_LETTERS[tonicPc][n.digit - 1];
    const total = pair[1] + accOffset(n);
    const oct = noteOctave(n, tonicPc) + (octShift | 0);
    if (total === 2 || total === -2) {
      const midi = notePitch(n, tonicPc, octShift);
      const pc = ((midi % 12) + 12) % 12;
      return spellPc(pc, tonicPc) + oct;
    }
    return pair[0] + accMark(total) + oct;
  }
  function pitchName(midi, tonicPc) {
    const pc = ((midi % 12) + 12) % 12, oct = Math.floor(midi / 12) - 1;
    return spellPc(pc, tonicPc) + oct;
  }
  function soundingName(midi) {
    if (midi == null) return '';
    const pc = ((midi % 12) + 12) % 12;
    return PC_NAME[pc] + (Math.floor(midi / 12) - 1);
  }
  function splitSpelling(name) {
    const m = /^([A-G])(♯|♭)?/.exec(name || '');
    return m ? { letter: m[1], acc: m[2] || '' } : { letter: '', acc: '' };
  }
  function scaleName(harmPc, pc) {
    const scale = SCALE_LETTERS[harmPc] || SCALE_LETTERS[0];
    for (const pair of scale) {
      if ((((LETTER_PC[pair[0]] + pair[1]) % 12) + 12) % 12 === pc) return pair[0] + accMark(pair[1]);
    }
    const BASE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
    for (const L of BASE) if (LETTER_PC[L] === pc) return L;
    for (const L of BASE) if ((LETTER_PC[L] + 1) % 12 === pc) return L + '♯';
    for (const L of BASE) if ((LETTER_PC[L] + 11) % 12 === pc) return L + '♭';
    return PC_NAME[pc];
  }
  /* 把一个音高拼成该调里的音名（升号优先，其次降号） */
  function spellPc(pc, tonicPc) {
    const scale = SCALE_LETTERS[tonicPc] || SCALE_LETTERS[0];
    const naturals = scale.filter(function (x) { return x[1] === 0; });
    for (const pair of naturals) { if (LETTER_PC[pair[0]] === pc) return pair[0]; }
    for (const pair of naturals) { if ((LETTER_PC[pair[0]] + 1) % 12 === pc) return pair[0] + '♯'; }
    for (const pair of naturals) { if ((LETTER_PC[pair[0]] + 11) % 12 === pc) return pair[0] + '♭'; }
    return PC_NAME[pc];
  }
  const CHROMATIC = [
    ['C'], ['C♯', 'D♭'], ['D'], ['D♯', 'E♭'], ['E'], ['F'],
    ['F♯', 'G♭'], ['G'], ['G♯', 'A♭'], ['A'], ['A♯', 'B♭'], ['B']
  ];
  function pcSpellings(pc) { return CHROMATIC[((pc % 12) + 12) % 12]; }

  /* ============================ 指法 ============================ */
  function fingering(midi, harmPc, sameKey, layoutKey, targetName) {
    if (midi == null) return null;
    const L = LAYOUTS[layoutKey] || LAYOUTS.solo;
    const root = 60 + harmPc;
    const shifts = sameKey ? [0, -12, 12] : [0];
    const tgt = splitSpelling(targetName);
    const modeRank = tgt.acc === '♯' ? { plain: 0, deep: 1, half: 2 }
      : tgt.acc === '♭' ? { half: 0, plain: 1, deep: 2 }
        : { plain: 0, half: 1, deep: 2 };
    const cands = [];
    for (const hole of L.list) {
      for (const type of ['blow', 'draw']) {
        const o = hole[type], cn = type === 'blow' ? '吹' : '吸';
        for (const sh of shifts) {
          const natural = root + o + sh;
          const natPc = ((natural % 12) + 12) % 12;
          const names = { plain: pcSpellings(natPc), deep: pcSpellings(natPc + 1), half: pcSpellings(natPc - 1) };
          const hits = { plain: natural === midi, deep: natural + 1 === midi, half: natural - 1 === midi };
          for (const mode of ['plain', 'deep', 'half']) {
            if (!hits[mode]) continue;
            const match = names[mode].some(function (nm) { return nm === tgt.letter + tgt.acc; });
            cands.push({ type: cn, hole: hole.h, mode, match: match ? 0 : 1, rank: modeRank[mode], sh: Math.abs(sh), o });
          }
        }
      }
    }
    if (!cands.length) return { type: '—', hole: null, mode: 'none', warn: true };
    cands.sort(function (a, b) {
      return a.match - b.match || a.rank - b.rank || a.sh - b.sh || a.o - b.o || a.hole - b.hole;
    });
    const c = cands[0];
    return { type: c.type, hole: c.hole, mode: c.mode, warn: false };
  }
  function fingLabel(fg) {
    if (!fg || !fg.hole) return '—';
    return (MODE_TAG[fg.mode] || '') + fg.type + fg.hole;
  }
  function fingCell(fg) {
    if (!fg || !fg.hole) return '—';
    return fg.type + fg.hole;
  }

  /* ============================ 时值 → jpFun 写法 ============================ */
  const EPS = 1e-6;
  function encodeDuration(dur) {
    const dashes = [];
    if (dur < 1 - EPS) {
      const table = [[0.5, 1], [0.25, 2], [0.125, 3], [0.0625, 4]];
      for (const item of table) {
        const v = item[0], k = item[1];
        if (Math.abs(dur - v) < EPS) return { noteSuffix: '/'.repeat(k), dashes };
        if (Math.abs(dur - v * 1.5) < EPS) return { noteSuffix: '/'.repeat(k) + '.', dashes };
      }
      return { noteSuffix: '', dashes, warn: true };
    }
    const k = Math.floor(dur + EPS);
    const r = +(dur - k).toFixed(6);
    for (let i = 0; i < k - 1; i++) dashes.push('-');
    if (r === 0) return { noteSuffix: '', dashes };
    if (r === 0.5) return { noteSuffix: '.', dashes };
    const frac = { 0.0625: '-////', 0.125: '-///', 0.25: '-//', 0.375: '-//.', 0.75: '-/.' };
    if (frac[r] !== undefined) { dashes.push(frac[r]); return { noteSuffix: '', dashes }; }
    return { noteSuffix: '', dashes, warn: true };
  }

  function parseTime(time) {
    const t = String(time || '4/4').replace(/\s/g, '');
    const m = /^([1-9][0-9]?)\/([1-9][0-9]?)$/.exec(t);
    if (!m) return { num: 4, den: 4 };
    return { num: +m[1], den: +m[2] };
  }

  /* 给时间轴上的音符补上 midi / 音名 / 指法 */
  function annotate(flat, opts) {
    return flat.map(function (e) {
      if (e.type !== 'note') return e;
      if (e.n.rest) {
        return Object.assign({}, e, { midi: null, named: '—', written: '—', fg: null });
      }
      const midi = notePitch(e.n, opts.keyIndex | 0, opts.octShift | 0);
      const named = noteSpelled(e.n, opts.keyIndex | 0, opts.octShift | 0);
      const written = noteWritten(e.n, opts.keyIndex | 0);
      const fg = fingering(midi, opts.harmPc == null ? 0 : opts.harmPc, !!opts.sameKey,
        opts.layout === 'richter' ? 'richter' : 'solo', named);
      return Object.assign({}, e, { midi, named, written, fg });
    });
  }

  function octSuffix(oct) {
    return oct > 0 ? "'".repeat(oct) : oct < 0 ? ','.repeat(-oct) : '';
  }

  /* ============================ raw → jpFun 源码 ============================ */
  /* opts: keyIndex, bpm, time, barsPerRow, octShift, harmPc, sameKey,
           layout, showFing, showNames, width */
  function buildScore(flat, opts) {
    const meter = parseTime(opts.time);
    const bpb = 4 * meter.num / meter.den;
    const barsPerRow = Math.max(1, opts.barsPerRow | 0 || 4);
    const tieCalls = [];
    const labelSystem = {};
    let barCount = 0;

    const annotated = annotate(flat, opts);
    const noteEntries = annotated.filter(function (e) { return e.type === 'note'; });
    const hasRawBars = annotated.some(function (e) { return e.type === 'bar'; });

    /* 每行是一个独立的 N:/L: 块，块之间空一行 —— 这是 jpFun 的换行方式（空行 = @br） */
    const systems = [{ n: [], fing: [], names: [], rels: [] }];
    let sysIndex = 0;
    function cur() { return systems[sysIndex]; }
    function newSystem() {
      systems.push({ n: [], fing: [], names: [], rels: [] });
      sysIndex = systems.length - 1;
    }

    /* 小节线落在长音中间时，把长音切成两段并用连音线接起来，
       这样每小节都是完整拍数，谱面也跟正式简谱一样。 */
    const segments = [];
    if (!hasRawBars) {
      let orig = 0;
      noteEntries.forEach(function (e) {
        const start = e.beat, end = e.beat + e.dur;
        const cuts = [];
        for (let b = Math.ceil((start + 1e-9) / bpb) * bpb; b < end - 1e-9; b += bpb) cuts.push(b);
        if (!cuts.length) {
          segments.push({ e: e, seg: 0, count: 1, orig: orig, start: start, dur: e.dur });
        } else {
          let prev = start;
          const points = cuts.concat([end]);
          points.forEach(function (b, k) {
            segments.push({ e: e, seg: k, count: points.length, orig: orig, start: prev, dur: b - prev, label: 't' + orig + '_' + k });
            prev = b;
          });
        }
        orig++;
      });
      for (let i = 0; i < noteEntries.length; i++) {
        const chain = segments.filter(function (s) { return s.orig === i; });
        for (let k = 1; k < chain.length; k++) tieCalls.push('@tie(' + chain[k - 1].label + ',' + chain[k].label + ')');
      }
    } else {
      noteEntries.forEach(function (e, orig) {
        segments.push({ e: e, seg: 0, count: 1, orig: orig, start: e.beat, dur: e.dur });
      });
    }

    function pushBar(breakIt) {
      cur().n.push('|');
      barCount++;
      if (breakIt) newSystem();
    }

    function pushSegment(s) {
      const e = s.e;
      let text = e.n.rest ? '0' : (e.n.acc || '') + e.n.digit + octSuffix(e.n.oct + (opts.octShift | 0));
      const enc = encodeDuration(s.dur);
      text += enc.noteSuffix;
      if (s.label) text += '@' + s.label;
      if (e.paren) text = '{ @set(note.color="' + PAREN_COLOR + '") ' + text + ' }';
      cur().n.push(text);
      if (s.label) labelSystem[s.label] = sysIndex;

      const cont = s.seg > 0;
      cur().fing.push('{' + (cont || e.n.rest ? '·' : fingCell(e.fg)) + '}');
      cur().names.push('{' + (cont || e.n.rest ? '·' : e.named) + '}');
      enc.dashes.forEach(function (d) {
        cur().n.push(d);
        cur().fing.push('{·}');
        cur().names.push('{·}');
      });
    }

    if (hasRawBars) {
      let si = 0;
      annotated.forEach(function (e) {
        if (e.type === 'bar') {
          pushBar(si < segments.length && (barCount + 1) % barsPerRow === 0);
        } else {
          pushSegment(segments[si++]);
        }
      });
    } else {
      let nextBar = bpb;
      segments.forEach(function (s, index) {
        while (nextBar < s.start - EPS) nextBar += bpb;
        if (Math.abs(s.start - nextBar) < EPS) {
          pushBar(index < segments.length - 1 && (barCount + 1) % barsPerRow === 0);
          nextBar += bpb;
        }
        pushSegment(s);
      });
    }
    if (cur().n[cur().n.length - 1] !== '|') pushBar(false);

    /* 连音线声明放在最后一个端点所在行的末尾 */
    tieCalls.forEach(function (call) {
      const last = call.slice(0, -1).split(',').pop();
      const target = labelSystem[last];
      systems[target === undefined ? sysIndex : target].rels.push(call);
    });

    const key = KEY_ASCII[opts.keyIndex | 0] || 'C';
    const width = Math.max(320, Math.round(opts.width || 760));
    const header = '@page(' + width + ', 0, 10, 10, 12, 12)\n'
      + '@key(' + key + '4) @meter(' + meter.num + ',' + meter.den + ') @tempo(' + (opts.bpm || 100) + ')';
    const blocks = systems.map(function (sys) {
      const lines = ['N: ' + sys.n.join(' ')];
      if (opts.showFing !== false) lines.push('L: ' + sys.fing.join(' '));
      if (opts.showNames !== false) lines.push('L: ' + sys.names.join(' '));
      if (sys.rels.length) lines.push(sys.rels.join(' '));
      return lines.join('\n');
    });

    return {
      source: header + '\n' + blocks.join('\n\n'),
      flat: annotated,
      notes: noteEntries,
      segments: segments,
      ties: tieCalls.length,
      systems: systems.length,
      bars: barCount,
      meter
    };
  }

  return {
    LAYOUTS: LAYOUTS,
    KEY_NAME: KEY_NAME,
    KEY_ASCII: KEY_ASCII,
    parseScore: parseScore,
    buildFlat: buildFlat,
    annotate: annotate,
    buildScore: buildScore,
    encodeDuration: encodeDuration,
    notePitch: notePitch,
    noteSpelled: noteSpelled,
    noteWritten: noteWritten,
    soundingName: soundingName,
    pitchName: pitchName,
    fingering: fingering,
    fingLabel: fingLabel,
    fingCell: fingCell,
    scaleName: scaleName
  };
});
