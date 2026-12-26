import type { FeedSource } from '../types/feed';

export interface YouTubeVideoItem {
  videoId: string;
  channelId: string;
  channelTitle: string;
  title: string;
  description: string;
  thumbnailUrl: string;
  publishedAt: string;
  url: string;
}

export function isYouTubeUrl(rawUrl: string): boolean {
  if (!rawUrl) return false;
  return /(^|\/\/)(www\.|m\.)?(youtube\.com|youtu\.be)\//i.test(rawUrl);
}

export function isYouTubeFeed(feed: Pick<FeedSource, 'url' | 'siteUrl'>): boolean {
  return isYouTubeUrl(feed.url) || isYouTubeUrl(feed.siteUrl);
}
