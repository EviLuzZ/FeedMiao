import type { Article, FullArticleContent } from '../types/feed';

export interface ArticleSummary {
  overview: string;
  keyPoints: string[];
  source: 'full' | 'rss';
}

const IT_STOP_WORDS = new Set([
  'il', 'lo', 'la', 'i', 'gli', 'le', 'un', 'uno', 'una', 'del', 'dello', 'della',
  'dei', 'degli', 'delle', 'al', 'allo', 'alla', 'ai', 'agli', 'alle', 'dal',
  'dallo', 'dalla', 'dai', 'dagli', 'dalle', 'nel', 'nello', 'nella', 'nei',
  'negli', 'nelle', 'sul', 'sullo', 'sulla', 'sui', 'sugli', 'sulle', 'di', 'a',
  'da', 'in', 'con', 'su', 'per', 'tra', 'fra', 'che', 'e', 'ed', 'o', 'od', 'ma',
  'però', 'se', 'non', 'più', 'meno', 'anche', 'come', 'quando', 'dove', 'sono',
  'era', 'stato', 'stata', 'stati', 'state', 'essere', 'avere', 'ha', 'hanno',
  'aveva', 'avevano', 'fare', 'fatto', 'può', 'possono', 'questo', 'questa',
  'questi', 'queste', 'quello', 'quella', 'quelli', 'quelle', 'suo', 'sua', 'suoi',
  'sue', 'loro', 'nostro', 'nostra', 'vostro', 'vostra', 'tutto', 'tutta', 'tutti',
  'tutte', 'molto', 'molta', 'molti', 'molte', 'già', 'ancora', 'solo', 'sempre',
  'dopo', 'prima', 'poi', 'mentre', 'invece', 'così', 'qui', 'qua', 'cui', 'chi',
  'quale', 'quali', 'cosa', 'ogni', 'altro', 'altra', 'altri', 'altre', 'uno',
  'due', 'tre', 'the', 'and', 'for', 'that', 'with', 'from', 'this', 'are', 'was',
]);

// Common Italian & general abbreviations that should not trigger sentence splits
const ABBREV_REGEX =
  /\b(dott|prof|sig|sig\.ra|ing|avv|arch|on|sen|art|pag|pp|cfr|es|n|nr|cap|vol|ecc|etc|vs|dr|mr|mrs|ms)\.$/i;

function tokenizeWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(
    (w) => !IT_STOP_WORDS.has(w)
  );
}

