import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  onSnapshot,
  runTransaction,
  writeBatch,
  serverTimestamp,
  increment,
  Unsubscribe,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreErrors';
import {
  UserProfile,
  ChannelProfile,
  ShortVideo,
  VideoComment,
  SubscriberRecord,
  AppNotification,
  Conversation,
  ChatMessage,
  CallRecord,
  ReportRecord,
  AuditLogRecord,
  WatchHistoryEntry,
} from '../types/bashartube';
import {
  normalizeHandle,
  getConversationId,
  AnalyticsEventRecord,
  Language,
  ThemeMode,
  PrivacyScope,
  ChannelEngagementStats,
  computeChannelStatsAfterVideoDelete,
} from '../utils/bashartube';
import {
  buildWatchHistoryPayload,
  hydrateWatchHistoryEntries,
} from '../utils/watchHistory';

function randomId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function todayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

// Media upload via authenticated Express endpoint (no blobs in Firestore)
export async function uploadMediaFile(
  file: File,
  idToken: string,
  type: 'video' | 'image' | 'thumbnail',
  onProgress?: (pct: number) => void
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/upload?type=${encodeURIComponent(type)}`);
    xhr.setRequestHeader('Authorization', `Bearer ${idToken}`);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      try {
        const data = JSON.parse(xhr.responseText || '{}');
        if (xhr.status >= 200 && xhr.status < 300 && data.url) {
          resolve(data.url);
        } else {
          reject(new Error(data.error || `Upload failed (${xhr.status})`));
        }
      } catch {
        reject(new Error('Invalid upload server response'));
      }
    };

    xhr.onerror = () => reject(new Error('Network error during upload'));

    const formData = new FormData();
    formData.append('file', file);
    xhr.send(formData);
  });
}

// Handle Availability Check
export async function checkHandleAvailability(rawHandle: string): Promise<{
  valid: boolean;
  available: boolean;
  normalized: string;
  withAt: string;
  errorKey?: string;
}> {
  const norm = normalizeHandle(rawHandle);
  if (!norm.valid) {
    return {
      valid: false,
      available: false,
      normalized: norm.normalized,
      withAt: norm.withAt,
      errorKey: norm.errorKey,
    };
  }
  const path = `handleAliases/${norm.normalized}`;
  try {
    const snap = await getDoc(doc(db, 'handleAliases', norm.normalized));
    return {
      valid: true,
      available: !snap.exists(),
      normalized: norm.normalized,
      withAt: norm.withAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

// Create User + Channel + Reserve Handle Atomically
export async function createUserAndChannel(params: {
  uid: string;
  email: string;
  name: string;
  rawHandle: string;
  description: string;
  logoUrl: string;
  language: Language;
  theme: ThemeMode;
}): Promise<{ user: UserProfile; channel: ChannelProfile }> {
  const norm = normalizeHandle(params.rawHandle);
  if (!norm.valid) {
    throw new Error('Invalid handle format');
  }
  const channelId = `ch_${params.uid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24)}`;

  try {
    await runTransaction(db, async (tx) => {
      const aliasRef = doc(db, 'handleAliases', norm.normalized);
      const aliasSnap = await tx.get(aliasRef);
      if (aliasSnap.exists()) {
        throw new Error('HANDLE_TAKEN');
      }

      const channelRef = doc(db, 'channels', channelId);
      const userRef = doc(db, 'users', params.uid);

      tx.set(channelRef, {
        id: channelId,
        ownerUid: params.uid,
        name: params.name.trim().slice(0, 80),
        handle: norm.withAt,
        handleLower: norm.normalized,
        description: params.description.trim().slice(0, 500),
        logoUrl: params.logoUrl.slice(0, 1000),
        subscribersCount: 0,
        totalViews: 0,
        totalVideos: 0,
        totalLikes: 0,
        totalComments: 0,
        totalShares: 0,
        status: 'active',
        isOnline: true,
        lastSeen: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(aliasRef, {
        alias: norm.normalized,
        channelId,
        ownerUid: params.uid,
        isCurrent: true,
        createdAt: serverTimestamp(),
      });

      tx.set(userRef, {
        uid: params.uid,
        email: params.email,
        channelId,
        status: 'active',
        language: params.language,
        theme: params.theme,
        whoCanMessage: 'everyone',
        whoCanCall: 'everyone',
        showLastSeen: true,
        blockedUids: [],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    const [userSnap, chSnap] = await Promise.all([
      getDoc(doc(db, 'users', params.uid)),
      getDoc(doc(db, 'channels', channelId)),
    ]);
    return {
      user: userSnap.data() as UserProfile,
      channel: chSnap.data() as ChannelProfile,
    };
  } catch (err) {
    if (err instanceof Error && err.message === 'HANDLE_TAKEN') {
      throw err;
    }
    handleFirestoreError(err, OperationType.WRITE, `channels/${channelId}`);
  }
}

export async function fetchUserAndChannel(uid: string): Promise<{
  user: UserProfile | null;
  channel: ChannelProfile | null;
}> {
  try {
    const userSnap = await getDoc(doc(db, 'users', uid));
    if (!userSnap.exists()) {
      return { user: null, channel: null };
    }
    const user = userSnap.data() as UserProfile;
    const chSnap = await getDoc(doc(db, 'channels', user.channelId));
    return {
      user,
      channel: chSnap.exists() ? (chSnap.data() as ChannelProfile) : null,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function updateUserPreferences(
  uid: string,
  updates: Partial<{
    language: Language;
    theme: ThemeMode;
    whoCanMessage: PrivacyScope;
    whoCanCall: PrivacyScope;
    showLastSeen: boolean;
    blockedUids: string[];
  }>
) {
  try {
    await updateDoc(doc(db, 'users', uid), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

// Resolve handle or old alias -> current ChannelProfile + whether it redirected from an old alias
export async function resolveChannelByHandle(rawHandle: string): Promise<{
  channel: ChannelProfile | null;
  redirectedFromAlias: string | null;
}> {
  const norm = normalizeHandle(rawHandle);
  if (!norm.valid) return { channel: null, redirectedFromAlias: null };

  try {
    const aliasSnap = await getDoc(doc(db, 'handleAliases', norm.normalized));
    if (!aliasSnap.exists()) return { channel: null, redirectedFromAlias: null };
    const aliasData = aliasSnap.data() as { alias: string; channelId: string; isCurrent: boolean };
    const chSnap = await getDoc(doc(db, 'channels', aliasData.channelId));
    if (!chSnap.exists()) return { channel: null, redirectedFromAlias: null };
    return {
      channel: chSnap.data() as ChannelProfile,
      redirectedFromAlias: aliasData.isCurrent ? null : `@${aliasData.alias}`,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `handleAliases/${norm.normalized}`);
  }
}

// Unlimited Handle Change via Transaction + Alias Preservation
export async function updateChannelProfileAndHandle(params: {
  channel: ChannelProfile;
  name: string;
  description: string;
  logoUrl: string;
  newRawHandle: string;
}): Promise<ChannelProfile> {
  const norm = normalizeHandle(params.newRawHandle);
  if (!norm.valid) {
    throw new Error('INVALID_HANDLE');
  }
  const handleChanged = norm.normalized !== params.channel.handleLower;

  try {
    await runTransaction(db, async (tx) => {
      const channelRef = doc(db, 'channels', params.channel.id);

      if (handleChanged) {
        const newAliasRef = doc(db, 'handleAliases', norm.normalized);
        const newAliasSnap = await tx.get(newAliasRef);
        if (newAliasSnap.exists()) {
          throw new Error('HANDLE_TAKEN');
        }
        const oldAliasRef = doc(db, 'handleAliases', params.channel.handleLower);
        const oldAliasSnap = await tx.get(oldAliasRef);
        if (oldAliasSnap.exists()) {
          tx.update(oldAliasRef, { isCurrent: false });
        }
        tx.set(newAliasRef, {
          alias: norm.normalized,
          channelId: params.channel.id,
          ownerUid: params.channel.ownerUid,
          isCurrent: true,
          createdAt: serverTimestamp(),
        });
        const histRef = doc(db, 'handleHistory', randomId('hh'));
        tx.set(histRef, {
          channelId: params.channel.id,
          ownerUid: params.channel.ownerUid,
          oldHandle: params.channel.handle,
          newHandle: norm.withAt,
          changedAt: serverTimestamp(),
        });
      }

      tx.update(channelRef, {
        name: params.name.trim().slice(0, 80),
        description: params.description.trim().slice(0, 500),
        logoUrl: params.logoUrl.slice(0, 1000),
        handle: norm.withAt,
        handleLower: norm.normalized,
        updatedAt: serverTimestamp(),
      });
    });

    // Propagate updated channel metadata to owner's videos
    const vidsSnap = await getDocs(
      query(collection(db, 'videos'), where('channelId', '==', params.channel.id))
    );
    if (!vidsSnap.empty) {
      const batch = writeBatch(db);
      vidsSnap.docs.forEach((d) => {
        batch.update(d.ref, {
          channelName: params.name.trim().slice(0, 80),
          channelHandle: norm.withAt,
          channelLogo: params.logoUrl.slice(0, 1000),
          updatedAt: serverTimestamp(),
        });
      });
      await batch.commit();
    }

    const fresh = await getDoc(doc(db, 'channels', params.channel.id));
    return fresh.data() as ChannelProfile;
  } catch (err) {
    if (err instanceof Error && (err.message === 'HANDLE_TAKEN' || err.message === 'INVALID_HANDLE')) {
      throw err;
    }
    handleFirestoreError(err, OperationType.UPDATE, `channels/${params.channel.id}`);
  }
}

// Live Shorts Feed listener (starts empty when DB has 0 published videos!)
export function subscribePublishedVideos(
  onData: (videos: ShortVideo[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'videos'),
    where('status', '==', 'published'),
    orderBy('createdAt', 'desc'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as ShortVideo));
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'videos')
  );
}

export async function createOrPublishVideo(params: {
  channel: ChannelProfile;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl?: string;
  durationSec?: number;
  downloadable?: boolean;
  status: 'published' | 'draft';
}): Promise<ShortVideo> {
  const id = randomId('vid');
  const shortCode = Math.random().toString(36).slice(2, 9);
  const videoDoc = {
    id,
    shortCode,
    ownerUid: params.channel.ownerUid,
    channelId: params.channel.id,
    channelName: params.channel.name,
    channelHandle: params.channel.handle,
    channelLogo: params.channel.logoUrl,
    title: params.title.trim().slice(0, 140),
    description: params.description.trim().slice(0, 1000),
    videoUrl: params.videoUrl,
    thumbnailUrl: params.thumbnailUrl || '',
    durationSec: params.durationSec || 0,
    downloadable: params.downloadable !== false,
    status: params.status,
    viewsCount: 0,
    likesCount: 0,
    commentsCount: 0,
    sharesCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'videos', id), videoDoc);
    if (params.status === 'published') {
      batch.update(doc(db, 'channels', params.channel.id), {
        totalVideos: increment(1),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    const snap = await getDoc(doc(db, 'videos', id));
    return snap.data() as ShortVideo;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videos/${id}`);
  }
}

