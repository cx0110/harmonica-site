#!/usr/bin/env node
/* ============================================================
   可选：把曲库里的每首歌生成一个独立静态页（song-<id>.html）
   ------------------------------------------------------------
   平时不需要跑这个 —— 直接开 index.html / song.html?id=xxx 就能看。
   跑它的理由：想要「一首歌一个可分享的固定网址」（例如
   https://你的域名.github.io/harmonica-site/song-huanghun.html），
   或者想让某首歌能被搜索引擎单独收录。

   用法：
     node tools/build.js          # 生成所有歌的静态页
     node tools/build.js --list   # 只列出现有曲目
   ============================================================ */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const songsFile = path.join(ROOT, 'assets', 'songs.js');
const templateFile = path.join(ROOT, 'song.html');

// 曲库数据在浏览器里是 window.SONGS，这里用 vm 在沙箱里取出来（不联网、不执行页面逻辑）
const vm = require('vm');
const src = fs.readFileSync(songsFile, 'utf8');
const sandbox = { window: {} };
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'songs.js' });
const SONGS = sandbox.window.SONGS || [];

const args = process.argv.slice(2);
if(args.includes('--list')){
  console.log('曲库里有 ' + SONGS.length + ' 首：');
  SONGS.forEach(s => console.log('  ' + s.id + '  ' + s.title + ' — ' + s.artist));
  process.exit(0);
}

if(!SONGS.length){
  console.error('曲库是空的：先在 assets/songs.js 里加一条记录。');
  process.exit(1);
}
if(!fs.existsSync(templateFile)){
  console.error('找不到模板 ' + templateFile);
  process.exit(1);
}

const tpl = fs.readFileSync(templateFile, 'utf8');
const MARK = '/*__STATIC_ID__*/';
if(tpl.indexOf(MARK) < 0){
  console.error('song.html 里找不到标记 ' + MARK + '，请先加上它（见 README）。');
  process.exit(1);
}

let n = 0;
for(const song of SONGS){
  const id = String(song.id).replace(/[^\w-]/g, '_');
  const out = tpl.replace(MARK, 'window.__STATIC_ID__ = ' + JSON.stringify(id) + ';');
  const file = path.join(ROOT, 'song-' + id + '.html');
  fs.writeFileSync(file, out, 'utf8');
  console.log('✓ ' + path.basename(file));
  n++;
}
console.log('生成完毕：' + n + ' 个静态页（记得一起提交到仓库）');
