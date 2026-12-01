import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  BookOpen,
  Download,
  Home,
  LayoutGrid,
  MessageSquare,
  Moon,
  PenTool,
  Sun,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../../hooks/usePWAInstall';
import { useQForge } from '../../hooks/useQForgeStore';
import { useYodhaNavigation } from '../../navigation/YodhaNavigationContext';
import {
  getRouteAtmosphereProfile,
  getVisualEnvironment,
  YODHA_BRAND,
} from '../../theme/yodhaMotion';
import { YodhaGlobalLivingBackground } from '../yodha/YodhaGlobalLivingBackground';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 text-[#F4EFE6] font-medium hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'w-full px-3.5 py-2.5 text-sm min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4" />
        Install YODHA
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowGuide(true)}
          className={`inline-flex items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-[#D8A84E]/30 text-slate-700 dark:text-[#F4EFE6] font-medium hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            compact ? 'px-3 py-1.5 text-xs min-h-[36px]' : 'w-full px-3.5 py-2.5 text-sm min-h-[44px]'
          }`}
        >
          <Download className="w-4 h-4" />
          Install PWA
        </button>
        {showGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#141012] border border-slate-200 dark:border-[#D8A84E]/25 p-6 shadow-xl">
              <h3 className="text-base font-display font-semibold text-slate-900 dark:text-[#F4EFE6]">
                Install YODHA (योद्धा) on iOS
              </h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Scroll down and select <strong>Add to Home Screen</strong> for full offline access.
              </p>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="mt-4 w-full min-h-[44px] rounded-xl bg-blue-700 text-[#F4EFE6] text-sm font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

const NAV_ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/practice', label: 'Practice', icon: PenTool, end: false },
  { to: '/bank', label: 'Bank', desktopLabel: 'Question Bank', icon: BookOpen, end: false },
  { to: '/ai-chat', label: 'AI Chat', desktopLabel: 'YODHA AI Chat', icon: MessageSquare, end: false },
  { to: '/more', label: 'More', icon: LayoutGrid, end: false },
];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, toggleTheme, analytics, recommendations, effectiveMotion, backgroundPrefs } =
    useQForge();
  const { canGoBackInApp, goBackSmart } = useYodhaNavigation();
  const isOnline = useOnlineStatus();
  const location = useLocation();
  const navigate = useNavigate();

  const visualEnv = getVisualEnvironment(location.pathname);

  const isMoreSubroute =
    location.pathname.startsWith('/more') ||
    location.pathname.startsWith('/progress') ||
    location.pathname.startsWith('/targets') ||
    location.pathname.startsWith('/professor') ||
    location.pathname.startsWith('/ai-providers') ||
    location.pathname.startsWith('/training-lab') ||
    location.pathname.startsWith('/diagrams') ||
    location.pathname.startsWith('/knowledge') ||
    location.pathname.startsWith('/book-intelligence') ||
    location.pathname.startsWith('/verification-centre') ||
    location.pathname.startsWith('/ai-studio') ||
    location.pathname.startsWith('/datasets') ||
    location.pathname.startsWith('/mistakes') ||
    location.pathname.startsWith('/revision') ||
    location.pathname.startsWith('/mock-tests') ||
    location.pathname.startsWith('/pyq') ||
    location.pathname.startsWith('/import') ||
    location.pathname.startsWith('/settings') ||
    location.pathname.startsWith('/personal-server') ||
    location.pathname.startsWith('/debate') ||
    location.pathname.startsWith('/memory-graph') ||
    location.pathname.startsWith('/research') ||
    location.pathname.startsWith('/content-studio') ||
    location.pathname.startsWith('/command-centre') ||
    location.pathname.startsWith('/plugins');

  const pageTitle = (() => {
    const p = location.pathname;
    if (p === '/') return 'YODHA';
    if (p.startsWith('/personal-server')) return 'Personal Server & Sync';
    if (p.startsWith('/debate')) return 'Multi-Professor Debate';
    if (p.startsWith('/memory-graph')) return 'Memory & Knowledge Graph';
    if (p.startsWith('/research')) return 'Research Intelligence';
    if (p.startsWith('/content-studio')) return 'Content & Voice Studio';
    if (p.startsWith('/command-centre')) return 'Live Command Centre';
    if (p.startsWith('/plugins')) return 'Plugin Ecosystem';
    if (p.startsWith('/ai-chat')) return 'YODHA AI Chat';
    if (p.startsWith('/ai-providers')) return 'AI Provider Centre';
    if (p.startsWith('/training-lab')) return 'AI Training Lab';
    if (p.startsWith('/diagrams')) return 'Diagram Intelligence';
    if (p.startsWith('/practice')) return 'Practice Workspace';
    if (p.startsWith('/bank')) return 'Question Bank';
    if (p.startsWith('/question/')) return 'Question Detail';
    if (p.startsWith('/progress')) return 'Performance Intelligence';
    if (p.startsWith('/targets')) return 'Study Targets';
    if (p.startsWith('/professor')) return 'AI Professor';
    if (p.startsWith('/book-intelligence')) return 'Book Intelligence';
    if (p.startsWith('/verification-centre')) return 'Verification Centre';
    if (p.startsWith('/knowledge')) return 'Knowledge Library';
    if (p.startsWith('/ai-studio')) return 'AI Studio';
    if (p.startsWith('/datasets')) return 'Dataset Manager';
    if (p.startsWith('/mistakes')) return 'Mistake Notebook';
    if (p.startsWith('/revision')) return 'Revision Centre';
    if (p.startsWith('/mock-tests')) return 'Test Centre';
    if (p.startsWith('/pyq')) return 'PYQ Intelligence';
    if (p.startsWith('/import')) return 'Import & OCR Lab';
    if (p.startsWith('/settings')) return 'Settings & Appearance';
    return 'All Modules';
  })();

  const handleQuickPractice = () => {
    const nextQ = recommendations[0]?.question;
    if (nextQ) {
      navigate(`/practice/${nextQ.id}`);
    } else {
      navigate('/practice');
    }
  };

  return (
    <div
      data-yodha-env={visualEnv}
      className="relative min-h-screen bg-[#FAF6F0] dark:bg-[#080607] text-[#1A1514] dark:text-[#F4EFE6] flex"
    >
      {/* Single Persistent Viewport-Wide Global Living Background Engine */}
      <YodhaGlobalLivingBackground
        profile={getRouteAtmosphereProfile(location.pathname)}
        effectiveMotion={effectiveMotion}
        isDark={settings?.theme !== 'light'}
        backgroundPrefs={backgroundPrefs}
      />

      {/* Desktop Left Sidebar Rail (no heavy backdrop-blur over animated canvas) */}
      <aside className="relative z-20 hidden md:flex md:flex-col md:w-64 shrink-0 border-r border-slate-200 dark:border-[#D8A84E]/15 bg-[#FAF6F0]/95 dark:bg-[#0E0B0C]/95 sticky top-0 h-screen">
        {/* Official YODHA Emblem + Wordmark Lockup */}
        <div className="h-16 px-4 flex items-center border-b border-slate-200 dark:border-[#D8A84E]/15">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 text-left group cursor-pointer min-w-0"
          >
            <div className="w-10 h-10 rounded-lg bg-[#050405] border border-[#D8A84E]/35 flex items-center justify-center overflow-hidden shrink-0">
              <img
                src={YODHA_BRAND.assets.lionMark}
                alt="YODHA Golden Lion Emblem"
                referrerPolicy="no-referrer"
                className="w-8 h-8 object-contain"
              />
            </div>
            <div className="min-w-0">
              <span className="block text-base font-display font-bold tracking-[0.16em] text-slate-900 dark:text-[#F4EFE6] leading-none">
                {YODHA_BRAND.name}
              </span>
              <span className="block text-xs font-hindi font-semibold text-[#9E1B1B] dark:text-[#D8A84E] mt-0.5 leading-none">
                {YODHA_BRAND.hindi}
              </span>
            </div>
          </button>
        </div>

        <nav aria-label="Primary navigation" className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {[
            { to: '/', label: 'Home', end: true },
            { to: '/bank', label: 'Question Bank', end: false },
            { to: '/practice', label: 'Practice Workspace', end: false },
            { to: '/mock-tests', label: 'Test Centre', end: false },
            { to: '/diagrams', label: 'Diagram Intelligence', end: false },
          ].map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `block px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-[#9E1B1B]/12 dark:bg-[#9E1B1B]/25 text-[#9E1B1B] dark:text-[#F2C96B] border border-[#9E1B1B]/20 dark:border-[#D8A84E]/25'
                    : 'text-slate-600 dark:text-[#B6ACA0] hover:bg-slate-100 dark:hover:bg-[#191315] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                }`
              }
            >
              {item.label}
            </NavLink>
          ))}

          {/* YODHA AI & Knowledge Systems */}
          <div className="pt-4 mt-3 border-t border-slate-100 dark:border-[#D8A84E]/12 space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-[#D8A84E]/75">
              AI &amp; Knowledge
            </p>
            {[
              { to: '/ai-chat', label: 'YODHA AI Chat' },
              { to: '/debate', label: 'Multi-Professor Debate' },
              { to: '/personal-server', label: 'Personal Server & Sync' },
              { to: '/memory-graph', label: 'Memory & Graph' },
              { to: '/research', label: 'Research Intelligence' },
              { to: '/content-studio', label: 'Content & Voice Studio' },
              { to: '/command-centre', label: 'Live Command Centre' },
              { to: '/plugins', label: 'Plugin Ecosystem' },
              { to: '/ai-providers', label: 'AI Provider Centre' },
              { to: '/training-lab', label: 'AI Training Lab' },
              { to: '/professor', label: 'AI Professor' },
              { to: '/ai-studio', label: 'AI Studio' },
              { to: '/book-intelligence', label: 'Book Intelligence' },
              { to: '/verification-centre', label: 'Verification Centre' },
              { to: '/knowledge', label: 'Knowledge Library' },
              { to: '/datasets', label: 'Dataset Manager' },
            ].map((sub) => (
              <NavLink
                key={sub.to}
                to={sub.to}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded-lg text-sm transition-colors truncate ${
                    isActive
                      ? 'bg-[#9E1B1B]/12 dark:bg-[#9E1B1B]/25 text-[#9E1B1B] dark:text-[#F2C96B] font-medium border border-[#9E1B1B]/20 dark:border-[#D8A84E]/25'
                      : 'text-slate-600 dark:text-[#B6ACA0] hover:bg-slate-100 dark:hover:bg-[#191315] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                  }`
                }
              >
                {sub.label}
              </NavLink>
            ))}
          </div>

          {/* Performance & Mastery Modules */}
          <div className="pt-4 mt-3 border-t border-slate-100 dark:border-[#D8A84E]/12 space-y-1">
            <p className="px-3 pb-1 text-xs font-medium text-slate-400 dark:text-[#D8A84E]/75">
              Analytics &amp; Mastery
            </p>
            {[
              { to: '/progress', label: 'Ultra Analytics' },
              { to: '/targets', label: 'Study Targets' },
              { to: '/mistakes', label: 'Mistake Notebook' },
              { to: '/revision', label: `Revision (${analytics.dueRevisionsCount} due)` },
              { to: '/pyq', label: 'PYQ Intelligence' },
              { to: '/import', label: 'Import & OCR' },
              { to: '/settings', label: 'Settings' },
            ].map((sub) => (
              <NavLink
                key={sub.to}
                to={sub.to}
                className={({ isActive }) =>
                  `block px-3 py-2 rounded-lg text-sm transition-colors truncate ${
                    isActive
                      ? 'bg-slate-100 dark:bg-[#1D1618] text-slate-900 dark:text-[#F2C96B] font-medium'
                      : 'text-slate-600 dark:text-[#B6ACA0] hover:bg-slate-100 dark:hover:bg-[#191315] hover:text-slate-900 dark:hover:text-[#F4EFE6]'
                  }`
                }
              >
                {sub.label}
              </NavLink>
            ))}
          </div>
        </nav>

        <div className="p-4 border-t border-slate-200 dark:border-[#D8A84E]/15 space-y-2.5">
          <PWAInstallButton />
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-[#B6ACA0]">
            <span className="truncate font-medium">{settings?.selected_exam ?? 'JEE Advanced'}</span>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label={settings?.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 hover:bg-slate-100 dark:hover:bg-[#1D1618] text-slate-700 dark:text-[#F2C96B] cursor-pointer"
            >
              {settings?.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        {/* Compact Top Bar — GPU-clean translucent surface without canvas re-blur */}
        <header className="sticky top-0 z-30 h-[52px] md:h-14 bg-[#FAF6F0]/95 dark:bg-[#0D0A0B]/95 border-b border-slate-200 dark:border-[#D8A84E]/15 px-4 md:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {canGoBackInApp ? (
              <button
                type="button"
                onClick={goBackSmart}
                aria-label="Go back"
                className="min-h-[36px] min-w-[36px] px-2 inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 dark:border-[#D8A84E]/25 bg-white dark:bg-[#161113] text-slate-700 dark:text-[#F2C96B] hover:bg-slate-100 dark:hover:bg-[#1F181B] text-xs font-medium shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline">Back</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => navigate('/')}
                className="md:hidden flex items-center gap-2 shrink-0 cursor-pointer"
              >
                <img
                  src={YODHA_BRAND.assets.lionMark}
                  alt="YODHA"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 object-contain rounded bg-[#050405] p-0.5 border border-[#D8A84E]/35"
                />
                <span className="text-sm font-display font-bold tracking-[0.14em] text-slate-900 dark:text-[#F4EFE6] whitespace-nowrap">
                  {YODHA_BRAND.name}
                </span>
              </button>
            )}
            <h1 className="text-sm md:text-base font-display font-semibold tracking-wide text-slate-900 dark:text-[#F4EFE6] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="md:hidden">
              <PWAInstallButton compact />
            </div>
            <button
              type="button"
              onClick={() => void toggleTheme()}
              aria-label={settings?.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-[#F2C96B] hover:bg-slate-100 dark:hover:bg-[#1D1618] cursor-pointer"
            >
              {settings?.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleQuickPractice}
              className="hidden sm:inline-flex items-center justify-center px-4 py-2 min-h-[38px] rounded-lg bg-[#9E1B1B] hover:bg-[#B92323] text-[#F4EFE6] border border-[#D8A84E]/30 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Practice
            </button>
          </div>
        </header>

        {/* Non-intrusive Offline Banner when browser is offline */}
        {!isOnline && (
          <div
            role="status"
            className="bg-amber-50 dark:bg-[#23180E] border-b border-amber-200 dark:border-[#D8A84E]/30 px-4 py-2 text-xs text-amber-900 dark:text-[#F2C96B] flex items-center justify-center gap-2"
          >
            <WifiOff className="w-3.5 h-3.5 shrink-0" />
            <span>Offline mode active — questions, attempts, revisions, analytics &amp; local AI work offline.</span>
          </div>
        )}

        {/* Scrollable Primary Viewport */}
        <main
          key={
            effectiveMotion.enablePageTransitions && visualEnv !== 'focused_study'
              ? location.pathname
              : 'static-main'
          }
          className={`flex-1 w-full max-w-7xl mx-auto px-4 md:px-6 lg:px-8 py-5 pb-24 md:pb-10 ${
            effectiveMotion.enablePageTransitions && visualEnv !== 'focused_study'
              ? 'yodha-page-transition'
              : ''
          }`}
        >
          {children}
        </main>
      </div>

      {/* Mobile Fixed 5-Tab Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#FAF6F0]/96 dark:bg-[#0D0A0B]/96 border-t border-slate-200 dark:border-[#D8A84E]/15 pb-safe"
      >
        <div className="grid grid-cols-5 h-[58px] items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) => {
                  const active = isActive || (item.to === '/more' && isMoreSubroute);
                  return `flex flex-col items-center justify-center min-h-[44px] gap-0.5 text-[11px] font-medium transition-colors ${
                    active
                      ? 'text-[#9E1B1B] dark:text-[#F2C96B]'
                      : 'text-slate-500 dark:text-[#9E9183]'
                  }`;
                }}
              >
                <Icon className="w-5 h-5" />
                <span className="leading-none whitespace-nowrap">{item.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
};
