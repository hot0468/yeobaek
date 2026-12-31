import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.self = {};
const S = await import('../www/js/store.js');
const I = await import('../www/js/inbox.js');
const V = await import('../www/js/editions.js');
const D = await import('../www/js/drive.js');

const story = { id: 'stats', type: 'story', title: '글자 수 시험', touched: 1, updated: 1 };
S.seed(story);
const chapter = (id, text, extra = {}) => ({ type: 'chapter', id, storyId: story.id, title: id, text, memos: [], order: 1, updated: 5, ...extra });

test('예전 받은함 id만 AI로 분류하며 일반 글은 미분류', () => {
  for (const id of ['inabc012', 'twabc123', 'brabc124']) assert.equal(S.originOf(chapter(id, '원고')), 'ai');
  assert.equal(S.originOf(chapter('abc124', '원고')), 'unknown');
  assert.equal(S.originOf(chapter('inabc012', '원고', { origin: 'manual' })), 'manual');
  assert.equal(S.originOf(chapter('inabc012', '원고', { origin: 'unknown' })), 'unknown');
});

test('받은함 새 글과 직접 작성한 글, 예전 글을 각각 집계', () => {
  S.seed(chapter('legacy', '예전\n글'));
  S.put(chapter('manual', '직접 글', { origin: 'manual' }));
  assert.ifError(I.apply('# 작품: 글자 수 시험\n## 글: 받은 글\nAI 글').error);
  const c = S.list('chapter', story.id).find(x => x.title === '받은 글');
  assert.equal(c.origin, 'ai');
  assert.deepEqual(S.writingStats(), { total: 11, ai: 4, manual: 4, unknown: 3 });
  S.put({ ...c, text: 'AI 새 글' });
  assert.equal(S.originOf(S.get(c.id)), 'ai');
  assert.deepEqual(S.writingStats(), { total: 13, ai: 6, manual: 4, unknown: 3 });
});

test('휴지통, 예시, 설정, 다른 문서 유형은 제외한다', () => {
  S.seed({ id: 'guide', type: 'story', title: '예시' });
  S.seed({ id: 'trash', type: 'story', title: '삭제', deleted: true });
  S.seed(chapter('guide1', '예시글', { storyId: 'guide' }));
  S.seed(chapter('trash1', '삭제작품 글', { storyId: 'trash' }));
  S.seed(chapter('trash2', '삭제글', { deleted: true }));
  S.seed(chapter('card', '설정', { type: 'card' }));
  assert.deepEqual(S.writingStats(), { total: 13, ai: 6, manual: 4, unknown: 3 });
});

test('출처 변경은 본문과 마지막 작성 날짜를 건드리지 않는다', () => {
  const before = S.get('legacy');
  S.setOrigin('legacy', 'manual');
  const { origin, originAt, ...rest } = S.get('legacy');
  assert.equal(origin, 'manual');
  assert.equal(typeof originAt, 'number');
  assert.deepEqual(rest, before);
  assert.deepEqual(S.writingStats(), { total: 13, ai: 6, manual: 7, unknown: 0 });
});

test('직접 만든 빈 글을 받은함이 먼저 채우면 AI로 분류하며, 수동 분류를 존중한다', () => {
  const blank = S.put(chapter('blank', '', { origin: 'manual' }));
  assert.equal(S.put({ ...blank, text: '받은 내용' }, 'inbox').origin, 'ai');
  const chosen = S.put(chapter('chosen', '', { origin: 'manual' }));
  S.setOrigin(chosen.id, 'manual');
  assert.equal(S.put({ ...S.get(chosen.id), text: '받은 내용' }, 'inbox').origin, 'manual');
});

test('이전 글 복원은 AI 입력으로 바꾸지 않는다', () => {
  const c = S.put(chapter('restore', '', { origin: 'manual' }));
  assert.equal(S.put({ ...c, text: '복원' }, 'inbox', false, false).origin, 'manual');
});

test('버전 복제와 기기 간 충돌 사본에 예전 받은함 출처가 보존된다', () => {
  const old = chapter('inlegacy', '글');
  S.seed(old);
  const id = V.newVersion(story, '복제', { copyText: true, copySet: false });
  assert.equal(S.list('chapter', id).find(c => c.title === old.title).origin, 'ai');
  const copy = D.reconcile({ ...old, text: '다른 글' }, old).copy;
  assert.equal(copy.origin, 'ai');
  assert.notEqual(copy.id, old.id);
});

test('동일한 본문을 동기화할 때 마지막으로 지정한 출처를 보존한다', () => {
  const a = chapter('synced', '글', { origin: 'manual', originAt: 10 });
  const b = { ...a, origin: 'ai', originAt: 20 };
  assert.equal(D.reconcile(a, b).keep.origin, 'ai');
  assert.equal(D.reconcile(b, a).keep.origin, 'ai');
});
