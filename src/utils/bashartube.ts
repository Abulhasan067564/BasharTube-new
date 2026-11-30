export type Language = 'bn' | 'en';
export type ThemeMode = 'dark' | 'light';
export type PrivacyScope = 'everyone' | 'subscribers' | 'nobody';
export type AnalyticsRange = '7d' | '30d' | 'all';

export interface HandleValidationResult {
  valid: boolean;
  normalized: string; // without @, lowercase
  withAt: string; // with @, lowercase
  errorKey?: 'empty' | 'too_short' | 'too_long' | 'invalid_chars';
}

export function normalizeHandle(raw: string): HandleValidationResult {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) {
    return { valid: false, normalized: '', withAt: '@', errorKey: 'empty' };
  }
  const withoutAt = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  if (withoutAt.length < 2) {
    return {
      valid: false,
      normalized: withoutAt,
      withAt: `@${withoutAt}`,
      errorKey: 'too_short',
    };
  }
  if (withoutAt.length > 30) {
    return {
      valid: false,
      normalized: withoutAt,
      withAt: `@${withoutAt}`,
      errorKey: 'too_long',
    };
  }
  if (!/^[a-z0-9_.]{2,30}$/.test(withoutAt)) {
    return {
      valid: false,
      normalized: withoutAt,
      withAt: `@${withoutAt}`,
      errorKey: 'invalid_chars',
    };
  }
  return {
    valid: true,
    normalized: withoutAt,
    withAt: `@${withoutAt}`,
  };
}

export type ParsedRoute =
  | { view: 'home' }
  | { view: 'shorts'; shortCode?: string; handleAlias?: string }
  | { view: 'upload' }
  | { view: 'profile'; handleAlias?: string }
  | { view: 'messages'; peerUid?: string }
  | { view: 'analytics' }
  | { view: 'settings' }
  | { view: 'admin' };

export function parseBasharTubePath(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') {
    return { view: 'home' };
  }
  if (clean === '/shorts') {
    return { view: 'shorts' };
  }
  if (clean === '/upload') return { view: 'upload' };
  if (clean === '/profile') return { view: 'profile' };
  if (clean === '/messages') return { view: 'messages' };
  if (clean === '/analytics') return { view: 'analytics' };
  if (clean === '/settings') return { view: 'settings' };
  if (clean === '/admin') return { view: 'admin' };

  const shortMatch = clean.match(/^\/@([a-zA-Z0-9_.]+)\/shorts\/([a-zA-Z0-9_-]+)$/);
  if (shortMatch) {
    return {
      view: 'shorts',
      handleAlias: shortMatch[1].toLowerCase(),
      shortCode: shortMatch[2],
    };
  }

  const profileMatch = clean.match(/^\/@([a-zA-Z0-9_.]+)$/);
  if (profileMatch) {
    return {
      view: 'profile',
      handleAlias: profileMatch[1].toLowerCase(),
    };
  }

  return { view: 'home' };
}

export function buildShortVideoUrl(origin: string, handle: string, shortCode: string): string {
  const norm = normalizeHandle(handle);
  const cleanHandle = norm.withAt || '@user';
  return `${origin.replace(/\/+$/, '')}/${cleanHandle}/shorts/${shortCode}`;
}

export function buildChannelUrl(origin: string, handle: string): string {
  const norm = normalizeHandle(handle);
  return `${origin.replace(/\/+$/, '')}/${norm.withAt}`;
}

export type SwipeDelta = { dx: number; dy: number };
export type NavigationStep = 'next' | 'prev' | 'none';

/**
 * 4-way swipe navigation contract:
 * Swipe Up (dy < -threshold) = Next Video
 * Swipe Down (dy > threshold) = Previous Video
 * Swipe Left (dx < -threshold) = Next Video
 * Swipe Right (dx > threshold) = Previous Video
 * Strictly 1 video change per swipe gesture.
 */
export function resolveSwipeDirection(delta: SwipeDelta, threshold = 48): NavigationStep {
  const absX = Math.abs(delta.dx);
  const absY = Math.abs(delta.dy);
  if (absX < threshold && absY < threshold) {
    return 'none';
  }
  if (absY >= absX) {
    return delta.dy < 0 ? 'next' : 'prev';
  }
  return delta.dx < 0 ? 'next' : 'prev';
}

