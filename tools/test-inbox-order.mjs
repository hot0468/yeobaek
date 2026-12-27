import test from 'node:test';
import assert from 'node:assert/strict';

// IndexedDB and the browser are not needed to test order-only changes.
globalThis.self = {};
const S = await import('../www/js/store.js');
const I = await import('../www/js/inbox.js');

let serial = 0;
function fixture(titles) {
  const id = 's' + ++serial, title = '순서 시험 ' + serial;
  S.seed({ id, title, type: 'story', touched: 1, updated: 1 });
  const chapters = titles.map((title, i) => ({
    id: id + 'c' + i, title, type: 'chapter', storyId: id, order: i + 1,
    text: '본문 ' + i, memos: [{ id: 'm' + i, start: 0, end: 2, text: '메모 ' + i }],
    created: 10, updated: 20 + i
  }));
  chapters.forEach(S.seed);
  return { id, title, chapters };
}
const command = (s, anchor, ...names) => '# 작품: ' + s.title + '\n\n## 순서: ' + anchor + '\n' + names.join('\n');
const titles = s => S.list('chapter', s.id).map(c => c.title);
const otherFields = c => { const { order, ...rest } = c; return rest; };

test('기준 글 바로 뒤에 선택한 글을 이동하고 나머지 순서와 내용은 유지한다', () => {
  const s = fixture(['앞 글', '기준', '기타 A', '셋째', '기타 B', '첫째', '둘째']);
  const other = fixture(['다른 작품']);
  const before = S.get(other.chapters[0].id);
  const r = I.apply(command(s, '기준', '첫째', '둘째', '셋째'));
  assert.deepEqual(r.log, ['글 3편의 순서를 바꿈']);
  assert.deepEqual(titles(s), ['앞 글', '기준', '첫째', '둘째', '셋째', '기타 A', '기타 B']);
  s.chapters.forEach(c => assert.deepEqual(otherFields(S.get(c.id)), otherFields(c)));
  assert.deepEqual(S.get(other.chapters[0].id), before);
  const revs = s.chapters.map(c => S.rec(c.id).rev);
  assert.deepEqual(I.apply(command(s, '기준', '첫째', '둘째', '셋째')).log, ['이미 지정한 순서입니다.']);
  assert.deepEqual(s.chapters.map(c => S.rec(c.id).rev), revs);
});

test('맨 앞으로 이동하고 목록의 마크다운 불릿을 허용한다', () => {
  const s = fixture(['첫 글', '둘째', '셋째']);
  assert.ifError(I.apply(command(s, '맨 앞', '- 셋째', '- 둘째')).error);
  assert.deepEqual(titles(s), ['셋째', '둘째', '첫 글']);
});

test('존재하지 않는 제목, 중복 제목, 중복 목록, 기준 글 포함은 전체를 거부한다', () => {
  const s = fixture(['기준', '하나', '같은 제목', '같은 제목', '둘']);
  const invalid = [
    command(s, '기준', '둘', '없는 글'), command(s, '기준', '같은 제목'),
    command(s, '기준', '하나', '하나'), command(s, '기준', '기준', '둘'),
    command(s, '없는 기준', '하나'), command(s, '같은 제목', '하나'),
    command(s, '기준')
  ];
  const before = structuredClone(S.all());
  for (const raw of invalid) {
    const r = I.apply(raw);
    assert.ok(r.error);
    assert.deepEqual(S.all(), before);
  }
});

test('순서 변경은 별도 명령만 허용하고 존재하지 않는 작품을 만들지 않는다', () => {
  const s = fixture(['기준', '첫째']);
  const before = structuredClone(S.all());
  assert.ok(I.apply(command(s, '기준', '첫째') + '\n\n## 글: 새 글\n본문').error);
  assert.ok(I.apply('# 작품: 없는 작품\n## 순서: 맨 앞\n첫째').error);
  assert.ok(I.apply('## 순서: 맨 앞\n첫째').error);
  assert.deepEqual(S.all(), before);
});

test('기존 새 글 명령은 그대로 동작한다', () => {
  const s = fixture(['기준']);
  assert.ifError(I.apply('# 작품: ' + s.title + '\n## 글: 새 글\n새 본문').error);
  assert.deepEqual(titles(s), ['기준', '새 글']);
  assert.equal(S.list('chapter', s.id).at(-1).text, '새 본문');
});
