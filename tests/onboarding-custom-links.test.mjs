import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {existsSync, readFileSync} from 'node:fs';
import {createServer} from 'vite';

test('first-run StarterFeedPicker removes preset site links and lets users enter custom links', async () => {
  const source = readFileSync(new URL('../src/components/StarterFeedPicker.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /STARTER_GROUPS|starterFeedsFor|toggleStarterGroup|verifyStarterFeeds/);
  assert.match(source, /discoverFeed/);

  const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'});
  try {
    const {StarterFeedPicker} = await server.ssrLoadModule('/src/components/StarterFeedPicker.tsx');
    const html = renderToStaticMarkup(
      React.createElement(StarterFeedPicker, {onAdd() {}, onContinue() {}}),
    );
    assert.match(html, /Link del sito o feed RSS/);
    assert.match(html, /Continua senza siti/);
    assert.doesNotMatch(html, /ANSA|Repubblica|Il Post|HDBlog|GialloZafferano|Gazzetta/);
  } finally {
    await server.close();
  }
});

test('Seguiti and AddSiteModal remove all proposed/suggested publishers and catalogs', async () => {
  assert.equal(existsSync(new URL('../src/lib/recommendations.ts', import.meta.url)), false);

  for (const rel of [
    '../src/App.tsx',
    '../src/types/feed.ts',
    '../src/lib/youtube.ts',
    '../src/components/SitesView.tsx',
    '../src/components/AddSiteModal.tsx',
    '../src/components/YouTubeView.tsx',
  ]) {
    const source = readFileSync(new URL(rel, import.meta.url), 'utf8');
    assert.doesNotMatch(
      source,
      /DISCOVERY_CATALOG|SUGGESTED_FEEDS|SUGGESTED_YOUTUBE_CHANNELS|getRecommendedSites|Siti proposti|Siti consigliati|Podcast e canali più seguiti/,
      `Unexpected suggested publisher reference in ${rel}`
    );
  }

  const server = await createServer({server: {middlewareMode: true, hmr: false}, appType: 'custom'});
  try {
    const {SitesView} = await server.ssrLoadModule('/src/components/SitesView.tsx');
    const {AddSiteModal} = await server.ssrLoadModule('/src/components/AddSiteModal.tsx');
    const {YouTubeView} = await server.ssrLoadModule('/src/components/YouTubeView.tsx');
    const nop = () => {};

    const sitesHtml = renderToStaticMarkup(
      React.createElement(SitesView, {
        inHub: true,
        feeds: [],
        feedStatuses: {},
        allCategories: ['Notizie'],
        customCategories: [],
        onAddFeed: nop,
        onAddCustomCategory: () => null,
        onRemoveCustomCategory: nop,
        onUpdateCategory: nop,
        onEditFeed: () => ({ok: true}),
        onToggleFeed: nop,
        onRemoveFeed: nop,
      }),
    );
    assert.doesNotMatch(sitesHtml, /Siti proposti|Gazzetta|Wired|Il Post|ANSA|Repubblica/);

    const modalHtml = renderToStaticMarkup(
      React.createElement(AddSiteModal, {
        open: true,
        existingFeeds: [],
        categories: ['Notizie'],
        onClose: nop,
        onRequestAddFeed: nop,
      }),
    );
    assert.doesNotMatch(modalHtml, /Siti consigliati|Esempi rapidi|Il Post|ANSA|Repubblica|Wired|Gazzetta|r\/italy|simplecast/);

    const ytHtml = renderToStaticMarkup(
      React.createElement(YouTubeView, {
        youtubeFeeds: [],
        savedKeySet: new Set(),
        onToggleSave: nop,
        onAddManualChannel: nop,
        onRemoveFeed: nop,
        statuses: {},
        onToggleFeed: nop,
        onRenameFeed: () => ({ok: true}),
        videos: [],
        loading: false,
        loadError: null,
        lastUpdated: null,
        onRefresh: async () => {},
        showAppIcon: false,
      }),
    );
    assert.match(ytHtml, /Nessun canale YouTube seguito/);
    assert.doesNotMatch(ytHtml, /Podcast e canali più seguiti|Scopri canali|Breaking Italy|Geopop|Chora Media|Il Post/);
  } finally {
    await server.close();
  }
});
