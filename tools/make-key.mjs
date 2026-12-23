// 안드로이드 서명 열쇠를 한 번만 만든다. 이 열쇠가 바뀌면 설치된 앱을 업데이트할 수 없다.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const dir = path.resolve(import.meta.dirname, '../signing'), ks = path.join(dir, 'yeobaek.keystore');
const tool = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'keytool') : 'keytool';
if (fs.existsSync(ks)) { console.error('이미 signing/yeobaek.keystore가 있습니다. 덮어쓰지 않고 멈춥니다.'); process.exit(1); }
fs.mkdirSync(dir, { recursive: true });
const pass = randomBytes(18).toString('hex');
const run = a => {
  const r = spawnSync(tool, a, { encoding: 'utf8' });
  if (r.error) { console.error('keytool을 찾지 못했습니다. JDK를 설치하고 JAVA_HOME을 설정해 주세요.'); process.exit(1); }
  if (r.status) { console.error(r.stdout + r.stderr); process.exit(1); }
  return r.stdout;
};
run(['-genkeypair', '-keystore', ks, '-storetype', 'PKCS12', '-alias', 'yeobaek', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '18250', '-storepass', pass, '-keypass', pass, '-dname', 'CN=yeobaek']);
const sha1 = run(['-J-Duser.language=en', '-list', '-v', '-keystore', ks, '-storepass', pass]).match(/SHA1: ([0-9A-F:]+)/)[1];
fs.writeFileSync(path.join(dir, 'ANDROID_KEYSTORE_B64.txt'), fs.readFileSync(ks).toString('base64'));
fs.writeFileSync(path.join(dir, 'ANDROID_KEY_PASSWORD.txt'), pass);
fs.writeFileSync(path.join(dir, 'SHA-1.txt'), sha1);
console.log(`signing 폴더를 만들었습니다. 다른 곳에도 꼭 백업해 두세요.\n\n구글 클라우드 Android 클라이언트에 넣을 값\n  패키지 이름: app.yeobaek.writer\n  SHA-1: ${sha1}`);
