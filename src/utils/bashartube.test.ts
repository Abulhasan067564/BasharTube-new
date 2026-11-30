import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeHandle,
  parseBasharTubePath,
  buildShortVideoUrl,
  resolveSwipeDirection,
  stepVideoIndex,
  aggregateAnalyticsByTimeRange,
  canCommunicate,
  getConversationId,
  formatCompactCount,
  formatCallDuration,
  canDeleteVideo,
  clampVideoIndexAfterDelete,
  computeChannelStatsAfterVideoDelete,
  sanitizeDownloadFilename,
  buildMediaDownloadUrl,
  buildSocialShareLinks,
} from './bashartube';

test('normalizeHandle enforces @ prefix, lowercase, length and allowed chars', () => {
  const ok = normalizeHandle('Nasir_Tech.1');
  assert.equal(ok.valid, true);
  assert.equal(ok.normalized, 'nasir_tech.1');
  assert.equal(ok.withAt, '@nasir_tech.1');

  const withAt = normalizeHandle('@Nasir');
  assert.equal(withAt.valid, true);
  assert.equal(withAt.normalized, 'nasir');
  assert.equal(withAt.withAt, '@nasir');

  assert.equal(normalizeHandle('@a').errorKey, 'too_short');
  assert.equal(normalizeHandle('@bad-handle!').errorKey, 'invalid_chars');
  assert.equal(normalizeHandle('').errorKey, 'empty');
});

test('parseBasharTubePath routes home, shorts, profiles, aliases, and admin cleanly', () => {
  assert.deepEqual(parseBasharTubePath('/'), { view: 'home' });
  assert.deepEqual(parseBasharTubePath('/shorts'), { view: 'shorts' });
  assert.deepEqual(parseBasharTubePath('/admin'), { view: 'admin' });
  assert.deepEqual(parseBasharTubePath('/@Nasir'), { view: 'profile', handleAlias: 'nasir' });
  assert.deepEqual(parseBasharTubePath('/@nasir/shorts/abc123'), {
    view: 'shorts',
    handleAlias: 'nasir',
    shortCode: 'abc123',
  });
  assert.equal(
    buildShortVideoUrl('https://bashartube.com/', '@Nasir', 'abc123'),
    'https://bashartube.com/@nasir/shorts/abc123'
  );
});

test('4-way swipe navigation maps Up/Left to next and Down/Right to prev (1 video per swipe)', () => {
  assert.equal(resolveSwipeDirection({ dx: 0, dy: -80 }), 'next'); // Swipe Up
  assert.equal(resolveSwipeDirection({ dx: 0, dy: 80 }), 'prev'); // Swipe Down
  assert.equal(resolveSwipeDirection({ dx: -80, dy: 10 }), 'next'); // Swipe Left
  assert.equal(resolveSwipeDirection({ dx: 80, dy: -10 }), 'prev'); // Swipe Right
  assert.equal(resolveSwipeDirection({ dx: 12, dy: -15 }), 'none'); // Below threshold

  assert.equal(stepVideoIndex(0, 3, 'next'), 1);
  assert.equal(stepVideoIndex(2, 3, 'next'), 2);
  assert.equal(stepVideoIndex(0, 3, 'prev'), 0);
  assert.equal(stepVideoIndex(2, 3, 'prev'), 1);
});

test('aggregateAnalyticsByTimeRange aggregates real database events by 7d, 30d, and all time', () => {
  const now = new Date('2026-11-29T12:00:00Z');
  const events = [
    { eventType: 'view' as const, dateKey: '2026-11-29' },
    { eventType: 'like' as const, dateKey: '2026-11-29' },
    { eventType: 'view' as const, dateKey: '2026-11-20' },
    { eventType: 'subscribe' as const, dateKey: '2026-10-01' },
  ];

  const r7 = aggregateAnalyticsByTimeRange(events, '7d', now);
  assert.equal(r7.views, 1);
  assert.equal(r7.likes, 1);
  assert.equal(r7.subscribers, 0);
  assert.equal(r7.series.length, 7);

  const r30 = aggregateAnalyticsByTimeRange(events, '30d', now);
  assert.equal(r30.views, 2);
  assert.equal(r30.subscribers, 0);
  assert.equal(r30.series.length, 30);

  const rAll = aggregateAnalyticsByTimeRange(events, 'all', now);
  assert.equal(rAll.views, 2);
  assert.equal(rAll.likes, 1);
  assert.equal(rAll.subscribers, 1);
});

