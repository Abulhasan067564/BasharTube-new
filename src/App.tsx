import React, { useState, useEffect, useCallback } from 'react';
import { onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  Home,
  Flame,
  PlusSquare,
  User as UserIcon,
  MessageSquare,
  BarChart3,
  Settings,
  Bell,
  Search,
  LogOut,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  Language,
  ThemeMode,
  parseBasharTubePath,
  ParsedRoute,
} from './utils/bashartube';
import { getCopy } from './i18n/translations';
import { buildDefaultSocialMetadata } from './utils/socialMeta';
import { applySocialMetadataToDocument } from './utils/clientHeadMeta';
import {
  UserProfile,
  ChannelProfile,
  ShortVideo,
  AppNotification,
  ToastItem,
} from './types/bashartube';
import {
  fetchUserAndChannel,
  subscribePublishedVideos,
  subscribeNotifications,
  updateUserPreferences,
} from './services/dbService';
import { useRealtimeAndCalls } from './hooks/useRealtime';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BrandLogo, AvatarImage } from './components/BrandLogo';
import { ToastContainer } from './components/ToastContainer';
import { AuthModal } from './components/AuthModal';
import { SearchModal } from './components/SearchModal';
import { HomeFeed } from './components/HomeFeed';
import { ShortsFeed } from './components/ShortsFeed';
import { UploadStudio } from './components/UploadStudio';
import { ChannelProfile as ChannelProfileView } from './components/ChannelProfile';
import { MessagesAndCalls } from './components/MessagesAndCalls';
import { CreatorAnalytics } from './components/CreatorAnalytics';
import { NotificationsPanel } from './components/NotificationsPanel';
import { SettingsView } from './components/SettingsView';
import { CallOverlay } from './components/CallOverlay';
import { AdminPanel } from './components/AdminPanel';

