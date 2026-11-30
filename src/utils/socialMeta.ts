export interface SocialShareMetadata {
  title: string;
  description: string;
  canonicalUrl: string;
  siteName: string;
  ogType: 'website' | 'video.other' | 'profile';
  imageUrl: string;
  imageAlt: string;
  videoUrl?: string;
  videoMimeType?: string;
  oembedUrl?: string;
  twitterCard: 'summary_large_image' | 'player';
  authorName?: string;
  authorHandle?: string;
  authorUrl?: string;
  jsonLd?: Record<string, unknown>;
}

export interface VideoMetaInput {
  shortCode: string;
  title: string;
  description?: string;
  channelHandle: string;
  channelName?: string;
  channelLogo?: string;
  thumbnailUrl?: string;
  videoUrl?: string;
  viewsCount?: number;
  durationSec?: number;
  createdAt?: unknown;
}

export interface ChannelMetaInput {
  handle: string;
  name?: string;
  description?: string;
  logoUrl?: string;
  subscribersCount?: number;
  totalVideos?: number;
}

export function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function escapeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
}

export function safeDecodePathname(pathname: string): string {
  try {
    return decodeURIComponent(pathname || '/');
  } catch {
    return pathname || '/';
  }
}

export function toAbsoluteUrl(baseUrl: string, maybeRelative?: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const raw = (maybeRelative || '').trim();
  if (!raw) return `${cleanBase}/og-default.png`;
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('/')) return `${cleanBase}${raw}`;
  return `${cleanBase}/${raw}`;
}

export function guessVideoMimeType(videoUrl?: string): string {
  const clean = (videoUrl || '').split('?')[0].toLowerCase();
  if (clean.endsWith('.webm')) return 'video/webm';
  if (clean.endsWith('.mov')) return 'video/quicktime';
  if (clean.endsWith('.mkv')) return 'video/x-matroska';
  return 'video/mp4';
}

function toIsoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === 'string') return value;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        const d = fn.call(value);
        if (d instanceof Date && !Number.isNaN(d.getTime())) return d.toISOString();
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function buildDefaultSocialMetadata(
  baseUrl: string,
  pathname = '/',
  overrides?: { title?: string; description?: string }
): SocialShareMetadata {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const decodedPath = safeDecodePathname(pathname).replace(/\/+$/, '') || '/';
  const canonicalUrl = `${cleanBase}${decodedPath === '/' ? '/' : decodedPath}`;
  const title = overrides?.title || 'BasharTube — Short Video & Communication Platform';
  const description =
    overrides?.description ||
    'Watch vertical 9:16 shorts, connect with creators, message in real time, and make crystal-clear voice and video calls on BasharTube.';

  return {
    title,
    description,
    canonicalUrl,
    siteName: 'BasharTube',
    ogType: 'website',
    imageUrl: `${cleanBase}/og-default.png`,
    imageAlt: title,
    twitterCard: 'summary_large_image',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'BasharTube',
      applicationCategory: 'SocialNetworkingApplication',
      operatingSystem: 'All',
      url: cleanBase,
      description,
      offers: {
        '@type': 'Offer',
        price: '0',
        priceCurrency: 'USD',
      },
    },
  };
}

export function buildVideoSocialMetadata(
  video: VideoMetaInput,
  baseUrl: string
): SocialShareMetadata {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const rawHandle = String(video.channelHandle || '').trim();
  const channelHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
  const channelName = String(video.channelName || channelHandle);
  const videoTitle = String(video.title || 'BasharTube Short').trim();
  const fullTitle = `${videoTitle} — ${channelName} (${channelHandle}) | BasharTube`;
  const views = Number(video.viewsCount || 0);
  const rawDesc = String(video.description || '').trim();
  const description = (
    rawDesc ||
    `Watch "${videoTitle}" by ${channelName} (${channelHandle}) on BasharTube · ${views} views`
  ).slice(0, 300);

  const canonicalUrl = `${cleanBase}/${channelHandle}/shorts/${video.shortCode}`;
  const imageUrl = toAbsoluteUrl(
    cleanBase,
    String(video.thumbnailUrl || video.channelLogo || '/og-default.png')
  );
  const absVideoUrl = video.videoUrl ? toAbsoluteUrl(cleanBase, String(video.videoUrl)) : undefined;
  const authorUrl = `${cleanBase}/${channelHandle}`;
  const uploadDate = toIsoDate(video.createdAt);
  const durationSec = typeof video.durationSec === 'number' && video.durationSec > 0
    ? Math.round(video.durationSec)
    : undefined;

  return {
    title: fullTitle,
    description,
    canonicalUrl,
    siteName: 'BasharTube',
    ogType: 'video.other',
    imageUrl,
    imageAlt: `${videoTitle} — ${channelName}`,
    videoUrl: absVideoUrl,
    videoMimeType: absVideoUrl ? guessVideoMimeType(absVideoUrl) : undefined,
    oembedUrl: `${cleanBase}/api/oembed?url=${encodeURIComponent(canonicalUrl)}`,
    twitterCard: 'summary_large_image',
    authorName: channelName,
    authorHandle: channelHandle,
    authorUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: videoTitle,
      description,
      thumbnailUrl: [imageUrl],
      contentUrl: absVideoUrl,
      embedUrl: canonicalUrl,
      duration: durationSec ? `PT${durationSec}S` : undefined,
      uploadDate,
      interactionStatistic: {
        '@type': 'InteractionCounter',
        interactionType: { '@type': 'WatchAction' },
        userInteractionCount: views,
      },
      author: {
        '@type': 'Person',
        name: channelName,
        url: authorUrl,
      },
      publisher: {
        '@type': 'Organization',
        name: 'BasharTube',
        url: cleanBase,
      },
    },
  };
}

