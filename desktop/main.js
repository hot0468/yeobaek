const { app, BrowserWindow, ipcMain, protocol, net, shell, safeStorage, nativeTheme } = require('electron');
const { autoUpdater } = require('electron-updater');
const { pathToFileURL } = require('node:url');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const T = app.isPackaged ? {} : process.env;   // 시험용 주소는 설치된 앱에서 쓸 수 없다
const AUTH = T.YB_AUTH || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = T.YB_TOKEN || 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const WWW = app.isPackaged ? path.join(process.resourcesPath, 'www') : path.join(__dirname, '../dist');
const ORIGIN = 'app://yeobaek';
if (T.YB_DATA) app.setPath('userData', T.YB_DATA);

let google = {};
try { google = JSON.parse(fs.readFileSync(path.join(__dirname, 'google.json'), 'utf8')); } catch {}

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();

let win = null, closing = false;
app.on('second-instance', () => { if (win) { win.isMinimized() && win.restore(); win.focus(); } });

/* 로그인: 시스템 브라우저에서 하고, 갱신 토큰은 윈도우 계정으로 암호화해 보관한다 */
const store = () => path.join(app.getPath('userData'), 'login.bin');
let access = null, refresh = null;
function loadRefresh() {
  if (refresh) return refresh;
  try { refresh = safeStorage.decryptString(fs.readFileSync(store())); } catch { refresh = null; }
  return refresh;
}
function saveRefresh(v) {
  refresh = v;
  if (!v) return fs.rmSync(store(), { force: true });
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(store(), safeStorage.encryptString(v));
}
async function exchange(params) {
  const r = await net.fetch(TOKEN, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: google.id, client_secret: google.secret, ...params }).toString() });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(Error(j.error || 'token ' + r.status), { google: j.error });
  access = { value: j.access_token, exp: Date.now() + (j.expires_in - 120) * 1000 };
  if (j.refresh_token) saveRefresh(j.refresh_token);
  return true;
}
let renewing = null;
async function token() {
  if (access && access.exp > Date.now()) return access.value;
  if (!loadRefresh()) return null;
  renewing ||= exchange({ grant_type: 'refresh_token', refresh_token: refresh }).finally(() => (renewing = null));
  try { await renewing; return access.value; }
  catch (e) { if (e.google === 'invalid_grant') { saveRefresh(null); access = null; return null; } throw e; }
}
let pending = null;
function interactive() {
  pending?.abort();
  const verifier = crypto.randomBytes(48).toString('base64url'), state = crypto.randomBytes(24).toString('base64url');
  return new Promise((ok, no) => {
    let redirect, timer;
    const done = (f, v) => { clearTimeout(timer); srv.close(); pending = null; f(v); };
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/' || u.searchParams.get('state') !== state) { res.writeHead(404); return res.end(); }
      const code = u.searchParams.get('code');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', Connection: 'close' });
      res.end(`<!DOCTYPE html><meta charset="utf-8"><title>여백</title><p style="font:20px sans-serif;margin:3em">${code ? '로그인했습니다. 이 창을 닫고 여백으로 돌아가세요.' : '로그인을 취소했습니다. 이 창을 닫아도 됩니다.'}</p>`);
      win?.show(); win?.focus();
      if (!code) return done(ok, false);
      exchange({ grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect }).then(() => done(ok, true), e => done(no, e));
    });
    srv.on('error', no);
    srv.listen(0, '127.0.0.1', () => {
      redirect = `http://127.0.0.1:${srv.address().port}`;
      const url = AUTH + '?' + new URLSearchParams({ client_id: google.id, redirect_uri: redirect, response_type: 'code', scope: SCOPE, state,
        code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent' });
      T.YB_AUTH ? net.fetch(url) : shell.openExternal(url);
    });
    timer = setTimeout(() => done(ok, false), 5 * 60000);
    pending = { abort: () => done(ok, false) };
  });
}

