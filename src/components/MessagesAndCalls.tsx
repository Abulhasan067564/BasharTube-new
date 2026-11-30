import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  Phone,
  Video,
  Image as ImageIcon,
  Film,
  Smile,
  Search,
  Trash2,
  ShieldBan,
  Flag,
  Check,
  CheckCheck,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
} from 'lucide-react';
import {
  ChannelProfile,
  UserProfile,
  Conversation,
  ChatMessage,
  CallRecord,
} from '../types/bashartube';
import {
  Language,
  getConversationId,
  formatCallDuration,
  canCommunicate,
} from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';
import {
  fetchAllActiveChannels,
  subscribeConversations,
  subscribeConversationMessages,
  sendPrivateMessage,
  markMessagesRead,
  deleteMessageForUser,
  uploadMediaFile,
  fetchCallHistory,
  toggleBlockUser,
  submitReport,
  checkIsSubscribed,
} from '../services/dbService';

const QUICK_EMOJIS = ['😊', '😂', '❤️', '🔥', '👍', '🎉', '🙌', '😢', '🙏', '🎬'];

export function MessagesAndCalls({
  myUser,
  myChannel,
  initialPeerChannel,
  language,
  onlineUids,
  typingByUid,
  getIdToken,
  onRequireAuth,
  onUserUpdated,
  onStartCall,
  onEmitTyping,
  onToast,
}: {
  myUser: UserProfile | null;
  myChannel: ChannelProfile | null;
  initialPeerChannel?: ChannelProfile | null;
  language: Language;
  onlineUids: Set<string>;
  typingByUid: Record<string, number>;
  getIdToken: () => Promise<string | null>;
  onRequireAuth: () => void;
  onUserUpdated: (u: UserProfile) => void;
  onStartCall: (peer: ChannelProfile, type: 'voice' | 'video') => void;
  onEmitTyping: (toUid: string, isTyping: boolean) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const t = getCopy(language);
  const [sidebarTab, setSidebarTab] = useState<'chats' | 'calls'>('chats');
  const [allChannels, setAllChannels] = useState<ChannelProfile[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [callHistory, setCallHistory] = useState<CallRecord[]>([]);
  const [selectedPeer, setSelectedPeer] = useState<ChannelProfile | null>(
    initialPeerChannel || null
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [msgText, setMsgText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [sending, setSending] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialPeerChannel) setSelectedPeer(initialPeerChannel);
  }, [initialPeerChannel?.id]);

  useEffect(() => {
    fetchAllActiveChannels().then(setAllChannels).catch(() => {});
  }, []);

  useEffect(() => {
    if (!myUser) return;
    const unsub = subscribeConversations(myUser.uid, setConversations);
    fetchCallHistory(myUser.uid).then(setCallHistory).catch(() => {});
    return () => unsub();
  }, [myUser?.uid]);

  useEffect(() => {
    if (!myUser || !selectedPeer) {
      setMessages([]);
      return;
    }
    const convId = getConversationId(myUser.uid, selectedPeer.ownerUid);
    return subscribeConversationMessages(convId, (list) => {
      setMessages(list);
      markMessagesRead(convId, list, myUser.uid).catch(() => {});
    });
  }, [myUser?.uid, selectedPeer?.ownerUid]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  if (!myUser || !myChannel) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8">
          <h1 className="text-xl font-bold text-neutral-950 dark:text-white mb-2">
            {t.messages.title}
          </h1>
          <p className="text-sm text-neutral-500 mb-6">{t.auth.welcomeSubtitle}</p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="px-6 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-semibold"
          >
            {t.nav.signIn}
          </button>
        </div>
      </div>
    );
  }

  const otherChannels = allChannels.filter(
    (c) =>
      c.ownerUid !== myUser.uid &&
      (!searchTerm.trim() ||
        c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.handleLower.includes(searchTerm.toLowerCase().replace(/^@/, '')))
  );

  const isPeerBlocked = Boolean(
    selectedPeer && (myUser.blockedUids || []).includes(selectedPeer.ownerUid)
  );
  const peerOnline = Boolean(selectedPeer && onlineUids.has(selectedPeer.ownerUid));
  const peerTyping = Boolean(
    selectedPeer && Date.now() - (typingByUid[selectedPeer.ownerUid] || 0) < 4000
  );

  const visibleMessages = messages.filter(
    (m) =>
      !(m.deletedFor || []).includes(myUser.uid) &&
      (!searchTerm.trim() || m.text.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  const handleSendText = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeer || !msgText.trim() || sending) return;
    if (isPeerBlocked) {
      onToast('error', t.messages.blockedNotice);
      return;
    }

    setSending(true);
    try {
      const isSub = await checkIsSubscribed(selectedPeer.id, myUser.uid);
      const perm = canCommunicate({
        callerUid: myUser.uid,
        targetBlockedUids: [],
        callerBlockedUids: myUser.blockedUids || [],
        targetScope: 'everyone',
        callerIsSubscriber: isSub,
      });
      if (!perm.allowed) {
        onToast('error', t.messages.privacyBlocked);
        return;
      }

      await sendPrivateMessage({
        senderChannel: myChannel,
        recipientUid: selectedPeer.ownerUid,
        type: 'text',
        text: msgText,
      });
      setMsgText('');
      onEmitTyping(selectedPeer.ownerUid, false);
    } catch (err: any) {
      onToast('error', err?.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const handleSendMedia = async (file: File, kind: 'image' | 'video') => {
    if (!selectedPeer || isPeerBlocked) return;
    const token = await getIdToken();
    if (!token) return;
    setSending(true);
    try {
      const url = await uploadMediaFile(file, token, kind);
      await sendPrivateMessage({
        senderChannel: myChannel,
        recipientUid: selectedPeer.ownerUid,
        type: kind,
        text: kind === 'image' ? 'Photo' : 'Video',
        mediaUrl: url,
      });
    } catch (err: any) {
      onToast('error', err?.message || 'Media send failed');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-6 pb-24">
      <div className="grid grid-cols-1 md:grid-cols-12 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden min-h-[74vh]">
        {/* Left Sidebar: Conversations & Call History */}
        <aside className="md:col-span-4 border-b md:border-b-0 md:border-r border-neutral-200 dark:border-neutral-800 flex flex-col">
          <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSidebarTab('chats')}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  sidebarTab === 'chats'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                {t.messages.conversations}
              </button>
              <button
                type="button"
                onClick={() => setSidebarTab('calls')}
                className={`flex-1 py-1.5 rounded-lg transition-colors ${
                  sidebarTab === 'calls'
                    ? 'bg-white dark:bg-neutral-900 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                {t.messages.callHistory}
              </button>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder={t.messages.searchUsers}
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
            {sidebarTab === 'chats' ? (
              otherChannels.length === 0 ? (
                <p className="text-xs text-neutral-500 p-6 text-center">
                  {language === 'bn' ? 'অন্য কোনো চ্যানেল পাওয়া যায়নি।' : 'No other channels available yet.'}
                </p>
              ) : (
                otherChannels.map((ch) => {
                  const conv = conversations.find((c) => c.participantUids.includes(ch.ownerUid));
                  const active = selectedPeer?.id === ch.id;
                  const online = onlineUids.has(ch.ownerUid);
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setSelectedPeer(ch)}
                      className={`w-full p-3.5 flex items-center gap-3 text-left transition-colors ${
                        active
                          ? 'bg-rose-500/10'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                      }`}
                    >
                      <div className="relative shrink-0">
                        <AvatarImage src={ch.logoUrl} name={ch.name} sizeClass="w-10 h-10" />
                        {online && (
                          <span
                            title={t.messages.online}
                            className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-neutral-900"
                          />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                          {ch.name}
                        </p>
                        <p className="text-xs text-neutral-500 truncate">
                          {conv ? conv.lastMessageText : ch.handle}
                        </p>
                      </div>
                    </button>
                  );
                })
              )
            ) : callHistory.length === 0 ? (
              <p className="text-xs text-neutral-500 p-6 text-center">
                {language === 'bn' ? 'কোনো কল হিস্ট্রি নেই।' : 'No call history yet.'}
              </p>
            ) : (
              callHistory.map((c) => {
                const outgoing = c.callerUid === myUser.uid;
                const missed = c.status === 'missed' || c.status === 'declined';
                return (
                  <div key={c.id} className="p-3.5 flex items-center gap-3">
                    <span
                      className={`p-2 rounded-full ${
                        missed
                          ? 'bg-rose-500/10 text-rose-500'
                          : 'bg-emerald-500/10 text-emerald-500'
                      }`}
                    >
                      {missed ? (
                        <PhoneMissed className="w-4 h-4" />
                      ) : outgoing ? (
                        <PhoneOutgoing className="w-4 h-4" />
                      ) : (
                        <PhoneIncoming className="w-4 h-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                        {outgoing ? c.calleeName : c.callerName}
                      </p>
                      <p className="text-xs text-neutral-500 tabular-nums">
                        {c.type === 'video' ? t.messages.videoCall : t.messages.voiceCall} ·{' '}
                        {missed ? t.messages.missedCall : formatCallDuration(c.durationSec)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Chat Window */}
        <section className="md:col-span-8 flex flex-col">
          {!selectedPeer ? (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-sm text-neutral-500">
              {t.messages.selectConversation}
            </div>
          ) : (
            <>
              {/* Chat Header */}
              <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarImage
                    src={selectedPeer.logoUrl}
                    name={selectedPeer.name}
                    sizeClass="w-10 h-10"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-neutral-950 dark:text-white truncate">
                      {selectedPeer.name}
                    </p>
                    <p className="text-xs text-neutral-500 truncate">
                      {peerTyping ? (
                        <span className="text-rose-500 font-medium">{t.messages.typing}</span>
                      ) : peerOnline ? (
                        t.messages.online
                      ) : (
                        selectedPeer.handle
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={isPeerBlocked}
                    onClick={() => onStartCall(selectedPeer, 'voice')}
                    aria-label={t.messages.voiceCall}
                    className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isPeerBlocked}
                    onClick={() => onStartCall(selectedPeer, 'video')}
                    aria-label={t.messages.videoCall}
                    className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const next = await toggleBlockUser(
                        myUser.uid,
                        myUser.blockedUids || [],
                        selectedPeer.ownerUid
                      );
                      onUserUpdated({ ...myUser, blockedUids: next });
                    }}
                    aria-label={isPeerBlocked ? t.profile.unblockUser : t.profile.blockUser}
                    className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:text-rose-600"
                  >
                    <ShieldBan className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await submitReport({
                        reporterUid: myUser.uid,
                        targetType: 'user',
                        targetId: selectedPeer.ownerUid,
                        reason: 'Reported in chat',
                      });
                      onToast('success', 'Report submitted');
                    }}
                    aria-label={t.profile.reportUser}
                    className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 hover:text-rose-600"
                  >
                    <Flag className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Message Thread */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[54vh]">
                {visibleMessages.map((m) => {
                  const mine = m.senderUid === myUser.uid;
                  const convId = getConversationId(myUser.uid, selectedPeer.ownerUid);
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`group relative max-w-[75%] rounded-2xl px-3.5 py-2.5 text-sm ${
                          mine
                            ? 'bg-rose-600 text-white'
                            : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-950 dark:text-neutral-100'
                        }`}
                      >
                        {m.type === 'image' && m.mediaUrl && (
                          <img
                            src={m.mediaUrl}
                            alt="Shared photo"
                            className="max-w-full rounded-xl mb-1.5 max-h-64 object-cover"
                          />
                        )}
                        {m.type === 'video' && m.mediaUrl && (
                          <video
                            src={m.mediaUrl}
                            controls
                            playsInline
                            className="max-w-full rounded-xl mb-1.5 max-h-64"
                          />
                        )}
                        {m.text && <p className="break-words">{m.text}</p>}
                        <div
                          className={`mt-1 flex items-center gap-1.5 text-[10px] ${
                            mine ? 'text-white/75 justify-end' : 'text-neutral-500'
                          }`}
                        >
                          <span className="tabular-nums">
                            {m.createdAt?.toDate
                              ? m.createdAt.toDate().toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                              : ''}
                          </span>
                          {mine &&
                            (m.status === 'read' ? (
                              <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            ))}
                          <button
                            type="button"
                            onClick={() => deleteMessageForUser(convId, m, myUser.uid)}
                            aria-label={t.messages.deleteForMe}
                            className="opacity-0 group-hover:opacity-100 transition-opacity ml-1"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer */}
              {isPeerBlocked ? (
                <div className="p-4 border-t border-neutral-200 dark:border-neutral-800 text-center text-xs text-rose-500">
                  {t.messages.blockedNotice}
                </div>
              ) : (
                <form
                  onSubmit={handleSendText}
                  className="p-3 border-t border-neutral-200 dark:border-neutral-800 relative"
                >
                  {emojiOpen && (
                    <div className="absolute bottom-16 left-4 p-2 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 shadow-xl flex gap-1.5">
                      {QUICK_EMOJIS.map((em) => (
                        <button
                          key={em}
                          type="button"
                          onClick={() => {
                            setMsgText((p) => p + em);
                            setEmojiOpen(false);
                          }}
                          className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-base"
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEmojiOpen((o) => !o)}
                      aria-label="Insert emoji"
                      className="p-2.5 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <Smile className="w-5 h-5" />
                    </button>
                    <label
                      aria-label="Send image"
                      className="cursor-pointer p-2.5 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <ImageIcon className="w-5 h-5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSendMedia(f, 'image');
                        }}
                      />
                    </label>
                    <label
                      aria-label="Send video"
                      className="cursor-pointer p-2.5 rounded-xl text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                    >
                      <Film className="w-5 h-5" />
                      <input
                        type="file"
                        accept="video/mp4,video/webm,video/quicktime"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleSendMedia(f, 'video');
                        }}
                      />
                    </label>
                    <input
                      type="text"
                      value={msgText}
                      onChange={(e) => {
                        setMsgText(e.target.value);
                        onEmitTyping(selectedPeer.ownerUid, e.target.value.length > 0);
                      }}
                      placeholder={t.messages.typeMessage}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
                    />
                    <button
                      type="submit"
                      disabled={sending || !msgText.trim()}
                      aria-label="Send message"
                      className="p-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
