const task = await taskSpace('newpop');
const page = await task.newPage();

// 首屏：曲库数量、搜索框、分类
await page.goto('http://127.0.0.1:8791/index.html');
await page.waitForTimeout(500);
const home = await page.evaluate(() => ({
  total: (document.body.textContent.match(/(\d+)\s*首/) || [])[0] || '',
  cards: document.querySelectorAll('a.song-card').length,
  hasSearch: !!document.querySelector('#q'),
  chips: [...document.querySelectorAll('.chip')].map(e => e.textContent.trim()).slice(0, 14)
}));

// 搜索“孤勇”
await page.evaluate(() => {
  const q = document.querySelector('#q');
  q.value = '孤勇';
  q.dispatchEvent(new Event('input', {bubbles: true}));
});
await page.waitForTimeout(400);
const searched = await page.evaluate(() => ({
  matches: [...document.querySelectorAll('a.song-card .sc-title')].map(e => e.textContent.trim()).slice(0, 5),
  countText: (document.body.textContent.match(/找到\s*\d+\s*首|\d+\s*首/) || [])[0] || ''
}));

// 打开流行歌页
await page.goto('http://127.0.0.1:8791/song-jp112.html');
await page.waitForTimeout(700);
const song = await page.evaluate(() => ({
  title: document.title,
  rows: document.querySelectorAll('.row').length,
  notes: document.querySelectorAll('.note .num').length,
  barLines: document.querySelectorAll('.bar').length,
  durLines: document.querySelectorAll('.note .durs i').length,
  durs2: document.querySelectorAll('.note .durs').length,
  holdMarks: document.querySelectorAll('.note .hold').length,
  rdots: document.querySelectorAll('.note .rdot').length,
  lrRows: document.querySelectorAll('.lr').length,
  fingCells: document.querySelectorAll('.lr .cell').length,
  unknownFing: [...document.querySelectorAll('.lr .cell')].filter(c => c.textContent.includes('—')).length,
  unfingeredNotes: [...document.querySelectorAll('.note')].filter(n => /吹不出/.test(n.title || '')).length,
  octUp: document.querySelectorAll('.note .up i').length,
  octDown: document.querySelectorAll('.note .bot .dn i').length,
  barSel: !!document.querySelector('#barsSel'),
  overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth
}));

// 播放 → 停止
await page.evaluate(() => {
  window.__osc = [];
  const AC = window.AudioContext || window.webkitAudioContext;
  const orig = AC.prototype.createOscillator;
  AC.prototype.createOscillator = function(){
    const o = orig.call(this);
    const rec = {o, stopped: false};
    window.__osc.push(rec);
    const st = o.stop.bind(o);
    o.stop = (t) => { rec.stopped = true; return st(t); };
    return o;
  };
});
await page.click('#play');
await page.waitForTimeout(800);
const during = await page.evaluate(() => ({created: window.__osc.length, playing: document.querySelectorAll('.note.playing').length}));
await page.click('#stop');
await page.waitForTimeout(300);
const after = await page.evaluate(() => ({created: window.__osc.length, stopped: window.__osc.filter(x => x.stopped).length, playing: document.querySelectorAll('.note.playing').length}));

// 每行小节数切换
await page.selectOption('#barsSel', '8');
await page.waitForTimeout(400);
const rows8 = await page.evaluate(() => document.querySelectorAll('.row').length);
await page.selectOption('#barsSel', '2');
await page.waitForTimeout(400);
const rows2 = await page.evaluate(() => document.querySelectorAll('.row').length);

console.log(JSON.stringify({home, searched, song, during, after, rows8, rows2}, null, 2));
