import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  Box,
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
import { EventTypeIcon } from './EventTypeIcon';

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

function getEventGlyphSvg(eventType: string, color: string): string {
  const t = (eventType || '').toLowerCase();
  if (t.includes('חשוד') || t.includes('חדיר') || t.includes('פריצ') || t.includes('חריג')) {
    return `<path d="M20 11.5L26.5 23H13.5L20 11.5Z" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="19.5" r="1.2" fill="${color}"/>`;
  }
  if (t.includes('רכב') || t.includes('תנוע')) {
    return `<rect x="13.5" y="14.5" width="13" height="7" rx="2" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="16.2" cy="22.5" r="1.4" fill="${color}"/><circle cx="23.8" cy="22.5" r="1.4" fill="${color}"/><path d="M15.5 14.5L17 11.8H23L24.5 14.5" fill="none" stroke="${color}" stroke-width="1.6"/>`;
  }
  if (t.includes('תצפית') || t.includes('מצלמ') || t.includes('זיהוי')) {
    return `<path d="M12.5 18C14.5 14.5 17.2 13 20 13C22.8 13 25.5 14.5 27.5 18C25.5 21.5 22.8 23 20 23C17.2 23 14.5 21.5 12.5 18Z" fill="none" stroke="${color}" stroke-width="1.8"/><circle cx="20" cy="18" r="2.2" fill="${color}"/>`;
  }
  if (t.includes('סיור') || t.includes('שגר') || t.includes('בדיק')) {
    return `<path d="M20 11.5L25.5 13.8V18.2C25.5 21.4 23.1 24.1 20 25.2C16.9 24.1 14.5 21.4 14.5 18.2V13.8L20 11.5Z" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/><path d="M17.8 18.2L19.4 19.8L22.5 16.6" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  if (t.includes('תקל') || t.includes('גדר') || t.includes('חשמל') || t.includes('תשתית')) {
    return `<path d="M21 11.5L15.5 19H20L19 25L24.5 17.5H20L21 11.5Z" fill="${color}"/>`;
  }
  return `<polygon points="20,12 26,18 20,24 14,18" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/><circle cx="20" cy="18" r="1.8" fill="${color}"/>`;
}

function getZoomScale(zoom: number, isCompact: boolean): number {
  const base = zoom <= 13 ? 0.78 : zoom <= 14.4 ? 0.88 : zoom <= 15.5 ? 1.0 : 1.12;
  return isCompact ? base * 0.88 : base;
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
  const [is3D, setIs3D] = useState<boolean>(true);
  const [terrainExaggeration, setTerrainExaggeration] = useState<number>(3.5);
  const [bearingAngle, setBearingAngle] = useState<number>(-15);
  const [pitchAngle, setPitchAngle] = useState<number>(62);
  const [show3DControls, setShow3DControls] = useState<boolean>(false);
  const [mapReady, setMapReady] = useState<boolean>(false);
  const [activeCluster, setActiveCluster] = useState<SecurityEvent[] | null>(null);
  const [popupEvent, setPopupEvent] = useState<SecurityEvent | null>(null);
  const [popupMediaIndex, setPopupMediaIndex] = useState<number>(0);
  const [mediaFallbackIdx, setMediaFallbackIdx] = useState<number>(0);
  const [popupPos, setPopupPos] = useState<{ x: number; y: number } | null>(null);

  const [feedOpen, setFeedOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [filtersOpen, setFiltersOpen] = useState<boolean>(false);
  const [mapTelemetry, setMapTelemetry] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    pitch: number;
    elevation: number | null;
  }>({
    lat: DEFAULT_CENTER[0],
    lng: DEFAULT_CENTER[1],
    zoom: 14.3,
    pitch: 62,
    elevation: null,
  });

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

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

  // Initialize 2.5D / 3D Terrain MapLibre GL JS
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      center: [DEFAULT_CENTER[1], DEFAULT_CENTER[0]],
      zoom: 14.3,
      pitch: 62,
      bearing: -15,
      maxPitch: 80,
      dragRotate: true,
      touchPitch: true,
      touchZoomRotate: true,
      style: {
        version: 8,
        sky: {
          'sky-color': '#0b1628',
          'sky-horizon-blend': 0.5,
          'horizon-color': '#1e3a5f',
          'horizon-fog-blend': 0.5,
          'fog-color': '#0b1320',
          'fog-ground-blend': 0.35,
        },
        sources: {
          satellite: {
            type: 'raster',
            tiles: ['https://mt1.google.com/vt/lyrs=y&hl=he&x={x}&y={y}&z={z}'],
            tileSize: 256,
            maxzoom: 20,
            attribution: 'Google Satellite',
          },
          street: {
            type: 'raster',
            tiles: ['https://mt1.google.com/vt/lyrs=m&hl=he&x={x}&y={y}&z={z}'],
            tileSize: 256,
            maxzoom: 20,
            attribution: 'Google Maps',
          },
          terrainDem: {
            type: 'raster-dem',
            tiles: [
              'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
            ],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
          hillshadeDem: {
            type: 'raster-dem',
            tiles: [
              'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png',
            ],
            encoding: 'terrarium',
            tileSize: 256,
            maxzoom: 15,
          },
        },
        terrain: {
          source: 'terrainDem',
          exaggeration: 3.5,
        },
        layers: [
          {
            id: 'satellite-layer',
            type: 'raster',
            source: 'satellite',
            layout: { visibility: 'visible' },
          },
          {
            id: 'street-layer',
            type: 'raster',
            source: 'street',
            layout: { visibility: 'none' },
          },
          {
            id: 'hillshade-layer',
            type: 'hillshade',
            source: 'hillshadeDem',
            layout: { visibility: 'visible' },
            paint: {
              'hillshade-exaggeration': 0.65,
              'hillshade-shadow-color': '#030712',
              'hillshade-highlight-color': '#fef3c7',
              'hillshade-accent-color': '#0f172a',
              'hillshade-illumination-anchor': 'map',
              'hillshade-illumination-direction': 315,
            },
          },
        ],
      },
    });

    map.addControl(
      new maplibregl.NavigationControl({ visualizePitch: true }),
      'bottom-left'
    );

    const syncTelemetry = () => {
      const c = map.getCenter();
      const p = Math.round(map.getPitch());
      const b = Math.round(((map.getBearing() % 360) + 360) % 360);
      let elev: number | null = null;
      try {
        const rawElev = map.queryTerrainElevation([c.lng, c.lat]);
        const exag = map.getTerrain()?.exaggeration || 1;
        if (typeof rawElev === 'number' && Number.isFinite(rawElev)) {
          elev = Math.round(rawElev / exag);
        }
      } catch {
        elev = null;
      }
      setMapTelemetry({
        lat: c.lat,
        lng: c.lng,
        zoom: Math.round(map.getZoom() * 10) / 10,
        pitch: p,
        elevation: elev,
      });
      setPitchAngle(p);
      setBearingAngle(b);
    };

    map.on('load', () => {
      try {
        map.setTerrain({ source: 'terrainDem', exaggeration: 3.5 });
      } catch {
        // Fallback cleanly if WebGL terrain is unavailable on older devices
      }

      map.addSource('events-heat', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });

      map.addLayer({
        id: 'events-heatmap-layer',
        type: 'heatmap',
        source: 'events-heat',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': 1,
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 10, 1, 17, 2.6],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 10, 18, 17, 42],
          'heatmap-opacity': 0.78,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(56, 189, 248, 0)',
            0.25,
            'rgba(56, 189, 248, 0.55)',
            0.55,
            'rgba(245, 158, 11, 0.78)',
            0.85,
            'rgba(239, 68, 68, 0.92)',
            1,
            '#ffffff',
          ],
        },
      });

      setMapReady(true);
      syncTelemetry();
    });

    map.on('click', () => {
      setPopupEvent(null);
      setFiltersOpen(false);
      setShow3DControls(false);
    });
    map.on('moveend', syncTelemetry);
    map.on('zoomend', syncTelemetry);
    map.on('pitchend', syncTelemetry);
    map.on('rotateend', syncTelemetry);

    mapRef.current = map;

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      map.remove();
      mapRef.current = null;
      setMapReady(false);
    };
  }, []);

  // Update 3D terrain depth/exaggeration & hillshade relief live
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    if (is3D) {
      try {
        map.setTerrain({ source: 'terrainDem', exaggeration: terrainExaggeration });
        if (map.getLayer('hillshade-layer')) {
          map.setLayoutProperty('hillshade-layer', 'visibility', 'visible');
          const shadeIntensity = Math.min(1, 0.35 + (terrainExaggeration - 1) * 0.085);
          map.setPaintProperty('hillshade-layer', 'hillshade-exaggeration', shadeIntensity);
        }
        map.triggerRepaint();
      } catch {
        // Ignore if unsupported
      }
    } else if (map.getLayer('hillshade-layer')) {
      map.setLayoutProperty('hillshade-layer', 'visibility', 'none');
    }
  }, [terrainExaggeration, is3D, mapReady]);

  // Toggle 2D / 2.5D Terrain
  const toggle3DMode = () => {
    const map = mapRef.current;
    const next = !is3D;
    setIs3D(next);
    if (!map) return;

    if (next) {
      try {
        map.setTerrain({ source: 'terrainDem', exaggeration: terrainExaggeration });
      } catch {
        // Ignore if unsupported
      }
      setPitchAngle(58);
      map.easeTo({ pitch: 58, bearing: -15, duration: 550 });
    } else {
      map.setTerrain(null);
      setPitchAngle(0);
      setBearingAngle(0);
      setShow3DControls(false);
      map.easeTo({ pitch: 0, bearing: 0, duration: 450 });
    }
  };

  // Track floating popup position on map move/zoom/pitch
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !popupEvent) {
      setPopupPos(null);
      return;
    }

    const updatePosition = () => {
      const pt = map.project([popupEvent.Lng, popupEvent.Lat]);
      setPopupPos({ x: pt.x, y: pt.y });
    };

    const initialPt = map.project([popupEvent.Lng, popupEvent.Lat]);
    if (initialPt.y < 320) {
      map.panBy([0, -(340 - initialPt.y)], { duration: 350 });
    }
    updatePosition();

    map.on('move', updatePosition);
    map.on('zoom', updatePosition);
    map.on('pitch', updatePosition);
    map.on('rotate', updatePosition);
    return () => {
      map.off('move', updatePosition);
      map.off('zoom', updatePosition);
      map.off('pitch', updatePosition);
      map.off('rotate', updatePosition);
    };
  }, [popupEvent]);

  // Switch satellite / street layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setLayoutProperty(
      'satellite-layer',
      'visibility',
      baseLayer === 'satellite' ? 'visible' : 'none'
    );
    map.setLayoutProperty(
      'street-layer',
      'visibility',
      baseLayer === 'street' ? 'visible' : 'none'
    );
  }, [baseLayer, mapReady]);

  // Update WebGL Heatmap data & visibility
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const src = map.getSource('events-heat') as maplibregl.GeoJSONSource | undefined;
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: filteredEvents
          .filter((e) => Number.isFinite(e.Lat) && Number.isFinite(e.Lng))
          .map((e) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [e.Lng, e.Lat] },
            properties: {},
          })),
      });
    }
    if (map.getLayer('events-heatmap-layer')) {
      map.setLayoutProperty(
        'events-heatmap-layer',
        'visibility',
        heatmapEnabled ? 'visible' : 'none'
      );
    }
  }, [heatmapEnabled, filteredEvents, mapReady]);

  // Compute & render pixel clusters with zoom-responsive Tactical SVG Pins
  const renderClusters = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const threshold = clusterRadius === 0 ? 2 : clusterRadius;
    const clusters: { px: maplibregl.Point; items: SecurityEvent[] }[] = [];

    for (const ev of filteredEvents) {
      if (!Number.isFinite(ev.Lat) || !Number.isFinite(ev.Lng)) continue;
      const pt = map.project([ev.Lng, ev.Lat]);

      let matched = false;
      for (const c of clusters) {
        if (pt.dist(c.px) <= threshold) {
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

    const currentZoom = map.getZoom();
    const isCompactViewport = (mapContainerRef.current?.clientWidth || 1000) < 640;
    const scale = getZoomScale(currentZoom, isCompactViewport);

    for (const cluster of finalClusters) {
      if (cluster.events.length === 1) {
        const ev = cluster.events[0];
        const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
        const isSelected = popupEvent?.id === ev.id;
        const pinScale = isSelected ? scale * 1.18 : scale;
        const pinW = Math.round((meta.pngDataUrl ? 38 : 34) * pinScale);
        const pinH = Math.round((meta.pngDataUrl ? 48 : 42) * pinScale);

        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', `${ev.Event_Type} — ${ev.Location_Name || ''}`);
        el.style.cssText = `width:${pinW}px;height:${pinH}px;background:transparent;border:0;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center;`;
        const pinVisualHtml = meta.pngDataUrl
          ? `<img src="${meta.pngDataUrl}" alt="" draggable="false" style="position:relative;width:${pinW}px;height:${pinH}px;object-fit:contain;filter:drop-shadow(0 4px ${isSelected ? '12px' : '7px'} ${meta.color}99);" />`
          : (() => {
              const glyph = getEventGlyphSvg(ev.Event_Type, isSelected ? '#ffffff' : meta.color);
              return `<svg viewBox="0 0 40 48" width="${pinW}" height="${pinH}" style="position:relative;filter:drop-shadow(0 4px ${isSelected ? '12px' : '7px'} ${meta.color}99);overflow:visible;">
                <path
                  d="M20 2C11.16 2 4 9.16 4 18C4 28.5 16.5 41.2 19.2 44.1C19.63 44.56 20.37 44.56 20.8 44.1C23.5 41.2 36 28.5 36 18C36 9.16 28.84 2 20 2Z"
                  fill="${isSelected ? meta.color : '#09111e'}"
                  stroke="${isSelected ? '#ffffff' : meta.color}"
                  stroke-width="2.4"
                />
                <circle cx="20" cy="18" r="11.5" fill="${isSelected ? 'rgba(9,17,30,0.38)' : 'rgba(255,255,255,0.03)'}" stroke="${isSelected ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.12)'}" stroke-width="0.9"/>
                ${glyph}
              </svg>`;
            })();

        el.innerHTML = `
          <div style="position:relative;width:${pinW}px;height:${pinH}px;display:flex;align-items:center;justify-content:center;" title="${ev.Event_Type}">
            ${
              isSelected
                ? `<div class="hud-marker-ring" style="position:absolute;top:${Math.round(pinW * 0.08)}px;left:50%;width:${pinW}px;height:${pinW}px;margin-left:-${Math.round(pinW / 2)}px;border-radius:9999px;background:${meta.color};opacity:0.55;"></div>`
                : ''
            }
            ${pinVisualHtml}
          </div>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          setActiveCluster(null);
          setFiltersOpen(false);
          setPopupEvent(ev);
          setPopupMediaIndex(0);
          setMediaFallbackIdx(0);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
          .setLngLat([ev.Lng, ev.Lat])
          .addTo(map);
        markersRef.current.push(marker);
      } else {
        const count = cluster.events.length;
        const baseSize = count >= 50 ? 46 : count >= 10 ? 40 : 35;
        const size = Math.round(baseSize * scale);

        const el = document.createElement('button');
        el.type = 'button';
        el.setAttribute('aria-label', `קבוצה של ${count} אירועים`);
        el.style.cssText = `width:${size}px;height:${size}px;background:transparent;border:0;padding:0;cursor:pointer;display:flex;align-items:center;justify-content:center;`;
        el.innerHTML = `
          <svg viewBox="0 0 44 44" width="${size}" height="${size}" style="filter:drop-shadow(0 0 12px rgba(56,189,248,0.55));">
            <circle cx="22" cy="22" r="20" fill="#09111e" fill-opacity="0.92" stroke="#38bdf8" stroke-width="2"/>
            <circle cx="22" cy="22" r="16" fill="none" stroke="rgba(56,189,248,0.45)" stroke-width="1.5" stroke-dasharray="6 4"/>
            <text x="22" y="22.5" text-anchor="middle" dominant-baseline="central" fill="#f8fafc" font-family="'JetBrains Mono', monospace" font-weight="800" font-size="${count >= 100 ? 11 : 13}">${count}</text>
          </svg>
        `;

        el.addEventListener('click', (e) => {
          e.stopPropagation();
          setPopupEvent(null);
          setFiltersOpen(false);
          setActiveCluster(cluster.events);
        });

        const marker = new maplibregl.Marker({ element: el, anchor: 'center' })
          .setLngLat([cluster.lng, cluster.lat])
          .addTo(map);
        markersRef.current.push(marker);
      }
    }
  }, [filteredEvents, clusterRadius, eventTypes, popupEvent]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    renderClusters();
    map.on('zoomend', renderClusters);
    map.on('moveend', renderClusters);
    return () => {
      map.off('zoomend', renderClusters);
      map.off('moveend', renderClusters);
    };
  }, [renderClusters]);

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
      mapRef.current?.easeTo({
        center: [ev.Lng, ev.Lat],
        zoom: Math.max(mapRef.current.getZoom(), 16),
        duration: 550,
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
      const bounds = new maplibregl.LngLatBounds();
      valid.forEach((e) => bounds.extend([e.Lng, e.Lat]));
      map.fitBounds(bounds, {
        padding: 70,
        maxZoom: 16,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -12 : 0,
        duration: 600,
      });
    } else if (valid.length === 1) {
      map.easeTo({
        center: [valid[0].Lng, valid[0].Lat],
        zoom: 16,
        pitch: is3D ? 50 : 0,
        duration: 550,
      });
    } else {
      map.easeTo({
        center: [DEFAULT_CENTER[1], DEFAULT_CENTER[0]],
        zoom: 15,
        pitch: is3D ? 50 : 0,
        bearing: is3D ? -12 : 0,
        duration: 550,
      });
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
              className="w-10 h-10 rounded-xl flex items-center justify-center text-base shrink-0 border"
              style={{
                backgroundColor: `${meta.color}24`,
                borderColor: `${meta.color}70`,
                boxShadow: `0 0 12px ${meta.color}30`,
              }}
            >
              <EventTypeIcon meta={meta} size="sm" />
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
    <div className="relative w-full min-w-0">
      {/* Full-Bleed 2.5D / 3D Terrain Tactical Map Stage */}
      <div className="relative w-full rounded-2xl overflow-hidden hud-card hud-reticle h-[calc(100dvh-134px)] md:h-[calc(100dvh-110px)] min-h-[260px]">
        <div ref={mapContainerRef} className="w-full h-full z-10" />

        {/* Subtle Peripheral Radar Vignette */}
        <div className="absolute inset-0 z-[400] hud-map-vignette" />

        {/* TOP FLOATING TACTICAL DOCK */}
        <div className="absolute top-2 inset-x-2 sm:top-3 sm:inset-x-3 z-[550] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-1.5 sm:gap-2 pointer-events-none min-w-0">
          {/* Quick Filter Pills + Advanced Popover Trigger */}
          <div className="pointer-events-auto flex items-center gap-1 sm:gap-1.5 w-full lg:w-auto max-w-full min-w-0 overflow-x-auto no-scrollbar hud-glass-panel rounded-2xl p-1 sm:p-1.5">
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
                  className={`touch-target px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
              className={`touch-target px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-bold whitespace-nowrap shrink-0 transition cursor-pointer ${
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
              className={`touch-target px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition cursor-pointer ${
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

          {/* Map Controls: compact single-row on mobile, full segmented on sm+ */}
          <div className="pointer-events-auto flex items-center justify-between sm:justify-end gap-1.5 w-full lg:w-auto min-w-0">
            {/* Mobile single toggle button for Satellite/Street */}
            <button
              type="button"
              onClick={() => setBaseLayer((prev) => (prev === 'satellite' ? 'street' : 'satellite'))}
              className="sm:hidden touch-target px-2.5 py-1.5 rounded-2xl hud-glass-panel text-[11px] font-bold flex items-center gap-1.5 cursor-pointer shrink-0"
              aria-label={baseLayer === 'satellite' ? 'עבור למפת רחוב' : 'עבור לתצוגת לוויין'}
            >
              {baseLayer === 'satellite' ? (
                <>
                  <Satellite className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>לוויין</span>
                </>
              ) : (
                <>
                  <MapIcon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>מפה</span>
                </>
              )}
            </button>

            {/* Tablet & Desktop segmented Layer Switcher */}
            <div className="hidden sm:flex hud-glass-panel rounded-2xl p-1 items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setBaseLayer('satellite')}
                className={`touch-target px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  baseLayer === 'satellite' ? 'bg-sky-500 text-slate-950' : 'hover:bg-sky-500/10'
                }`}
              >
                <Satellite className="w-3.5 h-3.5" aria-hidden="true" />
                <span>לוויין</span>
              </button>
              <button
                type="button"
                onClick={() => setBaseLayer('street')}
                className={`touch-target px-2.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition ${
                  baseLayer === 'street' ? 'bg-sky-500 text-slate-950' : 'hover:bg-sky-500/10'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>מפה</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* 2.5D / 3D Controls Toggle */}
              <button
                type="button"
                onClick={() => {
                  if (!is3D) {
                    toggle3DMode();
                    setShow3DControls(true);
                  } else {
                    setShow3DControls((v) => !v);
                    setFiltersOpen(false);
                  }
                }}
                aria-expanded={show3DControls}
                title="בקרת עומק תלת-ממד, סיבוב והטיה"
                className={`touch-target px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer transition hud-glass-panel ${
                  is3D ? 'border-sky-400 text-sky-400' : 'hover:border-sky-400/60'
                }`}
              >
                <Box className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="font-mono-num">{is3D ? `3D ${terrainExaggeration.toFixed(1)}x` : '2D'}</span>
              </button>

              {/* Heatmap Pill */}
              <button
                type="button"
                onClick={() => setHeatmapEnabled((v) => !v)}
                aria-pressed={heatmapEnabled}
                aria-label="מפת חום"
                className={`touch-target px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer transition hud-glass-panel ${
                  heatmapEnabled ? 'border-orange-500 text-orange-400' : 'hover:border-sky-400/60'
                }`}
              >
                <Flame className={`w-3.5 h-3.5 ${heatmapEnabled ? 'text-orange-400' : ''}`} aria-hidden="true" />
                <span>חום</span>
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
                className={`touch-target px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-2xl text-[11px] sm:text-xs font-bold flex items-center gap-1.5 cursor-pointer transition hud-glass-panel ${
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
        </div>

        {/* FLOATING 3D TERRAIN & ROTATION CONTROLS POPOVER */}
        {show3DControls && (
          <div
            className="absolute top-[108px] lg:top-[64px] left-2 right-2 sm:right-auto sm:left-3 sm:w-80 z-[665] hud-glass-panel hud-reticle rounded-2xl p-3.5 sm:p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <span className="text-xs font-extrabold flex items-center gap-1.5">
                <Box className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                בקרת תלת־ממד וסיבוב מפה
              </span>
              <button
                type="button"
                onClick={() => setShow3DControls(false)}
                aria-label="סגור בקרת תלת-ממד"
                className="touch-target p-1 rounded-lg hover:bg-slate-500/15 cursor-pointer flex items-center justify-center"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Terrain Depth / Exaggeration */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>עומק תלת־ממד (הפרשי גבהים)</span>
                <span className="font-mono-num font-bold text-sky-400">{terrainExaggeration.toFixed(1)}x</span>
              </div>
              <input
                type="range"
                aria-label="עומק תלת מימד"
                min={1}
                max={10}
                step={0.5}
                value={terrainExaggeration}
                onChange={(e) => setTerrainExaggeration(Number(e.target.value))}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            {/* 360 Rotation around vertical axis */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>סיבוב מפה (זווית מצפן)</span>
                <span className="font-mono-num font-bold text-sky-400">{bearingAngle}°</span>
              </div>
              <input
                type="range"
                aria-label="סיבוב מפה"
                min={0}
                max={360}
                step={5}
                value={bearingAngle}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setBearingAngle(val);
                  mapRef.current?.setBearing(val);
                }}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            {/* Pitch / Tilt */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--text-secondary)' }}>זווית הטיה</span>
                <span className="font-mono-num font-bold text-sky-400">{pitchAngle}°</span>
              </div>
              <input
                type="range"
                aria-label="זווית הטיה"
                min={0}
                max={78}
                step={2}
                value={pitchAngle}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setPitchAngle(val);
                  mapRef.current?.setPitch(val);
                }}
                className="w-full accent-sky-400 cursor-pointer"
              />
            </div>

            <div className="pt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setBearingAngle(0);
                  setPitchAngle(58);
                  setTerrainExaggeration(2.6);
                  mapRef.current?.easeTo({ bearing: 0, pitch: 58, duration: 400 });
                }}
                className="touch-target flex-1 py-1.5 px-2.5 rounded-xl hud-elevated hover:border-sky-400/50 text-xs font-bold cursor-pointer"
              >
                איפוס זווית
              </button>
              <button
                type="button"
                onClick={toggle3DMode}
                className="touch-target flex-1 py-1.5 px-2.5 rounded-xl bg-sky-500/15 border border-sky-400/40 text-sky-400 text-xs font-bold cursor-pointer"
              >
                עבור למבט 2D
              </button>
            </div>
          </div>
        )}

        {/* FLOATING ADVANCED FILTER POPOVER */}
        {filtersOpen && (
          <div
            className="absolute top-[108px] lg:top-[64px] right-2 left-2 sm:right-3 sm:left-auto sm:w-[440px] max-h-[calc(100%-120px)] overflow-y-auto z-[660] hud-glass-panel hud-reticle rounded-2xl p-3.5 sm:p-4 space-y-3"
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
            className="absolute top-[108px] lg:top-[64px] bottom-2.5 sm:bottom-3 right-2 sm:right-3 left-2 sm:left-auto sm:w-80 z-[600] hud-glass-panel hud-reticle rounded-2xl flex flex-col overflow-hidden"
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
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-sm shrink-0 border mt-0.5"
                        style={{
                          backgroundColor: `${meta.color}22`,
                          borderColor: `${meta.color}55`,
                        }}
                      >
                        <EventTypeIcon meta={meta} size="xs" />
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

        {/* TELEMETRY COORDINATES & ELEVATION BAR */}
        <div
          className={`hidden md:flex absolute bottom-3 z-[500] items-center gap-3 px-3 py-1.5 rounded-xl hud-glass-panel text-[11px] font-mono-num pointer-events-none transition-all ${
            feedOpen ? 'right-[344px]' : 'right-3'
          }`}
          style={{ color: 'var(--text-secondary)' }}
        >
          <span>{mapTelemetry.lat.toFixed(4)}°N</span>
          <span>{mapTelemetry.lng.toFixed(4)}°E</span>
          {mapTelemetry.elevation !== null && (
            <span className="text-emerald-400 font-bold">{mapTelemetry.elevation}m</span>
          )}
          <span className="text-sky-400 font-bold">Z{mapTelemetry.zoom}</span>
          <span className="text-sky-400/80">{mapTelemetry.pitch}°</span>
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
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-base shrink-0 border"
                        style={{
                          backgroundColor: `${meta.color}22`,
                          borderColor: `${meta.color}66`,
                        }}
                      >
                        <EventTypeIcon meta={meta} size="xs" />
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
