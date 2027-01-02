import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createServer } from 'vite';
import { extractItemContentAndImage } from '../server.ts';
import { loadArchivedArticles, saveArchivedArticles } from '../src/lib/articleArchive.ts';

test('ReaderDrawer strictly respects RSS feed content and never scrapes full web pages', () => {
  const source = readFileSync(new URL('../src/components/ReaderDrawer.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /\bfetchFullArticle\b/);
  assert.doesNotMatch(source, /Caricamento articolo completo/);
  assert.match(source, /sanitizeArticleBlocks\(article\.blocks\)/);
});

test('extractItemContentAndImage faithfully preserves full articles, partial articles, and short excerpts', () => {
  const fullHtml = [
    '<p>Primo paragrafo completo con <a href="/dettagli">link interno</a>.</p>',
    '<h2>Sintesi</h2>',
    '<blockquote>Una citazione editoriale importante.</blockquote>',
    '<ul><li>Punto uno</li><li>Punto due</li></ul>',
    '<figure><img src="/foto.jpg" width="800" height="450" alt="Grafico"><figcaption>Didascalia</figcaption></figure>',
    '<p>Conclusione breve.</p>',
  ].join('');
  const full = extractItemContentAndImage(
    { 'content:encoded': fullHtml, summary: 'Anteprima corta' },
    'https://news.example/articolo'
  );
  assert.equal(full.blocks.length, 6);
  assert.equal(full.blocks[0].type, 'paragraph');
  assert.equal(full.blocks[0].links?.[0]?.href, 'https://news.example/dettagli');
  assert.deepEqual(full.blocks[1], { type: 'heading', text: 'Sintesi' });
  assert.deepEqual(full.blocks[2], { type: 'quote', text: 'Una citazione editoriale importante.' });
  assert.deepEqual(full.blocks[3], { type: 'list', items: ['Punto uno', 'Punto due'] });
  assert.deepEqual(full.blocks[4], {
    type: 'image',
    src: 'https://news.example/foto.jpg',
    alt: 'Grafico',
    caption: 'Didascalia',
  });
  assert.deepEqual(full.blocks[5], { type: 'paragraph', text: 'Conclusione breve.' });

  const partial = extractItemContentAndImage(
    { summary: 'Solo la prima parte.<br><br>Continua sul sito originale.' },
    'https://news.example/parziale'
  );
  assert.deepEqual(
    partial.blocks,
    [
      { type: 'paragraph', text: 'Solo la prima parte.' },
      { type: 'paragraph', text: 'Continua sul sito originale.' },
    ]
  );

  const excerptOnly = extractItemContentAndImage(
    { summary: 'Breve estratto.' },
    'https://news.example/breve'
  );
  assert.deepEqual(excerptOnly.blocks, [{ type: 'paragraph', text: 'Breve estratto.' }]);
  assert.deepEqual(excerptOnly.paragraphs, ['Breve estratto.']);
});

test('ReaderDrawer protects unlicensed full RSS blocks, excerpts and title-only entries while preserving original link', async () => {
  const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });
  try {
    const { ReaderDrawer } = await server.ssrLoadModule('/src/components/ReaderDrawer.tsx');
    const baseArticle = {
      id: 'a1',
      articleKey: 'a1',
      feedId: 'f1',
      title: 'Titolo notizia',
      link: 'https://news.example/post',
      sourceName: 'Testata',
      sourceUrl: 'https://news.example',
      faviconUrl: '',
      category: 'Notizie',
      author: 'Redazione',
      publishedAt: '2027-01-01T10:00:00Z',
      excerpt: 'Primo paragrafo.',
      paragraphs: ['Primo paragrafo.', 'Sintesi', 'Secondo paragrafo.'],
      blocks: [
        { type: 'paragraph', text: 'Primo paragrafo.' },
        { type: 'heading', text: 'Sintesi' },
        { type: 'quote', text: 'Citazione fedele.' },
        { type: 'list', items: ['Voce A', 'Voce B'] },
      ],
      imageUrl: '',
      readMinutes: 2,
    };

    const fullHtml = renderToStaticMarkup(
      React.createElement(ReaderDrawer, { article: baseArticle, onClose() {} })
    );
    assert.doesNotMatch(fullHtml, /Sintesi|Citazione fedele|Voce A|Primo paragrafo|Caricamento articolo completo/);
    assert.match(fullHtml, /Leggi sul sito originale/);
    assert.match(fullHtml, /href="https:\/\/news\.example\/post"/);

    const excerptArticle = {
      ...baseArticle,
      articleKey: 'a2',
      paragraphs: ['Solo un estratto concesso dal sito.'],
      blocks: undefined,
      excerpt: 'Solo un estratto concesso dal sito.',
    };
    const excerptHtml = renderToStaticMarkup(
      React.createElement(ReaderDrawer, { article: excerptArticle, onClose() {} })
    );
    assert.doesNotMatch(excerptHtml, /Solo un estratto concesso dal sito\./);
    assert.match(excerptHtml, /Leggi sul sito originale/);

    const titleOnlyArticle = {
      ...baseArticle,
      articleKey: 'a3',
      paragraphs: [],
      blocks: undefined,
      excerpt: '',
    };
    const titleOnlyHtml = renderToStaticMarkup(
      React.createElement(ReaderDrawer, { article: titleOnlyArticle, onClose() {} })
    );
    assert.match(titleOnlyHtml, /Titolo notizia/);
    assert.match(titleOnlyHtml, /Leggi sul sito originale/);
  } finally {
    await server.close();
  }
});

test('articleArchive preserves structured blocks and long RSS feeds without truncating at 16 paragraphs', () => {
  const store = new Map();
  globalThis.window = {
    localStorage: {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    const paragraphs = Array.from({ length: 28 }, (_, i) => `Paragrafo numero ${i + 1} del feed completo.`);
    const blocks = [
      { type: 'heading', text: 'Sezione 1' },
      ...paragraphs.map((text) => ({ type: 'paragraph', text })),
    ];
    saveArchivedArticles([
      {
        id: 'long-1',
        articleKey: 'long-1',
        feedId: 'feed-1',
        title: 'Articolo lungo dal feed',
        link: 'https://news.example/long',
        sourceName: 'Testata',
        sourceUrl: 'https://news.example',
        faviconUrl: '',
        category: 'Notizie',
        author: '',
        publishedAt: '2027-01-01T10:00:00Z',
        excerpt: paragraphs[0],
        paragraphs,
        blocks,
        imageUrl: '',
        readMinutes: 4,
      },
    ]);
    const restored = loadArchivedArticles();
    assert.equal(restored.length, 1);
    assert.equal(restored[0].paragraphs.length, 28);
    assert.equal(restored[0].blocks?.length, 29);
    assert.deepEqual(restored[0].blocks?.[0], { type: 'heading', text: 'Sezione 1' });
  } finally {
    delete globalThis.window;
  }
});
