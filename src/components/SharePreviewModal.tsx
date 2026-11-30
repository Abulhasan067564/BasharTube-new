import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  Copy,
  Check,
  ExternalLink,
  Download,
  Loader2,
  Trash2,
  Flag,
  Play,
  Globe,
} from 'lucide-react';
import { ShortVideo } from '../types/bashartube';
import {
  Language,
  buildSocialShareLinks,
  canDownloadVideo,
  formatCompactCount,
} from '../utils/bashartube';
import {
  buildVideoSocialMetadata,
  buildPlatformSharePreviews,
  SocialPlatformId,
} from '../utils/socialMeta';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';

interface SharePreviewModalProps {
  open: boolean;
  video: ShortVideo | null;
  shareUrl: string;
  language: Language;
  isOwner?: boolean;
  downloadingVideo?: boolean;
  onClose: () => void;
  onCopyLink: () => Promise<void> | void;
  onRecordedShare?: () => void;
  onDownload?: () => void;
  onRequestDelete?: () => void;
  onReport?: () => void;
}

const PLATFORM_ORDER: SocialPlatformId[] = [
  'x',
  'whatsapp',
  'facebook',
  'linkedin',
  'telegram',
  'discord',
];

function PreviewMediaFrame({
  video,
  imageUrl,
  imageAlt,
  className,
}: {
  video: ShortVideo;
  imageUrl: string;
  imageAlt: string;
  className: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imageUrl, video.id]);

  if (video.thumbnailUrl && !imgFailed) {
    return (
      <img
        src={video.thumbnailUrl}
        alt={imageAlt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={className}
      />
    );
  }

  if (video.videoUrl && !video.thumbnailUrl) {
    return (
      <video
        src={video.videoUrl}
        poster={imageUrl}
        muted
        playsInline
        preload="metadata"
        className={className}
      />
    );
  }

  if (!imgFailed && imageUrl) {
    return (
      <img
        src={imageUrl}
        alt={imageAlt}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={className}
      />
    );
  }

  return (
    <div className={`${className} bg-neutral-900 flex flex-col items-center justify-center p-3 text-center text-white`}>
      <Play className="w-6 h-6 text-rose-500 mb-1" />
      <span className="text-[11px] font-medium line-clamp-2">{video.title}</span>
    </div>
  );
}

