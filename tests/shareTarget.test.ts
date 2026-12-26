import test from 'node:test';
import assert from 'node:assert/strict';
import { classifySharedUrl } from '../src/lib/shareTarget';

test('classifies official YouTube domains and short links', () => {
  for (const url of [
    'https://youtube.com/watch?v=abc',
    'https://www.youtube.com/watch?v=abc',
    'https://music.youtube.com/watch?v=abc',
    'https://youtu.be/abc',
  ]) {
    assert.equal(classifySharedUrl(url), 'youtube', url);
  }
});

test('does not classify deceptive YouTube lookalike domains', () => {
  for (const url of [
    'https://notyoutube.com/watch?v=abc',
    'https://youtube.com.evil.example/watch?v=abc',
    'https://youtube-com.example/watch?v=abc',
  ]) {
    assert.equal(classifySharedUrl(url), 'web', url);
  }
});

test('classifies official Reddit domains and short links', () => {
  for (const url of [
    'https://reddit.com/r/test',
    'https://www.reddit.com/r/test',
    'https://old.reddit.com/r/test',
    'https://redd.it/abc',
  ]) {
    assert.equal(classifySharedUrl(url), 'reddit', url);
  }
});

test('does not classify deceptive Reddit lookalike domains', () => {
  for (const url of [
    'https://notreddit.com/r/test',
    'https://reddit.com.evil.example/r/test',
    'https://reddit-com.example/r/test',
  ]) {
    assert.equal(classifySharedUrl(url), 'web', url);
  }
});
