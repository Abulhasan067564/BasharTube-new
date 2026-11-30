import React, { useState, useEffect, useRef } from 'react';
import {
  Heart,
  MessageCircle,
  Share2,
  Bookmark,
  Volume2,
  VolumeX,
  Play,
  Pause,
  Maximize2,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Upload,
  X,
  Loader2,
  SlidersHorizontal,
  Trash2,
  MoreVertical,
  Download,
} from 'lucide-react';
import { ShortVideo, ChannelProfile, VideoComment } from '../types/bashartube';
import {
  Language,
  formatCompactCount,
  resolveSwipeDirection,
  stepVideoIndex,
  buildShortVideoUrl,
  canDeleteVideo,
  clampVideoIndexAfterDelete,
  ChannelEngagementStats,
  canDownloadVideo,
} from '../utils/bashartube';
import { downloadVideoAsBlob } from '../utils/videoDownload';
import { getCopy } from '../i18n/translations';
import { buildDefaultSocialMetadata, buildVideoSocialMetadata } from '../utils/socialMeta';
import { applySocialMetadataToDocument } from '../utils/clientHeadMeta';
import { AvatarImage } from './BrandLogo';
import { SharePreviewModal } from './SharePreviewModal';
import {
  checkVideoLikedAndSaved,
  toggleVideoLike,
  toggleVideoSave,
  recordVideoShare,
  recordVideoView,
  subscribeVideoComments,
  addVideoComment,
  checkIsSubscribed,
  toggleChannelSubscription,
  submitReport,
  deleteOwnVideo,
} from '../services/dbService';

interface ShortsFeedProps {
  videos: ShortVideo[];
  loading: boolean;
  initialShortCode?: string;
  language: Language;
  currentUid?: string;
  currentChannel: ChannelProfile | null;
  getIdToken?: () => Promise<string | null>;
  onVideoDeleted?: (updatedStats: ChannelEngagementStats) => void;
  onRequireAuth: () => void;
  onGoUpload: () => void;
  onOpenChannel: (handle: string) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function ShortsFeed({
  videos,
  loading,
  initialShortCode,
  language,
  currentUid,
  currentChannel,
  getIdToken,
  onVideoDeleted,
  onRequireAuth,
  onGoUpload,
  onOpenChannel,
  onToast,
}: ShortsFeedProps) {
  const t = getCopy(language);
  const [index, setIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [volume, setVolume] = useState(0.8);
  const [paused, setPaused] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [quality, setQuality] = useState<'Auto' | '1080p' | '720p' | '480p'>('Auto');
  const [qualityOpen, setQualityOpen] = useState(false);

  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<VideoComment | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingVideo, setDeletingVideo] = useState(false);
  const [downloadingVideo, setDownloadingVideo] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);

