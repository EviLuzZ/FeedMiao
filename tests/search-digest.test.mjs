import test from 'node:test';
import assert from 'node:assert/strict';
import { searchContent } from '../src/lib/globalSearch.ts';
import { selectDigestArticles } from '../src/lib/digestSelection.ts';

const now = Date.parse('2026-12-27T09:00:00Z');
const article = (key, title, iso = '2026-12-27T08:30:00Z') => ({
  id: key, articleKey: key, feedId: 'rss_1', title, link: 'https://example.com/' + key,
  sourceName: 'Tecnologia', sourceUrl: 'https://example.com', faviconUrl: '', category: 'News',
  author: '', publishedAt: iso, excerpt: 'Ricerca e innovazione', paragraphs: ['Nuovo modello'], imageUrl: '', readMinutes: 1,
});
const a = article('a', 'Novità Samsung');
const b = article('b', 'Samsung Galaxy');
const video = article('v', 'Samsung review');
const data = { rss: [a], telegram: [b], youtube: [video], saved: [a], amazon: [{ id: 'p', title: 'Samsung monitor', asin: 'B000TEST12', domain: 'amazon.it' }] };

test('global search combines sources, normalizes accents and removes saved duplicates', () => {
  const result = searchContent('samsung', 'all', data);
  assert.deepEqual(result.map((r) => r.kind), ['rss', 'telegram', 'youtube', 'amazon']);
  assert.equal(searchContent('novita samsung', 'all', data).length, 1);
});
test('global search can filter each source including saved and Amazon ASIN', () => {
  assert.equal(searchContent('samsung', 'saved', data)[0].article.articleKey, 'a');
  assert.equal(searchContent('B000TEST12', 'amazon', data)[0].product.id, 'p');
  assert.equal(searchContent('galaxy', 'youtube', data).length, 0);
});
test('empty query returns no content', () => assert.deepEqual(searchContent('  ', 'all', data), []));
test('digest selects only recent unread articles, sorted newest first and deduplicated', () => {
  const old = article('old', 'Old', '2026-12-25T09:00:00Z');
  const read = article('read', 'Read');
  const newest = article('new', 'Latest', '2026-12-27T08:59:00Z');
  const duplicate = { ...a, articleKey: 'duplicate' };
  const future = article('future', 'Future', '2026-12-28T08:00:00Z');
  assert.deepEqual(selectDigestArticles([old, read, a, newest, duplicate, future], new Set(['read']), now).map((item) => item.articleKey), ['new', 'a']);
});
test('digest does not reuse read or undated articles when the pool is empty', () => {
  assert.deepEqual(selectDigestArticles([a, article('invalid', 'Invalid', '')], new Set(['a']), now), []);
});
