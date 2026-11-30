import test from 'node:test';
import assert from 'node:assert/strict';
import { filterAndSortHomeVideos, formatShortDuration } from './homeFeed';
import { ShortVideo } from '../types/bashartube';

function makeVideo(overrides: Partial<ShortVideo>): ShortVideo {
  return {
    id: overrides.id || 'v1',
    shortCode: overrides.shortCode || 'sc1',
    ownerUid: 'u1',
    channelId: 'c1',
    channelName: overrides.channelName || 'Dhaka Creator',
    channelHandle: overrides.channelHandle || '@dhaka',
    channelLogo: '',
    title: overrides.title || 'Sample Short',
    description: overrides.description || '',
    videoUrl: overrides.videoUrl || '/api/media/videos/clip.mp4',
    thumbnailUrl: overrides.thumbnailUrl,
    durationSec: overrides.durationSec,
    status: overrides.status || 'published',
    viewsCount: overrides.viewsCount ?? 0,
    likesCount: overrides.likesCount ?? 0,
    commentsCount: 0,
    sharesCount: 0,
    createdAt: overrides.createdAt,
  };
}

test('filterAndSortHomeVideos keeps only published videos and supports search + sorting', () => {
  const videos = [
    makeVideo({
      id: 'v1',
      shortCode: 'sc1',
      title: 'Morning Walk in Dhaka',
      channelName: 'Nasir',
      channelHandle: '@nasir',
      viewsCount: 120,
      createdAt: 1000,
    }),
    makeVideo({
      id: 'v2',
      shortCode: 'sc2',
      title: 'Top Sunset Timelapse',
      channelName: 'Amina',
      channelHandle: '@amina',
      viewsCount: 5400,
      createdAt: 2000,
    }),
    makeVideo({
      id: 'v3',
      shortCode: 'sc3',
      title: 'Hidden Draft Video',
      status: 'draft',
      viewsCount: 99999,
      createdAt: 5000,
    }),
  ];

  const latest = filterAndSortHomeVideos(videos, '', 'latest');
  assert.deepEqual(
    latest.map((v) => v.id),
    ['v2', 'v1']
  );

  const popular = filterAndSortHomeVideos(videos, '', 'popular');
  assert.deepEqual(
    popular.map((v) => v.id),
    ['v2', 'v1']
  );

  const searchByHandle = filterAndSortHomeVideos(videos, '@nasir', 'latest');
  assert.deepEqual(
    searchByHandle.map((v) => v.id),
    ['v1']
  );

  const searchDraftExcluded = filterAndSortHomeVideos(videos, 'Draft', 'latest');
  assert.equal(searchDraftExcluded.length, 0);
});

test('formatShortDuration formats seconds into m:ss cleanly', () => {
  assert.equal(formatShortDuration(undefined), '');
  assert.equal(formatShortDuration(0), '');
  assert.equal(formatShortDuration(9), '0:09');
  assert.equal(formatShortDuration(65), '1:05');
});
