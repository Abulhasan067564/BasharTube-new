import { ShortVideo, WatchHistoryEntry } from '../types/bashartube';
import { Language } from './bashartube';

export function extractTimestampMillis(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0;
  }
  if (value instanceof Date) {
    const ms = value.getTime();
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : 0;
  }
  if (typeof value === 'object') {
    const maybe = value as { toMillis?: () => number; seconds?: number; nanoseconds?: number };
    if (typeof maybe.toMillis === 'function') {
      const ms = maybe.toMillis();
      return Number.isFinite(ms) ? ms : 0;
    }
    if (typeof maybe.seconds === 'number') {
      const nanoMs = typeof maybe.nanoseconds === 'number' ? Math.floor(maybe.nanoseconds / 1_000_000) : 0;
      return maybe.seconds * 1000 + nanoMs;
    }
  }
  return 0;
}

export function buildWatchHistoryPayload(
  video: ShortVideo,
  userUid: string
): Omit<WatchHistoryEntry, 'watchedAt' | 'createdAt' | 'watchCount' | 'liveVideo'> {
  const safeShortCode = (video.shortCode || video.id || 'short').trim().slice(0, 32);
  const normalizedShortCode = safeShortCode.length >= 3 ? safeShortCode : safeShortCode.padEnd(3, '0');
  const safeHandleRaw = (video.channelHandle || '@creator').trim();
  const safeHandle = (safeHandleRaw.length >= 2 ? safeHandleRaw : '@creator').slice(0, 32);

  return {
    videoId: video.id,
    userId: userUid,
    shortCode: normalizedShortCode,
    title: (video.title || 'Short Video').trim().slice(0, 140) || 'Short Video',
    videoUrl: (video.videoUrl || '').trim().slice(0, 1000),
    thumbnailUrl: (video.thumbnailUrl || '').trim().slice(0, 1000),
    ...(video.channelId ? { channelId: video.channelId.slice(0, 128) } : {}),
    channelName: (video.channelName || 'Creator').trim().slice(0, 80) || 'Creator',
    channelHandle: safeHandle,
    channelLogo: (video.channelLogo || '').trim().slice(0, 1000),
    durationSec: Math.max(0, Number(video.durationSec || 0)),
    viewsCount: Math.max(0, Math.floor(Number(video.viewsCount || 0))),
  };
}

export function sortWatchHistoryEntries(entries: WatchHistoryEntry[]): WatchHistoryEntry[] {
  return [...entries].sort((a, b) => {
    const diff = extractTimestampMillis(b.watchedAt) - extractTimestampMillis(a.watchedAt);
    if (diff !== 0) return diff;
    return extractTimestampMillis(b.createdAt) - extractTimestampMillis(a.createdAt);
  });
}

export function filterWatchHistoryEntries(
  entries: WatchHistoryEntry[],
  searchTerm: string
): WatchHistoryEntry[] {
  const needle = searchTerm.trim().toLowerCase();
  if (!needle) return entries;
  return entries.filter(
    (item) =>
      item.title.toLowerCase().includes(needle) ||
      item.channelName.toLowerCase().includes(needle) ||
      item.channelHandle.toLowerCase().includes(needle)
  );
}

export function hydrateWatchHistoryEntries(
  entries: WatchHistoryEntry[],
  liveVideosById: Map<string, ShortVideo | null>
): WatchHistoryEntry[] {
  const deduped = new Map<string, WatchHistoryEntry>();

  for (const entry of sortWatchHistoryEntries(entries)) {
    if (!entry.videoId || deduped.has(entry.videoId)) continue;

    if (liveVideosById.has(entry.videoId)) {
      const live = liveVideosById.get(entry.videoId);
      if (!live || live.status === 'removed') {
        continue;
      }
      if (live.status !== 'published' && live.ownerUid !== entry.userId) {
        continue;
      }
      deduped.set(entry.videoId, {
        ...entry,
        shortCode: live.shortCode || entry.shortCode,
        title: live.title || entry.title,
        videoUrl: live.videoUrl || entry.videoUrl,
        thumbnailUrl: live.thumbnailUrl ?? entry.thumbnailUrl,
        channelId: live.channelId || entry.channelId,
        channelName: live.channelName || entry.channelName,
        channelHandle: live.channelHandle || entry.channelHandle,
        channelLogo: live.channelLogo ?? entry.channelLogo,
        durationSec: live.durationSec ?? entry.durationSec,
        viewsCount: live.viewsCount,
        liveVideo: live,
      });
      continue;
    }

    deduped.set(entry.videoId, entry);
  }

  return sortWatchHistoryEntries(Array.from(deduped.values()));
}

export function toRevisitShortVideo(entry: WatchHistoryEntry): ShortVideo {
  if (entry.liveVideo) {
    return entry.liveVideo;
  }
  return {
    id: entry.videoId,
    shortCode: entry.shortCode,
    ownerUid: '',
    channelId: entry.channelId || '',
    channelName: entry.channelName,
    channelHandle: entry.channelHandle,
    channelLogo: entry.channelLogo || '',
    title: entry.title,
    description: '',
    videoUrl: entry.videoUrl,
    thumbnailUrl: entry.thumbnailUrl || '',
    durationSec: entry.durationSec || 0,
    status: 'published',
    viewsCount: entry.viewsCount || 0,
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
  };
}

export function formatRelativeWatchTime(
  watchedAt: unknown,
  language: Language,
  nowMs = Date.now()
): string {
  const ts = extractTimestampMillis(watchedAt);
  if (!ts) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));

  if (diffSec < 60) {
    return language === 'bn' ? 'এইমাত্র' : 'Just now';
  }
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) {
    return language === 'bn' ? `${diffMin} মি. আগে` : `${diffMin}m ago`;
  }
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) {
    return language === 'bn' ? `${diffHours} ঘ. আগে` : `${diffHours}h ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return language === 'bn' ? `${diffDays} দিন আগে` : `${diffDays}d ago`;
  }
  return new Date(ts).toLocaleDateString(language === 'bn' ? 'bn-BD' : 'en-US', {
    month: 'short',
    day: 'numeric',
  });
}
