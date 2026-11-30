import React, { useState, useEffect } from 'react';
import { Upload, Film, Image as ImageIcon, CheckCircle2, Copy, Check, Loader2, Trash2, Share2 } from 'lucide-react';
import { ChannelProfile, ShortVideo } from '../types/bashartube';
import { Language, buildShortVideoUrl } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { SharePreviewModal } from './SharePreviewModal';
import {
  uploadMediaFile,
  createOrPublishVideo,
  fetchChannelVideos,
  publishDraftVideo,
  deleteOwnVideo,
  recordVideoShare,
} from '../services/dbService';

interface UploadStudioProps {
  language: Language;
  channel: ChannelProfile | null;
  getIdToken: () => Promise<string | null>;
  onRequireAuth: () => void;
  onPublished: (video: ShortVideo) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

async function captureVideoPosterFile(videoFile: File): Promise<File | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const url = URL.createObjectURL(videoFile);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    let settled = false;

    const finish = (result: File | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      URL.revokeObjectURL(url);
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };

    const timer = window.setTimeout(() => finish(null), 2500);

    video.onloadedmetadata = () => {
      const seekTarget =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(0.5, Math.max(0.05, video.duration * 0.2))
          : 0.1;
      try {
        video.currentTime = seekTarget;
      } catch {
        finish(null);
      }
    };

    video.onseeked = () => {
      try {
        const vw = video.videoWidth || 540;
        const vh = video.videoHeight || 960;
        const scale = Math.min(1, 720 / vw);
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(vw * scale));
        canvas.height = Math.max(1, Math.round(vh * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              finish(null);
              return;
            }
            finish(new File([blob], 'poster.jpg', { type: 'image/jpeg' }));
          },
          'image/jpeg',
          0.85
        );
      } catch {
        finish(null);
      }
    };

    video.onerror = () => finish(null);
    video.src = url;
  });
}

