import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { HeatLayer } from 'leaflet.heat';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Map as MapIcon,
  Maximize2,
  Satellite,
  X,
} from 'lucide-react';
import type {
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
import { FilterToolbar } from './FilterToolbar';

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

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.Layer | null>(null);

  // Initialize map
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 15,
      zoomControl: true,
    });

    const markersGroup = L.layerGroup().addTo(map);
    markersLayerRef.current = markersGroup;
    mapRef.current = map;

    map.on('click', () => {
      setPopupEvent(null);
    });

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
    if (initialPt.y < 300) {
      map.panBy([0, -(320 - initialPt.y)], { animate: true });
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

  // Compute & render pixel clusters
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

        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `
            <div style="
              width: 34px;
              height: 34px;
              border-radius: 9999px;
              background: ${meta.color};
              border: 2.5px solid #ffffff;
              box-shadow: 0 3px 10px rgba(0,0,0,0.55);
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 16px;
              cursor: pointer;
            " title="${ev.Event_Type}">${meta.icon}</div>
          `,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        });

        const marker = L.marker([ev.Lat, ev.Lng], { icon });
        marker.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          setActiveCluster(null);
          setPopupEvent(ev);
          setPopupMediaIndex(0);
          setMediaFallbackIdx(0);
        });
        marker.addTo(markersGroup);
      } else {
        const count = cluster.events.length;
        const size = count >= 50 ? 48 : count >= 10 ? 42 : 38;
        const icon = L.divIcon({
          className: 'custom-div-icon',
          html: `
            <div style="
              width: ${size}px;
              height: ${size}px;
              border-radius: 9999px;
              background: linear-gradient(135deg, #0ea5e9, #0284c7);
              border: 3px solid #ffffff;
              box-shadow: 0 0 0 4px rgba(14,165,233,0.35), 0 4px 12px rgba(0,0,0,0.6);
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
          setActiveCluster(cluster.events);
        });
        marker.addTo(markersGroup);
      }
    }
  }, [filteredEvents, clusterRadius, eventTypes, onSelectEvent]);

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

  return (
    <div className="space-y-3">
      <FilterToolbar
        filters={filters}
        onChange={onFiltersChange}
        eventTypes={eventTypes}
        locations={locations}
        filteredCount={filteredEvents.length}
        totalCount={events.length}
        showMapControls
        clusterRadius={clusterRadius}
        onClusterRadiusChange={setClusterRadius}
        heatmapEnabled={heatmapEnabled}
        onHeatmapToggle={() => setHeatmapEnabled((v) => !v)}
      />

      <div
        className="relative rounded-2xl overflow-hidden hud-card"
        style={{ height: 'calc(100vh - 290px)', minHeight: '460px' }}
      >
        <div ref={mapContainerRef} className="w-full h-full z-10" />

        {/* Base layer switcher (Satellite / Street) */}
        <div className="absolute top-3 left-3 z-[500] flex items-center gap-1 hud-card rounded-xl p-1">
          <button
            type="button"
            onClick={() => setBaseLayer('satellite')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              baseLayer === 'satellite' ? 'bg-sky-500 text-slate-950' : ''
            }`}
          >
            <Satellite className="w-3.5 h-3.5" />
            <span>לוויין</span>
          </button>
          <button
            type="button"
            onClick={() => setBaseLayer('street')}
            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              baseLayer === 'street' ? 'bg-sky-500 text-slate-950' : ''
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>מפה</span>
          </button>
        </div>

        {/* Floating Event Bubble Popup */}
        {popupEvent && popupPos && (() => {
          const meta = getEventTypeMeta(popupEvent.Event_Type, eventTypes);
          const mediaList: MediaItem[] = popupEvent.Media_JSON || [];
          const safeIdx = mediaList.length > 0 ? popupMediaIndex % mediaList.length : 0;
          const currentMedia = mediaList[safeIdx];
          const containerWidth = mapContainerRef.current?.clientWidth || 800;
          const clampedLeft = Math.max(170, Math.min(containerWidth - 170, popupPos.x));

          return (
            <div
              className="absolute z-[650] w-[310px] sm:w-[340px] hud-card rounded-2xl shadow-2xl overflow-hidden border"
              style={{
                left: `${clampedLeft}px`,
                top: `${popupPos.y}px`,
                transform: 'translate(-50%, calc(-100% - 22px))',
                borderColor: 'var(--border-color)',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Header */}
              <div
                className="px-3.5 py-2.5 flex items-start justify-between gap-2 border-b"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <div className="flex items-center gap-2 min-w-0">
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
                    <div className="text-sm font-bold truncate">{popupEvent.Event_Type}</div>
                    <div
                      className="text-[11px] font-mono-num truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      {formatDisplayDate(popupEvent.Event_Date)} • {popupEvent.Event_Time}
                      {popupEvent.Location_Name ? ` • ${popupEvent.Location_Name}` : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPopupEvent(null)}
                  className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer shrink-0"
                  aria-label="סגור בועת אירוע"
                >
                  <X className="w-4 h-4" />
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
                          title={currentMedia.name || popupEvent.Event_Type}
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
                        alt={currentMedia.name || popupEvent.Event_Type}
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
                        onClick={() =>
                          { setMediaFallbackIdx(0); setPopupMediaIndex((prev) => (prev - 1 + mediaList.length) % mediaList.length); }
                        }
                        className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition"
                        aria-label="מדיה קודמת"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          { setMediaFallbackIdx(0); setPopupMediaIndex((prev) => (prev + 1) % mediaList.length); }
                        }
                        className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center cursor-pointer transition"
                        aria-label="מדיה הבאה"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-mono-num">
                        {safeIdx + 1} / {mediaList.length}
                      </div>
                    </>
                  )}
                  </div>
                );
              })()}

              {/* Summary + Expand Button */}
              <div className="p-3 space-y-2.5">
                {popupEvent.Identified && (
                  <p
                    className="text-xs line-clamp-2 leading-relaxed"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {popupEvent.Identified}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onSelectEvent(popupEvent)}
                  className="w-full py-2 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                  <span>הרחב לפרטים מלאים</span>
                </button>
              </div>
            </div>
          );
        })()}

        {/* Floating Cluster List Panel */}
        {activeCluster && activeCluster.length > 0 && (
          <div className="absolute bottom-3 right-3 left-3 sm:left-auto sm:w-96 max-h-[65%] z-[600] hud-card rounded-2xl flex flex-col overflow-hidden shadow-2xl">
            <div
              className="px-4 py-3 flex items-center justify-between border-b"
              style={{ borderColor: 'var(--border-subtle)' }}
            >
              <span className="text-sm font-bold">
                אירועים בקבוצה ({activeCluster.length})
              </span>
              <button
                type="button"
                onClick={() => setActiveCluster(null)}
                className="p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer"
                aria-label="סגור רשימת קבוצה"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-y-auto divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {activeCluster.map((ev) => {
                const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setActiveCluster(null);
                      setPopupEvent(ev);
                      setPopupMediaIndex(0);
                      setMediaFallbackIdx(0);
                      mapRef.current?.panTo([ev.Lat, ev.Lng], { animate: true });
                    }}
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
                        <Calendar className="w-3 h-3 text-sky-400" />
                      </div>
                      <div className="flex items-center justify-end gap-1">
                        <span>{ev.Event_Time}</span>
                        <Clock className="w-3 h-3 text-sky-400" />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