export function SharePreviewModal({
  open,
  video,
  shareUrl,
  language,
  isOwner = false,
  downloadingVideo = false,
  onClose,
  onCopyLink,
  onRecordedShare,
  onDownload,
  onRequestDelete,
  onReport,
}: SharePreviewModalProps) {
  const t = getCopy(language);
  const [selectedPlatform, setSelectedPlatform] = useState<SocialPlatformId>('x');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) {
      setCopied(false);
    }
  }, [open, video?.id]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const meta = useMemo(() => {
    if (!video) return null;
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://bashartube.app';
    return buildVideoSocialMetadata(video, origin);
  }, [video]);

  const previews = useMemo(() => {
    if (!meta) return null;
    return buildPlatformSharePreviews(meta);
  }, [meta]);

  if (!open || !video || !meta || !previews) return null;

  const activePreview = previews[selectedPlatform];
  const socialLinks = buildSocialShareLinks(shareUrl, video.title, video.channelHandle);
  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const canDownload = Boolean(onDownload && canDownloadVideo(video));

  const handleCopy = async () => {
    await onCopyLink();
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.shorts.sharePreviewTitle}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/65 backdrop-blur-sm p-0 md:p-4"
    >
      <div className="w-full max-w-lg rounded-t-3xl md:rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-5 max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="font-display font-bold text-lg text-neutral-950 dark:text-white leading-tight">
              {t.shorts.sharePreviewTitle}
            </h3>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1 leading-relaxed">
              {t.shorts.sharePreviewSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share preview modal"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-neutral-500 hover:text-neutral-950 dark:hover:text-white hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Platform Switcher Tabs */}
        <div
          role="tablist"
          aria-label="Social media platforms"
          className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800/80 overflow-x-auto"
        >
          {PLATFORM_ORDER.map((pid) => {
            const p = previews[pid];
            const isActive = selectedPlatform === pid;
            return (
              <button
                key={pid}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedPlatform(pid)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Authentic Per-Platform Preview Stage */}
        <div
          role="tabpanel"
          aria-label={`${activePreview.label} preview`}
          data-testid={`share-preview-${selectedPlatform}`}
          className="rounded-2xl bg-neutral-100 dark:bg-neutral-950 p-4 border border-neutral-200 dark:border-neutral-800"
        >
          <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 mb-3">
            <span>{activePreview.label}</span>
            <span className="font-mono truncate max-w-[200px]">
              {activePreview.domain.toLowerCase()}
            </span>
          </div>

          {/* 1. X / Twitter Large Summary Card */}
          {selectedPlatform === 'x' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
                <AvatarImage
                  src={video.channelLogo}
                  name={video.channelName}
                  sizeClass="w-6 h-6"
                />
                <span className="font-semibold text-neutral-950 dark:text-white truncate">
                  {activePreview.authorName}
                </span>
                <span className="font-mono truncate">{activePreview.authorHandle}</span>
              </div>
              <div className="rounded-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
                <div className="relative aspect-[16/9] bg-black overflow-hidden">
                  <PreviewMediaFrame
                    video={video}
                    imageUrl={activePreview.imageUrl}
                    imageAlt={activePreview.imageAlt}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/35 to-transparent flex items-end justify-between">
                    <span className="text-[11px] font-medium text-white/95 truncate">
                      {activePreview.domain}
                    </span>
                    <Play className="w-4 h-4 text-white fill-white shrink-0" />
                  </div>
                </div>
                <div className="p-3 space-y-1">
                  <p className="text-sm font-bold text-neutral-950 dark:text-white line-clamp-1">
                    {activePreview.title}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                    {activePreview.description}
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* 2. WhatsApp Message Link Preview Bubble */}
          {selectedPlatform === 'whatsapp' && (
            <div className="ml-auto max-w-[92%] rounded-2xl rounded-tr-sm bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-900 p-2.5 space-y-2">
              <div className="rounded-xl overflow-hidden bg-white/90 dark:bg-neutral-900/90 border border-neutral-200/70 dark:border-neutral-800 flex items-stretch gap-2.5">
                <div className="w-20 h-20 bg-black shrink-0 relative">
                  <PreviewMediaFrame
                    video={video}
                    imageUrl={activePreview.imageUrl}
                    imageAlt={activePreview.imageAlt}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="py-2 pr-2.5 min-w-0 flex-1 flex flex-col justify-center">
                  <p className="text-xs font-bold text-neutral-950 dark:text-white line-clamp-2 leading-snug">
                    {activePreview.title}
                  </p>
                  <p className="text-[11px] text-neutral-600 dark:text-neutral-400 line-clamp-1 mt-0.5">
                    {activePreview.description}
                  </p>
                  <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-mono truncate mt-1">
                    {activePreview.domain}
                  </p>
                </div>
              </div>
              <p className="text-xs text-sky-700 dark:text-sky-400 underline break-all px-1">
                {shareUrl}
              </p>
            </div>
          )}

          {/* 3. Facebook Feed Share Card */}
          {selectedPlatform === 'facebook' && (
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
              <div className="relative aspect-[1.91/1] bg-black overflow-hidden">
                <PreviewMediaFrame
                  video={video}
                  imageUrl={activePreview.imageUrl}
                  imageAlt={activePreview.imageAlt}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent flex items-center justify-center">
                  <span className="w-11 h-11 rounded-full bg-black/60 backdrop-blur-sm text-white flex items-center justify-center">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </span>
                </div>
              </div>
              <div className="p-3 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 space-y-1">
                <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400 truncate">
                  {activePreview.domain}
                </p>
                <p className="text-sm font-bold text-neutral-950 dark:text-white line-clamp-2 leading-snug">
                  {activePreview.title}
                </p>
                <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-1">
                  {activePreview.description}
                </p>
              </div>
            </div>
          )}

          {/* 4. LinkedIn Feed Card */}
          {selectedPlatform === 'linkedin' && (
            <div className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
              <div className="aspect-[1.91/1] bg-black overflow-hidden">
                <PreviewMediaFrame
                  video={video}
                  imageUrl={activePreview.imageUrl}
                  imageAlt={activePreview.imageAlt}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-3 space-y-1">
                <p className="text-sm font-semibold text-neutral-950 dark:text-white line-clamp-2 leading-snug">
                  {activePreview.title}
                </p>
                <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 dark:text-neutral-400">
                  <Globe className="w-3 h-3 shrink-0" />
                  <span className="truncate">{activePreview.domain}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums shrink-0">
                    {formatCompactCount(video.viewsCount)} {t.shorts.views}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* 5. Telegram Rich Link Preview */}
          {selectedPlatform === 'telegram' && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3 space-y-2.5">
              <p className="text-xs text-sky-600 dark:text-sky-400 underline break-all">
                {shareUrl}
              </p>
              <div className="flex items-start justify-between gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-semibold text-sky-700 dark:text-sky-400">
                    {activePreview.siteName}
                  </p>
                  <p className="text-sm font-bold text-neutral-950 dark:text-white line-clamp-2 leading-snug">
                    {activePreview.title}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 line-clamp-2 leading-relaxed">
                    {activePreview.description}
                  </p>
                </div>
                <div className="w-16 h-20 rounded-lg overflow-hidden bg-black shrink-0">
                  <PreviewMediaFrame
                    video={video}
                    imageUrl={activePreview.imageUrl}
                    imageAlt={activePreview.imageAlt}
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 6. Discord Rich Embed Preview */}
          {selectedPlatform === 'discord' && (
            <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                <span>{activePreview.siteName}</span>
                <span>{activePreview.authorHandle}</span>
              </div>
              <p className="text-sm font-semibold text-sky-600 dark:text-sky-400 line-clamp-2 leading-snug">
                {activePreview.title}
              </p>
              <p className="text-xs text-neutral-600 dark:text-neutral-300 line-clamp-2 leading-relaxed">
                {activePreview.description}
              </p>
              <div className="rounded-lg overflow-hidden aspect-[16/9] bg-black border border-neutral-200 dark:border-neutral-800">
                <PreviewMediaFrame
                  video={video}
                  imageUrl={activePreview.imageUrl}
                  imageAlt={activePreview.imageAlt}
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          )}
        </div>

        {/* Primary Copy Link Bar */}
        <div className="flex items-center gap-2 p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 border border-neutral-200/80 dark:border-neutral-700/80">
          <input
            type="text"
            readOnly
            value={shareUrl}
            aria-label="Share URL"
            className="flex-1 min-w-0 bg-transparent text-xs font-mono text-neutral-700 dark:text-neutral-200 focus:outline-none px-1"
          />
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[38px] px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? t.shorts.copied : t.shorts.copyLink}</span>
          </button>
        </div>

        {/* Device Share & Download Actions */}
        {(canNativeShare || canDownload) && (
          <div className="flex items-center gap-2.5">
            {canNativeShare && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.share({
                      title: `${video.title} — ${video.channelName} | BasharTube`,
                      text:
                        video.description || `${video.channelName} (${video.channelHandle})`,
                      url: shareUrl,
                    });
                    onRecordedShare?.();
                  } catch {
                    // User cancelled native share sheet
                  }
                }}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{t.shorts.nativeShare}</span>
              </button>
            )}
            {canDownload && onDownload && (
              <button
                type="button"
                disabled={downloadingVideo}
                onClick={onDownload}
                className="flex-1 min-h-[42px] py-2.5 px-4 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50 whitespace-nowrap"
              >
                {downloadingVideo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                <span>{downloadingVideo ? t.shorts.downloading : t.shorts.downloadVideo}</span>
              </button>
            )}
          </div>
        )}

        {/* Direct Social Platform Share Links */}
        <div className="space-y-2">
          <p className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
            {t.shorts.shareNowOn}
          </p>
          <div className="grid grid-cols-3 gap-2">
            <a
              href={socialLinks.whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              WhatsApp
            </a>
            <a
              href={socialLinks.facebook}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              Facebook
            </a>
            <a
              href={socialLinks.messenger}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              Messenger
            </a>
            <a
              href={socialLinks.x}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              X / Twitter
            </a>
            <a
              href={socialLinks.telegram}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              Telegram
            </a>
            <a
              href={socialLinks.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onRecordedShare?.()}
              className="min-h-[40px] py-2 px-3 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-center text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800 whitespace-nowrap"
            >
              LinkedIn
            </a>
          </div>
        </div>

        {/* Owner Delete or Viewer Report Action */}
        {isOwner && onRequestDelete ? (
          <button
            type="button"
            onClick={onRequestDelete}
            className="w-full min-h-[42px] py-2.5 px-4 rounded-xl bg-rose-600/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center justify-center gap-2 hover:bg-rose-600/20"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{t.shorts.deleteVideo}</span>
          </button>
        ) : onReport ? (
          <button
            type="button"
            onClick={onReport}
            className="w-full min-h-[42px] py-2.5 px-4 rounded-xl border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs font-medium flex items-center justify-center gap-2 hover:bg-rose-500/10"
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{t.shorts.reportVideo}</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}
