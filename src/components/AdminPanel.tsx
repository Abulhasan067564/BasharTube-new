import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Users,
  Video,
  Flag,
  FileText,
  BarChart2,
  UserCheck,
  Search,
  KeyRound,
  ArrowLeft,
  Tv,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  UserProfile,
  ChannelProfile,
  ShortVideo,
  SubscriberRecord,
  ReportRecord,
  AuditLogRecord,
} from '../types/bashartube';
import { Language, formatCompactCount } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';
import {
  fetchAdminPlatformData,
  adminModerateUser,
  adminModerateVideo,
  adminResolveReport,
} from '../services/dbService';

export function AdminPanel({
  language,
  firebaseAdminUid,
  firebaseAdminEmail,
  onRequireGoogleAdmin,
  onBackToApp,
  onToast,
}: {
  language: Language;
  firebaseAdminUid?: string;
  firebaseAdminEmail?: string;
  onRequireGoogleAdmin: () => void;
  onBackToApp: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const t = getCopy(language);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');
  const [needsClaim, setNeedsClaim] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(true);

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [tab, setTab] = useState<
    'dashboard' | 'users' | 'subscribers' | 'channels' | 'videos' | 'reports' | 'audit'
  >('dashboard');

  const [data, setData] = useState<{
    users: UserProfile[];
    channels: ChannelProfile[];
    videos: ShortVideo[];
    subscribers: SubscriberRecord[];
    reports: ReportRecord[];
    auditLogs: AuditLogRecord[];
  }>({
    users: [],
    channels: [],
    videos: [],
    subscribers: [],
    reports: [],
    auditLogs: [],
  });
  const [loadingData, setLoadingData] = useState(false);
  const [firestoreAccessError, setFirestoreAccessError] = useState(false);

  // User Management filter/sort/pagination
  const [userSearch, setUserSearch] = useState('');
  const [userFilter, setUserFilter] = useState<'all' | 'active' | 'suspended' | 'restricted'>('all');
  const [userSort, setUserSort] = useState<'newest' | 'subscribers' | 'views'>('newest');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  // Subscriber Details selected channel
  const [selectedSubChannelId, setSelectedSubChannelId] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/admin/status')
      .then((r) => r.json())
      .then((res) => {
        setNeedsClaim(Boolean(res.needsClaim));
      })
      .finally(() => setCheckingStatus(false));
  }, []);

  const loadPlatformData = async () => {
    setLoadingData(true);
    setFirestoreAccessError(false);
    try {
      const res = await fetchAdminPlatformData();
      setData(res);
      if (!selectedSubChannelId && res.channels.length > 0) {
        setSelectedSubChannelId(res.channels[0].id);
      }
    } catch {
      setFirestoreAccessError(true);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (adminToken) {
      loadPlatformData();
    }
  }, [adminToken, firebaseAdminUid]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setSubmitting(true);
    try {
      const endpoint = needsClaim ? '/api/admin/claim' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: loginEmail, password: loginPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error || 'Authentication failed');
        return;
      }
      setAdminToken(json.token);
      setAdminEmail(json.email);
      setNeedsClaim(false);
      setLoginPassword('');
    } catch {
      setAuthError('Network error while signing in');
    } finally {
      setSubmitting(false);
    }
  };

  if (checkingStatus) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-950">
        <div className="w-8 h-8 rounded-full border-2 border-rose-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  // Strictly Masked Password Login (NO password reveal button)
  if (!adminToken) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-neutral-50 dark:bg-neutral-950 p-4">
        <div className="w-full max-w-md rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-7 shadow-xl space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-6 h-6 text-rose-600" />
              <h1 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
                {needsClaim ? t.admin.claimTitle : t.admin.loginTitle}
              </h1>
            </div>
            <button
              type="button"
              onClick={onBackToApp}
              className="text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{t.admin.backToApp}</span>
            </button>
          </div>

          {needsClaim && (
            <p className="text-xs text-neutral-600 dark:text-neutral-400">{t.admin.claimSubtitle}</p>
          )}

          {authError && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-600 dark:text-rose-400">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-email-input"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                {t.admin.emailLabel}
              </label>
              <input
                id="admin-email-input"
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1"
              >
                {t.admin.passwordLabel}
              </label>
              {/* Password input strictly masked with NO reveal toggle button */}
              <input
                id="admin-password-input"
                type="password"
                required
                minLength={needsClaim ? 8 : 1}
                autoComplete={needsClaim ? 'new-password' : 'current-password'}
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-sm font-semibold transition-colors"
            >
              {submitting ? '...' : needsClaim ? t.admin.claimBtn : t.admin.loginBtn}
            </button>
          </form>

          <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{t.admin.securityNote}</p>
        </div>
      </div>
    );
  }

  // Real aggregated metrics from database
  const totalViews = data.channels.reduce((acc, c) => acc + (c.totalViews || 0), 0);
  const totalLikes = data.channels.reduce((acc, c) => acc + (c.totalLikes || 0), 0);
  const totalComments = data.channels.reduce((acc, c) => acc + (c.totalComments || 0), 0);
  const totalShares = data.channels.reduce((acc, c) => acc + (c.totalShares || 0), 0);

  const channelById = new Map(data.channels.map((c) => [c.id, c]));

  const filteredUsers = data.users
    .map((u) => ({ user: u, channel: channelById.get(u.channelId) }))
    .filter(({ user, channel }) => {
      if (userFilter !== 'all' && user.status !== userFilter) return false;
      if (!userSearch.trim()) return true;
      const q = userSearch.toLowerCase();
      return (
        user.email.toLowerCase().includes(q) ||
        user.uid.toLowerCase().includes(q) ||
        (channel?.name || '').toLowerCase().includes(q) ||
        (channel?.handle || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (userSort === 'subscribers') {
        return (b.channel?.subscribersCount || 0) - (a.channel?.subscribersCount || 0);
      }
      if (userSort === 'views') {
        return (b.channel?.totalViews || 0) - (a.channel?.totalViews || 0);
      }
      return (b.user.createdAt?.toMillis?.() || 0) - (a.user.createdAt?.toMillis?.() || 0);
    });

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const pagedUsers = filteredUsers.slice((page - 1) * pageSize, page * pageSize);

  const chartData = [
    { name: t.admin.totalUsers, count: data.users.length },
    { name: t.admin.totalChannels, count: data.channels.length },
    { name: t.admin.totalVideos, count: data.videos.length },
    { name: t.admin.totalSubscribers, count: data.subscribers.length },
    { name: t.admin.totalReports, count: data.reports.length },
  ];

  const selectedSubscribers = data.subscribers.filter(
    (s) => s.channelId === selectedSubChannelId
  );
  const selectedSubChannel = data.channels.find((c) => c.id === selectedSubChannelId) || null;

  const actorUid = firebaseAdminUid || 'admin_console';
  const actorEmail = firebaseAdminEmail || adminEmail;

  const handleDispatchRecovery = async (targetEmail: string) => {
    try {
      const res = await fetch('/api/admin/recovery-link', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ targetEmail }),
      });
      if (!res.ok) throw new Error('Failed');
      onToast('success', `Password reset link dispatched to ${targetEmail}`);
    } catch {
      onToast('error', 'Could not dispatch recovery link');
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 dark:bg-neutral-950 text-neutral-950 dark:text-neutral-50">
      {/* Top Admin Header */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 dark:border-neutral-800 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md px-6 py-3.5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-rose-600" />
          <span className="font-display font-bold text-base">{t.admin.title}</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline text-xs text-neutral-500 font-mono">{adminEmail}</span>
          <button
            type="button"
            onClick={onBackToApp}
            className="px-3.5 py-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            {t.admin.backToApp}
          </button>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Sidebar Navigation */}
        <aside className="lg:col-span-3 space-y-1">
          {(
            [
              { id: 'dashboard', label: t.admin.dashboard, icon: BarChart2 },
              { id: 'users', label: t.admin.users, icon: Users },
              { id: 'subscribers', label: t.admin.subscribers, icon: UserCheck },
              { id: 'channels', label: t.admin.channels, icon: Tv },
              { id: 'videos', label: t.admin.videos, icon: Video },
              { id: 'reports', label: t.admin.reports, icon: Flag },
              { id: 'audit', label: t.admin.auditLogs, icon: FileText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                  tab === item.id
                    ? 'bg-rose-600 text-white'
                    : 'text-neutral-700 dark:text-neutral-300 hover:bg-neutral-200/60 dark:hover:bg-neutral-800'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Workspace */}
        <main className="lg:col-span-9 space-y-6">
          {firestoreAccessError && (
            <div className="p-4 rounded-2xl border border-amber-500/30 bg-amber-500/10 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Sign in with your verified Administrator Google account to load live Firestore records and moderation controls.
              </p>
              <button
                type="button"
                onClick={onRequireGoogleAdmin}
                className="px-4 py-2 rounded-xl bg-amber-600 text-white text-xs font-semibold"
              >
                Verify Admin Google Account
              </button>
            </div>
          )}

          {tab === 'dashboard' && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {[
                  { label: t.admin.totalUsers, val: data.users.length },
                  { label: t.admin.totalChannels, val: data.channels.length },
                  { label: t.admin.totalVideos, val: data.videos.length },
                  { label: t.admin.totalViews, val: totalViews },
                  { label: t.admin.totalSubscribers, val: data.subscribers.length },
                  { label: t.admin.totalLikes, val: totalLikes },
                  { label: t.admin.totalComments, val: totalComments },
                  { label: t.admin.totalShares, val: totalShares },
                  { label: t.admin.totalReports, val: data.reports.length },
                ].map((c) => (
                  <div
                    key={c.label}
                    className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5"
                  >
                    <p className="text-xs text-neutral-500">{c.label}</p>
                    <p className="font-display text-2xl font-bold tabular-nums mt-1">
                      {loadingData ? '—' : formatCompactCount(c.val)}
                    </p>
                  </div>
                ))}
              </div>

              <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6">
                <h2 className="text-base font-semibold mb-4">{t.admin.growthChart}</h2>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,115,115,0.2)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="count" fill="#e11d48" radius={[8, 8, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
                  <h3 className="text-sm font-semibold mb-3">{t.admin.recentSignups}</h3>
                  {data.channels.length === 0 ? (
                    <p className="text-xs text-neutral-500">No signups yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.channels.slice(0, 5).map((ch) => (
                        <div key={ch.id} className="flex items-center gap-2.5 text-xs">
                          <AvatarImage src={ch.logoUrl} name={ch.name} sizeClass="w-7 h-7" />
                          <span className="font-semibold truncate">{ch.name}</span>
                          <span className="font-mono text-neutral-500 ml-auto">{ch.handle}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
                  <h3 className="text-sm font-semibold mb-3">{t.admin.recentUploads}</h3>
                  {data.videos.length === 0 ? (
                    <p className="text-xs text-neutral-500">No videos uploaded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {data.videos.slice(0, 5).map((v) => (
                        <div key={v.id} className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-medium truncate">{v.title}</span>
                          <span className="font-mono text-neutral-500 shrink-0">{v.channelHandle}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'users' && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
              <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center gap-3">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search email, channel, @handle..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs"
                  />
                </div>
                <select
                  value={userFilter}
                  onChange={(e) => setUserFilter(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs"
                >
                  <option value="all">All Status</option>
                  <option value="active">Active</option>
                  <option value="suspended">Suspended</option>
                  <option value="restricted">Restricted</option>
                </select>
                <select
                  value={userSort}
                  onChange={(e) => setUserSort(e.target.value as any)}
                  className="px-3 py-2 rounded-xl bg-neutral-100 dark:bg-neutral-800 text-xs"
                >
                  <option value="newest">Newest</option>
                  <option value="subscribers">Most Subscribers</option>
                  <option value="views">Most Views</option>
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Channel / Email</th>
                      <th className="px-3 py-3 font-medium">Status</th>
                      <th className="px-3 py-3 font-medium text-right">Videos</th>
                      <th className="px-3 py-3 font-medium text-right">Subs</th>
                      <th className="px-3 py-3 font-medium text-right">Views</th>
                      <th className="px-4 py-3 font-medium text-right">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                    {pagedUsers.map(({ user, channel }) => (
                      <tr key={user.uid}>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <AvatarImage
                              src={channel?.logoUrl}
                              name={channel?.name || user.email}
                              sizeClass="w-8 h-8"
                            />
                            <div className="min-w-0">
                              <p className="font-semibold truncate">
                                {channel?.name || 'Unnamed'} ·{' '}
                                <span className="font-mono text-neutral-500">
                                  {channel?.handle || '@—'}
                                </span>
                              </p>
                              <p className="text-neutral-500 truncate">{user.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3 font-medium">{user.status}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {channel?.totalVideos || 0}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {channel?.subscribersCount || 0}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {channel?.totalViews || 0}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {user.status !== 'suspended' ? (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminModerateUser({
                                    adminUid: actorUid,
                                    adminEmail: actorEmail,
                                    targetUid: user.uid,
                                    targetChannelId: user.channelId,
                                    status: 'suspended',
                                  });
                                  loadPlatformData();
                                }}
                                className="px-2.5 py-1 rounded-lg bg-rose-600 text-white"
                              >
                                {t.admin.suspend}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={async () => {
                                  await adminModerateUser({
                                    adminUid: actorUid,
                                    adminEmail: actorEmail,
                                    targetUid: user.uid,
                                    targetChannelId: user.channelId,
                                    status: 'active',
                                  });
                                  loadPlatformData();
                                }}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white"
                              >
                                {t.admin.activate}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDispatchRecovery(user.email)}
                              aria-label={t.admin.sendRecovery}
                              className="p-1.5 rounded-lg border border-neutral-200 dark:border-neutral-700"
                            >
                              <KeyRound className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between text-xs">
                <span>
                  Page {page} / {totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'subscribers' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 space-y-2">
                <h2 className="text-sm font-semibold mb-2">{t.admin.channels}</h2>
                {data.channels.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedSubChannelId(c.id)}
                    className={`w-full p-3 rounded-xl flex items-center justify-between text-left text-xs ${
                      selectedSubChannelId === c.id
                        ? 'bg-rose-600 text-white'
                        : 'hover:bg-neutral-100 dark:hover:bg-neutral-800'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold truncate">{c.name}</p>
                      <p className="font-mono opacity-80 truncate">{c.handle}</p>
                    </div>
                    <span className="font-bold tabular-nums shrink-0 ml-2">
                      {c.subscribersCount}
                    </span>
                  </button>
                ))}
              </div>

              <div className="md:col-span-7 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5">
                {selectedSubChannel ? (
                  <>
                    <div className="pb-4 border-b border-neutral-200 dark:border-neutral-800 mb-4">
                      <h3 className="text-base font-bold">{selectedSubChannel.name}</h3>
                      <p className="text-xs text-neutral-500 font-mono">
                        {selectedSubChannel.handle} · Total Subscribers:{' '}
                        <strong className="text-neutral-950 dark:text-white tabular-nums">
                          {selectedSubChannel.subscribersCount}
                        </strong>
                      </p>
                    </div>
                    {selectedSubscribers.length === 0 ? (
                      <p className="text-xs text-neutral-500">{t.profile.noSubscribersYet}</p>
                    ) : (
                      <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                        {selectedSubscribers.map((s) => (
                          <div key={s.id} className="py-2.5 flex items-center justify-between text-xs">
                            <div className="flex items-center gap-2.5">
                              <AvatarImage
                                src={s.subscriberLogo}
                                name={s.subscriberName}
                                sizeClass="w-8 h-8"
                              />
                              <div>
                                <p className="font-semibold">{s.subscriberName}</p>
                                <p className="font-mono text-neutral-500">{s.subscriberHandle}</p>
                              </div>
                            </div>
                            <span className="text-neutral-500">{s.status}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-neutral-500">Select a channel</p>
                )}
              </div>
            </div>
          )}

          {tab === 'channels' && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Channel</th>
                    <th className="px-3 py-3 font-medium">Handle</th>
                    <th className="px-3 py-3 font-medium text-right">Subscribers</th>
                    <th className="px-3 py-3 font-medium text-right">Views</th>
                    <th className="px-3 py-3 font-medium text-right">Videos</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.channels.map((ch) => (
                    <tr key={ch.id}>
                      <td className="px-4 py-3 flex items-center gap-2.5">
                        <AvatarImage src={ch.logoUrl} name={ch.name} sizeClass="w-8 h-8" />
                        <span className="font-semibold">{ch.name}</span>
                      </td>
                      <td className="px-3 py-3 font-mono">{ch.handle}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{ch.subscribersCount}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{ch.totalViews}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{ch.totalVideos}</td>
                      <td className="px-4 py-3">{ch.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'videos' && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-neutral-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Title</th>
                    <th className="px-3 py-3 font-medium">Channel</th>
                    <th className="px-3 py-3 font-medium text-right">Views</th>
                    <th className="px-3 py-3 font-medium text-right">Likes</th>
                    <th className="px-3 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium text-right">Moderation</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.videos.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3 font-semibold max-w-xs truncate">{v.title}</td>
                      <td className="px-3 py-3 font-mono">{v.channelHandle}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{v.viewsCount}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{v.likesCount}</td>
                      <td className="px-3 py-3">{v.status}</td>
                      <td className="px-4 py-3 text-right">
                        {v.status !== 'removed' ? (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminModerateVideo({
                                adminUid: actorUid,
                                adminEmail: actorEmail,
                                videoId: v.id,
                                status: 'removed',
                              });
                              loadPlatformData();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white"
                          >
                            {t.admin.removeVideo}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              await adminModerateVideo({
                                adminUid: actorUid,
                                adminEmail: actorEmail,
                                videoId: v.id,
                                status: 'published',
                              });
                              loadPlatformData();
                            }}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white"
                          >
                            {t.admin.restoreVideo}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'reports' && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold">{t.admin.reports}</h2>
              {data.reports.length === 0 ? (
                <p className="text-xs text-neutral-500">No reports filed.</p>
              ) : (
                data.reports.map((r) => (
                  <div
                    key={r.id}
                    className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold">
                        [{r.targetType}] {r.targetId} — {r.reason}
                      </p>
                      <p className="text-neutral-500">Status: {r.status}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveReport({
                            adminUid: actorUid,
                            adminEmail: actorEmail,
                            reportId: r.id,
                            status: 'resolved',
                          });
                          loadPlatformData();
                        }}
                        className="px-3 py-1 rounded-lg bg-emerald-600 text-white"
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await adminResolveReport({
                            adminUid: actorUid,
                            adminEmail: actorEmail,
                            reportId: r.id,
                            status: 'dismissed',
                          });
                          loadPlatformData();
                        }}
                        className="px-3 py-1 rounded-lg border border-neutral-200 dark:border-neutral-700"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'audit' && (
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-3">
              <h2 className="text-sm font-semibold">{t.admin.auditLogs}</h2>
              {data.auditLogs.length === 0 ? (
                <p className="text-xs text-neutral-500">No audit logs recorded yet.</p>
              ) : (
                <div className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.auditLogs.map((l) => (
                    <div key={l.id} className="py-2.5 text-xs flex items-center justify-between gap-4">
                      <div>
                        <span className="font-semibold">{l.action}</span> · {l.targetType} ({l.targetId})
                      </div>
                      <span className="font-mono text-neutral-500">{l.adminEmail}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
