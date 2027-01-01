import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_WIDGET_QUICK_ACTION_IDS,
  DEFAULT_WIDGET_CONFIG,
  clampWidgetOpacity,
  filterArticlesForWidget,
  getMaxQuickActionsForLayout,
  getVisibleQuickActions,
  moveWidgetQuickAction,
  sanitizeWidgetConfig,
  toggleWidgetQuickAction,
} from '../src/lib/widgetSettings.ts';

test('sanitizeWidgetConfig returns safe defaults and preserves legacy textSize fallback', () => {
  const fresh = sanitizeWidgetConfig(null, 'lg');
  assert.equal(fresh.layout, 'auto');
  assert.equal(fresh.theme, 'auto');
  assert.equal(fresh.opacity, 100);
  assert.equal(fresh.textSize, 'lg');
  assert.equal(fresh.maxArticles, 10);
  assert.equal(fresh.unreadOnly, false);
  assert.deepEqual(fresh.quickActions, ALL_WIDGET_QUICK_ACTION_IDS);

  const sanitized = sanitizeWidgetConfig({
    layout: '4x4',
    theme: 'amoled',
    opacity: 25,
    textSize: 'invalid',
    maxArticles: 20,
    unreadOnly: true,
    selectedSources: [' Ansa ', 'Ansa', '', 'Il Post'],
    quickActions: ['tts', 'unknown', 'search', 'tts'],
  }, 'xl');

  assert.equal(sanitized.layout, '4x4');
  assert.equal(sanitized.theme, 'amoled');
  assert.equal(sanitized.opacity, 40);
  assert.equal(sanitized.textSize, 'xl');
  assert.equal(sanitized.maxArticles, 20);
  assert.equal(sanitized.unreadOnly, true);
  assert.deepEqual(sanitized.selectedSources, ['Ansa', 'Il Post']);
  assert.deepEqual(sanitized.quickActions, ['tts', 'search']);
});

test('clampWidgetOpacity clamps between 40 and 100 in steps of 5', () => {
  assert.equal(clampWidgetOpacity(10), 40);
  assert.equal(clampWidgetOpacity(73), 75);
  assert.equal(clampWidgetOpacity(150), 100);
  assert.equal(clampWidgetOpacity(NaN), 100);
});

test('getVisibleQuickActions adapts shortcut count to 2x2, 4x2, and 4x4 widget dimensions', () => {
  assert.equal(getMaxQuickActionsForLayout('2x2'), 3);
  assert.equal(getMaxQuickActionsForLayout('4x2'), 5);
  assert.equal(getMaxQuickActionsForLayout('4x4'), 6);
  assert.equal(getMaxQuickActionsForLayout('4x4', true), 8);

  const actions = DEFAULT_WIDGET_CONFIG.quickActions;
  assert.equal(getVisibleQuickActions(actions, '2x2').length, 3);
  assert.equal(getVisibleQuickActions(actions, '4x2').length, 5);
  assert.equal(getVisibleQuickActions(actions, '4x4').length, 6);
  assert.equal(getVisibleQuickActions(actions, '4x4', true).length, 7);
});

test('quick action reordering and toggling keep order intact without duplicates', () => {
  const initial = ['refresh', 'search', 'saved'];
  assert.deepEqual(moveWidgetQuickAction(initial, 'saved', -1), ['refresh', 'saved', 'search']);
  assert.deepEqual(moveWidgetQuickAction(initial, 'refresh', -1), ['refresh', 'search', 'saved']);
  assert.deepEqual(moveWidgetQuickAction(initial, 'saved', 1), ['refresh', 'search', 'saved']);

  const removed = toggleWidgetQuickAction(initial, 'search');
  assert.deepEqual(removed, ['refresh', 'saved']);
  const added = toggleWidgetQuickAction(removed, 'sources');
  assert.deepEqual(added, ['refresh', 'saved', 'sources']);
});

test('filterArticlesForWidget applies selectedSources, unreadOnly, and maxArticles limit', () => {
  const articles = [
    { articleKey: 'k1', link: 'https://a.it/1', sourceName: 'ANSA' },
    { articleKey: 'k2', link: 'https://a.it/2', sourceName: 'Il Post' },
    { articleKey: 'k3', link: 'https://a.it/3', sourceName: 'ANSA' },
    { articleKey: 'k4', link: 'https://a.it/4', sourceName: 'ANSA' },
  ];
  const readSet = new Set(['k1']);

  const filtered = filterArticlesForWidget(
    articles,
    { selectedSources: ['ansa'], unreadOnly: true, maxArticles: 1 },
    readSet
  );
  assert.deepEqual(filtered.map((a) => a.articleKey), ['k3']);

  const allSources = filterArticlesForWidget(
    articles,
    { selectedSources: [], unreadOnly: false, maxArticles: 5 },
    readSet
  );
  assert.equal(allSources.length, 4);
});
