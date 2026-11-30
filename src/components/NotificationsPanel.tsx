import React from 'react';
import { Bell, X, CheckCheck } from 'lucide-react';
import { AppNotification } from '../types/bashartube';
import { Language } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';
import { AvatarImage } from './BrandLogo';
import { markNotificationRead, markAllNotificationsRead } from '../services/dbService';

export function NotificationsPanel({
  open,
  onClose,
  notifications,
  language,
  onNavigatePath,
}: {
  open: boolean;
  onClose: () => void;
  notifications: AppNotification[];
  language: Language;
  onNavigatePath: (path: string) => void;
}) {
  const t = getCopy(language);
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.notifications.title}
      className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-sm"
    >
      <div className="w-full max-w-md h-full bg-white dark:bg-neutral-900 border-l border-neutral-200 dark:border-neutral-800 flex flex-col">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-rose-600" />
            <h2 className="font-semibold text-base text-neutral-950 dark:text-white">
              {t.notifications.title}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {notifications.some((n) => !n.read) && (
              <button
                type="button"
                onClick={() => markAllNotificationsRead(notifications)}
                className="text-xs font-medium text-rose-600 hover:underline inline-flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" />
                <span>{t.notifications.markAllRead}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close notifications"
              className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-neutral-100 dark:divide-neutral-800">
          {notifications.length === 0 ? (
            <p className="text-sm text-neutral-500 text-center py-12">{t.notifications.empty}</p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  if (!n.read) markNotificationRead(n.id).catch(() => {});
                  if (n.targetPath) onNavigatePath(n.targetPath);
                  onClose();
                }}
                className={`w-full p-4 flex items-start gap-3 text-left transition-colors ${
                  n.read
                    ? 'hover:bg-neutral-50 dark:hover:bg-neutral-800/40'
                    : 'bg-rose-500/5 hover:bg-rose-500/10'
                }`}
              >
                <AvatarImage src={n.actorLogo} name={n.actorName} sizeClass="w-9 h-9" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-neutral-950 dark:text-white">
                    {n.title}
                  </p>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-0.5 line-clamp-2">
                    {n.body}
                  </p>
                </div>
                {!n.read && <span className="w-2 h-2 rounded-full bg-rose-600 mt-2 shrink-0" />}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