export function stepVideoIndex(currentIndex: number, totalVideos: number, step: NavigationStep): number {
  if (totalVideos <= 0) return 0;
  if (step === 'next') {
    return Math.min(totalVideos - 1, currentIndex + 1);
  }
  if (step === 'prev') {
    return Math.max(0, currentIndex - 1);
  }
  return Math.max(0, Math.min(totalVideos - 1, currentIndex));
}

export interface AnalyticsEventRecord {
  eventType: 'view' | 'like' | 'comment' | 'share' | 'subscribe';
  dateKey: string; // YYYY-MM-DD
  videoId?: string;
}

export interface DailyAnalyticsPoint {
  dateKey: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  subscribers: number;
}

export interface AggregatedAnalytics {
  views: number;
  likes: number;
  comments: number;
  shares: number;
  subscribers: number;
  series: DailyAnalyticsPoint[];
}

export function getDateKeyDaysAgo(daysAgo: number, now = new Date()): string {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysAgo));
  return d.toISOString().slice(0, 10);
}

export function aggregateAnalyticsByTimeRange(
  events: AnalyticsEventRecord[],
  range: AnalyticsRange,
  now = new Date()
): AggregatedAnalytics {
  const cutoff =
    range === '7d'
      ? getDateKeyDaysAgo(6, now)
      : range === '30d'
        ? getDateKeyDaysAgo(29, now)
        : null;

  const filtered = cutoff ? events.filter((e) => e.dateKey >= cutoff) : events;

  const buckets = new Map<string, DailyAnalyticsPoint>();
  if (range === '7d' || range === '30d') {
    const span = range === '7d' ? 7 : 30;
    for (let i = span - 1; i >= 0; i--) {
      const key = getDateKeyDaysAgo(i, now);
      buckets.set(key, { dateKey: key, views: 0, likes: 0, comments: 0, shares: 0, subscribers: 0 });
    }
  }

  let views = 0;
  let likes = 0;
  let comments = 0;
  let shares = 0;
  let subscribers = 0;

  for (const ev of filtered) {
    if (!buckets.has(ev.dateKey)) {
      buckets.set(ev.dateKey, {
        dateKey: ev.dateKey,
        views: 0,
        likes: 0,
        comments: 0,
        shares: 0,
        subscribers: 0,
      });
    }
    const point = buckets.get(ev.dateKey)!;
    if (ev.eventType === 'view') {
      views += 1;
      point.views += 1;
    } else if (ev.eventType === 'like') {
      likes += 1;
      point.likes += 1;
    } else if (ev.eventType === 'comment') {
      comments += 1;
      point.comments += 1;
    } else if (ev.eventType === 'share') {
      shares += 1;
      point.shares += 1;
    } else if (ev.eventType === 'subscribe') {
      subscribers += 1;
      point.subscribers += 1;
    }
  }

  const series = Array.from(buckets.values()).sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  return { views, likes, comments, shares, subscribers, series };
}

export interface PrivacyCheckParams {
  callerUid: string;
  targetBlockedUids: string[];
  callerBlockedUids: string[];
  targetScope: PrivacyScope;
  callerIsSubscriber: boolean;
}

export function canCommunicate(params: PrivacyCheckParams): { allowed: boolean; reason?: 'blocked' | 'privacy_subscribers' | 'privacy_nobody' } {
  if (
    params.targetBlockedUids.includes(params.callerUid) ||
    params.callerBlockedUids.includes(params.callerUid)
  ) {
    return { allowed: false, reason: 'blocked' };
  }
  if (params.targetScope === 'nobody') {
    return { allowed: false, reason: 'privacy_nobody' };
  }
  if (params.targetScope === 'subscribers' && !params.callerIsSubscriber) {
    return { allowed: false, reason: 'privacy_subscribers' };
  }
  return { allowed: true };
}

export function getConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

export function formatCompactCount(num: number): string {
  if (num < 1000) return String(num);
  if (num < 1_000_000) {
    const val = num >= 10_000 ? Math.round(num / 1000) : Math.round((num / 1000) * 10) / 10;
    return `${val}K`;
  }
  const val = Math.round((num / 1_000_000) * 10) / 10;
  return `${val}M`;
}