function BasharTubeApp() {
  const [route, setRoute] = useState<ParsedRoute>(() =>
    parseBasharTubePath(window.location.pathname)
  );
  const [language, setLanguage] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('bt_lang');
      return saved === 'en' ? 'en' : 'bn';
    } catch {
      return 'bn';
    }
  });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem('bt_theme');
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [myUser, setMyUser] = useState<UserProfile | null>(null);
  const [myChannel, setMyChannel] = useState<ChannelProfile | null>(null);
  const [needsOnboarding, setNeedsOnboarding] = useState(false);

  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [videosLoading, setVideosLoading] = useState(true);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [chatPeerChannel, setChatPeerChannel] = useState<ChannelProfile | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const t = getCopy(language);

  const addToast = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((x) => x.id !== id));
    }, 4500);
  }, []);

  // Sync theme on <html>
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('bt_theme', theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem('bt_lang', language);
    } catch {
      // Ignore
    }
  }, [language]);

  // Browser popstate navigation
  useEffect(() => {
    const onPop = () => setRoute(parseBasharTubePath(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Reset social/OG head metadata cleanly when switching to utility routes
  useEffect(() => {
    if (route.view === 'shorts' || route.view === 'profile') return;
    const routeMetaOverrides: Record<string, { title: string; description: string }> = {
      home: {
        title: 'BasharTube — Short Videos',
        description: 'Discover vertical 9:16 short videos and creators on BasharTube.',
      },
      upload: {
        title: 'Upload Short — BasharTube',
        description: 'Publish vertical 9:16 short videos with custom thumbnails on BasharTube.',
      },
      messages: {
        title: 'Messages & Calls — BasharTube',
        description: 'Real-time messaging, voice calls, and video calls with creators on BasharTube.',
      },
      analytics: {
        title: 'Creator Analytics — BasharTube',
        description: 'Track views, likes, comments, shares, and subscriber growth on BasharTube.',
      },
      settings: {
        title: 'Settings — BasharTube',
        description: 'Customize language, theme, and privacy preferences on BasharTube.',
      },
      admin: {
        title: 'Admin Console — BasharTube',
        description: 'Platform moderation and operations console for BasharTube.',
      },
    };
    applySocialMetadataToDocument(
      buildDefaultSocialMetadata(
        window.location.origin,
        window.location.pathname,
        routeMetaOverrides[route.view]
      )
    );
  }, [route.view]);

  const navigate = useCallback((path: string) => {
    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    setRoute(parseBasharTubePath(path));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  // Firebase Auth listener
  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      setFirebaseUser(u);
      if (!u) {
        setMyUser(null);
        setMyChannel(null);
        setNeedsOnboarding(false);
        return;
      }
      if (!u.emailVerified) {
        setAuthModalOpen(true);
        return;
      }
      try {
        const res = await fetchUserAndChannel(u.uid);
        if (res.user && res.channel) {
          setMyUser(res.user);
          setMyChannel(res.channel);
          setNeedsOnboarding(false);
          setAuthModalOpen(false);
          setLanguage(res.user.language || 'bn');
          setTheme(res.user.theme || 'dark');
        } else {
          setNeedsOnboarding(true);
          setAuthModalOpen(true);
        }
      } catch {
        setNeedsOnboarding(true);
      }
    });
  }, []);

  // Live Shorts Feed subscription (empty when no videos exist!)
  useEffect(() => {
    const unsub = subscribePublishedVideos((list) => {
      setVideos(list);
      setVideosLoading(false);
    });
    return () => unsub();
  }, []);

  // Live Notifications subscription
  useEffect(() => {
    if (!myUser) {
      setNotifications([]);
      return;
    }
    return subscribeNotifications(myUser.uid, setNotifications);
  }, [myUser?.uid]);

  const getIdToken = useCallback(async () => {
    if (!auth.currentUser) return null;
    return auth.currentUser.getIdToken();
  }, []);

  const realtime = useRealtimeAndCalls({
    uid: myUser?.uid,
    channel: myChannel,
    getIdToken,
    onIncomingNotification: (title) => addToast('info', title),
  });

  const handleLanguageChange = async (lang: Language) => {
    setLanguage(lang);
    if (myUser) {
      setMyUser({ ...myUser, language: lang });
      updateUserPreferences(myUser.uid, { language: lang }).catch(() => {});
    }
  };

  const handleThemeChange = async (nextTheme: ThemeMode) => {
    setTheme(nextTheme);
    if (myUser) {
      setMyUser({ ...myUser, theme: nextTheme });
      updateUserPreferences(myUser.uid, { theme: nextTheme }).catch(() => {});
    }
  };

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  // Separate Admin Panel Route (/admin)
  if (route.view === 'admin') {
    return (
      <>
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))}
        />
        <AdminPanel
          language={language}
          firebaseAdminUid={firebaseUser?.uid}
          firebaseAdminEmail={firebaseUser?.email || undefined}
          onRequireGoogleAdmin={() => setAuthModalOpen(true)}
          onBackToApp={() => navigate('/')}
          onToast={addToast}
        />
        <AuthModal
          open={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
          language={language}
          theme={theme}
          firebaseUser={firebaseUser}
          needsOnboarding={needsOnboarding}
          onCompleted={(u, c) => {
            setMyUser(u);
            setMyChannel(c);
            setNeedsOnboarding(false);
            setAuthModalOpen(false);
          }}
          onToast={addToast}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50 flex flex-col">
      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((p) => p.filter((x) => x.id !== id))}
      />

      {/* Top Navigation Bar (3-zone contract on desktop, compact <=56px on mobile) */}
      <header className="sticky top-0 z-40 h-14 border-b border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto h-full px-4 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => navigate('/')}
            aria-label="BasharTube Home"
            className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500 rounded-xl shrink-0"
          >
            <BrandLogo size={30} showWordmark />
          </button>

          {/* Zone 2: Concise single-line desktop links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-neutral-600 dark:text-neutral-300">
            <button
              type="button"
              onClick={() => navigate('/')}
              className={`whitespace-nowrap shrink-0 hover:text-neutral-950 dark:hover:text-white transition-colors ${
                route.view === 'home' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
              }`}
            >
              {t.nav.home}
            </button>
            <button
              type="button"
              onClick={() => navigate('/shorts')}
              className={`whitespace-nowrap shrink-0 hover:text-neutral-950 dark:hover:text-white transition-colors ${
                route.view === 'shorts' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
              }`}
            >
              {t.nav.shorts}
            </button>
            <button
              type="button"
              onClick={() => navigate('/messages')}
              className={`whitespace-nowrap shrink-0 hover:text-neutral-950 dark:hover:text-white transition-colors ${
                route.view === 'messages' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
              }`}
            >
              {t.nav.messages}
            </button>
            <button
              type="button"
              onClick={() => navigate('/analytics')}
              className={`whitespace-nowrap shrink-0 hover:text-neutral-950 dark:hover:text-white transition-colors ${
                route.view === 'analytics' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
              }`}
            >
              {t.nav.analytics}
            </button>
            <button
              type="button"
              onClick={() => navigate('/settings')}
              className={`whitespace-nowrap shrink-0 hover:text-neutral-950 dark:hover:text-white transition-colors ${
                route.view === 'settings' ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''
              }`}
            >
              {t.nav.settings}
            </button>
          </nav>

          {/* Zone 3: Utility Icons + Single Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search"
              className="p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Search className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/settings')}
              aria-label={t.nav.settings}
              className="md:hidden p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <Settings className="w-5 h-5" />
            </button>

            {myUser && (
              <button
                type="button"
                onClick={() => setNotifOpen(true)}
                aria-label={t.nav.notifications}
                className="relative p-2 rounded-xl text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                <Bell className="w-5 h-5" />
                {unreadNotifications > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600" />
                )}
              </button>
            )}

            {myChannel ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/upload')}
                  className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <PlusSquare className="w-4 h-4" />
                  <span>{t.nav.upload}</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/${myChannel.handle}`)}
                  aria-label={t.nav.profile}
                  className="hidden md:inline-flex rounded-full ring-2 ring-transparent hover:ring-rose-500 transition-all"
                >
                  <AvatarImage src={myChannel.logoUrl} name={myChannel.name} sizeClass="w-8 h-8" />
                </button>
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  aria-label={t.nav.signOut}
                  className="p-2 rounded-xl text-neutral-500 hover:text-rose-600 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {t.nav.signIn}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1">
        {route.view === 'home' && (
          <HomeFeed
            videos={videos}
            loading={videosLoading}
            language={language}
            isAuthenticated={Boolean(myChannel)}
            onOpenVideo={(vid) => navigate(`/${vid.channelHandle}/shorts/${vid.shortCode}`)}
            onGoUpload={() => navigate('/upload')}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {route.view === 'shorts' && (
          <ShortsFeed
            videos={videos}
            loading={videosLoading}
            initialShortCode={route.shortCode}
            language={language}
            currentUid={myUser?.uid}
            currentChannel={myChannel}
            getIdToken={getIdToken}
            onVideoDeleted={(updatedStats) => {
              setMyChannel((prev) => (prev ? { ...prev, ...updatedStats } : prev));
            }}
            onRequireAuth={() => setAuthModalOpen(true)}
            onGoUpload={() => navigate('/upload')}
            onOpenChannel={(handle) => navigate(`/${handle}`)}
            onToast={addToast}
          />
        )}

        {route.view === 'upload' && (
          <UploadStudio
            language={language}
            channel={myChannel}
            getIdToken={getIdToken}
            onRequireAuth={() => setAuthModalOpen(true)}
            onPublished={(vid) => navigate(`/${vid.channelHandle}/shorts/${vid.shortCode}`)}
            onToast={addToast}
          />
        )}

        {route.view === 'profile' && (
          <ChannelProfileView
            targetHandle={route.handleAlias}
            myUser={myUser}
            myChannel={myChannel}
            language={language}
            getIdToken={getIdToken}
            onRequireAuth={() => setAuthModalOpen(true)}
            onChannelUpdated={(ch) => {
              const handleChanged = myChannel && myChannel.handle !== ch.handle;
              setMyChannel(ch);
              if (handleChanged) navigate(`/${ch.handle}`);
            }}
            onUserUpdated={setMyUser}
            onOpenVideo={(vid) => navigate(`/${vid.channelHandle}/shorts/${vid.shortCode}`)}
            onBrowseShorts={() => navigate('/shorts')}
            onOpenChatWith={(ch) => {
              setChatPeerChannel(ch);
              navigate('/messages');
            }}
            onStartCall={(ch, type) => realtime.startCall(ch, type)}
            onToast={addToast}
          />
        )}

        {route.view === 'messages' && (
          <MessagesAndCalls
            myUser={myUser}
            myChannel={myChannel}
            initialPeerChannel={chatPeerChannel}
            language={language}
            onlineUids={realtime.onlineUids}
            typingByUid={realtime.typingByUid}
            getIdToken={getIdToken}
            onRequireAuth={() => setAuthModalOpen(true)}
            onUserUpdated={setMyUser}
            onStartCall={(ch, type) => realtime.startCall(ch, type)}
            onEmitTyping={realtime.emitTyping}
            onToast={addToast}
          />
        )}

        {route.view === 'analytics' && (
          <CreatorAnalytics
            channel={myChannel}
            language={language}
            onRequireAuth={() => setAuthModalOpen(true)}
          />
        )}

        {route.view === 'settings' && (
          <SettingsView
            language={language}
            theme={theme}
            onChangeLanguage={handleLanguageChange}
            onChangeTheme={handleThemeChange}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation (4 primary items: Home, Shorts, Upload, Profile) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white/95 dark:bg-neutral-950/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-4 items-center"
      >
        <button
          type="button"
          onClick={() => navigate('/')}
          className={`flex flex-col items-center justify-center h-full text-[11px] font-medium ${
            route.view === 'home'
              ? 'text-rose-600 dark:text-rose-500'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <Home className="w-5 h-5" />
          <span className="mt-0.5">{t.nav.home}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/shorts')}
          className={`flex flex-col items-center justify-center h-full text-[11px] font-medium ${
            route.view === 'shorts'
              ? 'text-rose-600 dark:text-rose-500'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <Flame className="w-5 h-5" />
          <span className="mt-0.5">{t.nav.shorts}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate('/upload')}
          className={`flex flex-col items-center justify-center h-full text-[11px] font-medium ${
            route.view === 'upload'
              ? 'text-rose-600 dark:text-rose-500'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <PlusSquare className="w-5 h-5" />
          <span className="mt-0.5">{t.nav.upload}</span>
        </button>

        <button
          type="button"
          onClick={() => navigate(myChannel ? `/${myChannel.handle}` : '/profile')}
          className={`flex flex-col items-center justify-center h-full text-[11px] font-medium ${
            route.view === 'profile'
              ? 'text-rose-600 dark:text-rose-500'
              : 'text-neutral-600 dark:text-neutral-400'
          }`}
        >
          <UserIcon className="w-5 h-5" />
          <span className="mt-0.5">{t.nav.profile}</span>
        </button>
      </nav>

      {/* Modals & Call Overlay */}
      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        language={language}
        theme={theme}
        firebaseUser={firebaseUser}
        needsOnboarding={needsOnboarding}
        onCompleted={(u, c) => {
          setMyUser(u);
          setMyChannel(c);
          setNeedsOnboarding(false);
          setAuthModalOpen(false);
        }}
        onToast={addToast}
      />

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        language={language}
        onOpenChannel={(handle) => navigate(`/${handle}`)}
        onOpenVideo={(vid) => navigate(`/${vid.channelHandle}/shorts/${vid.shortCode}`)}
      />

      <NotificationsPanel
        open={notifOpen}
        onClose={() => setNotifOpen(false)}
        notifications={notifications}
        language={language}
        onNavigatePath={navigate}
      />

      <CallOverlay
        callState={realtime.callState}
        language={language}
        isMuted={realtime.isMuted}
        isCameraOff={realtime.isCameraOff}
        networkQuality={realtime.networkQuality}
        callError={realtime.callError}
        localStream={realtime.localStream}
        remoteStream={realtime.remoteStream}
        onAccept={realtime.acceptIncomingCall}
        onDeclineOrEnd={realtime.declineOrEndCall}
        onToggleMute={realtime.toggleMute}
        onToggleCamera={realtime.toggleCamera}
        onSwitchCamera={realtime.switchCamera}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BasharTubeApp />
    </ErrorBoundary>
  );
}