test('canCommunicate enforces blocking and privacy rules', () => {
  assert.deepEqual(
    canCommunicate({
      callerUid: 'u1',
      targetBlockedUids: ['u1'],
      callerBlockedUids: [],
      targetScope: 'everyone',
      callerIsSubscriber: true,
    }),
    { allowed: false, reason: 'blocked' }
  );

  assert.deepEqual(
    canCommunicate({
      callerUid: 'u1',
      targetBlockedUids: [],
      callerBlockedUids: [],
      targetScope: 'subscribers',
      callerIsSubscriber: false,
    }),
    { allowed: false, reason: 'privacy_subscribers' }
  );

  assert.deepEqual(
    canCommunicate({
      callerUid: 'u1',
      targetBlockedUids: [],
      callerBlockedUids: [],
      targetScope: 'subscribers',
      callerIsSubscriber: true,
    }),
    { allowed: true }
  );
});

test('conversation ID and formatters are deterministic', () => {
  assert.equal(getConversationId('uidB', 'uidA'), 'uidA__uidB');
  assert.equal(formatCompactCount(950), '950');
  assert.equal(formatCompactCount(1450), '1.5K');
  assert.equal(formatCompactCount(2_300_000), '2.3M');
  assert.equal(formatCallDuration(125), '02:05');
});

test('canDeleteVideo restricts deletion to video owner and clamps feed index', () => {
  assert.equal(canDeleteVideo('owner_1', 'owner_1'), true);
  assert.equal(canDeleteVideo('owner_1', 'other_2'), false);
  assert.equal(canDeleteVideo('owner_1', undefined), false);

  assert.equal(clampVideoIndexAfterDelete(2, 2), 1);
  assert.equal(clampVideoIndexAfterDelete(0, 0), 0);
  assert.equal(clampVideoIndexAfterDelete(1, 3), 1);
});

test('computeChannelStatsAfterVideoDelete subtracts deleted video views and engagement cleanly', () => {
  const afterPublished = computeChannelStatsAfterVideoDelete(
    { totalVideos: 3, totalViews: 150, totalLikes: 20, totalComments: 8, totalShares: 5 },
    { status: 'published', viewsCount: 100, likesCount: 12, commentsCount: 5, sharesCount: 3 }
  );
  assert.deepEqual(afterPublished, {
    totalVideos: 2,
    totalViews: 50,
    totalLikes: 8,
    totalComments: 3,
    totalShares: 2,
  });

  // Never goes negative even if counts drifted
  const clamped = computeChannelStatsAfterVideoDelete(
    { totalVideos: 1, totalViews: 10, totalLikes: 1, totalComments: 0, totalShares: 0 },
    { status: 'published', viewsCount: 40, likesCount: 5, commentsCount: 2, sharesCount: 1 }
  );
  assert.deepEqual(clamped, {
    totalVideos: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
  });

  // Draft deletion does not decrement totalVideos
  const afterDraft = computeChannelStatsAfterVideoDelete(
    { totalVideos: 2, totalViews: 20, totalLikes: 2, totalComments: 1, totalShares: 0 },
    { status: 'draft', viewsCount: 0, likesCount: 0, commentsCount: 0, sharesCount: 0 }
  );
  assert.equal(afterDraft.totalVideos, 2);
});

test('download URL and filename helpers sanitize dangerous characters and build share links', () => {
  assert.equal(
    sanitizeDownloadFilename('My "Best"\r\nShort/Video?', '/api/media/videos/abc.webm'),
    'My Best Short Video.webm'
  );
  assert.equal(
    buildMediaDownloadUrl('/api/media/videos/clip.mp4', 'Hello Short', 'sc1'),
    '/api/media/videos/clip.mp4?download=1&filename=Hello%20Short.mp4'
  );
  const links = buildSocialShareLinks('https://bashartube.app/@hero/shorts/s1', 'Sunset Vibe', '@hero');
  assert.ok(links.whatsapp.includes('https%3A%2F%2Fbashartube.app%2F%40hero%2Fshorts%2Fs1'));
  assert.ok(links.x.includes('Sunset%20Vibe'));
  assert.ok(links.telegram.includes('t.me/share/url'));
});