export async function publishDraftVideo(video: ShortVideo): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'videos', video.id), {
      status: 'published',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', video.channelId), {
      totalVideos: increment(1),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
  }
}

export async function deleteOwnVideo(
  video: ShortVideo,
  currentUid: string,
  idToken?: string | null
): Promise<ChannelEngagementStats> {
  if (!currentUid || video.ownerUid !== currentUid) {
    throw new Error('Unauthorized video deletion');
  }

  let nextStats: ChannelEngagementStats = {
    totalVideos: 0,
    totalViews: 0,
    totalLikes: 0,
    totalComments: 0,
    totalShares: 0,
  };

  try {
    const videoRef = doc(db, 'videos', video.id);
    const channelRef = doc(db, 'channels', video.channelId);

    await runTransaction(db, async (tx) => {
      const videoSnap = await tx.get(videoRef);
      if (!videoSnap.exists()) return;
      const vData = videoSnap.data() as ShortVideo;
      if (vData.ownerUid !== currentUid) {
        throw new Error('Unauthorized video deletion');
      }

      const channelSnap = await tx.get(channelRef);
      tx.delete(videoRef);

      if (channelSnap.exists()) {
        const cData = channelSnap.data() as ChannelProfile;
        nextStats = computeChannelStatsAfterVideoDelete(cData, vData);
        tx.update(channelRef, {
          totalVideos: nextStats.totalVideos,
          totalViews: nextStats.totalViews,
          totalLikes: nextStats.totalLikes,
          totalComments: nextStats.totalComments,
          totalShares: nextStats.totalShares,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'Unauthorized video deletion') {
      throw err;
    }
    handleFirestoreError(err, OperationType.DELETE, `videos/${video.id}`);
  }

  // Erase all analyticsEvents tied to this deleted video so 7d/30d/All-Time analytics have zero ghost views
  try {
    const eventsSnap = await getDocs(
      query(collection(db, 'analyticsEvents'), where('channelOwnerUid', '==', currentUid))
    );
    const matchingDocs = eventsSnap.docs.filter((d) => d.data()?.videoId === video.id);
    for (let i = 0; i < matchingDocs.length; i += 400) {
      const chunk = matchingDocs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const evDoc of chunk) {
        batch.delete(evDoc.ref);
      }
      await batch.commit();
    }
  } catch {
    // Non-fatal if analytics cleanup fails partially; channel aggregate counts already updated atomically
  }

  if (idToken) {
    const targets = [video.videoUrl, video.thumbnailUrl].filter(
      (u): u is string => typeof u === 'string' && u.startsWith('/api/media/')
    );
    await Promise.all(
      targets.map((url) =>
        fetch(url, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        }).catch(() => {})
      )
    );
  }

  return nextStats;
}

export async function recordWatchHistory(video: ShortVideo, userUid: string): Promise<void> {
  if (!userUid || !video?.id || !video.videoUrl?.trim()) return;
  const historyRef = doc(db, 'users', userUid, 'watchHistory', video.id);
  const payload = buildWatchHistoryPayload(video, userUid);
  try {
    const existing = await getDoc(historyRef);
    if (existing.exists()) {
      await updateDoc(historyRef, {
        shortCode: payload.shortCode,
        title: payload.title,
        videoUrl: payload.videoUrl,
        thumbnailUrl: payload.thumbnailUrl ?? '',
        ...(payload.channelId ? { channelId: payload.channelId } : {}),
        channelName: payload.channelName,
        channelHandle: payload.channelHandle,
        channelLogo: payload.channelLogo ?? '',
        durationSec: payload.durationSec ?? 0,
        viewsCount: payload.viewsCount ?? 0,
        watchCount: increment(1),
        watchedAt: serverTimestamp(),
      });
    } else {
      await setDoc(historyRef, {
        ...payload,
        watchCount: 1,
        watchedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userUid}/watchHistory/${video.id}`);
  }
}

export async function recordVideoView(video: ShortVideo, viewerUid?: string): Promise<void> {
  if (!viewerUid) return; // Authenticated views pass verified Firestore rules
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'videos', video.id), {
      viewsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', video.channelId), {
      totalViews: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'analyticsEvents', randomId('ev')), {
      channelId: video.channelId,
      channelOwnerUid: video.ownerUid,
      videoId: video.id,
      actorUid: viewerUid,
      eventType: 'view',
      dateKey: todayDateKey(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    await recordWatchHistory(video, viewerUid).catch(() => {});
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
  }
}

export async function checkVideoLikedAndSaved(
  videoId: string,
  uid: string
): Promise<{ liked: boolean; saved: boolean }> {
  try {
    const [likeSnap, saveSnap] = await Promise.all([
      getDoc(doc(db, 'videos', videoId, 'likes', uid)),
      getDoc(doc(db, 'users', uid, 'savedVideos', videoId)),
    ]);
    return { liked: likeSnap.exists(), saved: saveSnap.exists() };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `videos/${videoId}/likes/${uid}`);
  }
}

export async function toggleVideoLike(
  video: ShortVideo,
  userUid: string,
  userChannelId: string
): Promise<boolean> {
  const likeRef = doc(db, 'videos', video.id, 'likes', userUid);
  try {
    const existing = await getDoc(likeRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(likeRef);
      batch.update(doc(db, 'videos', video.id), {
        likesCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'channels', video.channelId), {
        totalLikes: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(likeRef, {
        videoId: video.id,
        userId: userUid,
        channelId: userChannelId,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'videos', video.id), {
        likesCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'channels', video.channelId), {
        totalLikes: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'analyticsEvents', randomId('ev')), {
        channelId: video.channelId,
        channelOwnerUid: video.ownerUid,
        videoId: video.id,
        actorUid: userUid,
        eventType: 'like',
        dateKey: todayDateKey(),
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `videos/${video.id}/likes/${userUid}`);
  }
}

export async function toggleVideoSave(videoId: string, userUid: string): Promise<boolean> {
  const saveRef = doc(db, 'users', userUid, 'savedVideos', videoId);
  try {
    const existing = await getDoc(saveRef);
    if (existing.exists()) {
      await deleteDoc(saveRef);
      return false;
    } else {
      await setDoc(saveRef, {
        videoId,
        userId: userUid,
        createdAt: serverTimestamp(),
      });
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${userUid}/savedVideos/${videoId}`);
  }
}

export async function fetchUserSavedVideos(userUid: string): Promise<ShortVideo[]> {
  try {
    const snap = await getDocs(collection(db, 'users', userUid, 'savedVideos'));
    const videoIds = snap.docs.map((d) => d.id);
    if (videoIds.length === 0) return [];
    const results = await Promise.all(
      videoIds.map(async (vid) => {
        try {
          const vSnap = await getDoc(doc(db, 'videos', vid));
          return vSnap.exists() ? (vSnap.data() as ShortVideo) : null;
        } catch {
          return null;
        }
      })
    );
    return results.filter((v): v is ShortVideo => v !== null && v.status === 'published');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userUid}/savedVideos`);
  }
}

export async function fetchUserWatchHistory(
  userUid: string,
  maxItems = 80
): Promise<WatchHistoryEntry[]> {
  try {
    const q = query(
      collection(db, 'users', userUid, 'watchHistory'),
      orderBy('watchedAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    const entries = snap.docs.map((d) => d.data() as WatchHistoryEntry);
    if (entries.length === 0) return [];

    const liveEntries = await Promise.all(
      entries.map(async (entry) => {
        try {
          const vSnap = await getDoc(doc(db, 'videos', entry.videoId));
          return [entry.videoId, vSnap.exists() ? (vSnap.data() as ShortVideo) : null] as const;
        } catch {
          return [entry.videoId, null] as const;
        }
      })
    );

    return hydrateWatchHistoryEntries(entries, new Map(liveEntries));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${userUid}/watchHistory`);
  }
}

export async function removeWatchHistoryItem(userUid: string, videoId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', userUid, 'watchHistory', videoId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userUid}/watchHistory/${videoId}`);
  }
}

