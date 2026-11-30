import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWatchHistoryPayload,
  sortWatchHistoryEntries,
  filterWatchHistoryEntries,
  hydrateWatchHistoryEntries,
  toRevisitShortVideo,
  formatRelativeWatchTime,
} from './watchHistory';
import { ShortVideo, WatchHistoryEntry } from '../types/bashartube';

const sampleVideo: ShortVideo = {
  id: 'vid_101',
  shortCode: 'abc123',
  ownerUid: 'creator_1',
  channelId: 'ch_1',
  channelName: 'Bashar Studio',
  channelHandle: '@basharstudio',
  channelLogo: 'https://example.com/logo.png',
  title: 'Morning Dhaka Timelapse',
  description: 'A quick vertical timelapse',
  videoUrl: '/api/media/videos/dhaka.mp4',
  thumbnailUrl: '/api/media/thumbnails/dhaka.jpg',
  durationSec: 24,
  downloadable: true,
  status: 'published',
  viewsCount: 420,
  likesCount: 50,
  commentsCount: 8,
  sharesCount: 3,
};

test('buildWatchHistoryPayload sanitizes fields and adheres to Firestore blueprint lengths', () => {
  const longVideo: ShortVideo = {
    ...sampleVideo,
    shortCode: 'ab',
    title: 'X'.repeat(200),
    channelName: 'N'.repeat(120),
    channelHandle: '@'.padEnd(50, 'a'),
    videoUrl: '/api/media/videos/' + 'z'.repeat(1100),
    durationSec: -5,
    viewsCount: 12.9,
  };

  const payload = buildWatchHistoryPayload(longVideo, 'viewer_99');
  assert.equal(payload.videoId, 'vid_101');
  assert.equal(payload.userId, 'viewer_99');
  assert.equal(payload.shortCode.length >= 3, true);
  assert.equal(payload.title.length, 140);
  assert.equal(payload.channelName.length, 80);
  assert.equal(payload.channelHandle.length, 32);
  assert.equal(payload.videoUrl.length, 1000);
  assert.equal(payload.durationSec, 0);
  assert.equal(payload.viewsCount, 12);
});

test('sortWatchHistoryEntries orders entries newest watchedAt first across timestamp formats', () => {
  const entries: WatchHistoryEntry[] = [
    {
      videoId: 'v1',
      userId: 'u1',
      shortCode: 's01',
      title: 'Oldest',
      videoUrl: '/v1.mp4',
      channelName: 'C1',
      channelHandle: '@c1',
      watchedAt: { toMillis: () => 1_000_000 },
    },
    {
      videoId: 'v3',
      userId: 'u1',
      shortCode: 's03',
      title: 'Newest',
      videoUrl: '/v3.mp4',
      channelName: 'C3',
      channelHandle: '@c3',
      watchedAt: { seconds: 5000, nanoseconds: 0 },
    },
    {
      videoId: 'v2',
      userId: 'u1',
      shortCode: 's02',
      title: 'Middle',
      videoUrl: '/v2.mp4',
      channelName: 'C2',
      channelHandle: '@c2',
      watchedAt: 2_000_000,
    },
  ];

  const sorted = sortWatchHistoryEntries(entries);
  assert.deepEqual(
    sorted.map((e) => e.videoId),
    ['v3', 'v2', 'v1']
  );
});

test('filterWatchHistoryEntries matches video title, channel name, and handle case-insensitively', () => {
  const entries: WatchHistoryEntry[] = [
    {
      videoId: 'v1',
      userId: 'u1',
      shortCode: 's01',
      title: 'Sunset over Padma River',
      videoUrl: '/v1.mp4',
      channelName: 'Travel BD',
      channelHandle: '@travelbd',
      watchedAt: 3000,
    },
    {
      videoId: 'v2',
      userId: 'u1',
      shortCode: 's02',
      title: 'Cricket Highlights',
      videoUrl: '/v2.mp4',
      channelName: 'Sports Hub',
      channelHandle: '@sportshub',
      watchedAt: 2000,
    },
  ];

  assert.equal(filterWatchHistoryEntries(entries, '').length, 2);
  assert.deepEqual(
    filterWatchHistoryEntries(entries, 'padma').map((e) => e.videoId),
    ['v1']
  );
  assert.deepEqual(
    filterWatchHistoryEntries(entries, '@SPORTSHUB').map((e) => e.videoId),
    ['v2']
  );
});

test('hydrateWatchHistoryEntries updates live metadata, removes deleted/unavailable videos, and preserves watch info', () => {
  const entries: WatchHistoryEntry[] = [
    {
      videoId: 'vid_101',
      userId: 'viewer_1',
      shortCode: 'abc123',
      title: 'Old Title',
      videoUrl: '/api/media/videos/dhaka.mp4',
      channelName: 'Bashar Studio',
      channelHandle: '@basharstudio',
      viewsCount: 10,
      watchCount: 3,
      watchedAt: 9_000,
    },
    {
      videoId: 'vid_deleted',
      userId: 'viewer_1',
      shortCode: 'del123',
      title: 'Deleted Video',
      videoUrl: '/api/media/videos/deleted.mp4',
      channelName: 'Gone',
      channelHandle: '@gone',
      watchedAt: 10_000,
    },
    {
      videoId: 'vid_removed',
      userId: 'viewer_1',
      shortCode: 'rem123',
      title: 'Moderated Video',
      videoUrl: '/api/media/videos/rem.mp4',
      channelName: 'Mod',
      channelHandle: '@mod',
      watchedAt: 8_000,
    },
  ];

  const liveMap = new Map<string, ShortVideo | null>([
    ['vid_101', { ...sampleVideo, title: 'Updated Title', viewsCount: 999 }],
    ['vid_deleted', null],
    ['vid_removed', { ...sampleVideo, id: 'vid_removed', status: 'removed' }],
  ]);

  const hydrated = hydrateWatchHistoryEntries(entries, liveMap);
  assert.equal(hydrated.length, 1);
  assert.equal(hydrated[0].videoId, 'vid_101');
  assert.equal(hydrated[0].title, 'Updated Title');
  assert.equal(hydrated[0].viewsCount, 999);
  assert.equal(hydrated[0].watchCount, 3);
  assert.equal(hydrated[0].liveVideo?.viewsCount, 999);

  const revisit = toRevisitShortVideo(hydrated[0]);
  assert.equal(revisit.id, 'vid_101');
  assert.equal(revisit.shortCode, 'abc123');
  assert.equal(revisit.title, 'Updated Title');
});

test('formatRelativeWatchTime formats English and Bengali relative labels accurately', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeWatchTime(now - 20_000, 'en', now), 'Just now');
  assert.equal(formatRelativeWatchTime(now - 20_000, 'bn', now), 'এইমাত্র');
  assert.equal(formatRelativeWatchTime(now - 5 * 60_000, 'en', now), '5m ago');
  assert.equal(formatRelativeWatchTime(now - 5 * 60_000, 'bn', now), '5 মি. আগে');
  assert.equal(formatRelativeWatchTime(now - 3 * 3600_000, 'en', now), '3h ago');
  assert.equal(formatRelativeWatchTime(now - 2 * 86400_000, 'en', now), '2d ago');
});
