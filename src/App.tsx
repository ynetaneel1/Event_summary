import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FilePlus2,
  LogOut,
  MapPin,
  Moon,
  RefreshCw,
  Shield,
  Sun,
  Table2,
} from 'lucide-react';
import { fetchBootstrapData } from './api';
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

const STORAGE_EMAIL_KEY = 'migdal_oz_user_email';
const STORAGE_THEME_KEY = 'migdal_oz_theme';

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

  const [savedEmail, setSavedEmail] = useState<string>(
    () => localStorage.getItem(STORAGE_EMAIL_KEY) || ''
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

  const roleLower = (user?.role || '').trim().toLowerCase();
  const isViewer = roleLower === 'viewer';
  const canViewInvestigation = [
    'admin',
    'commander',
    'manager',
    'viewer',
    'מנהל',
    'קבט',
    'חמל',
  ].includes(roleLower);
  const canReport = !isViewer;

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      localStorage.setItem(STORAGE_THEME_KEY, next);
      return next;
    });
  };

  const loadUserData = useCallback(async (email: string, isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setAuthError(null);

    try {
      const data = await fetchBootstrapData(email);
      if (!data.user) {
        throw new Error('לא התקבלו פרטי משתמש מהשרת');
      }

      localStorage.setItem(STORAGE_EMAIL_KEY, email);
      setSavedEmail(email);
      setUser(data.user);
      setEvents(normalizeEvents(data.events || []));
      setLocations(normalizeLocations(data.locations || []));
      setEventTypes(normalizeEventTypes(data.eventTypes || []));

      if (!isRefresh) {
        const viewer = data.user.role?.toLowerCase() === 'viewer';
        setActiveTab(viewer ? 'map' : 'report');
      }
    } catch (err) {
      setAuthError((err as Error).message || 'שגיאה בהתחברות למערכת');
      if (!isRefresh) {
        setUser(null);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (savedEmail && !user) {
      loadUserData(savedEmail);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogout = () => {
    localStorage.removeItem(STORAGE_EMAIL_KEY);
    setSavedEmail('');
    setUser(null);
    setEvents([]);
    setAuthError(null);
  };

  const handleEventCreated = (newEvent: SecurityEvent) => {
    setEvents((prev) => [newEvent, ...prev]);
  };

  const filteredEvents = useMemo(
    () => filterEvents(events, filters),
    [events, filters]
  );

  const tabs: { id: TabId; label: string; icon: React.ReactNode; hidden?: boolean }[] = [
    {
      id: 'report',
      label: 'דיווח אירוע חדש',
      icon: <FilePlus2 className="w-4 h-4" />,
      hidden: !canReport,
    },
    {
      id: 'map',
      label: 'מפת אירועים ותחקור',
      icon: <MapPin className="w-4 h-4" />,
      hidden: !canViewInvestigation,
    },
    {
      id: 'table',
      label: 'טבלת תחקור וייצוא לאקסל',
      icon: <Table2 className="w-4 h-4" />,
      hidden: !canViewInvestigation,
    },
  ];

  const themeClass = theme === 'dark' ? 'theme-dark' : 'theme-light';

  if (!user) {
    return (
      <div className={themeClass}>
        <LoginScreen
          initialEmail={savedEmail}
          loading={loading}
          error={authError}
          theme={theme}
          onToggleTheme={toggleTheme}
          onLogin={(email) => loadUserData(email)}
        />
      </div>
    );
  }

  return (
    <div className={`${themeClass} min-h-screen hud-bg-primary tactical-grid flex flex-col`}>
      {/* Top Navigation Header */}
      <header
        className="sticky top-0 z-[900] backdrop-blur-md border-b"
        style={{
          backgroundColor:
            theme === 'dark' ? 'rgba(13, 21, 34, 0.9)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: 'var(--border-color)',
        }}
      >
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center">
              <Shield className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <div className="text-sm sm:text-base font-extrabold leading-tight">
                ביטחון מגדל עוז
              </div>
              <div className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {user.name} • <span className="text-sky-400 font-semibold">{user.role}</span>
              </div>
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadUserData(user.email, true)}
              disabled={refreshing}
              className="p-2 rounded-xl hud-elevated hover:border-sky-400/50 transition cursor-pointer"
              title="רענן נתונים מהשרת"
            >
              <RefreshCw className={`w-4 h-4 text-sky-400 ${refreshing ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl hud-elevated hover:border-sky-400/50 transition cursor-pointer"
              title={theme === 'dark' ? 'מצב יום בהיר' : 'מצב חמ״ל כהה'}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-sky-600" />
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="px-3 py-2 rounded-xl hud-elevated hover:border-red-400/50 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
              title="התנתק / החלף משתמש"
            >
              <LogOut className="w-3.5 h-3.5 text-red-400" />
              <span className="hidden sm:inline">יציאה</span>
            </button>
          </div>
        </div>

        {/* 3-Tab Navigation Bar */}
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 pb-2.5 flex items-center gap-2 overflow-x-auto">
          {tabs
            .filter((t) => !t.hidden)
            .map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-md shadow-sky-500/20'
                      : 'hud-elevated hover:border-sky-400/50'
                  }`}
                >
                  {tab.icon}
                  <span>{tab.label}</span>
                </button>
              );
            })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-4 sm:py-6">
        {activeTab === 'report' && canReport && (
          <ReportFormTab
            user={user}
            eventTypes={eventTypes}
            locations={locations}
            onEventCreated={handleEventCreated}
          />
        )}

        {activeTab === 'map' && canViewInvestigation && (
          <MapInvestigationTab
            events={events}
            filteredEvents={filteredEvents}
            filters={filters}
            onFiltersChange={setFilters}
            eventTypes={eventTypes}
            locations={locations}
            onSelectEvent={setSelectedEvent}
          />
        )}

        {activeTab === 'table' && canViewInvestigation && (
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

      {/* Event InfoWindow / Modal */}
      <EventDetailModal
        event={selectedEvent}
        eventTypes={eventTypes}
        onClose={() => setSelectedEvent(null)}
      />
    </div>
  );
}

export default App;