export async function clearUserWatchHistory(userUid: string): Promise<void> {
  try {
    const snap = await getDocs(collection(db, 'users', userUid, 'watchHistory'));
    if (snap.empty) return;
    for (let i = 0; i < snap.docs.length; i += 400) {
      const chunk = snap.docs.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.delete(d.ref);
      }
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${userUid}/watchHistory`);
  }
}

export async function recordVideoShare(video: ShortVideo, actorUid?: string): Promise<void> {
  if (!actorUid) return;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'videos', video.id), {
      sharesCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', video.channelId), {
      totalShares: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'analyticsEvents', randomId('ev')), {
      channelId: video.channelId,
      channelOwnerUid: video.ownerUid,
      videoId: video.id,
      actorUid,
      eventType: 'share',
      dateKey: todayDateKey(),
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videos/${video.id}`);
  }
}

// Comments & Replies
export function subscribeVideoComments(
  videoId: string,
  onData: (comments: VideoComment[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'videos', videoId, 'comments'),
    orderBy('createdAt', 'desc'),
    limit(200)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as VideoComment)),
    (err) => handleFirestoreError(err, OperationType.LIST, `videos/${videoId}/comments`)
  );
}

export async function addVideoComment(params: {
  video: ShortVideo;
  authorChannel: ChannelProfile;
  text: string;
  parentId?: string;
  replyToUid?: string;
}): Promise<void> {
  const commentId = randomId('cmt');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'videos', params.video.id, 'comments', commentId), {
      id: commentId,
      videoId: params.video.id,
      ...(params.parentId ? { parentId: params.parentId } : {}),
      authorUid: params.authorChannel.ownerUid,
      channelId: params.authorChannel.id,
      authorName: params.authorChannel.name,
      authorHandle: params.authorChannel.handle,
      authorLogo: params.authorChannel.logoUrl,
      text: params.text.trim().slice(0, 500),
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'videos', params.video.id), {
      commentsCount: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', params.video.channelId), {
      totalComments: increment(1),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'analyticsEvents', randomId('ev')), {
      channelId: params.video.channelId,
      channelOwnerUid: params.video.ownerUid,
      videoId: params.video.id,
      actorUid: params.authorChannel.ownerUid,
      eventType: 'comment',
      dateKey: todayDateKey(),
      createdAt: serverTimestamp(),
    });

    const recipient = params.replyToUid || params.video.ownerUid;
    if (recipient !== params.authorChannel.ownerUid) {
      batch.set(doc(db, 'notifications', randomId('ntf')), {
        recipientUid: recipient,
        actorUid: params.authorChannel.ownerUid,
        actorName: params.authorChannel.name,
        actorHandle: params.authorChannel.handle,
        actorLogo: params.authorChannel.logoUrl,
        type: params.parentId ? 'reply' : 'comment',
        title: params.parentId ? 'New reply to your comment' : 'New comment on your video',
        body: params.text.trim().slice(0, 200),
        targetPath: `/${params.video.channelHandle}/shorts/${params.video.shortCode}`,
        read: false,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `videos/${params.video.id}/comments/${commentId}`);
  }
}