export function UploadStudio({
  language,
  channel,
  getIdToken,
  onRequireAuth,
  onPublished,
  onToast,
}: UploadStudioProps) {
  const t = getCopy(language);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState('');
  const [thumbFile, setThumbFile] = useState<File | null>(null);
  const [thumbPreview, setThumbPreview] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationSec, setDurationSec] = useState(0);
  const [downloadable, setDownloadable] = useState(true);

  const [uploadPct, setUploadPct] = useState(0);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'processing' | 'done'>('idle');
  const [publishedVideo, setPublishedVideo] = useState<ShortVideo | null>(null);
  const [sharePreviewOpen, setSharePreviewOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [drafts, setDrafts] = useState<ShortVideo[]>([]);
  const [draftToDelete, setDraftToDelete] = useState<ShortVideo | null>(null);
  const [deletingDraft, setDeletingDraft] = useState(false);

  useEffect(() => {
    if (!channel) return;
    fetchChannelVideos(channel.id, true)
      .then((list) => setDrafts(list.filter((v) => v.status === 'draft')))
      .catch(() => {});
  }, [channel?.id]);

  if (!channel) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8">
          <Film className="w-10 h-10 text-rose-600 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-neutral-950 dark:text-white mb-2">
            {t.upload.title}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-6">{t.upload.subtitle}</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
          >
            {t.nav.signIn}
          </button>
        </div>
      </div>
    );
  }

  const handleSubmit = async (targetStatus: 'published' | 'draft') => {
    if (!videoFile) {
      onToast('error', language === 'bn' ? 'একটি ভিডিও ফাইল নির্বাচন করুন' : 'Please select a video file');
      return;
    }
    if (!title.trim()) {
      onToast('error', language === 'bn' ? 'ভিডিও শিরোনাম দিন' : 'Please enter a video title');
      return;
    }

    const token = await getIdToken();
    if (!token) {
      onRequireAuth();
      return;
    }

    setStage('uploading');
    setUploadPct(0);
    try {
      const videoUrl = await uploadMediaFile(videoFile, token, 'video', setUploadPct);
      let thumbnailUrl = '';
      const effectiveThumb = thumbFile || (await captureVideoPosterFile(videoFile));
      if (effectiveThumb) {
        thumbnailUrl = await uploadMediaFile(effectiveThumb, token, 'thumbnail');
      }
      setStage('processing');
      const created = await createOrPublishVideo({
        channel,
        title,
        description,
        videoUrl,
        thumbnailUrl,
        durationSec,
        downloadable,
        status: targetStatus,
      });

      if (targetStatus === 'published') {
        setPublishedVideo(created);
        setStage('done');
        onToast('success', t.upload.publishedSuccess);
      } else {
        setDrafts((prev) => [created, ...prev]);
        setStage('idle');
        setVideoFile(null);
        setVideoPreview('');
        setTitle('');
        setDescription('');
        onToast('success', t.upload.draftSuccess);
      }
    } catch (err: any) {
      setStage('idle');
      onToast('error', err?.message || 'Upload failed');
    }
  };

  const shareUrl = publishedVideo
    ? buildShortVideoUrl(window.location.origin, publishedVideo.channelHandle, publishedVideo.shortCode)
    : '';

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24">
      <div className="mb-8">
        <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-950 dark:text-white">
          {t.upload.title}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{t.upload.subtitle}</p>
      </div>

      {stage === 'done' && publishedVideo ? (
        <div className="rounded-2xl border border-emerald-500/30 bg-white dark:bg-neutral-900 p-8 text-center max-w-xl mx-auto space-y-5">
          <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto" />
          <h2 className="text-xl font-bold text-neutral-950 dark:text-white">
            {t.upload.publishedSuccess}
          </h2>
          <div className="text-left">
            <label className="block text-xs font-medium text-neutral-500 mb-1.5">
              {t.upload.shareLinkLabel}
            </label>
            <div className="flex items-center gap-2 p-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 bg-transparent text-xs font-mono text-neutral-800 dark:text-neutral-200 focus:outline-none"
              />
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(shareUrl);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? t.shorts.copied : t.shorts.copyLink}</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => onPublished(publishedVideo)}
              className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
            >
              {t.upload.viewInFeed}
            </button>
            <button
              type="button"
              onClick={() => setSharePreviewOpen(true)}
              className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-sm font-medium inline-flex items-center gap-1.5"
            >
              <Share2 className="w-4 h-4" />
              <span>{t.shorts.sharePreviewTitle}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setStage('idle');
                setPublishedVideo(null);
                setSharePreviewOpen(false);
                setVideoFile(null);
                setVideoPreview('');
                setThumbFile(null);
                setThumbPreview('');
                setTitle('');
                setDescription('');
              }}
              className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-sm font-medium"
            >
              {t.upload.changeVideo}
            </button>
          </div>
          <SharePreviewModal
            open={sharePreviewOpen}
            video={publishedVideo}
            shareUrl={shareUrl}
            language={language}
            isOwner
            onClose={() => setSharePreviewOpen(false)}
            onCopyLink={async () => {
              await navigator.clipboard.writeText(shareUrl);
              setCopied(true);
              recordVideoShare(publishedVideo, channel.ownerUid).catch(() => {});
              onToast('success', t.shorts.copied);
              setTimeout(() => setCopied(false), 2000);
            }}
            onRecordedShare={() => {
              recordVideoShare(publishedVideo, channel.ownerUid).catch(() => {});
            }}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: 9:16 Video Preview */}
          <div className="lg:col-span-5 flex flex-col items-center">
            <div className="w-full max-w-[300px] aspect-[9/16] rounded-3xl overflow-hidden border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-900 flex flex-col items-center justify-center relative">
              {videoPreview ? (
                <video
                  src={videoPreview}
                  controls
                  playsInline
                  onLoadedMetadata={(e) => setDurationSec(Math.round(e.currentTarget.duration || 0))}
                  className="w-full h-full object-cover bg-black"
                />
              ) : (
                <label className="cursor-pointer flex flex-col items-center justify-center p-6 text-center h-full w-full hover:bg-neutral-200/50 dark:hover:bg-neutral-800/40 transition-colors">
                  <Upload className="w-10 h-10 text-rose-600 mb-3" />
                  <span className="text-sm font-semibold text-neutral-900 dark:text-white mb-1">
                    {t.upload.selectVideo}
                  </span>
                  <span className="text-xs text-neutral-500">9:16 Vertical · Max 100MB</span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setVideoFile(f);
                        setVideoPreview(URL.createObjectURL(f));
                        if (!thumbFile) {
                          captureVideoPosterFile(f).then((poster) => {
                            if (poster) {
                              setThumbFile((prev) => prev || poster);
                              setThumbPreview((prev) => prev || URL.createObjectURL(poster));
                            }
                          });
                        }
                      }
                    }}
                  />
                </label>
              )}
            </div>
            {videoPreview && (
              <label className="mt-3 cursor-pointer text-xs font-medium text-rose-600 hover:underline">
                <span>{t.upload.changeVideo}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      setVideoFile(f);
                      setVideoPreview(URL.createObjectURL(f));
                      captureVideoPosterFile(f).then((poster) => {
                        if (poster) {
                          setThumbFile(poster);
                          setThumbPreview(URL.createObjectURL(poster));
                        }
                      });
                    }
                  }}
                />
              </label>
            )}
          </div>

          {/* Right: Metadata & Actions */}
          <div className="lg:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-5">
            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                {t.upload.videoTitle}
              </label>
              <input
                type="text"
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={t.upload.videoTitlePlaceholder}
                className="w-full px-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                {t.upload.videoDesc}
              </label>
              <textarea
                rows={4}
                maxLength={1000}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t.upload.videoDescPlaceholder}
                className="w-full px-4 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1.5">
                {t.upload.thumbnail}
              </label>
              <div className="flex items-center gap-4">
                {thumbPreview && (
                  <img
                    src={thumbPreview}
                    alt="Thumbnail preview"
                    className="w-14 h-20 rounded-xl object-cover border border-neutral-200 dark:border-neutral-700"
                  />
                )}
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  <ImageIcon className="w-4 h-4" />
                  <span>{t.upload.selectThumbnail}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setThumbFile(f);
                        setThumbPreview(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={downloadable}
                onChange={(e) => setDownloadable(e.target.checked)}
                className="w-4 h-4 accent-rose-600 rounded"
              />
              <span>{t.upload.allowDownload}</span>
            </label>

            {(stage === 'uploading' || stage === 'processing') && (
              <div className="p-4 rounded-xl bg-neutral-100 dark:bg-neutral-800 space-y-2">
                <div className="flex items-center justify-between text-xs font-medium">
                  <span className="flex items-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-rose-600" />
                    {stage === 'uploading' ? t.upload.uploading : t.upload.processing}
                  </span>
                  <span className="tabular-nums font-mono">{uploadPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-neutral-200 dark:bg-neutral-700 overflow-hidden">
                  <div
                    className="h-full bg-rose-600 transition-all duration-200"
                    style={{ width: `${stage === 'processing' ? 100 : uploadPct}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={stage !== 'idle'}
                onClick={() => handleSubmit('published')}
                className="px-6 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
              >
                {t.upload.publish}
              </button>
              <button
                type="button"
                disabled={stage !== 'idle'}
                onClick={() => handleSubmit('draft')}
                className="px-5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-sm font-medium transition-colors"
              >
                {t.upload.saveDraft}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Creator Drafts */}
      {drafts.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white mb-4">
            {t.upload.yourDrafts} ({drafts.length})
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {drafts.map((d) => (
              <div
                key={d.id}
                className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                    {d.title}
                  </p>
                  <p className="text-xs text-neutral-500">Draft</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={async () => {
                      await publishDraftVideo(d);
                      setDrafts((prev) => prev.filter((x) => x.id !== d.id));
                      onToast('success', t.upload.publishedSuccess);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                  >
                    {t.upload.publishDraft}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDraftToDelete(d)}
                    aria-label={`${t.shorts.deleteVideo}: ${d.title}`}
                    className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-rose-600 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {draftToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.shorts.deleteConfirmTitle}
          onClick={(e) => {
            if (!deletingDraft && e.target === e.currentTarget) setDraftToDelete(null);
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
                disabled={deletingDraft}
                onClick={() => setDraftToDelete(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {t.profile.cancel}
              </button>
              <button
                type="button"
                disabled={deletingDraft}
                onClick={async () => {
                  setDeletingDraft(true);
                  try {
                    const token = await getIdToken();
                    await deleteOwnVideo(draftToDelete, channel.ownerUid, token);
                    setDrafts((prev) => prev.filter((x) => x.id !== draftToDelete.id));
                    setDraftToDelete(null);
                    onToast('success', t.shorts.videoDeleted);
                  } catch (err: any) {
                    onToast('error', err?.message || 'Failed to delete draft');
                  } finally {
                    setDeletingDraft(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deletingDraft ? t.shorts.deleting : t.shorts.deleteConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
