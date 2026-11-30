import React, { useState, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { BarChart3 } from 'lucide-react';
import { ChannelProfile, ShortVideo } from '../types/bashartube';
import {
  Language,
  AnalyticsRange,
  AnalyticsEventRecord,
  aggregateAnalyticsByTimeRange,
  formatCompactCount,
} from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { fetchChannelAnalyticsEvents, fetchChannelVideos } from '../services/dbService';

export function CreatorAnalytics({
  channel,
  language,
  onRequireAuth,
}: {
  channel: ChannelProfile | null;
  language: Language;
  onRequireAuth: () => void;
}) {
  const t = getCopy(language);
  const [range, setRange] = useState<AnalyticsRange>('7d');
  const [events, setEvents] = useState<AnalyticsEventRecord[]>([]);
  const [videos, setVideos] = useState<ShortVideo[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!channel) return;
    setLoading(true);
    Promise.all([
      fetchChannelAnalyticsEvents(channel.ownerUid),
      fetchChannelVideos(channel.id, true),
    ])
      .then(([evs, vids]) => {
        setEvents(evs);
        setVideos(vids);
      })
      .finally(() => setLoading(false));
  }, [channel?.id, channel?.ownerUid, channel?.totalVideos, channel?.totalViews]);

  if (!channel) {
    return (
      <div className="max-w-md mx-auto px-4 py-16 text-center">
        <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-8">
          <BarChart3 className="w-10 h-10 text-rose-600 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-neutral-950 dark:text-white mb-2">
            {t.analytics.title}
          </h1>
          <p className="text-sm text-neutral-500 mb-6">{t.analytics.subtitle}</p>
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

  const agg = aggregateAnalyticsByTimeRange(events, range);

  const metrics = [
    {
      label: t.analytics.totalViews,
      value: range === 'all' ? channel.totalViews : agg.views,
    },
    {
      label: t.analytics.totalLikes,
      value: range === 'all' ? channel.totalLikes : agg.likes,
    },
    {
      label: t.analytics.totalComments,
      value: range === 'all' ? channel.totalComments : agg.comments,
    },
    {
      label: t.analytics.totalShares,
      value: range === 'all' ? channel.totalShares : agg.shares,
    },
    {
      label: t.analytics.totalSubscribers,
      value: range === 'all' ? channel.subscribersCount : agg.subscribers,
    },
  ];

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 pb-24 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-950 dark:text-white">
            {t.analytics.title}
          </h1>
          <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">
            {t.analytics.subtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 text-xs font-semibold">
          {(
            [
              { id: '7d', label: t.analytics.last7 },
              { id: '30d', label: t.analytics.last30 },
              { id: 'all', label: t.analytics.allTime },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setRange(opt.id)}
              className={`px-3.5 py-1.5 rounded-lg whitespace-nowrap transition-colors ${
                range === opt.id
                  ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                  : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Real Database KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {metrics.map((m) => (
          <div
            key={m.label}
            className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5"
          >
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{m.label}</p>
            <p className="font-display text-2xl font-bold text-neutral-950 dark:text-white tabular-nums mt-1.5">
              {loading ? '—' : formatCompactCount(m.value)}
            </p>
          </div>
        ))}
      </div>

      {/* Interactive Chart */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6">
        <h2 className="text-base font-semibold text-neutral-950 dark:text-white mb-4">
          {t.analytics.growthChart}
        </h2>
        {agg.series.length === 0 ? (
          <p className="text-sm text-neutral-500 py-12 text-center">{t.analytics.noDataYet}</p>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={agg.series}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(115,115,115,0.2)" />
                <XAxis dataKey="dateKey" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="views"
                  stroke="#e11d48"
                  fill="#e11d48"
                  fillOpacity={0.18}
                  name={t.analytics.totalViews}
                />
                <Area
                  type="monotone"
                  dataKey="likes"
                  stroke="#0ea5e9"
                  fill="#0ea5e9"
                  fillOpacity={0.15}
                  name={t.analytics.totalLikes}
                />
                <Area
                  type="monotone"
                  dataKey="subscribers"
                  stroke="#10b981"
                  fill="#10b981"
                  fillOpacity={0.15}
                  name={t.analytics.totalSubscribers}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Individual Video Performance */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-base font-semibold text-neutral-950 dark:text-white">
            {t.analytics.videoPerformance}
          </h2>
        </div>
        {videos.length === 0 ? (
          <p className="text-sm text-neutral-500 py-10 text-center">{t.profile.noVideosYet}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-neutral-50 dark:bg-neutral-800/50 text-xs text-neutral-500">
                <tr>
                  <th className="px-6 py-3 font-medium">Title</th>
                  <th className="px-4 py-3 font-medium text-right">{t.shorts.views}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.shorts.like}</th>
                  <th className="px-4 py-3 font-medium text-right">{t.shorts.comment}</th>
                  <th className="px-6 py-3 font-medium text-right">{t.shorts.share}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                {videos.map((v) => (
                  <tr key={v.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/30">
                    <td className="px-6 py-3 font-medium text-neutral-950 dark:text-white max-w-xs truncate">
                      {v.title}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{v.viewsCount}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{v.likesCount}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{v.commentsCount}</td>
                    <td className="px-6 py-3 text-right tabular-nums">{v.sharesCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