export function buildChannelSocialMetadata(
  channel: ChannelMetaInput,
  baseUrl: string
): SocialShareMetadata {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const rawHandle = String(channel.handle || '').trim();
  const chHandle = rawHandle.startsWith('@') ? rawHandle : `@${rawHandle}`;
  const chName = String(channel.name || chHandle);
  const canonicalUrl = `${cleanBase}/${chHandle}`;
  const imageUrl = toAbsoluteUrl(cleanBase, String(channel.logoUrl || '/og-default.png'));
  const desc = (
    String(channel.description || '').trim() ||
    `${chName} (${chHandle}) on BasharTube · ${Number(channel.subscribersCount || 0)} subscribers · ${Number(channel.totalVideos || 0)} shorts`
  ).slice(0, 300);

  return {
    title: `${chName} (${chHandle}) — BasharTube`,
    description: desc,
    canonicalUrl,
    siteName: 'BasharTube',
    ogType: 'profile',
    imageUrl,
    imageAlt: `${chName} channel avatar`,
    oembedUrl: `${cleanBase}/api/oembed?url=${encodeURIComponent(canonicalUrl)}`,
    twitterCard: 'summary_large_image',
    authorName: chName,
    authorHandle: chHandle,
    authorUrl: canonicalUrl,
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      mainEntity: {
        '@type': 'Person',
        name: chName,
        alternateName: chHandle,
        description: desc,
        image: imageUrl,
        url: canonicalUrl,
      },
    },
  };
}

