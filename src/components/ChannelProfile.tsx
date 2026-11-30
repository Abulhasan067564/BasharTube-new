import React, { useState, useEffect } from 'react';
import {
  Share2,
  Edit3,
  MessageSquare,
  Phone,
  Video,
  Bookmark,
  Play,
  Users,
  Check,
  AlertCircle,
  Loader2,
  ShieldBan,
  Flag,
  X,
  Upload,
  Trash2,
  History,
  Search,
} from 'lucide-react';
import {
  ChannelProfile as ChannelType,
  ShortVideo,
  SubscriberRecord,
  UserProfile,
  WatchHistoryEntry,
} from '../types/bashartube';
import {
  Language,
  formatCompactCount,
  buildChannelUrl,
  normalizeHandle,
  PrivacyScope,
} from '../utils/bashartube';
import {
  filterWatchHistoryEntries,
  formatRelativeWatchTime,
  toRevisitShortVideo,
} from '../utils/watchHistory';
import { getCopy } from '../i18n/translations';
import { buildChannelSocialMetadata, buildDefaultSocialMetadata } from '../utils/socialMeta';
import { applySocialMetadataToDocument } from '../utils/clientHeadMeta';
import { AvatarImage } from './BrandLogo';
import {
  resolveChannelByHandle,
  fetchChannelVideos,
  fetchUserSavedVideos,
  fetchUserWatchHistory,
  removeWatchHistoryItem,
  clearUserWatchHistory,
  fetchChannelSubscribers,
  fetchSubscribedChannels,
  checkIsSubscribed,
  toggleChannelSubscription,
  checkHandleAvailability,
  updateChannelProfileAndHandle,
  updateUserPreferences,
  uploadMediaFile,
  toggleBlockUser,
  submitReport,
  deleteOwnVideo,
} from '../services/dbService';

interface ChannelProfileProps {
  targetHandle?: string;
  myUser: UserProfile | null;
  myChannel: ChannelType | null;
  language: Language;
  getIdToken: () => Promise<string | null>;
  onRequireAuth: () => void;
  onChannelUpdated: (ch: ChannelType) => void;
  onUserUpdated: (u: UserProfile) => void;
  onOpenVideo: (video: ShortVideo) => void;
  onBrowseShorts?: () => void;
  initialWatchHistory?: WatchHistoryEntry[];
  onOpenChatWith: (ch: ChannelType) => void;
  onStartCall: (ch: ChannelType, type: 'voice' | 'video') => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}

