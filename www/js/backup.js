// 사람이 읽는 글과 되살리기용 파일을 한 zip에 담고, 다시 읽는다.
import * as S from './store.js';
import * as V from './editions.js';
const ORDER = ['인물', '장소', '세계관', '줄거리', '기타'];

// what: 'text' 글만(1화, 2화 제목 줄로 다시 가져올 수 있다), 'cards' 설정까지, 'memos' 메모까지
export function storyText(s, what = 'text') {
  const ch = S.list('chapter', s.id), body = c => {
    const memos = what === 'memos' ? c.memos.filter(m => m.text.trim()) : [];
    return `${c.title || '제목 없음'}\n\n${c.text}` + (memos.length ? '\n\n[메모]\n' + memos.map(m => `- ${m.quote ? `"${m.quote.replace(/\s+/g, ' ').trim()}": ` : ''}${m.text.trim()}`).join('\n') : '');
  };
  const text = ch.map(body).join('\n\n\n');
  if (what === 'text') return text;
  const all = S.list('card', V.cardsOf(s)), cards = [...ORDER.flatMap(k => all.filter(c => c.kind === k)), ...all.filter(c => !ORDER.includes(c.kind))];
  return `작품: ${V.titleOf(s)}\n\n\n` + (cards.length ? '[설정]\n\n' + cards.map(c => `${c.kind}: ${c.title || '이름 없음'}\n${c.text.trim()}`).join('\n\n') + '\n\n\n' : '') + '[글]\n\n' + text;
}

export const fileName = t => t.replace(/[\\/:*?"<>|\n\r\t]/g, ' ').replace(/\s+/g, ' ').replace(/ (\.\w+)$/, '$1').trim().replace(/\.+$/, '').slice(0, 120) || '제목 없음';

const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });
const crc = b => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };

export function zip(files, at = new Date()) {
  const enc = new TextEncoder(), parts = [], dir = [];
  const time = at.getHours() << 11 | at.getMinutes() << 5 | at.getSeconds() >> 1, date = at.getFullYear() - 1980 << 9 | at.getMonth() + 1 << 5 | at.getDate();
  let pos = 0, dirSize = 0;
  const head = (size, set) => { const v = new DataView(new ArrayBuffer(size)); set.forEach(([o, n, x]) => n === 4 ? v.setUint32(o, x, true) : v.setUint16(o, x, true)); return new Uint8Array(v.buffer); };
  for (const [path, text] of files) {
    const name = enc.encode(path), data = enc.encode(text), sum = crc(data);
    const same = o => [[o, 2, 20], [o + 2, 2, 0x800], [o + 4, 2, 0], [o + 6, 2, time], [o + 8, 2, date], [o + 10, 4, sum], [o + 14, 4, data.length], [o + 18, 4, data.length], [o + 22, 2, name.length]];
    parts.push(head(30, [[0, 4, 0x04034b50], ...same(4)]), name, data);
    dir.push(head(46, [[0, 4, 0x02014b50], [4, 2, 20], ...same(6), [42, 4, pos]]), name);
    pos += 30 + name.length + data.length; dirSize += 46 + name.length;
  }
  return new Blob([...parts, ...dir, head(22, [[0, 4, 0x06054b50], [8, 2, files.length], [10, 2, files.length], [12, 4, dirSize], [16, 4, pos]])], { type: 'application/zip' });
}

const DATA = '되살리기용 (지우지 마세요).json';
export function make() {
  const files = [['읽어 주세요.txt', '여백 백업입니다.\n\n작품 폴더의 txt는 메모장으로 바로 읽을 수 있습니다.\n앱에서 되살리려면 이 zip 파일을 풀지 말고 여백의 [환경 > 백업 파일 불러오기]에서 고르세요.\n모든 작품과 메모가 들어 있으니 다른 사람에게 보내지 마세요.\n'.replace(/\n/g, '\r\n')],
    [DATA, JSON.stringify({ app: 'yeobaek', docs: S.all().map(r => r.doc).filter(x => !x.purged) })]];
  const used = new Set();
  for (const s of S.list('story')) {
    if (s.id === 'guide') continue;
    const base = fileName(V.titleOf(s));
    let n = base;
    for (let i = 2; used.has(n); i++) n = `${base} ${i}`;
    used.add(n);
    files.push([`작품/${n}.txt`, storyText(s, 'memos').replace(/\r?\n/g, '\r\n')]);
  }
  return zip(files);
}

// zip이나 예전 json 백업에서 문서를 꺼낸다
export async function read(file) {
  const buf = await file.arrayBuffer(), b = new Uint8Array(buf), v = new DataView(buf);
  let text = null;
  if (b[0] === 0x50 && b[1] === 0x4b) {
    let e = b.length - 22;
    while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
    let p = v.getUint32(e + 16, true);
    for (let i = v.getUint16(e + 10, true); i--;) {
      const how = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), n = v.getUint16(p + 28, true), at = v.getUint32(p + 42, true);
      if (new TextDecoder().decode(b.subarray(p + 46, p + 46 + n)).endsWith('.json')) {
        const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), data = b.subarray(from, from + size);
        text = how === 0 ? new TextDecoder().decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
      }
      p += 46 + n + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
    }
  } else text = new TextDecoder().decode(b);
  const o = JSON.parse(text);
  if (o.app !== 'yeobaek' || !Array.isArray(o.docs)) throw Error('백업이 아님');
  return o.docs;
}
// 여기 없거나 지운 것, 백업이 더 최신인 것만 넣는다. 고치기 전 글은 이전 글에 남는다
export function restore(docs, keep) {
  let n = 0;
  for (const x of docs) {
    if (!x?.id || !x.type || x.id.startsWith('guide')) continue;
    const old = S.get(x.id);
    if (old && (x.type === 'version' || x.deleted || !old.deleted && old.updated >= x.updated)) continue;
    if (old && !old.deleted) keep?.(old);
    S.put(x, 'local', true);
    if (x.type !== 'version' && !x.deleted) n++;
  }
  return n;
}
