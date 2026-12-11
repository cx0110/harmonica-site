/* ============================================================
   单曲页：raw → jpFun 源码 → SVG 谱面 + 播放 + 指法
   ============================================================ */
(function () {
  'use strict';
  var core = window.ScoreCore;
  var jpfun = window.jpfun;
  var $ = function (id) { return document.getElementById(id); };

  var params = new URLSearchParams(location.search);
  var id = params.get('id');
  var songs = window.SONGS || [];
  var song = null;
  for (var i = 0; i < songs.length; i++) {
    if (songs[i].id === id) { song = songs[i]; break; }
  }
  if (!song) song = songs[0];

  var rawText = '';
  var state = { built: null, compiled: null, playback: null, groups: [], seq: [] };
  var ctx = null, playing = false, raf = 0, activeOsc = [], activeEl = null;

  /* ---------- 工具 ---------- */
  function frac(text) {
    var s = String(text);
    if (s.indexOf('/') < 0) return Number(s);
    var p = s.split('/');
    return Number(p[0]) / Number(p[1]);
  }
  function stop() {
    playing = false;
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    activeOsc.forEach(function (o) {
      try { o.stop(); } catch (e) { /* 已结束 */ }
      try { o.disconnect(); } catch (e) { /* 已断开 */ }
    });
    activeOsc = [];
    if (activeEl) { activeEl.classList.remove('playing'); activeEl = null; }
  }
  function showError(message) {
    var el = $('scoreError');
    el.textContent = message;
    el.classList.toggle('hidden', !message);
  }

  /* ---------- 渲染 ---------- */
  function currentOpts() {
    var keyIndex = parseInt($('keySel').value, 10);
    if (!(keyIndex >= 0 && keyIndex <= 11)) keyIndex = 0;
    return {
      keyIndex: keyIndex,
      bpm: parseInt($('bpm').value, 10) || 100,
      time: song.time || '4/4',
      barsPerRow: parseInt($('barsSel').value, 10) || 4,
      octShift: parseInt($('octSel').value, 10) || 0,
      harmPc: $('harmSel').value === 'key' ? keyIndex : 0,
      sameKey: $('harmSel').value === 'key',
      layout: $('layoutSel').value === 'richter' ? 'richter' : 'solo',
      showFing: $('showFing').checked,
      showNames: $('showNames').checked,
      // 窄屏也至少按 680px 排版，让谱面在 #score 里横向滚动，而不是把字挤在一起
      width: Math.max(680, Math.round($('score').clientWidth || 760))
    };
  }

  /* 指法/音名两行歌词挤在一起就返回重叠数；占位符（— / ·）不算 */
  function countLyricOverlaps() {
    var rows = {};
    Array.prototype.forEach.call($('score').querySelectorAll('g[data-kind="lyrics"] text'), function (t) {
      var box = t.getBoundingClientRect();
      var key = Math.round(box.top);
      (rows[key] = rows[key] || []).push({ l: box.left, r: box.right, text: t.textContent });
    });
    var bad = 0;
    Object.keys(rows).forEach(function (key) {
      var list = rows[key].sort(function (a, b) { return a.l - b.l; });
      for (var i = 1; i < list.length; i++) {
        if (list[i].l < list[i - 1].r - 0.5) {
          var a = list[i - 1].text, b = list[i].text;
          if (a !== '—' && b !== '—' && a !== '·' && b !== '·') bad++;
        }
      }
    });
    return bad;
  }

  function render() {
    stop();
    if (!core || !jpfun) {
      showError('引擎没加载成功：请检查 assets/vendor/jpfun.min.js 是否存在。');
      return;
    }
    var opts = currentOpts();
    var rows = core.parseScore(rawText);
    var flat = core.buildFlat(rows, parseFloat($('rhythmSel').value) || 0.5);
    var built = null, compiled = null, fatal = [];
    var bars = opts.barsPerRow;
    var pages = null;

    /* 窄屏 / 音符太密时自动少放几小节；放完再看一眼指法行有没有挤在一起 */
    for (var attempt = 0; attempt < 5; attempt++) {
      var tryOpts = {};
      Object.keys(opts).forEach(function (k) { tryOpts[k] = opts[k]; });
      tryOpts.barsPerRow = bars;
      built = core.buildScore(flat, tryOpts);
      try {
        compiled = jpfun.compileScore(built.source);
      } catch (e) {
        showError('谱面编译失败：' + (e && e.message ? e.message : e));
        return;
      }
      fatal = compiled.diagnostics.filter(function (d) { return d.code.indexOf('E_') === 0; });
      if (fatal.length) break;
      var bounds = compiled.layout.bounds;
      if (bounds && bounds.w > opts.width + 0.5 && bars > 1) {
        bars = bars > 2 ? 2 : 1;
        continue;
      }
      pages = jpfun.renderLayoutPagesToSvg(compiled.layout);
      $('score').innerHTML = pages.join('');
      if (countLyricOverlaps() > 6 && bars > 1) {
        bars = bars > 2 ? 2 : 1;
        continue;
      }
      break;
    }
    if (fatal.length) {
      showError('谱面有问题：' + fatal.map(function (d) { return d.message; }).join('；'));
      return;
    }
    showError('');

    colorFingering(built);

    var boundsNow = compiled.layout.bounds;
    if (boundsNow && boundsNow.w > opts.width + 0.5) {
      var need = Math.ceil(boundsNow.w) + 4;
      Array.prototype.forEach.call($('score').querySelectorAll('svg'), function (svg) {
        var height = Number(svg.getAttribute('height')) || 0;
        svg.setAttribute('width', need);
        svg.setAttribute('viewBox', '0 0 ' + need + ' ' + height);
      });
    }

    /* 每个音符段对应一个 <g data-kind="note">（休止的 0 也算段）；
       被连音线切开的后续段不单独发声，所以只取每首原音的第一段。 */
    var groupEls = Array.prototype.slice.call($('score').querySelectorAll('g[data-kind="note"]'));
    var soundingEls = [];
    built.segments.forEach(function (seg, i) {
      if (seg.seg === 0 && !seg.e.n.rest && groupEls[i]) soundingEls.push(groupEls[i]);
    });
    state = { built: built, compiled: compiled, playback: null, groups: soundingEls };

    $('mKey').textContent = '1=' + core.KEY_NAME[opts.keyIndex];
    $('mTime').textContent = (built.meter.num + '/' + built.meter.den);
    $('mBpm').textContent = String(opts.bpm);
    $('mBar').textContent = String(built.bars);
    $('harmKeyName').textContent = core.KEY_NAME[opts.harmPc];

    buildFingTable(opts);
    buildCompare(opts);
    buildRef();
  }

  /* 指法行按奏法上色：深=蓝、半=橙（跟下方图例一致） */
  function colorFingering(built) {
    var modes = [];
    built.segments.forEach(function (seg) {
      if (seg.seg === 0 && !seg.e.n.rest && seg.e.fg && seg.e.fg.hole) modes.push(seg.e.fg.mode);
    });
    var i = 0;
    Array.prototype.forEach.call($('score').querySelectorAll('g[data-kind="lyrics"] text'), function (t) {
      if (!/^[吹吸]/.test(t.textContent)) return;
      var mode = modes[i++];
      if (mode === 'deep') t.setAttribute('fill', '#2563eb');
      else if (mode === 'half') t.setAttribute('fill', '#b45309');
    });
  }

  function buildFingTable(opts) {
    var L = core.LAYOUTS[opts.layout] || core.LAYOUTS.solo;
    var root = 60 + opts.harmPc;
    var html = '<div class="frow fhead"><span>孔位</span><span>不按键</span><span>按键（深）</span><span>半键（半）</span></div>';
    L.list.forEach(function (hole) {
      [['blow', '吹'], ['draw', '吸']].forEach(function (pair) {
        var nat = root + hole[pair[0]];
        html += '<div class="frow"><span class="fh">' + hole.h + ' ' + pair[1] + '</span>'
          + '<span>' + core.pitchName(nat, opts.harmPc) + '</span>'
          + '<span class="deep">' + core.pitchName(nat + 1, opts.harmPc) + '</span>'
          + '<span class="half">' + core.pitchName(nat - 1, opts.harmPc) + '</span></div>';
      });
    });
    $('fingTable').innerHTML = html;
    $('fingTitle').textContent = core.KEY_NAME[opts.harmPc] + ' 调口琴指法对照 · ' + L.label;
    $('fingHint').innerHTML = '变音键按到底＝<b class="deep">深</b>（该孔自然音升半音），按一半＝<b class="half">半</b>（簧片受压，音降半音）。'
      + (opts.layout === 'solo'
        ? ' 12 孔 Solo 布局，C 大调第一把位＝<b>1 吹 2 吸 3 吹 4 吸 5 吹 6 吸 7 吹</b>（口诀 135 吹 2467 吸）。'
        : ' 10 孔里希特布局，1 孔吹＝中音 C，2 吸与 3 吹同为 G，是里希特布局的固有特点。');
    $('fingLegend').innerHTML = '<b>指法读法</b>：<span class="plain">吹3</span> 直接吹 · '
      + '<span class="deep">深吹3</span> 按住变音键，音升半音 · '
      + '<span class="half">半吹3</span> 半压变音键，音降半音 · '
      + '<span class="warn">—</span> 这把位实在吹不出的音 · '
      + '<span class="paren">灰色音符</span> 是原谱的括号音（伴奏 / 快速经过音）'
      + '<br><b>谱面下方「指法」行</b>只写「吹3 / 吸3」这样的短写法，'
      + '按住变音键的用<span class="deep">蓝色</span>、半压的用<span class="half">橙色</span>标出来。';
  }

  function buildCompare(opts) {
    var cmpVal = $('cmpSel').value;
    var card = $('compareCard');
    if (cmpVal === '' || !state.built) { card.classList.add('hidden'); return; }
    var cmpPc = parseInt(cmpVal, 10);
    card.classList.remove('hidden');
    $('cmpKey').textContent = '1=' + core.KEY_NAME[cmpPc];
    var byLine = {};
    state.built.flat.forEach(function (e) {
      if (e.type !== 'note') return;
      var key = e.line == null ? 0 : e.line;
      (byLine[key] = byLine[key] || []).push(core.noteSpelled(e.n, cmpPc, opts.octShift));
    });
    var html = '';
    Object.keys(byLine).sort(function (a, b) { return a - b; }).forEach(function (key) {
      html += '<div class="cline"><span class="ln">' + (Number(key) + 1) + '</span>' + byLine[key].join(' · ') + '</div>';
    });
    $('compare').innerHTML = html;
  }

  /* 没有内容的卡片整张藏掉，别在页面上留一个空框 */
  function setBlock(id, html) {
    var box = $(id);
    box.innerHTML = html || '';
    var card = box.closest('.card');
    if (card) card.classList.toggle('hidden', !String(html || '').trim());
  }

  function buildRef() {
    setBlock('ref', song.ref);
    $('refTitle').textContent = song.refTitle || '原版对照';
    $('refSource').textContent = song.refSource || '';
  }

  function buildListen() {
    var q = encodeURIComponent(song.title + ' ' + (song.artist || ''));
    $('listen').innerHTML = '<span class="listen-label">听原曲</span>'
      + '<a href="https://music.163.com/#/search/m/?s=' + q + '" target="_blank" rel="noopener">网易云音乐</a>'
      + '<a href="https://search.bilibili.com/all?keyword=' + q + '" target="_blank" rel="noopener">B 站</a>'
      + '<a href="https://www.youtube.com/results?search_query=' + q + '" target="_blank" rel="noopener">YouTube</a>'
      + '<span class="listen-hint">站点不存音频，点链接到各平台自己放</span>';
  }

  /* ---------- 播放 ---------- */
  function ensurePlayback() {
    if (!state.playback && state.compiled) {
      state.playback = jpfun.compilePlayback(state.compiled.lowering);
    }
    return state.playback;
  }

  function play() {
    if (playing) { stop(); return; }
    var plan = ensurePlayback();
    if (!plan) return;
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();

    var bpm = parseInt($('bpm').value, 10) || 100;
    var spb = 60 / bpm;
    var offs = {};
    plan.events.forEach(function (e) {
      if (e.kind === 'note-off') offs[e.noteId] = frac(e.at);
    });
    var ons = plan.events.filter(function (e) { return e.kind === 'note-on'; });

    var start = ctx.currentTime + 0.12;
    var seq = [];
    ons.forEach(function (e, idx) {
      var t = frac(e.at) * spb;
      var endQn = offs[e.noteId] != null ? offs[e.noteId] : frac(e.at) + 0.25;
      var d = Math.max(0.06, (endQn - frac(e.at)) * spb * 0.94);
      var osc = ctx.createOscillator();
      var g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = 440 * Math.pow(2, (e.midi - 69) / 12);
      g.gain.setValueAtTime(0, start + t);
      g.gain.linearRampToValueAtTime(0.2, start + t + 0.015);
      g.gain.setValueAtTime(0.2, start + t + d * 0.62);
      g.gain.exponentialRampToValueAtTime(0.001, start + t + d);
      osc.connect(g).connect(ctx.destination);
      osc.start(start + t);
      osc.stop(start + t + d + 0.04);
      activeOsc.push(osc);
      seq.push({ on: t, off: t + d, el: state.groups[idx] || null });
    });
    var total = frac(plan.performanceDuration) * spb;
    playing = true;
    activeEl = null;

    function tick() {
      if (!playing) return;
      var now = ctx.currentTime - start;
      var act = null;
      for (var i = 0; i < seq.length; i++) {
        if (now >= seq[i].on && now < seq[i].off) { act = seq[i]; break; }
      }
      if (act && act.el !== activeEl) {
        if (activeEl) activeEl.classList.remove('playing');
        activeEl = act.el;
        if (activeEl) {
          activeEl.classList.add('playing');
          try { activeEl.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 老浏览器 */ }
        }
      }
      if (now > total + 0.2) { stop(); return; }
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);
  }

  /* ---------- 事件 ---------- */
  ['keySel', 'cmpSel', 'rhythmSel', 'harmSel', 'layoutSel', 'octSel', 'barsSel', 'showNames', 'showFing']
    .forEach(function (id) {
      $(id).addEventListener('change', render);
    });
  $('bpm').addEventListener('input', function () {
    $('bpmVal').textContent = $('bpm').value;
    $('mBpm').textContent = $('bpm').value;
  });
  $('bpm').addEventListener('change', stop);
  $('play').addEventListener('click', play);
  $('stop').addEventListener('click', stop);
  $('printBtn').addEventListener('click', function () { stop(); window.print(); });
  document.addEventListener('keydown', function (e) {
    if (e.code !== 'Space') return;
    var tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    play();
  });
  var resizeTimer = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 220);
  });

  /* ---------- 初始化 ---------- */
  (function init() {
    if (!song) {
      $('songTitle').textContent = '曲库是空的';
      return;
    }
    window.CURRENT_SONG = song;
    rawText = song.raw || '';

    document.title = '《' + song.title + '》· 口琴简谱';
    $('songTitle').textContent = '《' + song.title + '》';
    $('songSub').innerHTML = '<b>' + song.artist + '</b>' + (song.year ? ' · ' + song.year : '')
      + (song.work ? ' · ' + song.work : '')
      + (song.credits ? '<br>' + song.credits : '');
    $('crumb').textContent = song.artist + ' · ' + song.title;
    $('sheetTitle').textContent = song.title;
    $('sheetArtist').textContent = song.artist + (song.year ? ' · ' + song.year : '');
    $('songInfo').innerHTML = (song.info || []).map(function (p) { return '<p>' + p + '</p>'; }).join('');
    setBlock('lyrics', song.lyrics);
    $('listen').innerHTML = '';
    buildListen();

    if (song.key != null) $('keySel').value = String(song.key);
    if (song.bpm != null) $('bpm').value = String(song.bpm);
    if (song.harm) $('harmSel').value = song.harm;
    if (song.cmp != null) $('cmpSel').value = String(song.cmp);
    $('bpmVal').textContent = $('bpm').value;

    render();
  })();
})();