// Subscribe / Unsubscribe System
export async function checkIsSubscribed(channelId: string, subscriberUid: string): Promise<boolean> {
  const subId = `${channelId}_${subscriberUid}`;
  try {
    const snap = await getDoc(doc(db, 'subscribers', subId));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `subscribers/${subId}`);
  }
}

export async function toggleChannelSubscription(
  targetChannel: ChannelProfile,
  subscriberChannel: ChannelProfile
): Promise<boolean> {
  if (targetChannel.ownerUid === subscriberChannel.ownerUid) {
    throw new Error('Cannot subscribe to your own channel');
  }
  const subId = `${targetChannel.id}_${subscriberChannel.ownerUid}`;
  const subRef = doc(db, 'subscribers', subId);

  try {
    const existing = await getDoc(subRef);
    const batch = writeBatch(db);
    if (existing.exists()) {
      batch.delete(subRef);
      batch.update(doc(db, 'channels', targetChannel.id), {
        subscribersCount: increment(-1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      return false;
    } else {
      batch.set(subRef, {
        channelId: targetChannel.id,
        channelOwnerUid: targetChannel.ownerUid,
        subscriberUid: subscriberChannel.ownerUid,
        subscriberChannelId: subscriberChannel.id,
        subscriberName: subscriberChannel.name,
        subscriberHandle: subscriberChannel.handle,
        subscriberLogo: subscriberChannel.logoUrl,
        status: 'active',
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'channels', targetChannel.id), {
        subscribersCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'analyticsEvents', randomId('ev')), {
        channelId: targetChannel.id,
        channelOwnerUid: targetChannel.ownerUid,
        actorUid: subscriberChannel.ownerUid,
        eventType: 'subscribe',
        dateKey: todayDateKey(),
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'notifications', randomId('ntf')), {
        recipientUid: targetChannel.ownerUid,
        actorUid: subscriberChannel.ownerUid,
        actorName: subscriberChannel.name,
        actorHandle: subscriberChannel.handle,
        actorLogo: subscriberChannel.logoUrl,
        type: 'subscriber',
        title: 'New Subscriber',
        body: `${subscriberChannel.name} (${subscriberChannel.handle}) subscribed to your channel`,
        targetPath: `/${subscriberChannel.handle}`,
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      return true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `subscribers/${subId}`);
  }
}

export async function fetchChannelSubscribers(channelId: string): Promise<SubscriberRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'subscribers'), where('channelId', '==', channelId), orderBy('createdAt', 'desc'))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubscriberRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscribers');
  }
}

export async function fetchSubscribedChannels(subscriberUid: string): Promise<ChannelProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'subscribers'), where('subscriberUid', '==', subscriberUid))
    );
    const channelIds = snap.docs.map((d) => (d.data() as SubscriberRecord).channelId);
    const channels = await Promise.all(
      channelIds.map(async (cid) => {
        const ch = await getDoc(doc(db, 'channels', cid));
        return ch.exists() ? (ch.data() as ChannelProfile) : null;
      })
    );
    return channels.filter((c): c is ChannelProfile => c !== null);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'subscribers');
  }
}