import {
  injectSocialMetaIntoHtml,
  buildOEmbedPayload,
  toAbsoluteUrl,
  buildDefaultSocialMetadata,
  buildVideoSocialMetadata,
  buildChannelSocialMetadata,
  safeDecodePathname,
  buildPlatformSharePreviews,
  extractDisplayHost,
} from './socialMeta';
import { canDownloadVideo } from './bashartube';
import { downloadVideoAsBlob } from './videoDownload';

test('canDownloadVideo allows public published videos unless explicitly disabled', () => {
  assert.equal(canDownloadVideo({ status: 'published', downloadable: true }), true);
  assert.equal(canDownloadVideo({ status: 'published' }), true);
  assert.equal(canDownloadVideo({ status: 'published', videoUrl: '/api/media/videos/a.mp4' }), true);
  assert.equal(canDownloadVideo({ status: 'published', videoUrl: '' }), false);
  assert.equal(canDownloadVideo({ status: 'published', downloadable: false }), false);
  assert.equal(canDownloadVideo({ status: 'draft', downloadable: true }), false);
  assert.equal(canDownloadVideo({ status: 'removed', downloadable: true }), false);
  assert.equal(canDownloadVideo(null), false);
});

test('downloadVideoAsBlob fetches source URL, wraps Blob, triggers object URL download, and revokes', async () => {
  const createdBlobs: Blob[] = [];
  const downloads: Array<{ url: string; filename: string }> = [];
  const revoked: string[] = [];

  const savedFilename = await downloadVideoAsBlob(
    {
      videoUrl: '/api/media/videos/clip123.mp4',
      title: 'Dhaka Sunset/Walk?',
      shortCode: 'sc123',
    },
    {
      fetchImpl: (async () =>
        new Response(new Blob(['fake-video-bytes'], { type: '' }), { status: 200 })) as typeof fetch,
      createObjectUrl: (blob: Blob) => {
        createdBlobs.push(blob);
        return 'blob:bashartube-test-1';
      },
      triggerAnchorDownload: (url: string, filename: string) => {
        downloads.push({ url, filename });
      },
      revokeObjectUrl: (url: string) => {
        revoked.push(url);
      },
    }
  );

  assert.equal(savedFilename, 'Dhaka Sunset Walk.mp4');
  assert.equal(createdBlobs.length, 1);
  assert.equal(createdBlobs[0].type, 'video/mp4');
  assert.deepEqual(downloads, [
    { url: 'blob:bashartube-test-1', filename: 'Dhaka Sunset Walk.mp4' },
  ]);
  assert.deepEqual(revoked, ['blob:bashartube-test-1']);

  await assert.rejects(
    () =>
      downloadVideoAsBlob(
        { videoUrl: '/api/media/videos/missing.mp4', title: 'Missing' },
        { fetchImpl: (async () => new Response('Not found', { status: 404 })) as typeof fetch }
      ),
    /404/
  );
});

test('injectSocialMetaIntoHtml builds rich OG/Twitter/JSON-LD cards and escapes XSS safely', () => {
  const template = `<!doctype html><html><head><!-- SOCIAL_META_START --><title>Old</title><!-- SOCIAL_META_END --></head><body></body></html>`;
  const meta = {
    title: 'Amazing "Short" <script>alert(1)</script> — Creator',
    description: 'Watch & enjoy "high quality" shorts',
    canonicalUrl: 'https://bashartube.app/@hero/shorts/sc1',
    siteName: 'BasharTube',
    ogType: 'video.other' as const,
    imageUrl: toAbsoluteUrl('https://bashartube.app', '/api/media/thumbnails/thumb.jpg'),
    imageAlt: 'Amazing Short',
    videoUrl: toAbsoluteUrl('https://bashartube.app', '/api/media/videos/clip.mp4'),
    oembedUrl: 'https://bashartube.app/api/oembed?url=https%3A%2F%2Fbashartube.app%2F%40hero%2Fshorts%2Fsc1',
    twitterCard: 'summary_large_image' as const,
    authorName: 'Hero',
    authorUrl: 'https://bashartube.app/@hero',
    jsonLd: {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name: 'Unsafe </script><script>',
    },
  };

  const out = injectSocialMetaIntoHtml(template, meta);
  assert.ok(!out.includes('<script>alert(1)</script>'));
  assert.ok(out.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!out.includes('Unsafe </script>'));
  assert.ok(out.includes('Unsafe \\u003c/script\\u003e'));
  assert.ok(out.includes('property="og:image" content="https://bashartube.app/api/media/thumbnails/thumb.jpg"'));
  assert.ok(out.includes('property="og:video" content="https://bashartube.app/api/media/videos/clip.mp4"'));
  assert.ok(out.includes('type="application/json+oembed"'));

  const oembed = buildOEmbedPayload(meta, 'https://bashartube.app');
  assert.equal(oembed.type, 'video');
  assert.equal(oembed.provider_name, 'BasharTube');
  assert.equal(oembed.thumbnail_url, 'https://bashartube.app/api/media/thumbnails/thumb.jpg');
});

