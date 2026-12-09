/* ============================================================
   浏览器回归（ego-browser）
   ------------------------------------------------------------
   先起本地服务器：
     cd harmonica-site && python3 -m http.server 8791
   再跑：
     ego-browser nodejs < tools/browser_check.js
   ============================================================ */
const task = await taskSpace('harmonica-site');
const page = await task.newPage();
const BASE = 'http://127.0.0.1:8791';
const failures = [];
function check(name, ok, detail) {
  console.log((ok ? '✓ ' : '✗ ') + name + (detail ? '  ' + JSON.stringify(detail) : ''));
  if (!ok) failures.push(name);
}

/* ---------- 曲库首页 ---------- */
await page.goto(BASE + '/index.html');
await page.waitForTimeout(400);
const home = await page.evaluate(() => ({
  cards: document.querySelectorAll('a.song-card').length,
  theme: document.documentElement.dataset.theme,
  count: document.getElementById('resultCount').textContent
}));
check('首页 23 首', home.cards === 23, home);
check('默认浅色主题', home.theme === 'light', home.theme);

await page.click('#themeBtn');
await page.waitForTimeout(300);
const dark = await page.evaluate(() => ({
  theme: document.documentElement.dataset.theme,
  bodyBg: getComputedStyle(document.body).backgroundColor
}));
check('主题切到深色', dark.theme === 'dark', dark);
await page.reload();
await page.waitForTimeout(300);
check('主题选择被记住', await page.evaluate(() => document.documentElement.dataset.theme === 'dark'));
await page.evaluate(() => localStorage.removeItem('harmonica-theme'));

await page.evaluate(() => {
  const q = document.getElementById('q');
  q.value = '孤勇';
  q.dispatchEvent(new Event('input', { bubbles: true }));
});
await page.waitForTimeout(250);
const search = await page.evaluate(() => ({
  cards: document.querySelectorAll('a.song-card').length,
  count: document.getElementById('resultCount').textContent
}));
check('搜索「孤勇」命中 1 首', search.cards === 1, search);

/* ---------- 单曲页：小星星 ---------- */
await page.goto(BASE + '/song.html?id=twinkle');
await page.waitForTimeout(700);
const readScore = () => page.evaluate(() => {
  const svg = document.querySelector('#score svg');
  const ys = [...document.querySelectorAll('#score g[data-kind="lyrics"] text')].map(t => t.getAttribute('y'));
  return {
    hasSvg: !!svg,
    notes: document.querySelectorAll('#score g[data-kind="note"]').length,
    dashes: document.querySelectorAll('#score g[data-kind="dash"]').length,
    lyricTexts: document.querySelectorAll('#score g[data-kind="lyrics"] text').length,
    rows: [...new Set(ys)].length,
    bars: document.getElementById('mBar').textContent,
    error: document.getElementById('scoreError').textContent,
    sheetBg: getComputedStyle(document.getElementById('score')).backgroundColor
  };
});
const twinkle4 = await readScore();
check('小星星谱面渲染', twinkle4.hasSvg && twinkle4.error === '', twinkle4.error);
check('小星星 42 音 / 12 小节', twinkle4.notes === 42 && twinkle4.bars === '12', twinkle4);
check('指法/音名两行歌词 = 96 槽', twinkle4.lyricTexts === 96, twinkle4.lyricTexts);
check('4 小节一行 = 3 行', twinkle4.rows === 6, twinkle4.rows);

await page.selectOption('#barsSel', '2');
await page.waitForTimeout(450);
check('切到 2 小节一行 = 6 行', (await readScore()).rows === 12);

await page.selectOption('#barsSel', '8');
await page.waitForTimeout(450);
check('切到 8 小节一行 = 2 行', (await readScore()).rows === 4);

await page.selectOption('#barsSel', '4');
await page.waitForTimeout(450);
await page.click('#play');
await page.waitForTimeout(800);
check('播放时高亮当前音', (await page.evaluate(() => document.querySelectorAll('#score .playing').length)) === 1);
await page.click('#stop');
check('停止后取消高亮', (await page.evaluate(() => document.querySelectorAll('#score .playing').length)) === 0);

/* ---------- 黄昏：连音线 / 括号音 ---------- */
await page.goto(BASE + '/song.html?id=huanghun');
await page.waitForTimeout(900);
const huanghun = await page.evaluate(() => ({
  notes: document.querySelectorAll('#score g[data-kind="note"]').length,
  ties: document.querySelectorAll('#score g[data-kind="tie"]').length,
  bars: document.getElementById('mBar').textContent,
  error: document.getElementById('scoreError').textContent
}));
check('黄昏 29 小节 + 连音线', huanghun.bars === '29' && huanghun.ties > 0 && huanghun.error === '', huanghun);

await page.selectOption('#harmSel', '0');
await page.waitForTimeout(500);
const colors = await page.evaluate(() => {
  const fing = [...document.querySelectorAll('#score g[data-kind="lyrics"] text')].filter(t => /^[吹吸]/.test(t.textContent));
  return {
    total: fing.length,
    deep: fing.filter(t => t.getAttribute('fill') === '#2563eb').length,
    half: fing.filter(t => t.getAttribute('fill') === '#b45309').length
  };
});
check('变音键奏法按深/半上色', colors.total > 0 && colors.deep + colors.half > 0, colors);

/* ---------- 窄屏不横向溢出 ---------- */
await page.cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 800, deviceScaleFactor: 1, mobile: true });
await page.goto(BASE + '/song.html?id=jp654a62cf');
await page.waitForTimeout(1400);
const mobile = await page.evaluate(() => {
  const box = document.getElementById('score');
  return {
    pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    scoreScrolls: box.scrollWidth > box.clientWidth,
    svgW: Math.round(document.querySelector('#score svg').getBoundingClientRect().width),
    boxW: box.clientWidth,
    error: document.getElementById('scoreError').textContent
  };
});
check('窄屏页面不横向溢出（谱面在卡片内滚动）',
  mobile.pageOverflow <= 0 && mobile.scoreScrolls && mobile.error === '', mobile);

await page.close();
console.log(failures.length ? '\n' + failures.length + ' 项失败：' + failures.join('；') : '\n全部通过');
process.exitCode = failures.length ? 1 : 0;