/* 화면에서 부를 수 있는 일. 우리 화면이 보낸 것만 받고, 토큰은 화면에 넘기지 않는다 */
const handle = (name, f) => ipcMain.handle(name, (e, a) => {
  if (!e.senderFrame?.url.startsWith(ORIGIN + '/')) throw Error('forbidden');
  return f(a);
});
handle('login', async ask => {
  if (!google.id) { if (ask) throw Error('구글 로그인 설정 없이 만든 앱입니다.'); return false; }
  if (await token().catch(() => null)) return true;
  return ask ? interactive() : false;
});
handle('logout', () => { access = null; saveRefresh(null); });
handle('request', async ({ url, method, headers, body }) => {
  if (!String(url).startsWith(API)) throw Error('forbidden');
  for (let i = 0; ; i++) {
    const t = await token();
    if (!t) return { status: 401, text: '' };
    const r = await net.fetch(T.YB_API ? url.replace(API, T.YB_API) : url, { method, headers: { ...headers, Authorization: 'Bearer ' + t }, body });
    if (r.status === 401 && !i) { access = null; continue; }
    return { status: r.status, text: await r.text() };
  }
});

// 창 위쪽 막대와 켤 때 바탕색도 앱의 밝기를 따른다
const modeFile = () => path.join(app.getPath('userData'), 'theme.txt');
const setMode = m => { nativeTheme.themeSource = { light: 'light', dark: 'dark' }[m] || 'system'; win?.setBackgroundColor(nativeTheme.shouldUseDarkColors ? '#17181a' : '#ffffff'); };
handle('theme', m => { setMode(m); fs.writeFile(modeFile(), String(m), () => {}); });

/* 업데이트: GitHub Releases에서 받아 두고, 다시 시작하거나 끌 때 설치한다 */
let ready = null;
autoUpdater.on('update-downloaded', i => { ready = i.version; win?.webContents.send('update-ready', i.version); });
autoUpdater.on('error', () => {});
handle('checkUpdate', async () => {
  if (!app.isPackaged) return null;
  if (ready) return ready;
  const r = await autoUpdater.checkForUpdates();
  if (!r?.isUpdateAvailable) return null;
  await r.downloadPromise;
  return r.updateInfo.version;
});
handle('installUpdate', async () => { await flush(); closing = true; autoUpdater.quitAndInstall(); });
const poll = () => app.isPackaged && autoUpdater.checkForUpdates().catch(() => {});

let flushed = null;
handle('flushed', () => flushed?.());
const flush = () => new Promise(ok => {
  const t = setTimeout(ok, 6000);
  flushed = () => { clearTimeout(t); ok(); };
  win && !win.webContents.isDestroyed() ? win.webContents.send('closing') : flushed();
});

function open() {
  const file = path.join(app.getPath('userData'), 'window.json');
  let size = { width: 1180, height: 800 };
  try { size = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  win = new BrowserWindow({ ...size, minWidth: 380, minHeight: 480, title: '여백', autoHideMenuBar: true, backgroundColor: nativeTheme.shouldUseDarkColors ? '#17181a' : '#ffffff',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (url.startsWith('https://')) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN + '/')) e.preventDefault(); });
  win.on('close', async e => {
    if (closing) return;
    e.preventDefault();
    try { fs.writeFileSync(file, JSON.stringify(win.getNormalBounds())); } catch {}
    win.hide();
    await flush();
    closing = true;
    win.close();
  });
  win.on('closed', () => (win = null));
  win.loadURL(ORIGIN + '/index.html');
}
app.whenReady().then(() => {
  if (T.YB_DATA && process.platform === 'linux') safeStorage.setUsePlainTextEncryption(true);
  protocol.handle('app', req => {
    const u = new URL(req.url), f = path.normalize(path.join(WWW, decodeURIComponent(u.pathname)));
    if (u.host !== 'yeobaek' || !f.startsWith(WWW + path.sep)) return new Response('', { status: 404 });
    return net.fetch(pathToFileURL(f).toString());
  });
  try { setMode(fs.readFileSync(modeFile(), 'utf8')); } catch {}
  open();
  setTimeout(poll, 4000);
  setInterval(poll, 4 * 36e5);
});
if (T.YB_DATA) process.on('SIGUSR2', () => win?.close());
app.on('window-all-closed', () => app.quit());
