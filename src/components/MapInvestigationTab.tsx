import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Crosshair,
  Flame,
  Layers,
  ListFilter,
  Map as MapIcon,
  Maximize2,
  RotateCcw,
  Satellite,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  DatePreset,
  EventTypeItem,
  FilterState,
  LocationItem,
  MediaItem,
  SecurityEvent,
} from '../types';
import {
  DEFAULT_CENTER,
  formatDisplayDate,
  getEventTypeMeta,
  getMediaImageSources,
  getMediaVideoInfo,
  isVideoMedia,
} from '../utils';

interface MapInvestigationTabProps {
  events: SecurityEvent[];
  filteredEvents: SecurityEvent[];
  filters: FilterState;
  onFiltersChange: (next: FilterState) => void;
  eventTypes: EventTypeItem[];
  locations: LocationItem[];
  onSelectEvent: (ev: SecurityEvent) => void;
}

interface EventCluster {
  lat: number;
  lng: number;
  events: SecurityEvent[];
}

const QUICK_PRESETS: { id: DatePreset; label: string }[] = [
  { id: 'all', label: 'הכל' },
  { id: '24h', label: '24 שעות' },
  { id: '7d', label: '7 ימים' },
  { id: '30d', label: '30 ימים' },
];

export const MapInvestigationTab: React.FC<MapInvestigationTabProps> = ({
  events,
  filteredEvents,
  filters,
  onFiltersChange,
  eventTypes,
  locations,
  onSelectEvent,
}) => {
  const [clusterRadius, setClusterRadius] = useState<number>(45);
  const [heatmapEnabled, setHeatmapEnabled] = useState<boolean>(false);
  const [baseLayer, setBaseLayer] = useState<'satellite' | 'street'>('satellite');
  const [activeCluster, setActiveCluster] = useState<SecurityEvent[] | null>(null);
  const [popupEvent, setPopupEvent] = useState<SecurityEvent | null>(null);
  const [popupMediaIndex, setPopupMediaIndex] = useState<number>(0);
  const [mediaFallbackIdx, setMediaFallbackIdx] = useState<number>(0);
  const [popupPos, setPopupPos] = useState<{ x: number; y: number } | null>(null);

  const [feedOpen, setFeedOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [mapTelemetry, setMapTelemetry] = useState<{ lat: number; lng: number; zoom: number }>({
    lat: DEFAULT_CENTER[0],
    lng: DEFAULT_CENTER[1],
    zoom: 15,
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);

  const isNightFilter = filters.timeFrom === '22:00' && filters.timeTo === '04:00';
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

  const handleResetFilters = () => {
    onFiltersChange({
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

  // Initialize map with zoom at bottomleft so top HUD dock remains unobstructed
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 15,
      zoomControl: false,
    });

    L.control.zoom({ position: 'bottomleft' }).addTo(map);

    const markersGroup = L.layerGroup().addTo(map);
    markersLayerRef.current = markersGroup;
    mapRef.current = map;

    const syncTelemetry = () => {
      const c = map.getCenter();
      setMapTelemetry({ lat: c.lat, lng: c.lng, zoom: map.getZoom() });
    };

    map.on('click', () => {
      setPopupEvent(null);
      setFiltersOpen(false);
    });
    map.on('moveend zoomend', syncTelemetry);

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      heatLayerRef.current = null;
    };
  }, []);

  // Track floating popup position on map move/zoom
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !popupEvent) {
      setPopupPos(null);
      return;
    }

    const updatePosition = () => {
      const pt = map.latLngToContainerPoint([popupEvent.Lat, popupEvent.Lng]);
      setPopupPos({ x: pt.x, y: pt.y });
    };

    const initialPt = map.latLngToContainerPoint([popupEvent.Lat, popupEvent.Lng]);
    if (initialPt.y < 320) {
      map.panBy([0, -(340 - initialPt.y)], { animate: true });
    }
    updatePosition();

    map.on('move zoom', updatePosition);
    return () => {
      map.off('move zoom', updatePosition);
    };
  }, [popupEvent]);

  // Switch tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const url =
      baseLayer === 'satellite'
        ? 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
        : 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

    const attribution =
      baseLayer === 'satellite' ? 'Esri World Imagery' : 'OpenStreetMap';

    const layer = L.tileLayer(url, { attribution, maxZoom: 19 }).addTo(map);
    layer.bringToBack();
    tileLayerRef.current = layer;
  }, [baseLayer]);

  // Compute & render pixel clusters with tactical radar styling
  const renderClusters = useCallback(() => {
    const map = mapRef.current;
    const markersGroup = markersLayerRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();

    const threshold = clusterRadius === 0 ? 2 : clusterRadius;
    const clusters: { px: L.Point; items: SecurityEvent[] }[] = [];

    for (const ev of filteredEvents) {
      if (!Number.isFinite(ev.Lat) || !Number.isFinite(ev.Lng)) continue;
      const pt = map.latLngToContainerPoint([ev.Lat, ev.Lng]);

      let matched = false;
      for (const c of clusters) {
        if (pt.distanceTo(c.px) <= threshold) {
          c.items.push(ev);
          matched = true;
          break;
        }
      }
      if (!matched) {
        clusters.push({ px: pt, items: [ev] });
      }
    }

    const finalClusters: EventCluster[] = clusters.map((c) => {
      const avgLat = c.items.reduce((s, e) => s + e.Lat, 0) / c.items.length;
      const avgLng = c.items.reduce((s, e) => s + e.Lng, 0) / c.items.length;
      return { lat: avgLat, lng: avgLng, events: c.items };
    });

    for (const cluster of finalClusters) {
      if (cluster.events.length === 1) {
        const ev = cluster.events[0];
        const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
        const isSelected = popupEvent?.id === ev.id;

        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `
            <div style="position: relative; width: 38px; height: 38px; display: flex; align-items: center; justify-content: center;">
              ${
                isSelected
                  ? `<div class="hud-marker-ring" style="position: absolute; inset: 0; border-radius: 9999px; background: ${meta.color}; opacity: 0.6;"></div>`
                  : ''
              }
              <div style="
                position: relative;
                width: ${isSelected ? 38 : 34}px;
                height: ${isSelected ? 38 : 34}px;
                border-radius: 9999px;
                background: ${meta.color};
                border: 2.5px solid #ffffff;
                box-shadow: 0 0 ${isSelected ? '20px' : '12px'} ${meta.color}aa, 0 4px 12px rgba(0,0,0,0.65);
                display: flex;
                align-items: center;
                justify-content: center;
                font-size: ${isSelected ? 18 : 16}px;
                cursor: pointer;
                transition: transform 0.15s ease;
              " title="${ev.Event_Type}">${meta.icon}</div>
            </div>
          `,
          iconSize: [38, 38],
          iconAnchor: [19, 19],
        });

        const marker = L.marker([ev.Lat, ev.Lng], { icon });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setActiveCluster(null);
          setFiltersOpen(false);
          setPopupEvent(ev);
          setPopupMediaIndex(0);
          setMediaFallbackIdx(0);
        });
        marker.addTo(markersGroup);
      } else {
        const count = cluster.events.length;
        const size = count >= 50 ? 50 : count >= 10 ? 44 : 38;
        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `
            <div style="
              width: ${size}px;
              height: ${size}px;
              border-radius: 9999px;
              background: linear-gradient(135deg, #38bdf8, #0369a1);
              border: 2.5px solid #ffffff;
              box-shadow: 0 0 0 4px rgba(56,189,248,0.28), 0 0 18px rgba(14,165,233,0.55);
              display: flex;
              align-items: center;
              justify-content: center;
              color: #ffffff;
              font-weight: 800;
              font-family: 'JetBrains Mono', monospace;
              font-size: 14px;
              cursor: pointer;
            ">${count}</div>
          `,
          iconSize: [size, size],
          iconAnchor: [size / 2, size / 2],
        });

        const marker = L.marker([cluster.lat, cluster.lng], { icon });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setPopupEvent(null);
          setFiltersOpen(false);
          setActiveCluster(cluster.events);
        });
        marker.addTo(markersGroup);
      }
    }
  }, [filteredEvents, clusterRadius, eventTypes, popupEvent]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    renderClusters();
    map.on('zoomend moveend', renderClusters);
    return () => {
      map.off('zoomend moveend', renderClusters);
    };
  }, [renderClusters]);

  // Heatmap layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (heatLayerRef.current) {
      map.removeLayer(heatLayerRef.current);
      heatLayerRef.current = null;
    }

    if (heatmapEnabled && filteredEvents.length > 0) {
      const heatPoints: [number, number, number][] = filteredEvents
        .filter((e) => Number.isFinite(e.Lat) && Number.isFinite(e.Lng))
        .map((e) => [e.Lat, e.Lng, 0.95]);

      if (heatPoints.length > 0) {
        const layer = new (HeatLayer as unknown as new (
          latlngs: [number, number, number][],
          options?: Record<string, unknown>
        ) => L.Layer)(heatPoints, {
          radius: 32,
          blur: 22,
          maxZoom: 17,
          minOpacity: 0.4,
        });
        layer.addTo(map);
        heatLayerRef.current = layer;
      }
    }
  }, [heatmapEnabled, filteredEvents]);

  const focusEventOnMap = (ev: SecurityEvent) => {
    setActiveCluster(null);
    setFiltersOpen(false);
    setPopupEvent(ev);
    setPopupMediaIndex(0);
    setMediaFallbackIdx(0);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      setFeedOpen(false);
    }
    if (Number.isFinite(ev.Lat) && Number.isFinite(ev.Lng)) {
      mapRef.current?.setView([ev.Lat, ev.Lng], Math.max(mapRef.current.getZoom(), 16), {
        animate: true,
      });
    }
  };

  const stepSelectedEvent = (direction: -1 | 1) => {
    if (!popupEvent || filteredEvents.length === 0) return;
    const idx = filteredEvents.findIndex((e) => e.id === popupEvent.id);
    const nextIdx =
      idx === -1
        ? 0
        : (idx + direction + filteredEvents.length) % filteredEvents.length;
    focusEventOnMap(filteredEvents[nextIdx]);
  };

  const recenterMap = () => {
    const map = mapRef.current;
    if (!map) return;
    const valid = filteredEvents.filter((e) => Number.isFinite(e.Lat) && Number.isFinite(e.Lng));
    if (valid.length > 1) {
      const bounds = L.latLngBounds(valid.map((e) => [e.Lat, e.Lng] as [number, number]));
      map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16, animate: true });
    } else if (valid.length === 1) {
      map.setView([valid[0].Lat, valid[0].Lng], 16, { animate: true });
    } else {
      map.setView(DEFAULT_CENTER, 15, { animate: true });
    }
  };

  const renderPopupContent = (ev: SecurityEvent) => {
    const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
    const mediaList: MediaItem[] = ev.Media_JSON || [];
    const safeIdx = mediaList.length > 0 ? popupMediaIndex % mediaList.length : 0;
    const currentMedia = mediaList[safeIdx];
    const currentIndexInList = filteredEvents.findIndex((item) => item.id === ev.id);

    return (
      <>
        {/* Tactical Card Header */}
        <div
          className="px-3.5 py-2.5 flex items-start justify-between gap-2 border-b"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center text-base shrink-0 border"
              style={{
                backgroundColor: `${meta.color}24`,
                borderColor: `${meta.color}70`,
                boxShadow: `0 0 12px ${meta.color}30`,
              }}
            >
              {meta.icon}
            </span>
            <div className="min-w-0">
              <div className="text-sm font-extrabold truncate">{ev.Event_Type}</div>
              <div
                className="text-[11px] font-mono-num truncate"
                style={{ color: 'var(--text-secondary)' }}
              >
                {formatDisplayDate(ev.Event_Date)} • {ev.Event_Time}
                {ev.Location_Name ? ` • ${ev.Location_Name}` : ''}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPopupEvent(null)}
            className="touch-target p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer shrink-0 flex items-center justify-center"
            aria-label="סגור כרטיס אירוע"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Media Carousel */}
        {mediaList.length > 0 && currentMedia && (() => {
          const imgSources = getMediaImageSources(currentMedia);
          const activeImg = imgSources[mediaFallbackIdx];
          const vidInfo = getMediaVideoInfo(currentMedia);
          return (
            <div className="relative aspect-video bg-slate-950 overflow-hidden">
              {isVideoMedia(currentMedia) ? (
                vidInfo.videoUrl ? (
                  <video
                    key={vidInfo.videoUrl}
                    src={vidInfo.videoUrl}
                    muted
                    autoPlay
                    loop
                    playsInline
                    className="w-full h-full object-cover bg-black"
                  />
                ) : vidInfo.embedUrl ? (
                  <iframe
                    key={vidInfo.embedUrl}
                    src={vidInfo.embedUrl}
                    title={currentMedia.name || ev.Event_Type}
                    className="w-full h-full bg-black border-0"
                    allow="autoplay"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                    לא ניתן להציג סרטון
                  </div>
                )
              ) : activeImg ? (
                <img
                  key={activeImg}
                  src={activeImg}
                  referrerPolicy="no-referrer"
                  alt={currentMedia.name || ev.Event_Type}
                  className="w-full h-full object-cover"
                  onError={() => setMediaFallbackIdx((i) => i + 1)}
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-xs text-slate-400 p-3 text-center">
                  <span>תצוגה מקדימה אינה זמינה</span>
                  {(currentMedia.url || currentMedia.embedUrl) && (
                    <a
                      href={currentMedia.url || currentMedia.embedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-400 underline"
                    >
                      פתח קובץ בדרייב
                    </a>
                  )}
                </div>
              )}

              {mediaList.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaFallbackIdx(0);
                      setPopupMediaIndex((prev) => (prev - 1 + mediaList.length) % mediaList.length);
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition"
                    aria-label="מדיה קודמת"
                  >
                    <ChevronRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaFallbackIdx(0);
                      setPopupMediaIndex((prev) => (prev + 1) % mediaList.length);
                    }}
                    className="absolute left-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center cursor-pointer transition"
                    aria-label="מדיה הבאה"
                  >
                    <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/70 text-white text-[10px] font-mono-num">
                    {safeIdx + 1} / {mediaList.length}
                  </div>
                </>
              )}
            </div>
          );
        })()}

        {/* Telemetry + Summary + Stepper + Expand */}
        <div className="p-3 space-y-2.5">
          {ev.Identified && (
            <p
              className="text-xs line-clamp-2 leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {ev.Identified}
            </p>
          )}

          <div
            className="text-[11px] font-mono-num flex items-center justify-between gap-2 pt-1 border-t"
            style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-muted)' }}
          >
            <span>{ev.Lat.toFixed(4)}°N, {ev.Lng.toFixed(4)}°E</span>
            {ev.Reporter_Name && <span className="truncate">{ev.Reporter_Name}</span>}
          </div>

          <div className="flex items-center gap-2">
            {filteredEvents.length > 1 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => stepSelectedEvent(-1)}
                  aria-label="אירוע קודם"
                  className="touch-target px-2.5 py-2 rounded-xl hud-elevated hover:border-sky-400/50 text-xs font-bold cursor-pointer flex items-center justify-center"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-mono-num px-1" style={{ color: 'var(--text-muted)' }}>
                  {currentIndexInList >= 0 ? `${currentIndexInList + 1}/${filteredEvents.length}` : filteredEvents.length}
                </span>
                <button
                  type="button"
                  onClick={() => stepSelectedEvent(1)}
                  aria-label="אירוע הבא"
                  className="touch-target px-2.5 py-2 rounded-xl hud-elevated hover:border-sky-400/50 text-xs font-bold cursor-pointer flex items-center justify-center"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => onSelectEvent(ev)}
              className="touch-target flex-1 py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-lg shadow-sky-500/20"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>הרחב לפרטים מלאים</span>
            </button>
          </div>
        </div>
      </>
    );
  };

  return (
    <div className="relative">
      {/* Full-Bleed Floating Tactical Glass Map Stage */}
      <div className="relative rounded-2xl overflow-hidden hud-card hud-reticle h-[calc(100dvh-146px)] md:h-[calc(100dvh-154px)] min-h-[480px]">
        <div ref={mapContainerRef} className="w-full h-full z-10" />

        {/* Subtle Peripheral Radar Vignette */}
        <div className="absolute inset-0 z-[400] hud-map-vignette" />

        {/* TOP FLOATING TACTICAL DOCK */}
        <div className="absolute top-3 inset-x-3 z-[550] flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          {/* Quick Filter Pills + Advanced Popover Trigger */}
          <div className="pointer-events-auto flex items-center gap-1.5 max-w-full overflow-x-auto no-scrollbar hud-glass-panel rounded-2xl p-1.5">
            {QUICK_PRESETS.map((p) => {
              const active = filters.datePreset === p.id && !isNightFilter;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    onFiltersChange({
                      ...filters,
                      datePreset: p.id,
                      dateFrom: '',
                      dateTo: '',
                    })
                  }
                  className={`touch-target px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm shadow-sky-500/30'
                      : 'hover:bg-sky-500/10'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() =>
                onFiltersChange({
                  ...filters,
                  timeFrom: isNightFilter ? '00:00' : '22:00',
                  timeTo: isNightFilter ? '23:59' : '04:00',
                })
              }
              className={`touch-target px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                isNightFilter
                  ? 'bg-amber-400 text-slate-950 shadow-sm'
                  : 'hover:bg-sky-500/10'
              }`}
            >
              לילה
            </button>

            <div className="w-px h-5 bg-[var(--border-subtle)] mx-0.5 shrink-0" />

            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`touch-target px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                filtersOpen || activeFilterCount > 0
                  ? 'bg-sky-500/15 text-sky-400 border border-sky-400/40'
                  : 'hover:bg-sky-500/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>סינון</span>
              {activeFilterCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-sky-500 text-slate-950 text-[10px] font-mono-num font-extrabold">
                  {activeFilterCount}
                </span>
              )}
            </button>

            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label="אפס סינונים"
                title="אפס סינונים"
                className="touch-target p-1.5 rounded-xl hover:bg-red-500/15 text-red-400 transition cursor-pointer flex items-center justify-center shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Right/End Floating Map Controls */}
          <div className="pointer-events-auto flex items-center gap-1.5 flex-wrap">
            {/* Layer Switcher */}
            <div className="hud-glass-panel rounded-2xl p-1 flex items-center gap-1">
              <button
                type="button"
                onClick={() => setBaseLayer('satellite')}
                className={`touch-target px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  baseLayer === 'satellite' ? 'bg-sky-500 text-slate-950' : 'hover:bg-sky-500/10'
                }`}
              >
                <Satellite className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">לוויין</span>
              </button>
              <button
                type="button"
                onClick={() => setBaseLayer('street')}
                className={`touch-target px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  baseLayer === 'street' ? 'bg-sky-500 text-slate-950' : 'hover:bg-sky-500/10'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">מפה</span>
              </button>
            </div>

            {/* Heatmap Pill */}
            <button
              type="button"
              onClick={() => setHeatmapEnabled((v) => !v)}
              aria-pressed={heatmapEnabled}
              className={`touch-target px-3 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition hud-glass-panel ${
                heatmapEnabled ? 'border-orange-500 text-orange-400' : 'hover:border-sky-400/60'
              }`}
            >
              <Flame className={`w-3.5 h-3.5 ${heatmapEnabled ? 'text-orange-400' : ''}`} aria-hidden="true" />
              <span className="hidden sm:inline">חום</span>
              <span
                aria-hidden="true"
                className={`w-2 h-2 rounded-full ${
                  heatmapEnabled ? 'bg-orange-400 hud-live-dot' : 'bg-slate-500'
                }`}
              />
            </button>

            {/* Recenter Button */}
            <button
              type="button"
              onClick={recenterMap}
              aria-label="מרכז מפה על האירועים"
              title="מרכז מפה על האירועים"
              className="touch-target p-2 rounded-2xl hud-glass-panel hover:border-sky-400/60 transition cursor-pointer flex items-center justify-center"
            >
              <Crosshair className="w-4 h-4 text-sky-400" aria-hidden="true" />
            </button>

            {/* Live Glass Feed Drawer Toggle */}
            <button
              type="button"
              onClick={() => setFeedOpen((v) => !v)}
              aria-expanded={feedOpen}
              className={`touch-target px-3 py-2 rounded-2xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition hud-glass-panel ${
                feedOpen ? 'border-sky-400 text-sky-400' : 'hover:border-sky-400/60'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>יומן</span>
              <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-400 font-mono-num text-[11px]">
                {filteredEvents.length}
              </span>
            </button>
          </div>
        </div>

        {/* FLOATING ADVANCED FILTER POPOVER */}
        {filtersOpen && (
          <div
            className="absolute top-[64px] right-3 left-3 sm:left-auto sm:w-[440px] z-[660] hud-glass-panel hud-reticle rounded-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-extrabold flex items-center gap-1.5">
                <SlidersHorizontal className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                סינון טקטי ובקרת שכבות
              </span>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                aria-label="סגור חלון סינון"
                className="touch-target p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="map-date-from" className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  מתאריך
                </label>
                <input
                  id="map-date-from"
                  type="date"
                  value={filters.dateFrom}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, datePreset: 'custom', dateFrom: e.target.value })
                  }
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="map-date-to" className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  עד תאריך
                </label>
                <input
                  id="map-date-to"
                  type="date"
                  value={filters.dateTo}
                  onChange={(e) =>
                    onFiltersChange({ ...filters, datePreset: 'custom', dateTo: e.target.value })
                  }
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="map-time-from" className="block text-[11px] mb-1 flex items-center gap-1" style={{ color: 'var(--text-muted)' }}>
                  משעה {crossesMidnight && <span className="text-amber-400">(חוצה חצות)</span>}
                </label>
                <input
                  id="map-time-from"
                  type="time"
                  value={filters.timeFrom}
                  onChange={(e) => onFiltersChange({ ...filters, timeFrom: e.target.value })}
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
              <div>
                <label htmlFor="map-time-to" className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  עד שעה
                </label>
                <input
                  id="map-time-to"
                  type="time"
                  value={filters.timeTo}
                  onChange={(e) => onFiltersChange({ ...filters, timeTo: e.target.value })}
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs font-mono-num"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="map-event-type" className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  סוג אירוע
                </label>
                <select
                  id="map-event-type"
                  value={filters.eventType}
                  onChange={(e) => onFiltersChange({ ...filters, eventType: e.target.value })}
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs"
                >
                  <option value="">כל סוגי האירועים</option>
                  {eventTypes.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.icon} {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="map-location" className="block text-[11px] mb-1" style={{ color: 'var(--text-muted)' }}>
                  מיקום
                </label>
                <select
                  id="map-location"
                  value={filters.locationName}
                  onChange={(e) => onFiltersChange({ ...filters, locationName: e.target.value })}
                  className="w-full hud-input rounded-xl px-2.5 py-1.5 text-xs"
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

            {/* Cluster Density Slider */}
            <div className="pt-2 border-t flex items-center gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-medium flex items-center gap-1.5 shrink-0" style={{ color: 'var(--text-secondary)' }}>
                <Layers className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                קיבוץ נקודות:
              </span>
              <input
                type="range"
                aria-label="צפיפות קיבוץ"
                min={0}
                max={120}
                step={5}
                value={clusterRadius}
                onChange={(e) => setClusterRadius(Number(e.target.value))}
                className="flex-1 accent-sky-400 cursor-pointer"
              />
              <span className="text-xs font-mono-num w-11 text-left text-sky-400 font-bold">
                {clusterRadius === 0 ? 'ללא' : `${clusterRadius}px`}
              </span>
            </div>
          </div>
        )}

        {/* FLOATING GLASS EVENT FEED DRAWER */}
        {feedOpen && (
          <aside
            aria-label="יומן אירועים צף"
            className="absolute top-[64px] bottom-3 right-3 left-3 md:left-auto md:w-80 z-[600] hud-glass-panel hud-reticle rounded-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-3.5 py-2.5 border-b flex items-center justify-between gap-2 shrink-0"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <div className="flex items-center gap-2 text-xs font-extrabold">
                <span className="w-2 h-2 rounded-full bg-emerald-400 hud-live-dot" aria-hidden="true" />
                <span>יומן שו"ב ({filteredEvents.length}/{events.length})</span>
              </div>
              <button
                type="button"
                onClick={() => setFeedOpen(false)}
                aria-label="כווץ יומן אירועים"
                className="touch-target p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Instant Search inside Feed */}
            <div className="p-2.5 border-b shrink-0" style={{ borderColor: 'var(--border-subtle)' }}>
              <div className="relative">
                <Search
                  aria-hidden="true"
                  className="w-3.5 h-3.5 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  aria-label="חיפוש מהיר ביומן"
                  value={filters.searchText}
                  onChange={(e) => onFiltersChange({ ...filters, searchText: e.target.value })}
                  placeholder="חיפוש מהיר (מיקום, מדווח, תיאור)..."
                  className="w-full hud-input rounded-xl py-1.5 pr-8 pl-3 text-xs"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredEvents.length === 0 ? (
                <div className="p-8 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                  לא נמצאו אירועים בסינון הנוכחי
                </div>
              ) : (
                filteredEvents.map((ev) => {
                  const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
                  const isSelected = popupEvent?.id === ev.id;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => focusEventOnMap(ev)}
                      className={`w-full px-3.5 py-2.5 text-right transition cursor-pointer flex items-start gap-2.5 ${
                        isSelected ? 'bg-sky-500/18' : 'hover:bg-sky-500/8'
                      }`}
                      style={{
                        borderRight: isSelected ? `3px solid ${meta.color}` : '3px solid transparent',
                      }}
                    >
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-sm shrink-0 border mt-0.5"
                        style={{
                          backgroundColor: `${meta.color}22`,
                          borderColor: `${meta.color}55`,
                        }}
                      >
                        {meta.icon}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">{ev.Event_Type}</span>
                          <span className="text-[11px] font-mono-num shrink-0" style={{ color: 'var(--text-muted)' }}>
                            {ev.Event_Time}
                          </span>
                        </div>
                        <div className="text-xs truncate font-medium" style={{ color: 'var(--text-secondary)' }}>
                          {ev.Location_Name || 'ללא מיקום'}
                        </div>
                        <div className="flex items-center justify-between text-[11px] font-mono-num" style={{ color: 'var(--text-muted)' }}>
                          <span>{formatDisplayDate(ev.Event_Date)}</span>
                          {ev.Media_JSON.length > 0 && (
                            <span className="text-sky-400 font-semibold">📷 {ev.Media_JSON.length}</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>
        )}

        {/* TELEMETRY COORDINATES BAR (Bottom Right on Desktop/Tablet when feed is closed or left of feed) */}
        <div
          className={`hidden md:flex absolute bottom-3 z-[500] items-center gap-3 px-3 py-1.5 rounded-xl hud-glass-panel text-[11px] font-mono-num pointer-events-none transition-all ${
            feedOpen ? 'right-[344px]' : 'right-3'
          }`}
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>{mapTelemetry.lat.toFixed(4)}°N</span>
          <span>{mapTelemetry.lng.toFixed(4)}°E</span>
          <span className="text-sky-400 font-bold">Z{mapTelemetry.zoom}</span>
        </div>

        {/* DESKTOP & TABLET FLOATING EVENT BUBBLE */}
        {popupEvent && popupPos && (() => {
          const containerWidth = mapContainerRef.current?.clientWidth || 800;
          const rightReserve = feedOpen && containerWidth >= 768 ? 344 : 12;
          const maxLeft = Math.max(175, containerWidth - rightReserve - 175);
          const clampedLeft = Math.max(175, Math.min(maxLeft, popupPos.x));
          const placeBelow = popupPos.y < 320;

          return (
            <div
              className="hidden md:block absolute z-[650] w-[335px] max-h-[calc(100%-84px)] overflow-y-auto hud-glass-panel hud-reticle rounded-2xl"
              style={{
                left: `${clampedLeft}px`,
                top: `${popupPos.y}px`,
                transform: placeBelow ? 'translate(-50%, 24px)' : 'translate(-50%, calc(-100% - 24px))',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {renderPopupContent(popupEvent)}
            </div>
          );
        })()}

        {/* FLOATING CLUSTER LIST PANEL */}
        {activeCluster && activeCluster.length > 0 && (
          <div
            className="absolute bottom-3 right-3 left-3 sm:left-auto sm:w-96 max-h-[65%] z-[620] hud-glass-panel hud-reticle rounded-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="px-4 py-3 flex items-center justify-between border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-sm font-bold">
                אירועים במוקד ({activeCluster.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveCluster(null)}
                className="touch-target p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer flex items-center justify-center"
                aria-label="סגור רשימת מוקד"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {activeCluster.map((ev) => {
                const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => focusEventOnMap(ev)}
                    className="w-full px-4 py-3 flex items-center justify-between gap-3 text-right hover:bg-sky-500/15 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-8 h-8 rounded-lg flex items-center justify-center text-base shrink-0 border"
                        style={{
                          backgroundColor: `${meta.color}22`,
                          borderColor: `${meta.color}66`,
                        }}
                      >
                        {meta.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{ev.Event_Type}</div>
                        {ev.Location_Name && (
                          <div
                            className="text-xs truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {ev.Location_Name}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      className="text-left text-xs font-mono-num shrink-0 space-y-0.5"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      <div className="flex items-center justify-end gap-1">
                        <span>{formatDisplayDate(ev.Event_Date)}</span>
                        <Calendar className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        <span>{ev.Event_Time}</span>
                        <Clock className="w-3 h-3 text-sky-400" aria-hidden="true" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* MOBILE FLOATING BOTTOM SHEET FOR SELECTED EVENT */}
      {popupEvent && (
        <div
          className="md:hidden fixed inset-x-2 bottom-[76px] z-[850] hud-glass-panel hud-reticle rounded-2xl overflow-hidden max-h-[62dvh] overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {renderPopupContent(popupEvent)}
        </div>
      )}
    </div>
  );
};