function splitSentences(rawText: string): string[] {
  const paragraphs = rawText
    .replace(/\r/g, '\n')
    .split(/\n+/)
    .map((line) => line.replace(/^[-•*]\s*/, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 25);

  const out: string[] = [];
  for (const para of paragraphs) {
    const rawPieces = para.split(/(?<=[.!?])\s+(?=[A-ZÀ-ÖØ-Ý0-9«"“])/);
    let buffer = '';

    for (const piece of rawPieces) {
      const candidate = buffer ? `${buffer} ${piece.trim()}` : piece.trim();
      if (ABBREV_REGEX.test(piece.trim())) {
        buffer = candidate;
        continue;
      }
      buffer = '';
      if (candidate.length >= 35 && candidate.length <= 360) {
        out.push(candidate);
      }
    }

    const tail = buffer.trim();
    if (tail.length >= 35 && tail.length <= 360) {
      out.push(tail);
    }
  }

  return out;
}

function extractArticleBody(
  article: Article,
  fullContent: FullArticleContent | null
): { text: string; source: 'full' | 'rss' } {
  const parts: string[] = [];
  const sourceBlocks =
    fullContent && fullContent.blocks.length > 0
      ? fullContent.blocks
      : Array.isArray(article.blocks) && article.blocks.length > 0
        ? article.blocks
        : [];

  for (const block of sourceBlocks) {
    if (block.type === 'heading' || block.type === 'paragraph' || block.type === 'quote') {
      const trimmed = block.text.trim();
      if (trimmed) parts.push(trimmed);
    } else if (block.type === 'list' && block.items.length > 0) {
      for (const item of block.items) {
        const trimmed = item.trim();
        if (trimmed) parts.push(`- ${trimmed}`);
      }
    }
  }

  const blockText = parts.join('\n\n').trim();
  const rssParts =
    article.paragraphs.length > 0
      ? article.paragraphs
      : article.excerpt
        ? [article.excerpt]
        : [];
  const rssText = rssParts.join('\n\n').trim();

  if (blockText.length >= 160 && blockText.length >= rssText.length * 0.85) {
    return {
      text: blockText.slice(0, 18000),
      source: fullContent?.source === 'full' ? 'full' : 'rss',
    };
  }

  return {
    text: (rssText.length >= blockText.length ? rssText : blockText).slice(0, 18000),
    source: 'rss',
  };
}

/**
 * Computes a deterministic on-device extractive summary directly from the article text.
 * Runs instantaneously with zero network or external API dependencies.
 */
export function buildOfflineExtractiveSummary(
  article: Article,
  fullContent: FullArticleContent | null
): ArticleSummary | null {
  const { text, source } = extractArticleBody(article, fullContent);
  const sentences = splitSentences(text);

  if (sentences.length === 0) {
    const fallback = (text || article.excerpt || '').replace(/\s+/g, ' ').trim();
    if (fallback.length < 30) return null;
    return {
      overview: fallback.length > 360 ? `${fallback.slice(0, 357).trimEnd()}…` : fallback,
      keyPoints: [],
      source,
    };
  }

  const freq = new Map<string, number>();
  const sentenceTokens = sentences.map((s) => tokenizeWords(s));
  for (const tokens of sentenceTokens) {
    for (const w of tokens) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
    }
  }
  const titleWords = new Set(tokenizeWords(article.title));

  const scored = sentences.map((sentence, idx) => {
    const uniqueWords = new Set(sentenceTokens[idx]);
    let score = 0;
    for (const w of uniqueWords) {
      score += freq.get(w) ?? 0;
      if (titleWords.has(w)) score += 2.2;
    }
    const normFactor = Math.max(4, Math.sqrt(uniqueWords.size));
    score /= normFactor;
    if (idx === 0) score *= 1.25;
    else if (idx === 1) score *= 1.1;
    if (sentence.length > 260) score *= 0.9;
    return { sentence, idx, score, tokens: sentenceTokens[idx] };
  });

  const normalizedTitle = article.title.trim().toLowerCase();
  const nonTitleScored = scored.filter(
    (item) => item.sentence.trim().toLowerCase() !== normalizedTitle
  );
  const pool = nonTitleScored.length > 0 ? nonTitleScored : scored;

  const firstCandidate =
    pool[0].score >= (pool[1]?.score ?? 0) * 0.72
      ? pool[0]
      : pool.reduce((best, cur) => (cur.score > best.score ? cur : best), pool[0]);

  const remaining = pool
    .filter((item) => item.idx !== firstCandidate.idx)
    .sort((a, b) => b.score - a.score);

  const selectedBullets: typeof scored = [];
  for (const candidate of remaining) {
    if (selectedBullets.length >= 3) break;
    const candTokenSet = new Set(candidate.tokens);
    const isNearDuplicate = [...selectedBullets, firstCandidate].some((picked) => {
      if (picked.tokens.length === 0 || candTokenSet.size === 0) return false;
      const overlap = picked.tokens.filter((w) => candTokenSet.has(w)).length;
      return overlap / Math.min(picked.tokens.length, candTokenSet.size) > 0.65;
    });
    if (!isNearDuplicate) {
      selectedBullets.push(candidate);
    }
  }

  selectedBullets.sort((a, b) => a.idx - b.idx);

  return {
    overview: firstCandidate.sentence,
    keyPoints: selectedBullets.map((b) => b.sentence),
    source,
  };
}