  const [showTutorial, setShowTutorial] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') return false;
      return localStorage.getItem('bt_gesture_seen') !== '1';
    } catch {
      return false;
    }
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const viewedIdsRef = useRef<Set<string>>(new Set());

  // Jump to shared video shortcode if provided in URL
  useEffect(() => {
    if (!initialShortCode || videos.length === 0) return;
    const foundIdx = videos.findIndex((v) => v.shortCode === initialShortCode || v.id === initialShortCode);
    if (foundIdx >= 0) setIndex(foundIdx);
  }, [initialShortCode, videos]);

  useEffect(() => {
    setIndex((curr) => clampVideoIndexAfterDelete(curr, videos.length));
  }, [videos.length]);

  const activeVideo = videos[index] || null;
  const isOwner = Boolean(activeVideo && canDeleteVideo(activeVideo.ownerUid, currentUid));
  const canDownload = canDownloadVideo(activeVideo);

  // Dynamically inject Open Graph, Twitter Card, canonical URL, and VideoObject JSON-LD for active Short
  useEffect(() => {
    const origin = window.location.origin;
    if (!activeVideo) {
      applySocialMetadataToDocument(buildDefaultSocialMetadata(origin, window.location.pathname));
      return;
    }
    applySocialMetadataToDocument(buildVideoSocialMetadata(activeVideo, origin));
    if (window.location.pathname.includes('/shorts/')) {
      const targetPath = `/${activeVideo.channelHandle}/shorts/${activeVideo.shortCode}`;
      if (window.location.pathname !== targetPath) {
        window.history.replaceState(null, '', targetPath);
      }
    }
  }, [
    activeVideo?.id,
    activeVideo?.shortCode,
    activeVideo?.title,
    activeVideo?.description,
    activeVideo?.thumbnailUrl,
    activeVideo?.videoUrl,
    activeVideo?.channelHandle,
    activeVideo?.channelName,
    activeVideo?.channelLogo,
    activeVideo?.viewsCount,
    activeVideo?.durationSec,
  ]);

  // Sync like/save/subscribe status & record view
  useEffect(() => {
    setOptionsOpen(false);
    setQualityOpen(false);
    if (!activeVideo) {
      return;
    }
    setPaused(false);

    if (currentUid && !viewedIdsRef.current.has(activeVideo.id)) {
      viewedIdsRef.current.add(activeVideo.id);
      recordVideoView(activeVideo, currentUid).catch(() => {});
    }

    if (!currentUid) {
      setLiked(false);
      setSaved(false);
      setIsSubscribed(false);
      return;
    }

    checkVideoLikedAndSaved(activeVideo.id, currentUid)
      .then((res) => {
        setLiked(res.liked);
        setSaved(res.saved);
      })
      .catch(() => {});

    if (activeVideo.ownerUid !== currentUid) {
      checkIsSubscribed(activeVideo.channelId, currentUid)
        .then(setIsSubscribed)
        .catch(() => {});
    } else {
      setIsSubscribed(false);
    }
  }, [activeVideo?.id, currentUid]);

  // Comments real-time listener when panel is open
  useEffect(() => {
    if (!commentsOpen || !activeVideo) return;
    return subscribeVideoComments(activeVideo.id, setComments);
  }, [commentsOpen, activeVideo?.id]);

  // Sync video audio volume & mute
  useEffect(() => {
    if (!videoRef.current) return;
    videoRef.current.muted = muted;
    videoRef.current.volume = volume;
  }, [muted, volume, activeVideo?.id]);

  // Keyboard navigation
  useEffect(() => {
    if (videos.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement?.tagName === 'INPUT' ||
        document.activeElement?.tagName === 'TEXTAREA'
      ) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        setIndex((i) => stepVideoIndex(i, videos.length, 'next'));
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => stepVideoIndex(i, videos.length, 'prev'));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [videos.length]);

  const dismissTutorial = () => {
    setShowTutorial(false);
    try {
      localStorage.setItem('bt_gesture_seen', '1');
    } catch {
      // Ignore storage errors
    }
  };

  const handlePointerDown = (e: React.PointerEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, textarea, [data-no-swipe="true"]')) {
      return;
    }
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!pointerStartRef.current) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    pointerStartRef.current = null;
    const step = resolveSwipeDirection({ dx, dy }, 48);
    if (step !== 'none') {
      setIndex((i) => stepVideoIndex(i, videos.length, step));
    }
  };

  const handleLike = async () => {
    if (!activeVideo) return;
    if (!currentUid || !currentChannel) {
      onRequireAuth();
      return;
    }
    try {
      const next = await toggleVideoLike(activeVideo, currentUid, currentChannel.id);
      setLiked(next);
    } catch {
      onToast('error', 'Failed to update like');
    }
  };

  const handleSave = async () => {
    if (!activeVideo) return;
    if (!currentUid) {
      onRequireAuth();
      return;
    }
    try {
      const next = await toggleVideoSave(activeVideo.id, currentUid);
      setSaved(next);
      onToast('success', next ? t.shorts.saved : t.shorts.save);
    } catch {
      onToast('error', 'Failed to update saved list');
    }
  };

  const handleSubscribe = async () => {
    if (!activeVideo) return;
    if (!currentUid || !currentChannel) {
      onRequireAuth();
      return;
    }
    try {
      const next = await toggleChannelSubscription(
        {
          id: activeVideo.channelId,
          ownerUid: activeVideo.ownerUid,
          name: activeVideo.channelName,
          handle: activeVideo.channelHandle,
          handleLower: activeVideo.channelHandle.replace(/^@/, '').toLowerCase(),
          description: '',
          logoUrl: activeVideo.channelLogo,
          subscribersCount: 0,
          totalViews: 0,
          totalVideos: 0,
          totalLikes: 0,
          totalComments: 0,
          totalShares: 0,
          status: 'active',
        },
        currentChannel
      );
      setIsSubscribed(next);
    } catch (err: any) {
      onToast('error', err?.message || 'Subscription update failed');
    }
  };

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVideo || !commentText.trim()) return;
    if (!currentUid || !currentChannel) {
      onRequireAuth();
      return;
    }
    try {
      await addVideoComment({
        video: activeVideo,
        authorChannel: currentChannel,
        text: commentText,
        parentId: replyTo?.id,
        replyToUid: replyTo?.authorUid,
      });
      setCommentText('');
      setReplyTo(null);
    } catch {
      onToast('error', 'Failed to post comment');
    }
  };

  const handleReportVideo = async () => {
    if (!activeVideo) return;
    if (!currentUid) {
      onRequireAuth();
      return;
    }
    try {
      await submitReport({
        reporterUid: currentUid,
        targetType: 'video',
        targetId: activeVideo.id,
        reason: 'Inappropriate content',
      });
      onToast('success', language === 'bn' ? 'রিপোর্ট জমা হয়েছে' : 'Report submitted');
      setShareOpen(false);
    } catch {
      onToast('error', 'Failed to submit report');
    }
  };

  const handleDeleteActiveVideo = async () => {
    if (!activeVideo || !currentUid || !canDeleteVideo(activeVideo.ownerUid, currentUid)) return;
    setDeletingVideo(true);
    try {
      const token = getIdToken ? await getIdToken() : null;
      const updatedStats = await deleteOwnVideo(activeVideo, currentUid, token);
      setConfirmDeleteOpen(false);
      setShareOpen(false);
      onVideoDeleted?.(updatedStats);
      onToast('success', t.shorts.videoDeleted);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to delete video');
    } finally {
      setDeletingVideo(false);
    }
  };

  const handleDownloadActiveVideo = async () => {
    if (!activeVideo || !canDownloadVideo(activeVideo) || downloadingVideo) return;
    setDownloadingVideo(true);
    try {
      await downloadVideoAsBlob({
        videoUrl: activeVideo.videoUrl,
        title: activeVideo.title,
        shortCode: activeVideo.shortCode,
      });
      onToast('success', t.shorts.downloadStarted);
    } catch {
      onToast('error', t.shorts.downloadFailed);
    } finally {
      setDownloadingVideo(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[75vh]">
        <div className="w-[340px] aspect-[9/16] rounded-3xl bg-neutral-200 dark:bg-neutral-900 animate-pulse border border-neutral-200 dark:border-neutral-800" />
      </div>
    );
  }

  // Strictly Empty State when 0 published videos exist (No fake/demo videos!)
  if (videos.length === 0) {
    return (
      <section className="max-w-4xl mx-auto px-4 pt-8 pb-24 md:py-16 flex flex-col items-center text-center">
        <div className="w-full max-w-md rounded-3xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 mb-8 shadow-sm">
          <img
            src="/src/assets/images/bashartube_empty_illustration_1795959573764.jpg"
            alt="BasharTube Empty Shorts Feed"
            referrerPolicy="no-referrer"
            className="w-full aspect-[4/3] object-cover"
          />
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
            if (!currentUid) onRequireAuth();
            else onGoUpload();
          }}
          className="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm transition-colors shadow-sm"
        >
          <Upload className="w-4 h-4" />
          <span>{currentUid ? t.emptyFeed.cta : t.emptyFeed.signInToUpload}</span>
        </button>
      </section>
    );
  }

  const shareUrl = buildShortVideoUrl(
    window.location.origin,
    activeVideo.channelHandle,
    activeVideo.shortCode
  );

  return (
    <div className="relative flex items-center justify-center min-h-[calc(100vh-8.5rem)] md:min-h-[calc(100vh-5rem)] px-2 py-3 select-none">
      {/* 4-Way Navigation Controls (Desktop & Tablet visual arrows) */}
      <div className="hidden md:flex items-center gap-4">
        <button
          type="button"
          disabled={index === 0}
          onClick={() => setIndex((i) => stepVideoIndex(i, videos.length, 'prev'))}
          aria-label={t.shorts.prevVideo}
          className="p-3 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 disabled:opacity-30 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* Main 9:16 Vertical Shorts Player */}
        <div
          ref={containerRef}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="relative w-full max-w-[390px] h-[calc(100vh-9rem)] max-h-[760px] aspect-[9/16] rounded-3xl overflow-hidden bg-black border border-neutral-200 dark:border-neutral-800 shadow-2xl touch-pan-x"
        >
          <video
            key={activeVideo.id}
            ref={videoRef}
            src={activeVideo.videoUrl}
            poster={activeVideo.thumbnailUrl || undefined}
            autoPlay
            loop
            playsInline
            muted={muted}
            onWaiting={() => setBuffering(true)}
            onCanPlay={() => setBuffering(false)}
            onClick={() => {
              if (!videoRef.current) return;
              if (videoRef.current.paused) {
                videoRef.current.play().catch(() => {});
                setPaused(false);
              } else {
                videoRef.current.pause();
                setPaused(true);
              }
            }}
            className="w-full h-full object-cover cursor-pointer"
          />

          {/* Top Controls Bar */}
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 z-20">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setMuted((m) => !m)}
                aria-label={muted ? t.shorts.unmute : t.shorts.mute}
                className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 transition-colors"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              {!muted && (
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  aria-label="Volume"
                  onChange={(e) => setVolume(Number(e.target.value))}
                  className="w-16 accent-rose-500"
                />
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative" data-no-swipe="true">
                <button
                  type="button"
                  onClick={() => setQualityOpen((o) => !o)}
                  aria-label={t.shorts.quality}
                  className="px-2.5 py-1.5 rounded-full bg-black/50 backdrop-blur-md text-white text-xs font-medium inline-flex items-center gap-1"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>{quality}</span>
                </button>
                {qualityOpen && (
                  <div className="absolute right-0 mt-1.5 w-24 rounded-xl bg-neutral-900 border border-neutral-800 py-1 shadow-xl">
                    {(['Auto', '1080p', '720p', '480p'] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setQuality(q);
                          setQualityOpen(false);
                        }}
                        className={`w-full px-3 py-1.5 text-left text-xs ${
                          quality === q ? 'text-rose-400 font-semibold' : 'text-neutral-200'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {canDownload && (
                <button
                  type="button"
                  data-no-swipe="true"
                  disabled={downloadingVideo}
                  onClick={handleDownloadActiveVideo}
                  aria-label={t.shorts.downloadVideo}
                  title={t.shorts.downloadVideo}
                  className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 disabled:opacity-50 transition-colors"
                >
                  {downloadingVideo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => containerRef.current?.requestFullscreen?.().catch(() => {})}
                aria-label={t.shorts.fullscreen}
                className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 transition-colors"
              >
                <Maximize2 className="w-4 h-4" />
              </button>

              {(isOwner || canDownload) && (
                <div className="relative" data-no-swipe="true">
                  <button
                    type="button"
                    onClick={() => setOptionsOpen((o) => !o)}
                    aria-label={t.shorts.options}
                    aria-haspopup="menu"
                    aria-expanded={optionsOpen}
                    className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white hover:bg-black/70 transition-colors"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {optionsOpen && (
                    <div
                      role="menu"
                      aria-label={t.shorts.options}
                      className="absolute right-0 mt-1.5 w-40 rounded-xl bg-neutral-900 border border-neutral-800 py-1 shadow-xl z-30"
                    >
                      {canDownload && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={downloadingVideo}
                          onClick={() => {
                            setOptionsOpen(false);
                            handleDownloadActiveVideo();
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-50 flex items-center gap-2"
                        >
                          {downloadingVideo ? (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{downloadingVideo ? t.shorts.downloading : t.shorts.downloadVideo}</span>
                        </button>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsOpen(false);
                            setConfirmDeleteOpen(true);
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-400 hover:bg-neutral-800 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.shorts.deleteOption}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Center Play/Pause or Buffering Indicator */}
          {(buffering || paused) && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
              <div className="p-4 rounded-full bg-black/55 backdrop-blur-md text-white">
                {buffering ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : paused ? (
                  <Play className="w-7 h-7 fill-white" />
                ) : (
                  <Pause className="w-7 h-7" />
                )}
              </div>
            </div>
          )}

          {/* Subtle Mobile 4-way Arrow Indicators */}
          <div className="md:hidden absolute top-14 left-1/2 -translate-x-1/2 pointer-events-none text-white/40">
            {index > 0 && <ChevronUp className="w-5 h-5" />}
          </div>
          <div className="md:hidden absolute bottom-2 left-1/2 -translate-x-1/2 pointer-events-none text-white/40">
            {index < videos.length - 1 && <ChevronDown className="w-5 h-5" />}
          </div>

          {/* Right Action Stack: Bottom-to-Top = 1. Like, 2. Comment, 3. Share, 4. Save */}
          <div
            data-no-swipe="true"
            className="absolute right-3 bottom-24 z-20 flex flex-col-reverse items-center gap-4"
          >
            {/* 1. Like (Bottom) */}
            <button
              type="button"
              onClick={handleLike}
              aria-label={t.shorts.like}
              className="flex flex-col items-center gap-1 text-white"
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md transition-transform active:scale-90 ${
                  liked ? 'bg-rose-600 text-white' : 'bg-black/50 text-white hover:bg-black/70'
                }`}
              >
                <Heart className={`w-5 h-5 ${liked ? 'fill-white' : ''}`} />
              </span>
              <span className="text-[11px] font-semibold tabular-nums drop-shadow">
                {formatCompactCount(activeVideo.likesCount)}
              </span>
            </button>

            {/* 2. Comment */}
            <button
              type="button"
              onClick={() => setCommentsOpen(true)}
              aria-label={t.shorts.comment}
              className="flex flex-col items-center gap-1 text-white"
            >
              <span className="w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md flex items-center justify-center transition-transform active:scale-90">
                <MessageCircle className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold tabular-nums drop-shadow">
                {formatCompactCount(activeVideo.commentsCount)}
              </span>
            </button>

            {/* 3. Share */}
            <button
              type="button"
              onClick={() => setShareOpen(true)}
              aria-label={t.shorts.share}
              className="flex flex-col items-center gap-1 text-white"
            >
              <span className="w-11 h-11 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md flex items-center justify-center transition-transform active:scale-90">
                <Share2 className="w-5 h-5" />
              </span>
              <span className="text-[11px] font-semibold tabular-nums drop-shadow">
                {formatCompactCount(activeVideo.sharesCount)}
              </span>
            </button>

            {/* 4. Save (Top) */}
            <button
              type="button"
              onClick={handleSave}
              aria-label={t.shorts.save}
              className="flex flex-col items-center gap-1 text-white"
            >
              <span
                className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md transition-transform active:scale-90 ${
                  saved ? 'bg-amber-500 text-neutral-950' : 'bg-black/50 text-white hover:bg-black/70'
                }`}
              >
                <Bookmark className={`w-5 h-5 ${saved ? 'fill-neutral-950' : ''}`} />
              </span>
              <span className="text-[11px] font-semibold drop-shadow">
                {saved ? t.shorts.saved : t.shorts.save}
              </span>
            </button>
          </div>

          {/* Bottom Video Info Overlay with Measured Scrim */}
          <div
            data-no-swipe="true"
            className="absolute inset-x-0 bottom-0 z-10 p-4 pt-16 pr-16 bg-gradient-to-t from-black/90 via-black/50 to-transparent text-white"
          >
            <div className="flex items-center gap-2.5 mb-2">
              <button
                type="button"
                onClick={() => onOpenChannel(activeVideo.channelHandle)}
                className="flex items-center gap-2 text-left min-w-0"
              >
                <AvatarImage
                  src={activeVideo.channelLogo}
                  name={activeVideo.channelName}
                  sizeClass="w-9 h-9"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{activeVideo.channelName}</p>
                  <p className="text-xs text-white/75 font-mono truncate">
                    {activeVideo.channelHandle}
                  </p>
                </div>
              </button>
              {activeVideo.ownerUid !== currentUid && (
                <button
                  type="button"
                  onClick={handleSubscribe}
                  className={`ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 transition-colors ${
                    isSubscribed
                      ? 'bg-white/20 text-white hover:bg-white/30'
                      : 'bg-rose-600 text-white hover:bg-rose-700'
                  }`}
                >
                  {isSubscribed ? t.shorts.subscribed : t.shorts.subscribe}
                </button>
              )}
            </div>

            <h2 className="text-sm font-semibold line-clamp-1 mb-0.5">{activeVideo.title}</h2>
            {activeVideo.description && (
              <p className="text-xs text-white/80 line-clamp-2 mb-1.5">{activeVideo.description}</p>
            )}
            <p className="text-[11px] text-white/70 tabular-nums">
              {formatCompactCount(activeVideo.viewsCount)} {t.shorts.views}
              {activeVideo.createdAt?.toDate
                ? ` · ${activeVideo.createdAt.toDate().toLocaleDateString()}`
                : ''}
            </p>
          </div>

          {/* Bilingual First-Time Gesture Tutorial */}
          {showTutorial && (
            <div
              role="dialog"
              aria-label={t.shorts.gestureTitle}
              className="absolute inset-0 z-30 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center text-white"
            >
              <div className="grid grid-cols-3 gap-2 mb-5 text-white/80">
                <div />
                <div className="p-2 rounded-lg bg-white/10 flex justify-center">
                  <ChevronUp className="w-5 h-5" />
                </div>
                <div />
                <div className="p-2 rounded-lg bg-white/10 flex justify-center">
                  <ChevronLeft className="w-5 h-5" />
                </div>
                <div className="p-2 rounded-lg bg-rose-600/80 text-xs font-semibold flex items-center justify-center">
                  Swipe
                </div>
                <div className="p-2 rounded-lg bg-white/10 flex justify-center">
                  <ChevronRight className="w-5 h-5" />
                </div>
                <div />
                <div className="p-2 rounded-lg bg-white/10 flex justify-center">
                  <ChevronDown className="w-5 h-5" />
                </div>
                <div />
              </div>
              <h3 className="text-lg font-bold mb-2">{t.shorts.gestureTitle}</h3>
              <p className="text-xs text-white/85 mb-2 leading-relaxed">
                পরের ভিডিওর জন্য উপরে বা বামে সোয়াইপ করুন। আগের ভিডিওর জন্য নিচে বা ডানে সোয়াইপ করুন।
              </p>
              <p className="text-xs text-white/70 mb-6 leading-relaxed">
                Swipe Up or Left for next video. Swipe Down or Right for previous video.
              </p>
              <button
                type="button"
                onClick={dismissTutorial}
                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                {t.shorts.gestureGotIt}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => setIndex((i) => stepVideoIndex(i, videos.length, 'prev'))}
            aria-label={t.shorts.prevVideo}
            className="p-3 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 disabled:opacity-30 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <ChevronUp className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={index >= videos.length - 1}
            onClick={() => setIndex((i) => stepVideoIndex(i, videos.length, 'next'))}
            aria-label={t.shorts.nextVideo}
            className="p-3 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 disabled:opacity-30 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <ChevronDown className="w-5 h-5" />
          </button>
          <button
            type="button"
            disabled={index >= videos.length - 1}
            onClick={() => setIndex((i) => stepVideoIndex(i, videos.length, 'next'))}
            aria-label="Next Short"
            className="p-3 rounded-full border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-700 dark:text-neutral-200 disabled:opacity-30 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Mobile container when md:hidden */}
      <div className="md:hidden w-full flex justify-center">
        <div
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          className="relative w-full max-w-[400px] h-[calc(100vh-8.5rem)] aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-neutral-800"
        >
          <video
            key={`mob_${activeVideo.id}`}
            src={activeVideo.videoUrl}
            poster={activeVideo.thumbnailUrl || undefined}
            autoPlay
            loop
            playsInline
            muted={muted}
            className="w-full h-full object-cover"
          />
          <div className="absolute top-3 left-3 right-3 flex items-center justify-between z-20">
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              aria-label={muted ? t.shorts.unmute : t.shorts.mute}
              className="p-2.5 rounded-full bg-black/50 text-white"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <div className="flex items-center gap-1.5" data-no-swipe="true">
              {canDownload && (
                <button
                  type="button"
                  disabled={downloadingVideo}
                  onClick={handleDownloadActiveVideo}
                  aria-label={t.shorts.downloadVideo}
                  className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white disabled:opacity-50"
                >
                  {downloadingVideo ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                </button>
              )}

              {(isOwner || canDownload) && (
                <div className="relative" data-no-swipe="true">
                  <button
                    type="button"
                    onClick={() => setOptionsOpen((o) => !o)}
                    aria-label={t.shorts.options}
                    aria-haspopup="menu"
                    aria-expanded={optionsOpen}
                    className="p-2.5 rounded-full bg-black/50 backdrop-blur-md text-white"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                  {optionsOpen && (
                    <div
                      role="menu"
                      aria-label={t.shorts.options}
                      className="absolute right-0 mt-1.5 w-40 rounded-xl bg-neutral-900 border border-neutral-800 py-1 shadow-xl z-30"
                    >
                      {canDownload && (
                        <button
                          type="button"
                          role="menuitem"
                          disabled={downloadingVideo}
                          onClick={() => {
                            setOptionsOpen(false);
                            handleDownloadActiveVideo();
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-medium text-neutral-100 hover:bg-neutral-800 disabled:opacity-50 flex items-center gap-2"
                        >
                          {downloadingVideo ? (
                            <Loader2 className="w-3.5 h-3.5 shrink-0 animate-spin" />
                          ) : (
                            <Download className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span>{downloadingVideo ? t.shorts.downloading : t.shorts.downloadVideo}</span>
                        </button>
                      )}
                      {isOwner && (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setOptionsOpen(false);
                            setConfirmDeleteOpen(true);
                          }}
                          className="w-full px-3 py-2 text-left text-xs font-semibold text-rose-400 hover:bg-neutral-800 flex items-center gap-2"
                        >
                          <Trash2 className="w-3.5 h-3.5 shrink-0" />
                          <span>{t.shorts.deleteOption}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
          <div
            data-no-swipe="true"
            className="absolute right-2.5 bottom-24 z-20 flex flex-col-reverse items-center gap-3.5"
          >
            <button type="button" onClick={handleLike} aria-label={t.shorts.like} className="flex flex-col items-center gap-1 text-white">
              <span className={`w-11 h-11 rounded-full flex items-center justify-center ${liked ? 'bg-rose-600' : 'bg-black/50'}`}>
                <Heart className={`w-5 h-5 ${liked ? 'fill-white' : ''}`} />
              </span>
              <span className="text-[11px] tabular-nums">{formatCompactCount(activeVideo.likesCount)}</span>
            </button>
            <button type="button" onClick={() => setCommentsOpen(true)} aria-label={t.shorts.comment} className="flex flex-col items-center gap-1 text-white">
              <span className="w-11 h-11 rounded-full bg-black/50 flex items-center justify-center">
                <MessageCircle className="w-5 h-5" />
              </span>
              <span className="text-[11px] tabular-nums">{formatCompactCount(activeVideo.commentsCount)}</span>
            </button>
            <button type="button" onClick={() => setShareOpen(true)} aria-label={t.shorts.share} className="flex flex-col items-center gap-1 text-white">
              <span className="w-11 h-11 rounded-full bg-black/50 flex items-center justify-center">
                <Share2 className="w-5 h-5" />
              </span>
              <span className="text-[11px] tabular-nums">{formatCompactCount(activeVideo.sharesCount)}</span>
            </button>
            <button type="button" onClick={handleSave} aria-label={t.shorts.save} className="flex flex-col items-center gap-1 text-white">
              <span className={`w-11 h-11 rounded-full flex items-center justify-center ${saved ? 'bg-amber-500 text-neutral-950' : 'bg-black/50'}`}>
                <Bookmark className={`w-5 h-5 ${saved ? 'fill-neutral-950' : ''}`} />
              </span>
              <span className="text-[11px]">{saved ? t.shorts.saved : t.shorts.save}</span>
            </button>
          </div>
          <div
            data-no-swipe="true"
            className="absolute inset-x-0 bottom-0 z-10 p-4 pt-14 pr-16 bg-gradient-to-t from-black/90 via-black/50 to-transparent text-white"
          >
            <div className="flex items-center gap-2 mb-1.5">
              <button
                type="button"
                onClick={() => onOpenChannel(activeVideo.channelHandle)}
                className="flex items-center gap-2 text-left min-w-0"
              >
                <AvatarImage src={activeVideo.channelLogo} name={activeVideo.channelName} sizeClass="w-8 h-8" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{activeVideo.channelName}</p>
                  <p className="text-[11px] text-white/75 font-mono truncate">{activeVideo.channelHandle}</p>
                </div>
              </button>
              {activeVideo.ownerUid !== currentUid && (
                <button
                  type="button"
                  onClick={handleSubscribe}
                  className={`ml-auto px-3 py-1.5 rounded-lg text-xs font-semibold shrink-0 ${
                    isSubscribed ? 'bg-white/20' : 'bg-rose-600'
                  }`}
                >
                  {isSubscribed ? t.shorts.subscribed : t.shorts.subscribe}
                </button>
              )}
            </div>
            <p className="text-sm font-semibold line-clamp-1">{activeVideo.title}</p>
            <p className="text-[11px] text-white/70 tabular-nums">
              {formatCompactCount(activeVideo.viewsCount)} {t.shorts.views}
            </p>
          </div>
        </div>
      </div>

      {/* Comments Drawer Modal */}
      {commentsOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.shorts.commentsTitle}
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/60 backdrop-blur-sm p-0 md:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl md:rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200 dark:border-neutral-800">
              <h3 className="font-semibold text-base text-neutral-950 dark:text-white">
                {t.shorts.commentsTitle} ({activeVideo.commentsCount})
              </h3>
              <button
                type="button"
                onClick={() => setCommentsOpen(false)}
                aria-label="Close comments"
                className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {comments.length === 0 ? (
                <p className="text-sm text-neutral-500 text-center py-8">{t.shorts.noComments}</p>
              ) : (
                comments.map((c) => (
                  <div key={c.id} className={`flex gap-3 ${c.parentId ? 'ml-8' : ''}`}>
                    <AvatarImage src={c.authorLogo} name={c.authorName} sizeClass="w-8 h-8" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs text-neutral-500 dark:text-neutral-400">
                        <span className="font-semibold text-neutral-900 dark:text-white">
                          {c.authorName}
                        </span>{' '}
                        · <span className="font-mono">{c.authorHandle}</span>
                      </p>
                      <p className="text-sm text-neutral-800 dark:text-neutral-200 mt-0.5 break-words">
                        {c.text}
                      </p>
                      <button
                        type="button"
                        onClick={() => setReplyTo(c)}
                        className="mt-1 text-xs font-medium text-neutral-500 hover:text-rose-600"
                      >
                        {t.shorts.reply}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={handleSendComment}
              className="p-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2"
            >
              {replyTo && (
                <div className="flex items-center justify-between text-xs text-neutral-500 px-2">
                  <span>
                    {t.shorts.reply}: {replyTo.authorHandle}
                  </span>
                  <button type="button" onClick={() => setReplyTo(null)} className="text-rose-500">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder={t.shorts.writeComment}
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-sm text-neutral-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
                >
                  {t.shorts.send}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Multi-Platform Share Preview Modal */}
      <SharePreviewModal
        open={shareOpen}
        video={activeVideo}
        shareUrl={shareUrl}
        language={language}
        isOwner={isOwner}
        downloadingVideo={downloadingVideo}
        onClose={() => setShareOpen(false)}
        onCopyLink={async () => {
          await navigator.clipboard.writeText(shareUrl);
          recordVideoShare(activeVideo, currentUid).catch(() => {});
          onToast('success', t.shorts.copied);
        }}
        onRecordedShare={() => {
          recordVideoShare(activeVideo, currentUid).catch(() => {});
        }}
        onDownload={canDownload ? handleDownloadActiveVideo : undefined}
        onRequestDelete={() => {
          setShareOpen(false);
          setConfirmDeleteOpen(true);
        }}
        onReport={handleReportVideo}
      />

      {/* Owner Delete Confirmation Modal */}
      {confirmDeleteOpen && activeVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.shorts.deleteConfirmTitle}
          onClick={(e) => {
            if (!deletingVideo && e.target === e.currentTarget) setConfirmDeleteOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-2xl">
            <h3 className="text-base font-bold text-neutral-950 dark:text-white">
              {t.shorts.deleteConfirmTitle}
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {t.shorts.deleteConfirmBody}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingVideo}
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {t.profile.cancel}
              </button>
              <button
                type="button"
                disabled={deletingVideo}
                onClick={handleDeleteActiveVideo}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deletingVideo ? t.shorts.deleting : t.shorts.deleteConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
