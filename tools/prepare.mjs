// www → dist. 앱에는 글꼴을 넣어 인터넷 없이도 같은 모양으로 보이게 한다.
import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..'), dist = path.join(root, 'dist');
const version = process.env.APP_VERSION || 'dev', repo = process.env.GITHUB_REPOSITORY || '';
fs.rmSync(dist, { recursive: true, force: true });
fs.cpSync(path.join(root, 'www'), dist, { recursive: true });
const FONTS = { 'gowun-batang': [400, 700], 'gowun-dodum': [400], hahmlet: [600], 'ibm-plex-sans-kr': [400, 600], 'nanum-myeongjo': [400, 700], 'noto-serif-kr': [400, 600] };
const out = path.join(dist, 'fonts');
fs.mkdirSync(out);
let css = '';
for (const [name, weights] of Object.entries(FONTS)) for (const w of weights) {
  const dir = path.join(root, 'node_modules/@fontsource', name);
  css += fs.readFileSync(path.join(dir, w + '.css'), 'utf8').replace(/url\(\.\/files\/([^)]+\.woff2)\)[^;]*;/g, (_, f) => {
    fs.copyFileSync(path.join(dir, 'files', f), path.join(out, f));
    return `url(${f}) format('woff2');`;
  });
}
fs.writeFileSync(path.join(out, 'fonts.css'), css);
const page = path.join(dist, 'index.html'), html = fs.readFileSync(page, 'utf8');
const next = html.replace(/href="https:\/\/fonts\.googleapis\.com[^"]+"/, 'href="fonts/fonts.css"');
if (next === html) throw Error('index.html에서 글꼴 링크를 찾지 못했습니다');
fs.writeFileSync(page, next);
fs.writeFileSync(path.join(dist, 'version.js'), `window.YEOBAEK_APP = ${JSON.stringify({ version, repo })};\n`);
fs.rmSync(path.join(dist, 'README.md'), { force: true });
console.log(`dist 준비 완료: ${version} ${repo}`);
