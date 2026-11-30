import { ShortVideo } from '../types/bashartube';

export type HomeSortMode = 'latest' | 'popular';

function toTimestampMs(value: any): number {
  if (!value) return 0;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (typeof value === 'object') {
    if (typeof value.toMillis === 'function') return value.toMillis();
    if (typeof value.seconds === 'number') return value.seconds * 1000;
  }
  return 0;
}

export function formatShortDuration(durationSec?: number): string {
  if (typeof durationSec !== 'number' || !Number.isFinite(durationSec) || durationSec <= 0) {
    return '';
  }
  const rounded = Math.max(1, Math.round(durationSec));
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function filterAndSortHomeVideos(
  videos: ShortVideo[],
  query = '',
  sortBy: HomeSortMode = 'latest'
): ShortVideo[] {
  const normalizedQuery = query.trim().toLowerCase();

  const publishedOnly = videos.filter((v) => v && v.status === 'published');

  const filtered = normalizedQuery
    ? publishedOnly.filter((v) => {
        const title = (v.title || '').toLowerCase();
        const channelName = (v.channelName || '').toLowerCase();
        const channelHandle = (v.channelHandle || '').toLowerCase();
        const desc = (v.description || '').toLowerCase();
        return (
          title.includes(normalizedQuery) ||
          channelName.includes(normalizedQuery) ||
          channelHandle.includes(normalizedQuery) ||
          desc.includes(normalizedQuery)
        );
      })
    : publishedOnly;

  if (sortBy === 'popular') {
    return [...filtered].sort((a, b) => {
      const viewDiff = Number(b.viewsCount || 0) - Number(a.viewsCount || 0);
      if (viewDiff !== 0) return viewDiff;
      const likeDiff = Number(b.likesCount || 0) - Number(a.likesCount || 0);
      if (likeDiff !== 0) return likeDiff;
      return toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
    });
  }

  return [...filtered].sort((a, b) => {
    const diff = toTimestampMs(b.createdAt) - toTimestampMs(a.createdAt);
    if (diff !== 0) return diff;
    return 0;
  });
}