export async function fetchChannelVideos(
  channelId: string,
  includeDrafts: boolean
): Promise<ShortVideo[]> {
  try {
    const q = includeDrafts
      ? query(collection(db, 'videos'), where('channelId', '==', channelId), orderBy('createdAt', 'desc'))
      : query(
          collection(db, 'videos'),
          where('channelId', '==', channelId),
          where('status', '==', 'published'),
          orderBy('createdAt', 'desc')
        );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ShortVideo).filter((v) => v.status !== 'removed');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'videos');
  }
}

// Search Channels & Videos
export async function searchChannelsAndVideos(term: string): Promise<{
  channels: ChannelProfile[];
  videos: ShortVideo[];
}> {
  const clean = term.trim().toLowerCase();
  if (!clean) return { channels: [], videos: [] };
  const handleNeedle = clean.startsWith('@') ? clean.slice(1) : clean;

  try {
    const [chSnap, vidSnap] = await Promise.all([
      getDocs(query(collection(db, 'channels'), limit(200))),
      getDocs(query(collection(db, 'videos'), where('status', '==', 'published'), limit(200))),
    ]);

    const channels = chSnap.docs
      .map((d) => d.data() as ChannelProfile)
      .filter(
        (c) =>
          c.status === 'active' &&
          (c.name.toLowerCase().includes(clean) || c.handleLower.includes(handleNeedle))
      );

    const videos = vidSnap.docs
      .map((d) => d.data() as ShortVideo)
      .filter(
        (v) =>
          v.title.toLowerCase().includes(clean) ||
          v.channelName.toLowerCase().includes(clean) ||
          v.channelHandle.toLowerCase().includes(clean)
      );

    return { channels, videos };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'channels');
  }
}

