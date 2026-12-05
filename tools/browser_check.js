// 站点回归测试（ego-browser，用法：ego-browser nodejs < tools/browser_check.js）
const task = await taskSpace('regress');
(async () => {
  const page = await task.newPage();
  const errors = [];

  const out = {};

  // ---------- 首页 ----------
  await page.goto('http://127.0.0.1:8791/index.html');
  out.index = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('.song-card')];
    return {
      title: document.title,
      cards: cards.length,
      links: cards.map(c => c.getAttribute('href')),
      titles: cards.map(c => c.querySelector('.sc-title').textContent),
      chips: cards.map(c => [...c.querySelectorAll('.tag-chip')].map(x => x.textContent).join(' | ')),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

  // ---------- 黄昏（动态页） ----------
  await page.goto('http://127.0.0.1:8791/song.html?id=huanghun');
  out.huanghun = await page.evaluate(() => ({
    title: document.title,
    h1: document.getElementById('songTitle').textContent,
    sub: document.getElementById('songSub').textContent.slice(0, 120),
    crumb: document.getElementById('crumb').textContent,
    notes: document.querySelectorAll('#score .note').length,
    rows: document.querySelectorAll('#score .row').length,
    bars: document.getElementById('mBar').textContent,
    mKey: document.getElementById('mKey').textContent,
    mBpm: document.getElementById('mBpm').textContent,
    cmpSel: document.getElementById('cmpSel').value,
    compareVisible: !document.getElementById('compare').classList.contains('hidden'),
    firstNameRow: (document.querySelector('#score .lr .cell') || {}).textContent,
    fingTitle: document.getElementById('fingTitle').textContent,
    fingRows: document.querySelectorAll('#fingTable .frow').length,
    infoParas: document.querySelectorAll('#songInfo p').length,
    lyricsLen: document.getElementById('lyrics').textContent.length,
    refLen: document.getElementById('ref').textContent.length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));

  // 首行音名 + 指法
  out.huanghun.firstLine = await page.evaluate(() => {
    const rows = document.querySelectorAll('#score .row');
    const lrs = document.querySelectorAll('#score .lr');
    const names = [...(lrs[0] || { querySelectorAll: () => [] }).querySelectorAll('.cell')].map(c => c.textContent);
    const fing = [...(lrs[1] || { querySelectorAll: () => [] }).querySelectorAll('.cell')].map(c => c.textContent);
    const tips = [...rows[0].querySelectorAll('.note')].slice(0, 3).map(n => n.getAttribute('title'));
    return { names, fing, tips };
  });

  // ---------- 静态页 ----------
  await page.goto('http://127.0.0.1:8791/song-huanghun.html');
  out.staticHuanghun = await page.evaluate(() => ({
    title: document.title,
    h1: document.getElementById('songTitle').textContent,
    notes: document.querySelectorAll('#score .note').length,
    bars: document.getElementById('mBar').textContent
  }));

  // ---------- 小星星 ----------
  await page.goto('http://127.0.0.1:8791/song.html?id=twinkle');
  out.twinkle = await page.evaluate(() => {
    const lrs = document.querySelectorAll('#score .lr');
    return {
      title: document.title,
      notes: document.querySelectorAll('#score .note').length,
      rows: document.querySelectorAll('#score .row').length,
      bars: document.getElementById('mBar').textContent,
      mKey: document.getElementById('mKey').textContent,
      mBpm: document.getElementById('mBpm').textContent,
      compareHidden: document.getElementById('compare').classList.contains('hidden'),
      names: [...(lrs[0] || { querySelectorAll: () => [] }).querySelectorAll('.cell')].slice(0, 8).map(c => c.textContent),
      fing: [...(lrs[1] || { querySelectorAll: () => [] }).querySelectorAll('.cell')].slice(0, 8).map(c => c.textContent),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

  // ---------- 交互：换调 / 换琴型 / 编辑还原 ----------
  await page.goto('http://127.0.0.1:8791/song.html?id=huanghun');
  out.interaction = await page.evaluate(() => {
    const res = {};
    const keySel = document.getElementById('keySel');
    keySel.value = '0'; keySel.dispatchEvent(new Event('change'));
    res.keyC = { mKey: document.getElementById('mKey').textContent, notes: document.querySelectorAll('#score .note').length };
    keySel.value = '11'; keySel.dispatchEvent(new Event('change'));
    res.keyB = { mKey: document.getElementById('mKey').textContent, notes: document.querySelectorAll('#score .note').length };

    const lay = document.getElementById('layoutSel');
    lay.value = 'richter'; lay.dispatchEvent(new Event('change'));
    res.richter = {
      fingTitle: document.getElementById('fingTitle').textContent,
      fingRows: document.querySelectorAll('#fingTable .frow').length,
      firstFing: [...document.querySelectorAll('#score .lr')[1].querySelectorAll('.cell')].slice(0, 6).map(c => c.textContent)
    };
    lay.value = 'solo'; lay.dispatchEvent(new Event('change'));

    const harm = document.getElementById('harmSel');
    harm.value = '0'; harm.dispatchEvent(new Event('change'));
    res.cHarmonica = { fingTitle: document.getElementById('fingTitle').textContent,
      firstFing: [...document.querySelectorAll('#score .lr')[1].querySelectorAll('.cell')].slice(0, 6).map(c => c.textContent) };
    harm.value = 'key'; harm.dispatchEvent(new Event('change'));

    // 编辑 → 还原
    document.getElementById('editBtn').click();
    const ed = document.getElementById('editor');
    ed.value = '1 2 3';
    ed.dispatchEvent(new Event('input'));
    res.edited = { notes: document.querySelectorAll('#score .note').length, bars: document.getElementById('mBar').textContent };
    document.getElementById('restore').click();
    res.restored = { notes: document.querySelectorAll('#score .note').length, bars: document.getElementById('mBar').textContent };

    res.printBtn = !!document.getElementById('printBtn');
    return res;
  });

  out.errors = errors;
  const evs = await page.events();
  out.cdpEvents = evs.slice(-5);
  console.log(JSON.stringify(out, null, 1));
})();
