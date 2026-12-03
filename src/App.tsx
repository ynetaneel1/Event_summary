import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Download,
  FilePlus2,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  Sun,
  Table2,
} from 'lucide-react';
import {
  STORAGE_TOKEN_KEY,
  fetchBootstrapData,
  getStoredSessionToken,
  logoutSession,
} from './api';
import { EventDetailModal } from './components/EventDetailModal';
import { LoginScreen } from './components/LoginScreen';
import { MapInvestigationTab } from './components/MapInvestigationTab';
import { ReportFormTab } from './components/ReportFormTab';
import { TableInvestigationTab } from './components/TableInvestigationTab';
import type {
  EventTypeItem,
  FilterState,
  LocationItem,
  SecurityEvent,
  TabId,
  ThemeMode,
  UserInfo,
} from './types';
import {
  filterEvents,
  normalizeEventTypes,
  normalizeEvents,
  normalizeLocations,
} from './utils';

const STORAGE_LAST_EMAIL_KEY = 'migdal_oz_last_email';
const STORAGE_THEME_KEY = 'migdal_oz_theme';
const ADMIN_ROLES = ['admin', 'אדמין', 'מנהל', 'קבט', 'חמל', 'commander', 'manager'];

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

const DEFAULT_FILTERS: FilterState = {
  datePreset: 'all',
  dateFrom: '',
  dateTo: '',
  timeFrom: '00:00',
  timeTo: '23:59',
  eventType: '',
  locationName: '',
  searchText: '',
};

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    return saved === 'light' ? 'light' : 'dark';
  });

  const [sessionToken, setSessionToken] = useState<string>(() => getStoredSessionToken());
  const [lastEmail, setLastEmail] = useState<string>(
    () => localStorage.getItem(STORAGE_LAST_EMAIL_KEY) || ''
  );
  const [user, setUser] = useState<UserInfo | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [eventTypes, setEventTypes] = useState<EventTypeItem[]>([]);

  const [loading, setLoading] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>('report');
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(display-mode: standalone)').matches
      : false
  );

  useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallPrompt(null);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setInstallPrompt(null);
      }
    } catch {
      // Ignore prompt cancellation errors
    }
  };

  const roleLower = (user?.role || '').trim().toLowerCase();
  const isAdmin = ADMIN_ROLES.includes(roleLower);
  const canViewMap = true;
  const canViewTable = isAdmin;
  const canReport = true;
  const roleDisplayLabel = isAdmin ? 'אדמין' : 'מאבטח';

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem(STORAGE_THEME_KEY, next);
      return next;
    });
  };

  useEffect(() => {
    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const loadUserData = useCallback(async (token: string, isRefresh = false) => {
    if (!token) return;
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setAuthError(null);

    try {
      const data = await fetchBootstrapData(token);
      if (!data.user) {
        throw new Error('לא התקבלו פרטי משתמש מהשרת');
      }

      const userIsAdmin = ADMIN_ROLES.includes((data.user.role || '').trim().toLowerCase());
      localStorage.setItem(STORAGE_TOKEN_KEY, token);
      if (data.user.email) {
        localStorage.setItem(STORAGE_LAST_EMAIL_KEY, data.user.email);
        setLastEmail(data.user.email);
      }
      setSessionToken(token);
      setUser(data.user);
      const normalized = normalizeEvents(data.events || []);
      setEvents(
        userIsAdmin
          ? normalized
          : filterEvents(normalized, { ...DEFAULT_FILTERS, datePreset: '30d' })
      );
      setLocations(normalizeLocations(data.locations || []));
      setEventTypes(normalizeEventTypes(data.eventTypes || []));

      if (!isRefresh) {
        setActiveTab('report');
      }
    } catch (err) {
      setAuthError((err as Error).message || 'שגיאה בהתחברות למערכת');
      if (!isRefresh) {
        localStorage.removeItem(STORAGE_TOKEN_KEY);
        setSessionToken('');
        setUser(null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Clean up legacy email-only auto-login key if present
    localStorage.removeItem('migdal_oz_user_email');
    if (sessionToken && !user) {
      loadUserData(sessionToken);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = () => {
    const tokenToRevoke = sessionToken;
    localStorage.removeItem(STORAGE_TOKEN_KEY);
    setSessionToken('');
    setUser(null);
    setEvents([]);
    setAuthError(null);
    setActiveTab('report');
    void logoutSession(tokenToRevoke);
  };

  const handleEventCreated = (newEvent: SecurityEvent) => {
    setEvents((prev) => [newEvent, ...prev]);
  };

  const filteredEvents = useMemo(() => {
    if (!isAdmin) {
      const allowedPreset =
        filters.datePreset === '24h' || filters.datePreset === '7d' || filters.datePreset === '30d'
          ? filters.datePreset
          : '30d';
      return filterEvents(events, { ...DEFAULT_FILTERS, datePreset: allowedPreset });
    }
    return filterEvents(events, filters);
  }, [events, filters, isAdmin]);

  const tabs: { id: TabId; label: string; icon: React.ReactNode; hidden?: boolean }[] = [
    {
      id: 'report',
      label: 'דיווח אירוע חדש',
      icon: <FilePlus2 className="w-4 h-4" aria-hidden="true" />,
      hidden: !canReport,
    },
    {
      id: 'map',
      label: 'מפת אירועים ותחקור',
      icon: <MapPin className="w-4 h-4" aria-hidden="true" />,
      hidden: !canViewMap,
    },
    {
      id: 'table',
      label: 'טבלת תחקור וייצוא לאקסל',
      icon: <Table2 className="w-4 h-4" aria-hidden="true" />,
      hidden: !canViewTable,
    },
  ];

  const themeClass = theme === 'dark' ? 'theme-dark' : 'theme-light';

  if (!user) {
    return (
      <div className={themeClass}>
        <LoginScreen
          initialEmail={lastEmail}
          loading={loading}
          error={authError}
          theme={theme}
          onToggleTheme={toggleTheme}
          onAuthenticated={(token, email) => {
            localStorage.setItem(STORAGE_LAST_EMAIL_KEY, email);
            setLastEmail(email);
            void loadUserData(token);
          }}
        />
      </div>
    );
  }

  return (
    <div className={`${themeClass} min-h-[100dvh] hud-bg-primary tactical-grid flex flex-col`}>
      {/* Top Single-Row Stitch Command Header */}
      <header className="sticky top-0 z-[900] hud-glass border-b">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex items-center justify-between gap-2 sm:gap-4">
          {/* Brand */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-10 h-10 shrink-0 rounded-xl border border-sky-400/35 relative p-0.5 bg-[var(--bg-elevated)] shadow-sm">
              <img
                src="/logo.png"
                alt="לוגו ביטחון מגדל עוז"
                className="w-full h-full object-cover rounded-[10px]"
              />
              <span
                className="hud-live-dot absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981] ring-2 ring-[var(--bg-secondary)]"
                aria-hidden="true"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm sm:text-base font-extrabold leading-tight truncate">
                ביטחון מגדל עוז
              </div>
              <div className="text-[11px] truncate" style={{ color: 'var(--text-secondary)' }}>
                {user.name} • <span className="text-sky-400 font-semibold">{roleDisplayLabel}</span>
              </div>
            </div>
          </div>

          {/* Desktop & Tablet Inline Pill Navigation */}
          <nav
            aria-label="ניווט ראשי"
            className="hidden md:flex items-center gap-1.5 bg-[var(--bg-elevated)]/80 border border-[var(--border-subtle)] rounded-full p-1"
          >
            {tabs
              .filter((t) => !t.hidden)
              .map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? 'page' : undefined}
                    className={`touch-target px-4 py-1.5 rounded-full text-xs lg:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
                      active
                        ? 'bg-sky-400 text-[#001E2C] shadow-md shadow-sky-400/25'
                        : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-sky-500/10'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {installPrompt && !isInstalled && (
              <button
                type="button"
                onClick={handleInstallApp}
                aria-label="התקן אפליקציה למסך הבית"
                className="touch-target px-2.5 sm:px-3.5 py-2 rounded-full bg-sky-500/15 border border-sky-400/45 hover:bg-sky-500/25 text-sky-400 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="התקן אפליקציה על מסך הבית"
              >
                <Download aria-hidden="true" className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">התקן אפליקציה</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => loadUserData(sessionToken, true)}
              disabled={refreshing}
              aria-label="רענן נתונים מהשרת"
              className="touch-target p-2 rounded-full hud-elevated hover:border-sky-400/50 transition cursor-pointer flex items-center justify-center"
              title="רענן נתונים מהשרת"
            >
              <RefreshCw
                aria-hidden="true"
                className={`w-4 h-4 text-sky-400 ${refreshing ? 'animate-spin' : ''}`}
              />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'עבור למצב יום בהיר' : 'עבור למצב חמ״ל כהה'}
              className="touch-target p-2 rounded-full hud-elevated hover:border-sky-400/50 transition cursor-pointer flex items-center justify-center"
              title={theme === 'dark' ? 'מצב יום בהיר' : 'מצב חמ״ל כהה'}
            >
              {theme === 'dark' ? (
                <Sun aria-hidden="true" className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon aria-hidden="true" className="w-4 h-4 text-sky-600" />
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="יציאה והחלפת משתמש"
              className="touch-target px-2.5 sm:px-3.5 py-2 rounded-full hud-elevated hover:border-red-400/50 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title="התנתק / החלף משתמש"
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden sm:inline">יציאה</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-3 sm:py-6 pb-24 md:pb-6">
        {activeTab === 'report' && canReport && (
          <ReportFormTab
            user={user}
            eventTypes={eventTypes}
            locations={locations}
            onEventCreated={handleEventCreated}
          />
        )}

        {activeTab === 'map' && canViewMap && (
          <MapInvestigationTab
            events={events}
            filteredEvents={filteredEvents}
            filters={filters}
            onFiltersChange={setFilters}
            eventTypes={eventTypes}
            locations={locations}
            onSelectEvent={setSelectedEvent}
            restrictedMode={!isAdmin}
          />
        )}

        {activeTab === 'table' && canViewTable && (
          <TableInvestigationTab
            events={events}
            filteredEvents={filteredEvents}
            filters={filters}
            onFiltersChange={setFilters}
            eventTypes={eventTypes}
            locations={locations}
            onSelectEvent={setSelectedEvent}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="ניווט תחתון"
        className="md:hidden fixed bottom-0 inset-x-0 z-[900] hud-glass border-t pb-safe"
      >
        <div className="flex items-stretch justify-around gap-1 px-2 pt-1.5">
          {tabs
            .filter((t) => !t.hidden)
            .map((tab) => {
              const active = activeTab === tab.id;
              const shortLabel =
                tab.id === 'report' ? 'דיווח' : tab.id === 'map' ? 'מפה' : 'תחקור';
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`touch-target flex-1 py-1.5 px-2 rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-bold transition cursor-pointer ${
                    active
                      ? 'bg-sky-500/15 text-sky-400 border border-sky-400/35'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.icon}
                  <span>{shortLabel}</span>
                </button>
              );
            })}
        </div>
      </nav>

      {/* Event InfoWindow / Modal (Admin only) */}
      {isAdmin && (
        <EventDetailModal
          event={selectedEvent}
          eventTypes={eventTypes}
          onClose={() => setSelectedEvent(null)}
        />
      )}
    </div>
  );
}

export default App;