export async function fetchAllActiveChannels(): Promise<ChannelProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'channels'), limit(200)));
    return snap.docs.map((d) => d.data() as ChannelProfile).filter((c) => c.status === 'active');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'channels');
  }
}

// Creator Analytics Events
export async function fetchChannelAnalyticsEvents(
  channelOwnerUid: string
): Promise<AnalyticsEventRecord[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'analyticsEvents'), where('channelOwnerUid', '==', channelOwnerUid))
    );
    return snap.docs.map((d) => d.data() as AnalyticsEventRecord);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'analyticsEvents');
  }
}

// Notifications
export function subscribeNotifications(
  uid: string,
  onData: (items: AppNotification[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'notifications'),
    where('recipientUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) =>
      onData(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<AppNotification, 'id'>),
        }))
      ),
    (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
  );
}

export async function markNotificationRead(id: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', id), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${id}`);
  }
}

export async function markAllNotificationsRead(items: AppNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((n) => batch.update(doc(db, 'notifications', n.id), { read: true }));
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// Private Messaging
export function subscribeConversations(
  uid: string,
  onData: (convs: Conversation[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations'),
    where('participantUids', 'array-contains', uid),
    orderBy('lastMessageAt', 'desc')
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as Conversation)),
    (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
  );
}

export function subscribeConversationMessages(
  conversationId: string,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  const q = query(
    collection(db, 'conversations', conversationId, 'messages'),
    orderBy('createdAt', 'asc'),
    limit(250)
  );
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as ChatMessage)),
    (err) =>
      handleFirestoreError(err, OperationType.LIST, `conversations/${conversationId}/messages`)
  );
}

