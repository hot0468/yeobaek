// 텍스트 파일을 골라 읽는다. 메모장의 옛 한글 저장 방식(ANSI)과 유니코드도 알아본다.
export function decode(buf) {
  const b = new Uint8Array(buf), as = (enc, strict) => new TextDecoder(enc, { fatal: strict }).decode(b);
  if (b[0] === 0xff && b[1] === 0xfe) return as('utf-16le');
  if (b[0] === 0xfe && b[1] === 0xff) return as('utf-16be');
  if (b.subarray(0, 4000).includes(0)) return null;                    // 한글, 워드, 그림처럼 텍스트가 아닌 파일
  try { return as('utf-8', true); } catch {}
  try { return as('euc-kr', true); } catch { return null; }
}
export const tidy = t => t.replace(/\r\n?/g, '\n').replace(/[\u200b\ufeff]/g, '').replace(/[ \t]+$/gm, '').replace(/^\n+|\s+$/g, '');

// '1화', '제2장 비', '프롤로그'처럼 제목만 있는 줄에서 나눈다. 앞뒤가 문장 속이면 나누지 않는다
const HEAD = /^\s*(?:#+\s*)?((?:제\s*)?\d{1,4}\s*(?:화|장|편|부|회)(?:\s*[.:,\-–—]?\s*[^.?!。…”"]{0,30})?|(?:프롤로그|에필로그|서장|종장|외전|후기)(?:\s*\d{1,3})?(?:\s*[.:\-–—]\s*.{1,30})?)\s*$/;
export function split(text) {
  const lines = text.split('\n'), out = [{ title: '', lines: [] }];
  lines.forEach((l, i) => {
    const m = (!i || !lines[i - 1].trim()) && l.match(HEAD);
    m ? out.push({ title: m[1].trim(), lines: [] }) : out.at(-1).lines.push(l);
  });
  const list = out.map(x => ({ title: x.title, text: tidy(x.lines.join('\n')) })).filter(x => x.title || x.text);
  if (!list[0]?.title && list[0]?.text.length <= 40 && !list[0].text.includes('\n')) list[0].skip = true;   // 맨 앞에 적힌 작품 제목
  return list.filter(x => x.title).length > 1 ? list : null;
}

export function pick(multiple) {
  return new Promise(ok => {
    const i = document.createElement('input');
    i.type = 'file'; i.id = 'file-pick'; i.multiple = multiple; i.hidden = true;
    // 안드로이드는 받은 txt를 텍스트로 여기지 않는 일이 많아 거르지 않고, 읽은 뒤에 확인한다
    if (!/Android/i.test(navigator.userAgent)) i.accept = '.txt,.md,text/plain';
    const end = v => { i.remove(); ok(v); };
    i.addEventListener('cancel', () => end(null));
    i.addEventListener('change', async () => {
      const good = [], bad = [];
      for (const f of i.files) {
        const t = f.size > 2e7 ? null : await f.arrayBuffer().then(decode, () => null);
        t == null ? bad.push(f.name) : good.push({ title: f.name.replace(/\.[^.]{1,5}$/, '').normalize('NFC').trim(), text: tidy(t) });
      }
      good.sort((a, b) => a.title.localeCompare(b.title, 'ko', { numeric: true }));
      end({ good, bad });
    });
    document.getElementById('file-pick')?.remove();
    document.body.append(i);
    i.click();
  });
}