export function ChannelProfile({
  targetHandle,
  myUser,
  myChannel,
  language,
  getIdToken,
  onRequireAuth,
  onChannelUpdated,
  onUserUpdated,
  onOpenVideo,
  onBrowseShorts,
  initialWatchHistory,
  onOpenChatWith,
  onStartCall,
  onToast,
}: ChannelProfileProps) {
  const t = getCopy(language);
  const [channel, setChannel] = useState<ChannelType | null>(null);
  const [redirectedFrom, setRedirectedFrom] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [savedVideos, setSavedVideos] = useState<ShortVideo[]>([]);
  const [watchHistory, setWatchHistory] = useState<WatchHistoryEntry[]>(initialWatchHistory || []);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [clearHistoryOpen, setClearHistoryOpen] = useState(false);
  const [clearingHistory, setClearingHistory] = useState(false);
  const [subscribers, setSubscribers] = useState<SubscriberRecord[]>([]);
  const [subscribedChannels, setSubscribedChannels] = useState<ChannelType[]>([]);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [tab, setTab] = useState<'videos' | 'history' | 'saved' | 'subscribers'>('videos');

  const [editOpen, setEditOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editHandle, setEditHandle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editLogoFile, setEditLogoFile] = useState<File | null>(null);
  const [editLogoPreview, setEditLogoPreview] = useState('');
  const [handleState, setHandleState] = useState<'same' | 'checking' | 'available' | 'taken' | 'invalid'>('same');
  const [saving, setSaving] = useState(false);

  const [whoCanMessage, setWhoCanMessage] = useState<PrivacyScope>(myUser?.whoCanMessage || 'everyone');
  const [whoCanCall, setWhoCanCall] = useState<PrivacyScope>(myUser?.whoCanCall || 'everyone');
  const [showLastSeen, setShowLastSeen] = useState<boolean>(myUser?.showLastSeen ?? true);
  const [videoToDelete, setVideoToDelete] = useState<ShortVideo | null>(null);
  const [deletingVideo, setDeletingVideo] = useState(false);

  const isOwnProfile = Boolean(myChannel && channel && myChannel.id === channel.id);
  const isBlocked = Boolean(myUser?.blockedUids?.includes(channel?.ownerUid || ''));

  // Load channel profile (supports old alias redirect!)
  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        let resolved: ChannelType | null = null;
        let aliasNotice: string | null = null;

        if (targetHandle) {
          const res = await resolveChannelByHandle(targetHandle);
          resolved = res.channel;
          aliasNotice = res.redirectedFromAlias;
        } else if (myChannel) {
          resolved = myChannel;
        }

        if (!active) return;
        setChannel(resolved);
        setRedirectedFrom(aliasNotice);

        if (resolved) {
          const own = Boolean(myChannel && myChannel.id === resolved.id);
          const [vids, subs] = await Promise.all([
            fetchChannelVideos(resolved.id, own),
            fetchChannelSubscribers(resolved.id),
          ]);
          if (!active) return;
          setVideos(vids);
          setSubscribers(subs);

          if (own && myUser) {
            setHistoryLoading(!initialWatchHistory);
            const [saved, subbedList, historyList] = await Promise.all([
              fetchUserSavedVideos(myUser.uid).catch(() => [] as ShortVideo[]),
              fetchSubscribedChannels(myUser.uid).catch(() => [] as ChannelType[]),
              initialWatchHistory
                ? Promise.resolve(initialWatchHistory)
                : fetchUserWatchHistory(myUser.uid).catch(() => [] as WatchHistoryEntry[]),
            ]);
            if (!active) return;
            setSavedVideos(saved);
            setSubscribedChannels(subbedList);
            setWatchHistory(historyList);
            setHistoryLoading(false);
          } else {
            setWatchHistory([]);
            setHistoryLoading(false);
            if (myUser) {
              const subbed = await checkIsSubscribed(resolved.id, myUser.uid);
              if (!active) return;
              setIsSubscribed(subbed);
            }
          }
        }
      } finally {
        if (active) {
          setLoading(false);
          setHistoryLoading(false);
        }
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [targetHandle, myChannel?.id, myChannel?.handle, myUser?.uid]);

  // Dynamically sync Open Graph, Twitter Card, canonical URL, and ProfilePage JSON-LD
  useEffect(() => {
    if (loading) return;
    const origin = window.location.origin;
    if (channel) {
      applySocialMetadataToDocument(buildChannelSocialMetadata(channel, origin));
    } else {
      applySocialMetadataToDocument(buildDefaultSocialMetadata(origin, window.location.pathname));
    }
  }, [channel, loading]);

  // Live check handle availability when editing
  useEffect(() => {
    if (!editOpen || !channel) return;
    const norm = normalizeHandle(editHandle);
    if (!norm.valid) {
      setHandleState('invalid');
      return;
    }
    if (norm.normalized === channel.handleLower) {
      setHandleState('same');
      return;
    }
    setHandleState('checking');
    const timer = window.setTimeout(async () => {
      const res = await checkHandleAvailability(editHandle);
      if (!res.valid) setHandleState('invalid');
      else setHandleState(res.available ? 'available' : 'taken');
    }, 320);
    return () => window.clearTimeout(timer);
  }, [editHandle, editOpen, channel?.handleLower]);

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto px-4 py-12">
        <div className="h-44 rounded-2xl bg-neutral-200 dark:bg-neutral-900 animate-pulse" />
      </div>
    );
  }

  if (!channel) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8">
          <h1 className="text-xl font-bold text-neutral-950 dark:text-white mb-2">
            {targetHandle ? 'Channel not found' : t.nav.profile}
          </h1>
          <p className="text-sm text-neutral-500 mb-6">
            {targetHandle
              ? `No channel registered at ${targetHandle}`
              : t.auth.welcomeSubtitle}
          </p>
          {!myChannel && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
            >
              {t.nav.signIn}
            </button>
          )}
        </div>
      </div>
    );
  }

  const openEditModal = () => {
    setEditName(channel.name);
    setEditHandle(channel.handle);
    setEditDesc(channel.description);
    setEditLogoPreview(channel.logoUrl);
    setEditLogoFile(null);
    setWhoCanMessage(myUser?.whoCanMessage || 'everyone');
    setWhoCanCall(myUser?.whoCanCall || 'everyone');
    setShowLastSeen(myUser?.showLastSeen ?? true);
    setEditOpen(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!myUser) return;
    if (handleState === 'taken' || handleState === 'invalid' || handleState === 'checking') {
      return;
    }
    setSaving(true);
    try {
      let logoUrl = editLogoPreview;
      if (editLogoFile) {
        const token = await getIdToken();
        if (token) {
          logoUrl = await uploadMediaFile(editLogoFile, token, 'image');
        }
      }
      const updatedChannel = await updateChannelProfileAndHandle({
        channel,
        name: editName,
        description: editDesc,
        logoUrl,
        newRawHandle: editHandle,
      });
      await updateUserPreferences(myUser.uid, {
        whoCanMessage,
        whoCanCall,
        showLastSeen,
      });
      setChannel(updatedChannel);
      onChannelUpdated(updatedChannel);
      onUserUpdated({
        ...myUser,
        whoCanMessage,
        whoCanCall,
        showLastSeen,
      });
      setEditOpen(false);
      onToast('success', language === 'bn' ? 'প্রোফাইল আপডেট হয়েছে' : 'Profile updated');
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSub = async () => {
    if (!myUser || !myChannel) {
      onRequireAuth();
      return;
    }
    try {
      const next = await toggleChannelSubscription(channel, myChannel);
      setIsSubscribed(next);
      setChannel((prev) =>
        prev
          ? { ...prev, subscribersCount: Math.max(0, prev.subscribersCount + (next ? 1 : -1)) }
          : prev
      );
      const updatedSubs = await fetchChannelSubscribers(channel.id);
      setSubscribers(updatedSubs);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to update subscription');
    }
  };

  const handleConfirmDeleteVideo = async () => {
    if (!videoToDelete || !myUser) return;
    setDeletingVideo(true);
    try {
      const token = await getIdToken();
      const nextStats = await deleteOwnVideo(videoToDelete, myUser.uid, token);
      setVideos((prev) => prev.filter((item) => item.id !== videoToDelete.id));
      setWatchHistory((prev) => prev.filter((item) => item.videoId !== videoToDelete.id));
      if (channel) {
        const updatedChannel = { ...channel, ...nextStats };
        setChannel(updatedChannel);
        onChannelUpdated(updatedChannel);
      }
      setVideoToDelete(null);
      onToast('success', t.shorts.videoDeleted);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to delete video');
    } finally {
      setDeletingVideo(false);
    }
  };

  const handleRemoveHistoryItem = async (videoId: string) => {
    if (!myUser) return;
    try {
      await removeWatchHistoryItem(myUser.uid, videoId);
      setWatchHistory((prev) => prev.filter((item) => item.videoId !== videoId));
      onToast('info', t.profile.removedFromHistory);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to update watch history');
    }
  };

  const handleClearWatchHistory = async () => {
    if (!myUser) return;
    setClearingHistory(true);
    try {
      await clearUserWatchHistory(myUser.uid);
      setWatchHistory([]);
      setHistorySearch('');
      setClearHistoryOpen(false);
      onToast('success', t.profile.historyCleared);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to clear watch history');
    } finally {
      setClearingHistory(false);
    }
  };

  const filteredWatchHistory = filterWatchHistoryEntries(watchHistory, historySearch);

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24 space-y-6">
      {redirectedFrom && (
        <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-300">
          {t.profile.aliasRedirectNotice}{' '}
          <span className="font-mono font-semibold">{channel.handle}</span> (from{' '}
          <span className="font-mono">{redirectedFrom}</span>)
        </div>
      )}

      {/* Channel Header Card */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6">
        <div className="flex flex-col md:flex-row md:items-center gap-6">
          <AvatarImage src={channel.logoUrl} name={channel.name} sizeClass="w-24 h-24" />
          <div className="flex-1 min-w-0">
            <h1 className="font-display text-2xl font-bold text-neutral-950 dark:text-white truncate">
              {channel.name}
            </h1>
            <p className="text-sm font-mono text-neutral-500 dark:text-neutral-400 mt-0.5">
              {channel.handle}
            </p>
            {channel.description && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 mt-2.5 max-w-2xl leading-relaxed">
                {channel.description}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-4 mt-4 text-xs text-neutral-600 dark:text-neutral-400">
              <span>
                <strong className="text-neutral-950 dark:text-white tabular-nums">
                  {formatCompactCount(channel.subscribersCount)}
                </strong>{' '}
                {t.profile.subscribers}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-neutral-950 dark:text-white tabular-nums">
                  {formatCompactCount(channel.totalViews)}
                </strong>{' '}
                {t.profile.views}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className="text-neutral-950 dark:text-white tabular-nums">
                  {channel.totalVideos}
                </strong>{' '}
                {t.profile.videos}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isOwnProfile ? (
              <button
                type="button"
                onClick={openEditModal}
                className="px-4 py-2.5 rounded-xl bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold inline-flex items-center gap-2 hover:opacity-90"
              >
                <Edit3 className="w-4 h-4" />
                <span>{t.profile.editProfile}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleToggleSub}
                  className={`px-4 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                    isSubscribed
                      ? 'bg-neutral-200 dark:bg-neutral-800 text-neutral-900 dark:text-white'
                      : 'bg-rose-600 hover:bg-rose-700 text-white'
                  }`}
                >
                  {isSubscribed ? t.shorts.subscribed : t.shorts.subscribe}
                </button>
                <button
                  type="button"
                  onClick={() => (myUser ? onOpenChatWith(channel) : onRequireAuth())}
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>{t.profile.messageBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => (myUser ? onStartCall(channel, 'voice') : onRequireAuth())}
                  aria-label={t.profile.voiceCallBtn}
                  className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => (myUser ? onStartCall(channel, 'video') : onRequireAuth())}
                  aria-label={t.profile.videoCallBtn}
                  className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}

            <button
              type="button"
              onClick={async () => {
                const url = buildChannelUrl(window.location.origin, channel.handle);
                if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
                  try {
                    await navigator.share({
                      title: `${channel.name} (${channel.handle}) — BasharTube`,
                      text: channel.description || `${channel.name} on BasharTube`,
                      url,
                    });
                    return;
                  } catch (err: any) {
                    if (err?.name === 'AbortError') return;
                  }
                }
                await navigator.clipboard.writeText(url);
                onToast('success', t.shorts.copied);
              }}
              aria-label={t.profile.shareProfile}
              className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Share2 className="w-4 h-4" />
            </button>

            {!isOwnProfile && myUser && (
              <>
                <button
                  type="button"
                  onClick={async () => {
                    const next = await toggleBlockUser(
                      myUser.uid,
                      myUser.blockedUids || [],
                      channel.ownerUid
                    );
                    onUserUpdated({ ...myUser, blockedUids: next });
                    onToast('info', next.includes(channel.ownerUid) ? 'User blocked' : 'User unblocked');
                  }}
                  aria-label={isBlocked ? t.profile.unblockUser : t.profile.blockUser}
                  className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-rose-600"
                >
                  <ShieldBan className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await submitReport({
                      reporterUid: myUser.uid,
                      targetType: 'channel',
                      targetId: channel.id,
                      reason: 'Reported from profile',
                    });
                    onToast('success', 'Report submitted');
                  }}
                  aria-label={t.profile.reportUser}
                  className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-rose-600"
                >
                  <Flag className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div
        role="tablist"
        aria-label={t.nav.profile}
        className="flex items-center gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-2 overflow-x-auto"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'videos'}
          onClick={() => setTab('videos')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
            tab === 'videos'
              ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          {t.profile.tabVideos} ({videos.length})
        </button>

        {isOwnProfile && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => setTab('history')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
              tab === 'history'
                ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {t.profile.tabHistory} ({watchHistory.length})
            </span>
          </button>
        )}

        {isOwnProfile && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'saved'}
            onClick={() => setTab('saved')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
              tab === 'saved'
                ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
                : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Bookmark className="w-3.5 h-3.5" />
            <span>
              {t.profile.tabSaved} ({savedVideos.length})
            </span>
          </button>
        )}

        <button
          type="button"
          role="tab"
          aria-selected={tab === 'subscribers'}
          onClick={() => setTab('subscribers')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors ${
            tab === 'subscribers'
              ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
              : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>
            {t.profile.tabSubscribers} ({subscribers.length})
          </span>
        </button>
      </div>

      {/* Tab Content */}
      {tab === 'videos' && (
        <div>
          {videos.length === 0 ? (
            <p className="text-sm text-neutral-500 py-12 text-center">{t.profile.noVideosYet}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {videos.map((v) => (
                <div
                  key={v.id}
                  className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-neutral-200 dark:border-neutral-800"
                >
                  <button
                    type="button"
                    onClick={() => onOpenVideo(v)}
                    aria-label={v.title}
                    className="w-full h-full text-left block"
                  >
                    {v.thumbnailUrl ? (
                      <img
                        src={v.thumbnailUrl}
                        alt={v.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <video
                        src={v.videoUrl}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    )}
                    <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white">
                      <p className="text-xs font-semibold line-clamp-1">{v.title}</p>
                      <p className="text-[11px] text-white/75 tabular-nums flex items-center gap-1 mt-0.5">
                        <Play className="w-3 h-3 fill-white" />
                        {formatCompactCount(v.viewsCount)}
                        {v.status === 'draft' ? ' · Draft' : ''}
                      </p>
                    </div>
                  </button>
                  {isOwnProfile && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setVideoToDelete(v);
                      }}
                      aria-label={`${t.shorts.deleteVideo}: ${v.title}`}
                      className="absolute top-2.5 right-2.5 z-10 p-2 rounded-xl bg-black/65 hover:bg-rose-600 text-white backdrop-blur-sm transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && isOwnProfile && (
        <section aria-label={t.profile.historyTitle} className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-neutral-950 dark:text-white">
                {t.profile.historyTitle}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {t.profile.historySubtitle}
              </p>
            </div>

            {watchHistory.length > 0 && (
              <div className="flex items-center gap-2.5">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder={t.profile.historySearchPlaceholder}
                    aria-label={t.profile.historySearchPlaceholder}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setClearHistoryOpen(true)}
                  className="px-3.5 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{t.profile.clearHistory}</span>
                </button>
              </div>
            )}
          </div>

          {historyLoading ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="aspect-[9/16] rounded-2xl bg-neutral-200 dark:bg-neutral-900 animate-pulse border border-neutral-200 dark:border-neutral-800"
                />
              ))}
            </div>
          ) : watchHistory.length === 0 ? (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-6 py-12 text-center">
              <History className="w-8 h-8 text-neutral-400 mx-auto mb-3" />
              <p className="text-sm text-neutral-600 dark:text-neutral-400 max-w-md mx-auto">
                {t.profile.noHistoryYet}
              </p>
              {onBrowseShorts && (
                <button
                  type="button"
                  onClick={onBrowseShorts}
                  className="mt-5 px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-2 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  <span>{t.profile.browseShorts}</span>
                </button>
              )}
            </div>
          ) : filteredWatchHistory.length === 0 ? (
            <p className="text-sm text-neutral-500 py-12 text-center">{t.profile.noHistoryMatch}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {filteredWatchHistory.map((entry) => {
                const watchedWhen = formatRelativeWatchTime(entry.watchedAt, language);
                return (
                  <div
                    key={entry.videoId}
                    className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-neutral-950 border border-neutral-200 dark:border-neutral-800"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenVideo(toRevisitShortVideo(entry))}
                      aria-label={entry.title}
                      className="w-full h-full text-left block relative"
                    >
                      <div className="absolute inset-0 bg-gradient-to-br from-neutral-900 via-neutral-950 to-black flex items-center justify-center">
                        <Play className="w-8 h-8 text-white/25" />
                      </div>
                      {entry.thumbnailUrl ? (
                        <img
                          src={entry.thumbnailUrl}
                          alt={entry.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                          className="relative z-[1] w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <video
                          src={entry.videoUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="relative z-[1] w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-x-0 bottom-0 z-[2] p-3 pt-10 bg-gradient-to-t from-black/90 via-black/45 to-transparent text-white">
                        <p className="text-xs font-semibold line-clamp-1">{entry.title}</p>
                        <p className="text-[11px] text-white/80 font-mono truncate mt-0.5">
                          {entry.channelHandle}
                        </p>
                        <p className="text-[11px] text-white/75 tabular-nums flex items-center gap-1.5 mt-0.5">
                          <span className="inline-flex items-center gap-1">
                            <Play className="w-3 h-3 fill-white" />
                            {formatCompactCount(entry.viewsCount || 0)}
                          </span>
                          {watchedWhen && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">{watchedWhen}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveHistoryItem(entry.videoId);
                      }}
                      aria-label={`${t.profile.removeFromHistory}: ${entry.title}`}
                      className="absolute top-2 right-2 z-10 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-black/65 hover:bg-rose-600 text-white backdrop-blur-sm transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {tab === 'saved' && isOwnProfile && (
        <div>
          {savedVideos.length === 0 ? (
            <p className="text-sm text-neutral-500 py-12 text-center">{t.profile.noSavedYet}</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {savedVideos.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onOpenVideo(v)}
                  className="group relative aspect-[9/16] rounded-2xl overflow-hidden bg-black border border-neutral-200 dark:border-neutral-800 text-left"
                >
                  <video src={v.videoUrl} muted playsInline className="w-full h-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/85 via-black/40 to-transparent text-white">
                    <p className="text-xs font-semibold line-clamp-1">{v.title}</p>
                    <p className="text-[11px] text-white/75">{v.channelHandle}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'subscribers' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
            <h2 className="text-sm font-semibold text-neutral-950 dark:text-white mb-3">
              {t.profile.subscriberListTitle} ({subscribers.length})
            </h2>
            {subscribers.length === 0 ? (
              <p className="text-sm text-neutral-500">{t.profile.noSubscribersYet}</p>
            ) : (
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {subscribers.map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center gap-3">
                    <AvatarImage src={s.subscriberLogo} name={s.subscriberName} sizeClass="w-9 h-9" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        {s.subscriberName}
                      </p>
                      <p className="text-xs font-mono text-neutral-500 truncate">
                        {s.subscriberHandle}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isOwnProfile && subscribedChannels.length > 0 && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
              <h2 className="text-sm font-semibold text-neutral-950 dark:text-white mb-3">
                {t.profile.subscribedChannelsTitle} ({subscribedChannels.length})
              </h2>
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {subscribedChannels.map((c) => (
                  <div key={c.id} className="py-2.5 flex items-center gap-3">
                    <AvatarImage src={c.logoUrl} name={c.name} sizeClass="w-9 h-9" />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        {c.name}
                      </p>
                      <p className="text-xs font-mono text-neutral-500 truncate">{c.handle}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Edit Profile & Unlimited Handle Change Modal */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.profile.changeHandleTitle}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 my-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-neutral-950 dark:text-white">
                {t.profile.changeHandleTitle}
              </h2>
              <button
                type="button"
                onClick={() => setEditOpen(false)}
                aria-label="Close edit profile"
                className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="flex items-center gap-3">
                <AvatarImage src={editLogoPreview} name={editName} sizeClass="w-14 h-14" />
                <label className="cursor-pointer px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium inline-flex items-center gap-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{t.auth.channelLogo}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setEditLogoFile(f);
                        setEditLogoPreview(URL.createObjectURL(f));
                      }
                    }}
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">{t.auth.channelName}</label>
                <input
                  type="text"
                  required
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">{t.auth.channelHandle}</label>
                <input
                  type="text"
                  required
                  maxLength={32}
                  value={editHandle}
                  onChange={(e) => {
                    const v = e.target.value;
                    setEditHandle(v.startsWith('@') ? v : `@${v}`);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm font-mono"
                />
                <p className="mt-1 text-[11px] text-neutral-500">{t.profile.handleNote}</p>
                {handleState === 'checking' && (
                  <p className="mt-1 text-xs text-neutral-500 flex items-center gap-1">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t.auth.handleChecking}
                  </p>
                )}
                {handleState === 'available' && (
                  <p className="mt-1 text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                    <Check className="w-3.5 h-3.5" /> {t.auth.handleAvailable}
                  </p>
                )}
                {handleState === 'taken' && (
                  <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <AlertCircle className="w-3.5 h-3.5" /> {t.auth.handleTaken}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium mb-1">{t.auth.channelDesc}</label>
                <textarea
                  rows={2}
                  maxLength={500}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm"
                />
              </div>

              <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                <h3 className="text-xs font-semibold text-neutral-500">{t.profile.privacyTitle}</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs mb-1">{t.profile.whoCanMessage}</label>
                    <select
                      value={whoCanMessage}
                      onChange={(e) => setWhoCanMessage(e.target.value as PrivacyScope)}
                      className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                    >
                      <option value="everyone">{t.profile.everyone}</option>
                      <option value="subscribers">{t.profile.subscribersOnly}</option>
                      <option value="nobody">{t.profile.nobody}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs mb-1">{t.profile.whoCanCall}</label>
                    <select
                      value={whoCanCall}
                      onChange={(e) => setWhoCanCall(e.target.value as PrivacyScope)}
                      className="w-full px-3 py-2 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs"
                    >
                      <option value="everyone">{t.profile.everyone}</option>
                      <option value="subscribers">{t.profile.subscribersOnly}</option>
                      <option value="nobody">{t.profile.nobody}</option>
                    </select>
                  </div>
                </div>
                <label className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={showLastSeen}
                    onChange={(e) => setShowLastSeen(e.target.checked)}
                    className="accent-rose-600"
                  />
                  <span>{t.profile.showLastSeen}</span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditOpen(false)}
                  className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium"
                >
                  {t.profile.cancel}
                </button>
                <button
                  type="submit"
                  disabled={saving || handleState === 'taken' || handleState === 'invalid' || handleState === 'checking'}
                  className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {saving ? '...' : t.profile.saveChanges}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Video Confirmation Modal */}
      {videoToDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.shorts.deleteConfirmTitle}
          onClick={(e) => {
            if (!deletingVideo && e.target === e.currentTarget) setVideoToDelete(null);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-2xl">
            <h2 className="text-base font-bold text-neutral-950 dark:text-white">
              {t.shorts.deleteConfirmTitle}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {t.shorts.deleteConfirmBody}
            </p>
            <p className="text-xs font-semibold text-neutral-900 dark:text-neutral-200 truncate">
              {videoToDelete.title}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingVideo}
                onClick={() => setVideoToDelete(null)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {t.profile.cancel}
              </button>
              <button
                type="button"
                disabled={deletingVideo}
                onClick={handleConfirmDeleteVideo}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {deletingVideo ? t.shorts.deleting : t.shorts.deleteConfirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear Watch History Confirmation Modal */}
      {clearHistoryOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={t.profile.clearHistoryConfirmTitle}
          onClick={(e) => {
            if (!clearingHistory && e.target === e.currentTarget) setClearHistoryOpen(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 shadow-2xl">
            <h2 className="text-base font-bold text-neutral-950 dark:text-white">
              {t.profile.clearHistoryConfirmTitle}
            </h2>
            <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
              {t.profile.clearHistoryConfirmBody}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={clearingHistory}
                onClick={() => setClearHistoryOpen(false)}
                className="px-4 py-2 rounded-xl border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                {t.profile.cancel}
              </button>
              <button
                type="button"
                disabled={clearingHistory}
                onClick={handleClearWatchHistory}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold"
              >
                {clearingHistory ? t.profile.clearingHistory : t.profile.clearHistory}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
