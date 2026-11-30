import React, { useState, useEffect } from 'react';
import { Search, X, Play, User } from 'lucide-react';
import { ChannelProfile, ShortVideo } from '../types/bashartube';
import { Language, formatCompactCount } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { searchChannelsAndVideos } from '../services/dbService';
import { AvatarImage } from './BrandLogo';

export function SearchModal({
  open,
  onClose,
  language,
  onOpenChannel,
  onOpenVideo,
}: {
  open: boolean;
  onClose: () => void;
  language: Language;
  onOpenChannel: (handle: string) => void;
  onOpenVideo: (video: ShortVideo) => void;
}) {
  const t = getCopy(language);
  const [queryText, setQueryText] = useState('');
  const [loading, setLoading] = useState(false);
  const [channels, setChannels] = useState<ChannelProfile[]>([]);
  const [videos, setVideos] = useState<ShortVideo[]>([]);

  useEffect(() => {
    if (!open) return;
    if (!queryText.trim()) {
      setChannels([]);
      setVideos([]);
      return;
    }
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const res = await searchChannelsAndVideos(queryText);
        setChannels(res.channels);
        setVideos(res.videos);
      } finally {
        setLoading(false);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [queryText, open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search BasharTube"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-sm p-4 pt-16"
    >
      <div className="w-full max-w-2xl rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-2xl overflow-hidden">
        <div className="flex items-center gap-3 px-4 py-3 border-b border-neutral-200 dark:border-neutral-800">
          <Search className="w-5 h-5 text-neutral-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder={t.nav.searchPlaceholder}
            aria-label={t.nav.searchPlaceholder}
            className="flex-1 bg-transparent text-sm text-neutral-950 dark:text-white focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-4 space-y-6">
          {loading && (
            <p className="text-xs text-neutral-500 text-center py-6">
              {language === 'bn' ? 'খোঁজা হচ্ছে...' : 'Searching...'}
            </p>
          )}

          {!loading && queryText.trim() && channels.length === 0 && videos.length === 0 && (
            <p className="text-sm text-neutral-500 text-center py-8">
              {language === 'bn' ? 'কোনো ফলাফল পাওয়া যায়নি।' : 'No matching channels or videos found.'}
            </p>
          )}

          {channels.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2.5 flex items-center gap-1.5">
                <User className="w-3.5 h-3.5" />
                {language === 'bn' ? 'চ্যানেলসমূহ' : 'Channels'}
              </h3>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {channels.map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      onOpenChannel(ch.handle);
                      onClose();
                    }}
                    className="w-full flex items-center gap-3 py-2.5 px-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/70 text-left transition-colors"
                  >
                    <AvatarImage src={ch.logoUrl} name={ch.name} sizeClass="w-10 h-10" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        {ch.name}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        <span className="font-mono">{ch.handle}</span> ·{' '}
                        <span className="tabular-nums">{formatCompactCount(ch.subscribersCount)}</span>{' '}
                        {t.profile.subscribers}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {videos.length > 0 && (
            <section>
              <h3 className="text-xs font-semibold text-neutral-500 dark:text-neutral-400 mb-2.5 flex items-center gap-1.5">
                <Play className="w-3.5 h-3.5" />
                {language === 'bn' ? 'শর্টস ভিডিও' : 'Shorts Videos'}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {videos.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => {
                      onOpenVideo(v);
                      onClose();
                    }}
                    className="flex items-center gap-3 p-2 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-100 dark:hover:bg-neutral-800/60 text-left transition-colors"
                  >
                    <div className="w-12 h-16 rounded-lg bg-neutral-900 overflow-hidden shrink-0 flex items-center justify-center">
                      {v.thumbnailUrl ? (
                        <img
                          src={v.thumbnailUrl}
                          alt={v.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Play className="w-4 h-4 text-white/80" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white line-clamp-2">
                        {v.title}
                      </p>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate mt-0.5">
                        {v.channelName} · <span className="tabular-nums">{formatCompactCount(v.viewsCount)}</span> {t.shorts.views}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