export function formatCallDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function canDeleteVideo(videoOwnerUid: string, currentUid?: string): boolean {
  return Boolean(currentUid && videoOwnerUid && videoOwnerUid === currentUid);
}

export function clampVideoIndexAfterDelete(currentIndex: number, remainingCount: number): number {
  if (remainingCount <= 0) return 0;
  return Math.max(0, Math.min(currentIndex, remainingCount - 1));
}

export interface ChannelEngagementStats {
  totalVideos: number;
  totalViews: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
}

export interface VideoEngagementStats {
  status?: string;
  viewsCount?: number;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
}

export function computeChannelStatsAfterVideoDelete(
  channelStats: Partial<ChannelEngagementStats>,
  videoStats: VideoEngagementStats
): ChannelEngagementStats {
  const prevVideos = Math.max(0, Number(channelStats.totalVideos || 0));
  const prevViews = Math.max(0, Number(channelStats.totalViews || 0));
  const prevLikes = Math.max(0, Number(channelStats.totalLikes || 0));
  const prevComments = Math.max(0, Number(channelStats.totalComments || 0));
  const prevShares = Math.max(0, Number(channelStats.totalShares || 0));

  const subViews = Math.max(0, Number(videoStats.viewsCount || 0));
  const subLikes = Math.max(0, Number(videoStats.likesCount || 0));
  const subComments = Math.max(0, Number(videoStats.commentsCount || 0));
  const subShares = Math.max(0, Number(videoStats.sharesCount || 0));

  return {
    totalVideos: videoStats.status === 'published' ? Math.max(0, prevVideos - 1) : prevVideos,
    totalViews: Math.max(0, prevViews - subViews),
    totalLikes: Math.max(0, prevLikes - subLikes),
    totalComments: Math.max(0, prevComments - subComments),
    totalShares: Math.max(0, prevShares - subShares),
  };
}

export function sanitizeDownloadFilename(title: string, videoUrl?: string, fallbackId = 'short'): string {
  let ext = '.mp4';
  if (videoUrl) {
    const cleanPath = videoUrl.split('?')[0].toLowerCase();
    const match = cleanPath.match(/\.(mp4|webm|mov|mkv)$/);
    if (match) ext = `.${match[1]}`;
  }
  const cleaned = (title || '')
    .replace(/[\\/:*?"<>|\r\n\t;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 72);
  const base = cleaned || `bashartube-${fallbackId}`;
  return `${base}${ext}`;
}

export function buildMediaDownloadUrl(videoUrl: string, title?: string, shortCode?: string): string {
  const safeName = sanitizeDownloadFilename(title || '', videoUrl, shortCode || 'short');
  if (videoUrl.startsWith('/api/media/')) {
    const sep = videoUrl.includes('?') ? '&' : '?';
    return `${videoUrl}${sep}download=1&filename=${encodeURIComponent(safeName)}`;
  }
  return videoUrl;
}

export function buildSocialShareLinks(shareUrl: string, title: string, channelHandle: string) {
  const cleanTitle = (title || 'BasharTube Short').trim();
  const textWithTitle = `${cleanTitle} (${channelHandle}) on BasharTube`;
  const encUrl = encodeURIComponent(shareUrl);
  const encText = encodeURIComponent(textWithTitle);
  const encWhatsapp = encodeURIComponent(`${textWithTitle}\n${shareUrl}`);
  return {
    whatsapp: `https://wa.me/?text=${encWhatsapp}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encUrl}&quote=${encText}`,
    messenger: `https://www.facebook.com/dialog/send?link=${encUrl}`,
    x: `https://twitter.com/intent/tweet?text=${encText}&url=${encUrl}`,
    telegram: `https://t.me/share/url?url=${encUrl}&text=${encText}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encUrl}`,
  };
}

export function canDownloadVideo(
  video?: { status?: string; downloadable?: boolean; videoUrl?: string } | null
): boolean {
  return Boolean(
    video &&
      video.status === 'published' &&
      video.downloadable !== false &&
      (video.videoUrl === undefined || Boolean(video.videoUrl.trim()))
  );
}