export function buildSocialHeadTags(meta: SocialShareMetadata): string {
  const lines: string[] = [
    `<title>${escapeHtmlAttr(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<link rel="canonical" href="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:site_name" content="${escapeHtmlAttr(meta.siteName)}" />`,
    `<meta property="og:type" content="${escapeHtmlAttr(meta.ogType)}" />`,
    `<meta property="og:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<meta property="og:url" content="${escapeHtmlAttr(meta.canonicalUrl)}" />`,
    `<meta property="og:image" content="${escapeHtmlAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtmlAttr(meta.imageUrl)}" />`,
    `<meta property="og:image:alt" content="${escapeHtmlAttr(meta.imageAlt)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
  ];

  if (meta.videoUrl) {
    const mime = meta.videoMimeType || guessVideoMimeType(meta.videoUrl);
    lines.push(
      `<meta property="og:video" content="${escapeHtmlAttr(meta.videoUrl)}" />`,
      `<meta property="og:video:secure_url" content="${escapeHtmlAttr(meta.videoUrl)}" />`,
      `<meta property="og:video:type" content="${escapeHtmlAttr(mime)}" />`,
      `<meta property="og:video:width" content="1080" />`,
      `<meta property="og:video:height" content="1920" />`
    );
  }

  lines.push(
    `<meta name="twitter:card" content="${escapeHtmlAttr(meta.twitterCard)}" />`,
    `<meta name="twitter:title" content="${escapeHtmlAttr(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtmlAttr(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtmlAttr(meta.imageUrl)}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtmlAttr(meta.imageAlt)}" />`
  );

  if (meta.oembedUrl) {
    lines.push(
      `<link rel="alternate" type="application/json+oembed" href="${escapeHtmlAttr(meta.oembedUrl)}" title="${escapeHtmlAttr(meta.title)}" />`
    );
  }

  if (meta.jsonLd) {
    lines.push(
      `<script id="bashartube-jsonld" type="application/ld+json">${escapeJsonLd(meta.jsonLd)}</script>`
    );
  }

  return lines.join('\n    ');
}

export function injectSocialMetaIntoHtml(html: string, meta: SocialShareMetadata): string {
  const tags = `<!-- SOCIAL_META_START -->\n    ${buildSocialHeadTags(meta)}\n    <!-- SOCIAL_META_END -->`;
  const markerRegex = /<!--\s*SOCIAL_META_START\s*-->[\s\S]*?<!--\s*SOCIAL_META_END\s*-->/;
  if (markerRegex.test(html)) {
    return html.replace(markerRegex, () => tags);
  }
  const stripped = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+[^>]*name=["']description["'][^>]*\/?>/gi, '')
    .replace(/<link\s+[^>]*rel=["']canonical["'][^>]*\/?>/gi, '')
    .replace(/<link\s+[^>]*type=["']application\/json\+oembed["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*property=["']og:[^"']+["'][^>]*\/?>/gi, '')
    .replace(/<meta\s+[^>]*name=["']twitter:[^"']+["'][^>]*\/?>/gi, '')
    .replace(/<script\s+[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi, '');
  return stripped.replace(/<\/head>/i, `    ${tags}\n  </head>`);
}

export function buildOEmbedPayload(meta: SocialShareMetadata, baseUrl: string) {
  const isVideo = Boolean(meta.videoUrl);
  return {
    version: '1.0',
    type: isVideo ? 'video' : 'link',
    provider_name: meta.siteName,
    provider_url: baseUrl.replace(/\/+$/, ''),
    title: meta.title,
    author_name: meta.authorName || meta.siteName,
    author_url: meta.authorUrl || baseUrl.replace(/\/+$/, ''),
    thumbnail_url: meta.imageUrl,
    thumbnail_width: 1200,
    thumbnail_height: 630,
    width: isVideo ? 360 : 600,
    height: isVideo ? 640 : 315,
    html: isVideo
      ? `<iframe src="${escapeHtmlAttr(meta.canonicalUrl)}" width="360" height="640" frameborder="0" allowfullscreen title="${escapeHtmlAttr(meta.title)}"></iframe>`
      : undefined,
  };
}

export type SocialPlatformId =
  | 'x'
  | 'whatsapp'
  | 'facebook'
  | 'linkedin'
  | 'telegram'
  | 'discord';

export interface PlatformSharePreview {
  platform: SocialPlatformId;
  label: string;
  domain: string;
  title: string;
  description: string;
  imageUrl: string;
  imageAlt: string;
  siteName: string;
  authorName: string;
  authorHandle: string;
  cardFormat: 'large' | 'compact';
}

function truncatePreviewText(text: string, maxLength: number): string {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, Math.max(0, maxLength - 1)).trimEnd()}…`;
}

export function extractDisplayHost(urlStr: string): string {
  try {
    return new URL(urlStr).host;
  } catch {
    return 'bashartube.app';
  }
}

export function buildPlatformSharePreviews(
  meta: SocialShareMetadata
): Record<SocialPlatformId, PlatformSharePreview> {
  const domain = extractDisplayHost(meta.canonicalUrl);
  const authorName = meta.authorName || meta.siteName;
  const authorHandle = meta.authorHandle || '@bashartube';

  return {
    x: {
      platform: 'x',
      label: 'X / Twitter',
      domain,
      title: truncatePreviewText(meta.title, 70),
      description: truncatePreviewText(meta.description, 125),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'large',
    },
    whatsapp: {
      platform: 'whatsapp',
      label: 'WhatsApp',
      domain,
      title: truncatePreviewText(meta.title, 80),
      description: truncatePreviewText(meta.description, 100),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'compact',
    },
    facebook: {
      platform: 'facebook',
      label: 'Facebook',
      domain: domain.toUpperCase(),
      title: truncatePreviewText(meta.title, 85),
      description: truncatePreviewText(meta.description, 110),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'large',
    },
    linkedin: {
      platform: 'linkedin',
      label: 'LinkedIn',
      domain,
      title: truncatePreviewText(meta.title, 95),
      description: truncatePreviewText(meta.description, 130),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'large',
    },
    telegram: {
      platform: 'telegram',
      label: 'Telegram',
      domain,
      title: truncatePreviewText(meta.title, 90),
      description: truncatePreviewText(meta.description, 140),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'compact',
    },
    discord: {
      platform: 'discord',
      label: 'Discord',
      domain,
      title: truncatePreviewText(meta.title, 95),
      description: truncatePreviewText(meta.description, 160),
      imageUrl: meta.imageUrl,
      imageAlt: meta.imageAlt,
      siteName: meta.siteName,
      authorName,
      authorHandle,
      cardFormat: 'large',
    },
  };
}

