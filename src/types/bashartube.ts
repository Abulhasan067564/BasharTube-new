import { Language, ThemeMode, PrivacyScope } from '../utils/bashartube';

export interface UserProfile {
  uid: string;
  email: string;
  channelId: string;
  status: 'active' | 'suspended' | 'restricted';
  language: Language;
  theme: ThemeMode;
  whoCanMessage: PrivacyScope;
  whoCanCall: PrivacyScope;
  showLastSeen: boolean;
  blockedUids?: string[];
  createdAt?: any;
  updatedAt?: any;
}

export interface ChannelProfile {
  id: string;
  ownerUid: string;
  name: string;
  handle: string; // @nasir
  handleLower: string; // nasir
  description: string;
  logoUrl: string;
  subscribersCount: number;
  totalViews: number;
  totalVideos: number;
  totalLikes: number;
  totalComments: number;
  totalShares: number;
  status: 'active' | 'suspended' | 'restricted';
  isOnline?: boolean;
  lastSeen?: any;
  createdAt?: any;
  updatedAt?: any;
}

export interface ShortVideo {
  id: string;
  shortCode: string;
  ownerUid: string;
  channelId: string;
  channelName: string;
  channelHandle: string;
  channelLogo: string;
  title: string;
  description: string;
  videoUrl: string;
  thumbnailUrl?: string;
  durationSec?: number;
  downloadable?: boolean;
  status: 'processing' | 'published' | 'draft' | 'removed';
  viewsCount: number;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  createdAt?: any;
  updatedAt?: any;
}

export interface WatchHistoryEntry {
  videoId: string;
  userId: string;
  shortCode: string;
  title: string;
  videoUrl: string;
  thumbnailUrl?: string;
  channelId?: string;
  channelName: string;
  channelHandle: string;
  channelLogo?: string;
  durationSec?: number;
  viewsCount?: number;
  watchCount?: number;
  watchedAt?: any;
  createdAt?: any;
  liveVideo?: ShortVideo;
}

export interface VideoComment {
  id: string;
  videoId: string;
  parentId?: string;
  authorUid: string;
  channelId: string;
  authorName: string;
  authorHandle: string;
  authorLogo: string;
  text: string;
  createdAt?: any;
}

export interface SubscriberRecord {
  id: string;
  channelId: string;
  channelOwnerUid: string;
  subscriberUid: string;
  subscriberChannelId: string;
  subscriberName: string;
  subscriberHandle: string;
  subscriberLogo: string;
  status: 'active';
  createdAt?: any;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  actorHandle?: string;
  actorLogo?: string;
  type: 'subscriber' | 'comment' | 'reply' | 'message' | 'voice_call' | 'video_call' | 'system';
  title: string;
  body: string;
  targetPath?: string;
  read: boolean;
  createdAt?: any;
}

export interface Conversation {
  id: string;
  participantUids: string[];
  lastMessageText: string;
  lastMessageType: 'text' | 'image' | 'video';
  lastSenderUid?: string;
  lastMessageAt?: any;
  createdAt?: any;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderUid: string;
  recipientUid: string;
  type: 'text' | 'image' | 'video';
  text: string;
  mediaUrl?: string;
  status: 'sent' | 'delivered' | 'read';
  deletedFor?: string[];
  createdAt?: any;
}

export interface CallRecord {
  id: string;
  callerUid: string;
  calleeUid: string;
  callerName: string;
  callerHandle?: string;
  callerLogo?: string;
  calleeName: string;
  calleeHandle?: string;
  calleeLogo?: string;
  type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
  durationSec: number;
  createdAt?: any;
  endedAt?: any;
}

export interface ReportRecord {
  id: string;
  reporterUid: string;
  targetType: 'user' | 'channel' | 'video' | 'message';
  targetId: string;
  reason: string;
  details?: string;
  status: 'pending' | 'reviewed' | 'resolved' | 'dismissed';
  createdAt?: any;
}

export interface AuditLogRecord {
  id: string;
  adminUid: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details?: string;
  createdAt?: any;
}

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}
