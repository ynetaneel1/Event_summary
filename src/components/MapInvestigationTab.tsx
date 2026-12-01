import React, { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet.heat';
import { Calendar, Clock, Map as MapIcon, Satellite, X } from 'lucide-react';
import type {
  EventTypeItem,
  FilterState,
  LocationItem,
  SecurityEvent,
} from '../types';
import {
  DEFAULT_CENTER,
  formatDisplayDate,
  getEventTypeMeta,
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

    return () => {
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
      heatLayerRef.current = null;
    };
  }, []);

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
        marker.on('click', () => {
          setActiveCluster(null);
          onSelectEvent(ev);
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
        marker.on('click', () => {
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
        .map((e) => [e.Lat, e.Lng, 0.85]);

      const LWithHeat = L as unknown as {
        heatLayer: (
          latlngs: [number, number, number][],
          options?: Record<string, unknown>
        ) => L.Layer;
      };

      if (typeof LWithHeat.heatLayer === 'function') {
        const layer = LWithHeat.heatLayer(heatPoints, {
          radius: 28,
          blur: 18,
          maxZoom: 17,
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
                    onClick={() => onSelectEvent(ev)}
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
