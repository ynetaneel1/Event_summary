import React, { useMemo, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  Flame,
  Layers,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  DatePreset,
  EventTypeItem,
  FilterState,
  LocationItem,
} from '../types';

interface FilterToolbarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  eventTypes: EventTypeItem[];
  locations: LocationItem[];
  filteredCount: number;
  totalCount: number;
  showMapControls?: boolean;
  clusterRadius?: number;
  onClusterRadiusChange?: (val: number) => void;
  heatmapEnabled?: boolean;
  onHeatmapToggle?: () => void;
  showSearch?: boolean;
}

const DATE_PRESETS: { id: DatePreset; label: string }[] = [
  { id: '24h', label: '24 שעות' },
  { id: '7d', label: '7 ימים' },
  { id: '30d', label: '30 ימים' },
  { id: 'all', label: 'הכל' },
];

export const FilterToolbar: React.FC<FilterToolbarProps> = ({
  filters,
  onChange,
  eventTypes,
  locations,
  filteredCount,
  totalCount,
  showMapControls = false,
  clusterRadius = 45,
  onClusterRadiusChange,
  heatmapEnabled = false,
  onHeatmapToggle,
  showSearch = false,
}) => {
  const [mobileExpanded, setMobileExpanded] = useState(false);

  const crossesMidnight =
    filters.timeFrom && filters.timeTo && filters.timeFrom > filters.timeTo;

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (filters.datePreset !== 'all') count++;
    if (filters.timeFrom !== '00:00' || filters.timeTo !== '23:59') count++;
    if (filters.eventType) count++;
    if (filters.locationName) count++;
    if (filters.searchText.trim()) count++;
    return count;
  }, [filters]);

  const handlePreset = (preset: DatePreset) => {
    onChange({
      ...filters,
      datePreset: preset,
      dateFrom: '',
      dateTo: '',
    });
  };

  const handleReset = () => {
    onChange({
      datePreset: 'all',
      dateFrom: '',
      dateTo: '',
      timeFrom: '00:00',
      timeTo: '23:59',
      eventType: '',
      locationName: '',
      searchText: '',
    });
  };

  return (
    <div className="hud-card rounded-2xl p-3 sm:p-4 space-y-3">
      {/* Mobile Compact Summary Bar */}
      <div className="flex md:hidden items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-expanded={mobileExpanded}
          className="touch-target flex-1 px-3 py-2 rounded-xl hud-elevated flex items-center justify-between gap-2 text-xs font-bold cursor-pointer"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span>סינון ובקרה</span>
            {activeFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-sky-500 text-slate-950 text-[10px] font-mono-num font-extrabold">
                {activeFilterCount}
              </span>
            )}
          </span>
          {mobileExpanded ? (
            <ChevronUp className="w-4 h-4 text-sky-400" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-sky-400" aria-hidden="true" />
          )}
        </button>

        <span className="px-2.5 py-2 rounded-xl hud-elevated text-xs font-mono-num shrink-0">
          <strong className="text-sky-400">{filteredCount}</strong>/{totalCount}
        </span>

        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={handleReset}
            aria-label="איפוס סינונים"
            className="touch-target p-2 rounded-xl hud-elevated hover:border-sky-400/50 transition cursor-pointer flex items-center justify-center shrink-0"
          >
            <RotateCcw className="w-4 h-4 text-sky-400" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Collapsible Filter Body (always visible on md+, toggled on mobile) */}
      <div className={`${mobileExpanded ? 'block' : 'hidden'} md:block space-y-3`}>
        {/* Row 1: Date presets + count */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className="inline-flex items-center gap-1.5 text-xs font-semibold ml-1"
              style={{ color: 'var(--text-secondary)' }}
            >
              <Calendar className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              טווח תאריכים:
            </span>
            {DATE_PRESETS.map((p) => {
              const active = filters.datePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handlePreset(p.id)}
                  className={`touch-target px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'hud-elevated hover:border-sky-400/50'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs">
            <span className="px-2.5 py-1.5 rounded-lg hud-elevated font-mono-num">
              מציג <strong className="text-sky-400">{filteredCount}</strong> מתוך {totalCount}
            </span>
            <button
              type="button"
              onClick={handleReset}
              aria-label="איפוס סינונים"
              className="touch-target p-2 rounded-lg hud-elevated hover:border-sky-400/50 transition cursor-pointer flex items-center justify-center"
              title="איפוס סינונים"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Row 2: Custom Dates, Time-of-Day Window, Event Type, Location */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Custom Date Range */}
          <div className="hud-elevated rounded-xl p-2 flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <label
                htmlFor="filter-date-from"
                className="block text-[10px] mb-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                מתאריך
              </label>
              <input
                id="filter-date-from"
                type="date"
                value={filters.dateFrom}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    datePreset: 'custom',
                    dateFrom: e.target.value,
                  })
                }
                className="w-full hud-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
            </div>
            <div className="flex-1 min-w-0">
              <label
                htmlFor="filter-date-to"
                className="block text-[10px] mb-0.5"
                style={{ color: 'var(--text-muted)' }}
              >
                עד תאריך
              </label>
              <input
                id="filter-date-to"
                type="date"
                value={filters.dateTo}
                onChange={(e) =>
                  onChange({
                    ...filters,
                    datePreset: 'custom',
                    dateTo: e.target.value,
                  })
                }
                className="w-full hud-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
            </div>
          </div>

          {/* Time-of-day filter */}
          <div className="hud-elevated rounded-xl p-2 flex flex-col justify-center">
            <div className="flex items-center justify-between mb-0.5">
              <span
                className="text-[10px] flex items-center gap-1"
                style={{ color: 'var(--text-muted)' }}
              >
                <Clock className="w-3 h-3 text-sky-400" aria-hidden="true" />
                חלון שעות ביממה
              </span>
              {crossesMidnight ? (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-400 font-medium">
                  חוצה חצות
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...filters, timeFrom: '22:00', timeTo: '04:00' })
                  }
                  className="text-[10px] text-sky-400 hover:underline cursor-pointer"
                >
                  לילה (22:00-04:00)
                </button>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="time"
                aria-label="משעה"
                value={filters.timeFrom}
                onChange={(e) => onChange({ ...filters, timeFrom: e.target.value })}
                className="flex-1 min-w-0 hud-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
              <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                עד
              </span>
              <input
                type="time"
                aria-label="עד שעה"
                value={filters.timeTo}
                onChange={(e) => onChange({ ...filters, timeTo: e.target.value })}
                className="flex-1 min-w-0 hud-input rounded-lg px-2 py-1 text-xs font-mono-num"
              />
            </div>
          </div>

          {/* Event Type */}
          <div className="hud-elevated rounded-xl p-2">
            <label
              htmlFor="filter-event-type"
              className="block text-[10px] mb-0.5 flex items-center gap-1"
              style={{ color: 'var(--text-muted)' }}
            >
              <Filter className="w-3 h-3 text-sky-400" aria-hidden="true" />
              סוג אירוע
            </label>
            <select
              id="filter-event-type"
              value={filters.eventType}
              onChange={(e) => onChange({ ...filters, eventType: e.target.value })}
              className="w-full hud-input rounded-lg px-2 py-1 text-xs"
            >
              <option value="">כל סוגי האירועים</option>
              {eventTypes.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.icon} {t.name}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div className="hud-elevated rounded-xl p-2">
            <label
              htmlFor="filter-location"
              className="block text-[10px] mb-0.5"
              style={{ color: 'var(--text-muted)' }}
            >
              מיקום
            </label>
            <select
              id="filter-location"
              value={filters.locationName}
              onChange={(e) => onChange({ ...filters, locationName: e.target.value })}
              className="w-full hud-input rounded-lg px-2 py-1 text-xs"
            >
              <option value="">כל המיקומים</option>
              {locations.map((loc) => (
                <option key={`${loc.zone}-${loc.name}`} value={loc.name}>
                  {loc.name} ({loc.zone})
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Row 3: Map controls OR Table free-text search */}
        {(showMapControls || showSearch) && (
          <div
            className="pt-2 border-t flex flex-wrap items-center justify-between gap-3"
            style={{ borderColor: 'var(--border-subtle)' }}
          >
            {showMapControls && (
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 w-full sm:w-auto flex-1">
                {/* Cluster Density Slider */}
                <div className="flex items-center gap-3 flex-1 min-w-[200px] max-w-md">
                  <span
                    className="text-xs font-medium flex items-center gap-1.5 shrink-0"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    <Layers className="w-4 h-4 text-sky-400" aria-hidden="true" />
                    צפיפות קיבוץ:
                  </span>
                  <input
                    type="range"
                    aria-label="צפיפות קיבוץ"
                    min={0}
                    max={120}
                    step={5}
                    value={clusterRadius}
                    onChange={(e) => onClusterRadiusChange?.(Number(e.target.value))}
                    className="flex-1 accent-sky-400 cursor-pointer"
                  />
                  <span className="text-xs font-mono-num w-12 text-left text-sky-400 font-semibold">
                    {clusterRadius === 0 ? 'ללא' : `${clusterRadius}px`}
                  </span>
                </div>

                {/* Heatmap Toggle */}
                <button
                  type="button"
                  onClick={onHeatmapToggle}
                  className={`touch-target px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer border ${
                    heatmapEnabled
                      ? 'bg-orange-500/20 border-orange-500 text-orange-400'
                      : 'hud-elevated hover:border-sky-400/50'
                  }`}
                >
                  <Flame
                    aria-hidden="true"
                    className={`w-4 h-4 ${heatmapEnabled ? 'text-orange-400' : ''}`}
                  />
                  <span>מפת חום</span>
                  <span
                    aria-hidden="true"
                    className={`w-2 h-2 rounded-full ${
                      heatmapEnabled ? 'bg-orange-400 animate-pulse' : 'bg-slate-500'
                    }`}
                  />
                </button>
              </div>
            )}

            {showSearch && (
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  aria-label="חיפוש חופשי באירועים"
                  value={filters.searchText}
                  onChange={(e) => onChange({ ...filters, searchText: e.target.value })}
                  placeholder="חיפוש חופשי (זיהוי, מיקום, מדווח, כוחות, הערות)..."
                  className="w-full hud-input rounded-xl py-2 pr-9 pl-3 text-xs sm:text-sm"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
