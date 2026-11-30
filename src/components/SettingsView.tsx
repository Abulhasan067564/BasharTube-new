import React from 'react';
import { Globe, Moon, Sun } from 'lucide-react';
import { Language, ThemeMode } from '../utils/bashartube';
import { getCopy } from '../i18n/translations';

export function SettingsView({
  language,
  theme,
  onChangeLanguage,
  onChangeTheme,
}: {
  language: Language;
  theme: ThemeMode;
  onChangeLanguage: (lang: Language) => void;
  onChangeTheme: (theme: ThemeMode) => void;
}) {
  const t = getCopy(language);

  return (
    <div className="max-w-2xl mx-auto px-4 py-8 pb-24 space-y-6">
      <div>
        <h1 className="font-display text-2xl md:text-3xl font-bold text-neutral-950 dark:text-white">
          {t.settings.title}
        </h1>
        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-1">{t.settings.subtitle}</p>
      </div>

      {/* Option 1: Language */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-4">
        <div className="flex items-start gap-3">
          <Globe className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          <div>
            <h2 className="text-base font-semibold text-neutral-950 dark:text-white">
              {t.settings.languageTitle}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t.settings.languageDesc}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeLanguage('bn')}
            aria-pressed={language === 'bn'}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold transition-colors ${
              language === 'bn'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {t.settings.bengali}
          </button>
          <button
            type="button"
            onClick={() => onChangeLanguage('en')}
            aria-pressed={language === 'en'}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold transition-colors ${
              language === 'en'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            {t.settings.english}
          </button>
        </div>
      </section>

      {/* Option 2: Appearance */}
      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-6 space-y-4">
        <div className="flex items-start gap-3">
          {theme === 'dark' ? (
            <Moon className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          ) : (
            <Sun className="w-5 h-5 text-rose-600 mt-0.5 shrink-0" />
          )}
          <div>
            <h2 className="text-base font-semibold text-neutral-950 dark:text-white">
              {t.settings.appearanceTitle}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t.settings.appearanceDesc}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => onChangeTheme('dark')}
            aria-pressed={theme === 'dark'}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              theme === 'dark'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Moon className="w-4 h-4" />
            <span>{t.settings.darkMode}</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeTheme('light')}
            aria-pressed={theme === 'light'}
            className={`py-3 px-4 rounded-xl border text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              theme === 'light'
                ? 'border-rose-600 bg-rose-600 text-white'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-800'
            }`}
          >
            <Sun className="w-4 h-4" />
            <span>{t.settings.lightMode}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
