// 웹, PC 앱, 안드로이드 앱의 차이를 한곳에 모은다
const pc = self.yeobaekDesktop || null;
const cap = !pc && self.Capacitor?.nativePromise && self.Capacitor.getPlatform?.() === 'android' ? self.Capacitor : null;
export const kind = pc ? 'desktop' : cap ? 'android' : 'web';
export const isApp = kind !== 'web';
export const info = self.YEOBAEK_APP || { version: 'dev', repo: '' };
const and = (m, o = {}) => cap.nativePromise('Yeobaek', m, o);

let held = null;
// 로그인. ask가 거짓이면 화면을 띄우지 않고, 안 되면 false를 돌려준다.
export async function login(ask) {
  if (pc) return pc.login(!!ask);
  try {
    const { token } = await and('authorize', { interactive: !!ask });
    held = token ? { token, at: Date.now() } : null;
    return !!token;
  } catch (e) { held = null; if (ask) throw e; return false; }
}
export const logout = async () => { held = null; if (pc) await pc.logout(); };

export async function request(url, opt = {}) {
  if (pc) {
    const r = await pc.request({ url, method: opt.method || 'GET', headers: opt.headers || {}, body: opt.body });
    return { ok: r.status >= 200 && r.status < 300, status: r.status, text: async () => r.text, json: async () => JSON.parse(r.text) };
  }
  if (!held || Date.now() - held.at > 3e5) await login(false);
  if (!held) return { ok: false, status: 401, text: async () => '' };
  const go = () => fetch(url, { ...opt, headers: { ...opt.headers, Authorization: 'Bearer ' + held.token } });
  let r = await go();
  if (r.status === 401) {
    await and('clearToken', { token: held.token }).catch(() => {});
    if (await login(false)) r = await go();
  }
  return r;
}

export const saveText = (name, text) => and('saveText', { name, text });
// 다른 앱에서 공유로 보낸 글을 한 번만 꺼낸다
export const takeShared = async () => cap ? (await and('takeShared').catch(() => ({}))).text || '' : '';
export const openUrl = url => and('openUrl', { url });
export const theme = mode => pc ? pc.theme(mode) : cap?.nativePromise('SystemBars', 'setStyle', { style: { light: 'LIGHT', dark: 'DARK' }[mode] || 'DEFAULT' }).catch(() => {});

export const newer = (a, b) => {
  const [x, y] = [a, b].map(v => v.replace(/^v/, '').split('.').map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
// 새 버전이 있으면 { version, apply }, 없으면 null
export async function checkUpdate() {
  if (pc) { const v = await pc.checkUpdate(); return v ? { version: v, apply: () => pc.installUpdate() } : null; }
  if (!cap || !info.repo) return null;
  const r = await fetch(`https://api.github.com/repos/${info.repo}/releases/latest`, { cache: 'no-store' });
  if (!r.ok) throw Error('update ' + r.status);
  const rel = await r.json(), apk = rel.assets?.find(a => a.name.endsWith('.apk'));
  return apk && newer(rel.tag_name, info.version) ? { version: rel.tag_name.replace(/^v/, ''), apply: () => and('openUrl', { url: apk.browser_download_url }) } : null;
}
export const onUpdateReady = f => pc?.onUpdateReady(v => f({ version: v, apply: () => pc.installUpdate() }));
export const onClosing = f => pc?.onClosing(f);
