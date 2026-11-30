import React, { useMemo, useState } from 'react';
import { Play, Search, Upload, X } from 'lucide-react';
import { ShortVideo } from '../types/bashartube';
import { Language, formatCompactCount } from '../utils/bashartube';
import {
  HomeSortMode,
  filterAndSortHomeVideos,
  formatShortDuration,
} from '../utils/homeFeed';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';

interface HomeFeedProps {
  videos: ShortVideo[];
  loading: boolean;
  language: Language;
  isAuthenticated: boolean;
  onOpenVideo: (video: ShortVideo) => void;
  onGoUpload: () => void;
  onRequireAuth: () => void;
}

export function HomeFeed({
  videos,
  loading,
  language,
  isAuthenticated,
  onOpenVideo,
  onGoUpload,
  onRequireAuth,
}: HomeFeedProps) {
  const t = getCopy(language);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<HomeSortMode>('latest');
  const [brokenThumbs, setBrokenThumbs] = useState<Record<string, boolean>>({});
  const [brokenVideos, setBrokenVideos] = useState<Record<string, boolean>>({});
  const [emptyImgFailed, setEmptyImgFailed] = useState(false);

  const publishedCount = useMemo(
    () => videos.filter((v) => v && v.status === 'published').length,
    [videos]
  );

  const visibleVideos = useMemo(
    () => filterAndSortHomeVideos(videos, query, sortBy),
    [videos, query, sortBy]
  );

  if (loading) {
    return (
      <section className="max-w-7xl mx-auto px-4 pt-6 pb-24 md:py-8">
        <div className="mb-6 space-y-2">
          <div className="h-7 w-44 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
          <div className="h-4 w-72 rounded-lg bg-neutral-200 dark:bg-neutral-800 animate-pulse" />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4">
          {Array.from({ length: 10 }).map((_, idx) => (
            <div
              key={idx}
              className="aspect-[9/16] rounded-2xl bg-neutral-200 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  if (publishedCount === 0) {
    return (
      <section className="max-w-4xl mx-auto px-4 pt-8 pb-24 md:py-16 flex flex-col items-center text-center">
        <div className="w-full max-w-md rounded-3xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 mb-8 shadow-sm">
          {!emptyImgFailed ? (
            <img
              src="/src/assets/images/bashartube_empty_illustration_1795959573764.jpg"
              alt="BasharTube Home Empty Feed"
              referrerPolicy="no-referrer"
              onError={() => setEmptyImgFailed(true)}
              className="w-full aspect-[4/3] object-cover"
            />
          ) : (
            <div className="w-full aspect-[4/3] bg-gradient-to-br from-neutral-900 via-neutral-950 to-rose-950/60 flex items-center justify-center">
              <div className="w-16 h-16 rounded-2xl bg-rose-600/20 border border-rose-500/30 flex items-center justify-center text-rose-400">
                <Play className="w-7 h-7 fill-current" />
              </div>
            </div>
          )}
        </div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-950 dark:text-white max-w-xl mb-3">
          {t.emptyFeed.title}
        </h1>
        <p className="text-sm md:text-base text-neutral-600 dark:text-neutral-400 max-w-lg mb-7 leading-relaxed">
          {t.emptyFeed.subtitle}
        </p>
        <button
          type="button"
          onClick={() => {
            if (isAuthenticated) {
              onGoUpload();
            } else {
              onRequireAuth();
            }
          }}
          className="inline-flex items-center gap-2 px-6 py-3 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
        >
          <Upload className="w-4 h-4" />
          <span>{isAuthenticated ? t.emptyFeed.cta : t.emptyFeed.signInToUpload}</span>
        </button>
      </section>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 pt-6 pb-24 md:py-8">
      {/* Page Title & Controls Row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 mb-6 border-b border-neutral-200 dark:border-neutral-800">
        <div>
          <div className="flex items-baseline gap-3 flex-wrap">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-neutral-950 dark:text-white tracking-tight">
              {t.home.title}
            </h1>
            <span className="text-sm text-neutral-500 dark:text-neutral-400 tabular-nums">
              {publishedCount} {t.home.videoCountLabel}
            </span>
          </div>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            {t.home.subtitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1 sm:w-64">
            <Search
              aria-hidden="true"
              className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.home.searchPlaceholder}
              aria-label={t.home.searchPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-9 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm text-neutral-950 dark:text-white placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label={t.home.clearFilter}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div
            role="group"
            aria-label="Sort shorts"
            className="inline-flex items-center p-1 rounded-xl bg-neutral-200/80 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shrink-0"
          >
            <button
              type="button"
              onClick={() => setSortBy('latest')}
              className={`px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sortBy === 'latest'
                  ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              {t.home.sortLatest}
            </button>
            <button
              type="button"
              onClick={() => setSortBy('popular')}
              className={`px-3.5 py-2 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                sortBy === 'popular'
                  ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                  : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
              }`}
            >
              {t.home.sortPopular}
            </button>
          </div>
        </div>
      </div>

      {/* Filtered Empty State */}
      {visibleVideos.length === 0 ? (
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8 text-center">
          <h2 className="font-display text-lg font-semibold text-neutral-950 dark:text-white mb-1.5">
            {t.home.noMatchesTitle}
          </h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-5">
            {t.home.noMatchesSubtitle}
          </p>
          <button
            type="button"
            onClick={() => setQuery('')}
            className="px-4 py-2 min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap"
          >
            {t.home.clearFilter}
          </button>
        </div>
      ) : (
        <div
          data-testid="home-shorts-grid"
          className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5 sm:gap-4"
        >
          {visibleVideos.map((video) => {
            const thumbUrl = (video.thumbnailUrl || '').trim();
            const showImage = Boolean(thumbUrl) && !brokenThumbs[video.id];
            const showVideoPoster =
              !showImage && Boolean(video.videoUrl?.trim()) && !brokenVideos[video.id];
            const durationText = formatShortDuration(video.durationSec);

            return (
              <button
                key={video.id}
                type="button"
                onClick={() => onOpenVideo(video)}
                aria-label={`${video.title} — ${video.channelName}`}
                data-testid={`home-video-card-${video.shortCode}`}
                className="group relative aspect-[9/16] w-full rounded-2xl overflow-hidden bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-left shadow-sm hover:border-rose-500/60 transition-[border-color,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 active:scale-[0.99]"
              >
                {/* Styled fallback surface behind thumbnail */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 bg-gradient-to-br from-neutral-800 via-neutral-900 to-black flex items-center justify-center"
                >
                  <div className="w-12 h-12 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-white/80">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                </div>

                {/* Thumbnail Image */}
                {showImage && (
                  <img
                    src={thumbUrl}
                    alt={video.title}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onError={() =>
                      setBrokenThumbs((prev) => ({ ...prev, [video.id]: true }))
                    }
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                )}

                {/* First-frame fallback when thumbnailUrl is missing/broken */}
                {showVideoPoster && (
                  <video
                    src={video.videoUrl}
                    muted
                    playsInline
                    preload="metadata"
                    onError={() =>
                      setBrokenVideos((prev) => ({ ...prev, [video.id]: true }))
                    }
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                )}

                {/* Top gradient scrim for duration */}
                {durationText && (
                  <div className="absolute inset-x-0 top-0 p-2.5 bg-gradient-to-b from-black/70 via-black/25 to-transparent flex justify-end pointer-events-none">
                    <span className="text-[11px] font-semibold text-white tabular-nums drop-shadow">
                      {durationText}
                    </span>
                  </div>
                )}

                {/* Centered Play indicator on hover/focus */}
                <div
                  aria-hidden="true"
                  className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-200"
                >
                  <div className="w-12 h-12 rounded-full bg-black/60 backdrop-blur-sm border border-white/25 flex items-center justify-center text-white shadow-lg">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </div>
                </div>

                {/* Bottom Contrast Scrim + Unboxed Metadata */}
                <div className="absolute inset-x-0 bottom-0 pt-16 pb-3 px-3 bg-gradient-to-t from-black/90 via-black/55 to-transparent pointer-events-none">
                  <p className="text-sm font-semibold text-white line-clamp-2 leading-snug">
                    {video.title}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1.5 text-xs text-neutral-200 min-w-0">
                    <AvatarImage
                      src={video.channelLogo}
                      name={video.channelName}
                      sizeClass="w-4 h-4 shrink-0"
                    />
                    <span className="truncate font-medium">{video.channelName}</span>
                    <span aria-hidden="true" className="text-neutral-400 shrink-0">
                      ·
                    </span>
                    <span className="tabular-nums shrink-0 text-neutral-300">
                      {formatCompactCount(video.viewsCount || 0)} {t.shorts.views}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
