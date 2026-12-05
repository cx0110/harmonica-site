// 新功能回归：搜索 / 分类 chips / 附点 / 拍号 / 低音八度
// 用法：ego-browser nodejs < tools/check_new.js
const task = await taskSpace('checknew');
(async () => {
  const page = await task.newPage();
  const out = {};

  await page.goto('http://127.0.0.1:8791/index.html');
  out.index = await page.evaluate(() => ({
    cards: document.querySelectorAll('.song-card').length,
    chips: [...document.querySelectorAll('.chip')].map(c => c.textContent),
    count: document.getElementById('resultCount').textContent,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));

  // 搜索「茉莉」
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = '茉莉'; q.dispatchEvent(new Event('input')); });
  out.searchJasmine = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.sc-title')].map(x => x.textContent),
    count: document.getElementById('resultCount').textContent
  }));

  // 搜索调号 1=F
  await page.evaluate(() => { const q = document.getElementById('q'); q.value = '1=F'; q.dispatchEvent(new Event('input')); });
  out.searchKeyF = await page.evaluate(() => [...document.querySelectorAll('.sc-title')].map(x => x.textContent));

  // 清空搜索 + 点「中国民谣」chip
  await page.evaluate(() => {
    const q = document.getElementById('q'); q.value = ''; q.dispatchEvent(new Event('input'));
    [...document.querySelectorAll('.chip')].find(c => c.textContent === '中国民谣').click();
  });
  out.chipFolk = await page.evaluate(() => ({
    cards: [...document.querySelectorAll('.sc-title')].map(x => x.textContent),
    on: document.querySelector('.chip.on').textContent,
    count: document.getElementById('resultCount').textContent
  }));

  // 拍号 3/4 的生日歌：附点
  await page.goto('http://127.0.0.1:8791/song.html?id=happy-birthday');
  out.birthday = await page.evaluate(() => ({
    title: document.getElementById('songTitle').textContent,
    time: document.getElementById('mTime').textContent,
    notes: document.querySelectorAll('#score .note').length,
    dots: document.querySelectorAll('#score .note .rdot').length,
    holds: document.querySelectorAll('#score .note .hold').length,
    bars: document.getElementById('mBar').textContent,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));

  // 2/4 的粉刷匠
  await page.goto('http://127.0.0.1:8791/song.html?id=little-painter');
  out.painter = await page.evaluate(() => ({
    time: document.getElementById('mTime').textContent,
    notes: document.querySelectorAll('#score .note').length,
    bars: document.getElementById('mBar').textContent
  }));

  // 茉莉花：低音八度 + 1=F
  await page.goto('http://127.0.0.1:8791/song.html?id=mo-li-hua');
  out.molihua = await page.evaluate(() => {
    const notes = [...document.querySelectorAll('#score .note')];
    const low = notes.filter(n => (n.textContent || '').includes('吸1'));
    return {
      title: document.getElementById('songTitle').textContent,
      key: document.getElementById('mKey').textContent,
      notes: notes.length,
      bars: document.getElementById('mBar').textContent,
      lowOctaveNotes: low.length,
      firstLow: low.length ? low[0].textContent.replace(/\s+/g, ' ').trim() : ''
    };
  });

  // 两只老虎：1=G
  await page.goto('http://127.0.0.1:8791/song.html?id=two-tigers');
  out.tigers = await page.evaluate(() => ({
    title: document.getElementById('songTitle').textContent,
    key: document.getElementById('mKey').textContent,
    notes: document.querySelectorAll('#score .note').length,
    bars: document.getElementById('mBar').textContent
  }));

  out.errors = await task.errors ? await task.errors() : [];
  console.log(JSON.stringify(out, null, 2));
})();
