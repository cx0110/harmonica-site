// 谱面排版回归：小节分行 / 小节竖线 / 音名与指法行对齐 / 停止按钮真的能停声
// 用法：ego-browser nodejs < tools/check_layout.js
const task = await taskSpace('checklayout');
(async () => {
  const page = await task.newPage();
  const out = {};

  // 1) 小星星：4 小节一行，每行音符数与行尾小节线
  await page.goto('http://127.0.0.1:8791/song.html?id=twinkle');
  out.twinkle = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#score .row')];
    const numSize = getComputedStyle(document.querySelector('#score .num')).fontSize;
    return {
      rows: rows.length,
      notesPerRow: rows.map(r => r.querySelectorAll('.note').length),
      barsPerRow: rows.map(r => r.querySelectorAll('.bar').length),
      numSize,
      mBar: document.getElementById('mBar').textContent,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

  // 2) 音名行 / 指法行是否跟音符横向对齐（第一个 cell 的左边缘 vs 第一个音符的左边缘）
  out.align = await page.evaluate(() => {
    const note = document.querySelector('#score .row .note');
    const cell = document.querySelector('#score .lr .cell');
    return {
      noteX: Math.round(note.getBoundingClientRect().left),
      cellX: Math.round(cell.getBoundingClientRect().left),
      delta: Math.round(cell.getBoundingClientRect().left - note.getBoundingClientRect().left)
    };
  });

  // 3) 指法行的格子有没有跟音符一一对应
  out.fingRow = await page.evaluate(() => {
    const row = document.querySelector('#score .row');
    const cells = [...document.querySelectorAll('#score .lr')].pop().querySelectorAll('.cell');
    return { notes: row.querySelectorAll('.note').length, cells: cells.length,
             sample: [...cells].slice(0, 6).map(c => c.textContent) };
  });

  // 4) 切「8 小节/行」
  await page.evaluate(() => { const s = document.getElementById('barsSel'); s.value = '8'; s.dispatchEvent(new Event('change')); });
  out.eightBars = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#score .row')];
    return { rows: rows.length, notesPerRow: rows.map(r => r.querySelectorAll('.note').length) };
  });

  // 5) 停止按钮：播放后点停止，所有振荡器都要被 stop 掉
  await page.evaluate(() => {
    window.__osc = [];
    const orig = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () {
      const o = orig.call(this);
      window.__osc.push({ o, stopped: false, stopCalls: 0 });
      const st = o.stop.bind(o);
      o.stop = (t) => { window.__osc[window.__osc.length - 1].stopped = true; window.__osc[window.__osc.length - 1].stopCalls++; return st(t); };
      return o;
    };
  });
  await page.click('#play');
  await page.waitForTimeout(1200);
  const during = await page.evaluate(() => ({ created: window.__osc.length, playing: document.querySelectorAll('.note.playing').length }));
  await page.click('#stop');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({
    stopped: window.__osc.filter(o => o.stopped).length,
    created: window.__osc.length,
    playing: document.querySelectorAll('.note.playing').length
  }));
  out.stopButton = { during, after };

  // 6) 黄昏：重新分行后每行音符数
  await page.goto('http://127.0.0.1:8791/song.html?id=huanghun');
  out.huanghun = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('#score .row')];
    return { rows: rows.length, notesPerRow: rows.map(r => r.querySelectorAll('.note').length),
             holds: document.querySelectorAll('#score .note .hold').length };
  });

  out.errors = await task.errors ? await task.errors() : [];
  console.log(JSON.stringify(out, null, 2));
})();