export async function sendPrivateMessage(params: {
  senderChannel: ChannelProfile;
  recipientUid: string;
  type: 'text' | 'image' | 'video';
  text: string;
  mediaUrl?: string;
}): Promise<void> {
  const convId = getConversationId(params.senderChannel.ownerUid, params.recipientUid);
  const convRef = doc(db, 'conversations', convId);
  const msgId = randomId('msg');
  const msgRef = doc(db, 'conversations', convId, 'messages', msgId);

  try {
    const convSnap = await getDoc(convRef);
    const batch = writeBatch(db);
    const preview =
      params.type === 'text'
        ? params.text.trim().slice(0, 120)
        : params.type === 'image'
          ? '[Photo]'
          : '[Video]';

    if (!convSnap.exists()) {
      batch.set(convRef, {
        id: convId,
        participantUids: [params.senderChannel.ownerUid, params.recipientUid].sort(),
        lastMessageText: preview,
        lastMessageType: params.type,
        lastSenderUid: params.senderChannel.ownerUid,
        lastMessageAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
    } else {
      batch.update(convRef, {
        lastMessageText: preview,
        lastMessageType: params.type,
        lastSenderUid: params.senderChannel.ownerUid,
        lastMessageAt: serverTimestamp(),
      });
    }

    batch.set(msgRef, {
      id: msgId,
      conversationId: convId,
      senderUid: params.senderChannel.ownerUid,
      recipientUid: params.recipientUid,
      type: params.type,
      text: params.text.trim().slice(0, 2000),
      ...(params.mediaUrl ? { mediaUrl: params.mediaUrl } : {}),
      status: 'sent',
      deletedFor: [],
      createdAt: serverTimestamp(),
    });

    batch.set(doc(db, 'notifications', randomId('ntf')), {
      recipientUid: params.recipientUid,
      actorUid: params.senderChannel.ownerUid,
      actorName: params.senderChannel.name,
      actorHandle: params.senderChannel.handle,
      actorLogo: params.senderChannel.logoUrl,
      type: 'message',
      title: `New message from ${params.senderChannel.name}`,
      body: preview,
      targetPath: '/messages',
      read: false,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `conversations/${convId}/messages/${msgId}`);
  }
}

export async function markMessagesRead(
  conversationId: string,
  messages: ChatMessage[],
  myUid: string
): Promise<void> {
  const unread = messages.filter((m) => m.recipientUid === myUid && m.status !== 'read');
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    unread.forEach((m) =>
      batch.update(doc(db, 'conversations', conversationId, 'messages', m.id), {
        status: 'read',
      })
    );
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `conversations/${conversationId}/messages`);
  }
}

export async function deleteMessageForUser(
  conversationId: string,
  message: ChatMessage,
  uid: string
): Promise<void> {
  const next = Array.from(new Set([...(message.deletedFor || []), uid]));
  try {
    await updateDoc(doc(db, 'conversations', conversationId, 'messages', message.id), {
      deletedFor: next,
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.UPDATE,
      `conversations/${conversationId}/messages/${message.id}`
    );
  }
}

// Call Records
export async function createCallRecord(params: {
  id: string;
  callerChannel: ChannelProfile;
  calleeChannel: ChannelProfile;
  type: 'voice' | 'video';
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'calls', params.id), {
      id: params.id,
      callerUid: params.callerChannel.ownerUid,
      calleeUid: params.calleeChannel.ownerUid,
      callerName: params.callerChannel.name,
      callerHandle: params.callerChannel.handle,
      callerLogo: params.callerChannel.logoUrl,
      calleeName: params.calleeChannel.name,
      calleeHandle: params.calleeChannel.handle,
      calleeLogo: params.calleeChannel.logoUrl,
      type: params.type,
      status: 'ringing',
      durationSec: 0,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'notifications', randomId('ntf')), {
      recipientUid: params.calleeChannel.ownerUid,
      actorUid: params.callerChannel.ownerUid,
      actorName: params.callerChannel.name,
      actorHandle: params.callerChannel.handle,
      actorLogo: params.callerChannel.logoUrl,
      type: params.type === 'video' ? 'video_call' : 'voice_call',
      title: params.type === 'video' ? 'Incoming Video Call' : 'Incoming Voice Call',
      body: `${params.callerChannel.name} (${params.callerChannel.handle})`,
      targetPath: '/messages',
      read: false,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `calls/${params.id}`);
  }
}

export async function updateCallStatus(
  callId: string,
  status: 'active' | 'ended' | 'declined' | 'missed',
  durationSec = 0
): Promise<void> {
  try {
    const data: Record<string, any> = { status, durationSec };
    if (status === 'ended' || status === 'declined' || status === 'missed') {
      data.endedAt = serverTimestamp();
    }
    await updateDoc(doc(db, 'calls', callId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `calls/${callId}`);
  }
}

export async function fetchCallHistory(uid: string): Promise<CallRecord[]> {
  try {
    const [asCaller, asCallee] = await Promise.all([
      getDocs(query(collection(db, 'calls'), where('callerUid', '==', uid))),
      getDocs(query(collection(db, 'calls'), where('calleeUid', '==', uid))),
    ]);
    const map = new Map<string, CallRecord>();
    asCaller.docs.forEach((d) => map.set(d.id, d.data() as CallRecord));
    asCallee.docs.forEach((d) => map.set(d.id, d.data() as CallRecord));
    return Array.from(map.values()).sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() || 0;
      const tb = b.createdAt?.toMillis?.() || 0;
      return tb - ta;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'calls');
  }
}

// Block & Report
export async function toggleBlockUser(myUid: string, currentBlocked: string[], targetUid: string): Promise<string[]> {
  const next = currentBlocked.includes(targetUid)
    ? currentBlocked.filter((id) => id !== targetUid)
    : [...currentBlocked, targetUid];
  await updateUserPreferences(myUid, { blockedUids: next });
  return next;
}

export async function submitReport(params: {
  reporterUid: string;
  targetType: 'user' | 'channel' | 'video' | 'message';
  targetId: string;
  reason: string;
  details?: string;
}): Promise<void> {
  const id = randomId('rpt');
  try {
    await setDoc(doc(db, 'reports', id), {
      reporterUid: params.reporterUid,
      targetType: params.targetType,
      targetId: params.targetId,
      reason: params.reason.trim().slice(0, 120),
      details: (params.details || '').trim().slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
  }
}

// Admin Dashboard Queries & Moderation Actions (only works for authorized Admin)
export async function fetchAdminPlatformData(): Promise<{
  users: UserProfile[];
  channels: ChannelProfile[];
  videos: ShortVideo[];
  subscribers: SubscriberRecord[];
  reports: ReportRecord[];
  auditLogs: AuditLogRecord[];
}> {
  try {
    const [uSnap, cSnap, vSnap, sSnap, rSnap, aSnap] = await Promise.all([
      getDocs(collection(db, 'users')),
      getDocs(collection(db, 'channels')),
      getDocs(collection(db, 'videos')),
      getDocs(collection(db, 'subscribers')),
      getDocs(collection(db, 'reports')),
      getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))),
    ]);
    return {
      users: uSnap.docs.map((d) => d.data() as UserProfile),
      channels: cSnap.docs.map((d) => d.data() as ChannelProfile),
      videos: vSnap.docs.map((d) => d.data() as ShortVideo),
      subscribers: sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubscriberRecord, 'id'>) })),
      reports: rSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ReportRecord, 'id'>) })),
      auditLogs: aSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogRecord, 'id'>) })),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
  }
}

