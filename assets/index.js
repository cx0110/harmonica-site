/* 曲库首页：搜索 + 分类 */
(function () {
  'use strict';
  var songs = window.SONGS || [];
  var box = document.getElementById('songList');
  var countEl = document.getElementById('resultCount');
  var chipsEl = document.getElementById('chips');
  var input = document.getElementById('q');
  var KEY_NAME = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
  function keyOf(s) { return KEY_NAME[s.key == null ? 0 : s.key]; }

  if (!songs.length) {
    box.innerHTML = '<p class="hint">曲库还是空的——去 assets/songs.js 里加一条吧。</p>';
    return;
  }

  /* 搜索用的检索串：曲名 / 艺人 / 出处 / 别名 / 分类 / 调号 */
  function hay(s) {
    return [s.title, s.artist, s.work, s.id, s.year, '1=' + keyOf(s), keyOf(s),
      (s.alias || []).join(' '), (s.tags || []).join(' ')].join(' ').toLowerCase();
  }

  /* 分类 chips：所有曲目标签的并集，第一个是「全部」 */
  var cats = ['全部'];
  songs.forEach(function (s) {
    (s.tags || []).forEach(function (t) { if (cats.indexOf(t) < 0) cats.push(t); });
  });
  var cat = '全部';
  chipsEl.innerHTML = cats.map(function (c) {
    return '<button type="button" class="chip" data-cat="' + c + '">' + c + '</button>';
  }).join('');
  chipsEl.addEventListener('click', function (e) {
    var b = e.target.closest('.chip');
    if (!b) return;
    cat = b.getAttribute('data-cat');
    Array.prototype.forEach.call(chipsEl.querySelectorAll('.chip'), function (x) {
      x.classList.toggle('on', x === b);
    });
    apply();
  });
  input.addEventListener('input', apply);

  function card(s) {
    return '<a class="song-card" href="song.html?id=' + encodeURIComponent(s.id) + '">'
      + '<div class="sc-title">' + s.title + '</div>'
      + '<div class="sc-meta">' + s.artist + (s.year ? ' · ' + s.year : '') + '</div>'
      + '<div class="sc-work">' + (s.work || '') + '</div>'
      + '<div class="sc-tags"><span class="tag-chip">1=' + keyOf(s) + '</span>'
      + '<span class="tag-chip">' + (s.bpm || '') + ' BPM</span>'
      + '<span class="tag-chip">' + (s.time || '4/4') + '</span>'
      + (s.tags || []).map(function (t) { return '<span class="tag-chip">' + t + '</span>'; }).join('')
      + '</div>'
      + '<div class="sc-go">打开谱子 →</div>'
      + '</a>';
  }

  function apply() {
    var kw = input.value.trim().toLowerCase();
    var list = songs.filter(function (s) {
      var okCat = cat === '全部' || (s.tags || []).indexOf(cat) >= 0;
      var okKw = !kw || hay(s).indexOf(kw) >= 0;
      return okCat && okKw;
    });
    box.innerHTML = list.length
      ? list.map(card).join('')
      : '<p class="hint">没有匹配的曲子，换个词试试（曲名 / 艺人 / 别名 / 分类 / 调号）。</p>';
    countEl.textContent = (kw || cat !== '全部')
      ? '匹配 ' + list.length + ' 首 / 共 ' + songs.length + ' 首'
      : '共 ' + songs.length + ' 首';
  }

  chipsEl.querySelector('.chip').classList.add('on');
  apply();
})();