test('buildVideoSocialMetadata and buildChannelSocialMetadata generate accurate OG, Twitter, and JSON-LD', () => {
  const videoMeta = buildVideoSocialMetadata(
    {
      shortCode: 'sc99',
      title: 'Sunset Walk',
      description: 'Evening breeze in Dhaka',
      channelHandle: 'nasir',
      channelName: 'Nasir Studio',
      channelLogo: '/api/media/images/logo.png',
      thumbnailUrl: '/api/media/thumbnails/sunset.jpg',
      videoUrl: '/api/media/videos/sunset.mp4',
      viewsCount: 420,
      durationSec: 18,
    },
    'https://bashartube.app/'
  );

  assert.equal(videoMeta.ogType, 'video.other');
  assert.equal(videoMeta.twitterCard, 'summary_large_image');
  assert.equal(videoMeta.canonicalUrl, 'https://bashartube.app/@nasir/shorts/sc99');
  assert.equal(videoMeta.imageUrl, 'https://bashartube.app/api/media/thumbnails/sunset.jpg');
  assert.equal(videoMeta.videoUrl, 'https://bashartube.app/api/media/videos/sunset.mp4');
  assert.equal(videoMeta.videoMimeType, 'video/mp4');
  assert.equal((videoMeta.jsonLd as Record<string, unknown>)['@type'], 'VideoObject');
  assert.equal((videoMeta.jsonLd as Record<string, unknown>).duration, 'PT18S');

  // Falls back cleanly to channelLogo or /og-default.png when thumbnailUrl is omitted
  const fallbackMeta = buildVideoSocialMetadata(
    {
      shortCode: 'sc100',
      title: 'No Thumb Short',
      channelHandle: '@hero',
      channelName: 'Hero',
    },
    'https://bashartube.app'
  );
  assert.equal(fallbackMeta.imageUrl, 'https://bashartube.app/og-default.png');

  const channelMeta = buildChannelSocialMetadata(
    {
      handle: '@hero',
      name: 'Hero Creator',
      subscribersCount: 55,
      totalVideos: 4,
    },
    'https://bashartube.app'
  );
  assert.equal(channelMeta.ogType, 'profile');
  assert.equal(channelMeta.canonicalUrl, 'https://bashartube.app/@hero');
  assert.equal(safeDecodePathname('/%40hero/shorts/sc100'), '/@hero/shorts/sc100');

  const defaultMeta = buildDefaultSocialMetadata('https://bashartube.app', '/upload');
  assert.equal(defaultMeta.canonicalUrl, 'https://bashartube.app/upload');
  assert.equal(defaultMeta.ogType, 'website');
});

test('buildPlatformSharePreviews builds platform-tailored cards across all 6 networks', () => {
  const longTitle = 'A very long vertical video title that exceeds seventy characters for preview testing on social platforms';
  const meta = buildVideoSocialMetadata(
    {
      shortCode: 'sc77',
      title: longTitle,
      description: 'Short description for testing social media link cards',
      channelHandle: '@creator',
      channelName: 'Creator Channel',
      thumbnailUrl: '/api/media/thumbnails/p.jpg',
    },
    'https://bashartube.app'
  );

  assert.equal(extractDisplayHost(meta.canonicalUrl), 'bashartube.app');
  const previews = buildPlatformSharePreviews(meta);
  assert.equal(Object.keys(previews).length, 6);
  assert.ok(previews.x.title.length <= 70);
  assert.ok(previews.x.title.endsWith('…'));
  assert.equal(previews.facebook.domain, 'BASHARTUBE.APP');
  assert.equal(previews.whatsapp.cardFormat, 'compact');
  assert.equal(previews.telegram.cardFormat, 'compact');
  assert.equal(previews.discord.cardFormat, 'large');
  assert.equal(previews.linkedin.imageUrl, 'https://bashartube.app/api/media/thumbnails/p.jpg');
});