export async function adminModerateUser(params: {
  adminUid: string;
  adminEmail: string;
  targetUid: string;
  targetChannelId: string;
  status: 'active' | 'suspended' | 'restricted';
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', params.targetUid), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'channels', params.targetChannelId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', randomId('aud')), {
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: `USER_STATUS_${params.status.toUpperCase()}`,
      targetType: 'user',
      targetId: params.targetUid,
      details: `Channel ${params.targetChannelId} set to ${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

export async function adminModerateVideo(params: {
  adminUid: string;
  adminEmail: string;
  videoId: string;
  status: 'published' | 'removed';
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'videos', params.videoId), {
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', randomId('aud')), {
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: params.status === 'removed' ? 'VIDEO_REMOVED' : 'VIDEO_RESTORED',
      targetType: 'video',
      targetId: params.videoId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `videos/${params.videoId}`);
  }
}

export async function adminResolveReport(params: {
  adminUid: string;
  adminEmail: string;
  reportId: string;
  status: 'reviewed' | 'resolved' | 'dismissed';
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'reports', params.reportId), { status: params.status });
    batch.set(doc(db, 'auditLogs', randomId('aud')), {
      adminUid: params.adminUid,
      adminEmail: params.adminEmail,
      action: `REPORT_${params.status.toUpperCase()}`,
      targetType: 'report',
      targetId: params.reportId,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `reports/${params.reportId}`);
  }
}
