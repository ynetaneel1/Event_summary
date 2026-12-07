import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  ExternalLink,
  Film,
  Layers,
  Loader2,
  MapPin,
  PlusCircle,
  Search,
  Send,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  EventTypeItem,
  LocationItem,
  SecurityEvent,
  SubmitEventResponse,
  UserInfo,
} from '../types';
import {
  buildWhatsappSummary,
  DEFAULT_CENTER,
  fileToBase64Payload,
  getNowTimeStr,
  getTodayDateStr,
} from '../utils';
import { submitSecurityEvent } from '../api';
import { EventTypeIcon } from './EventTypeIcon';

interface ReportFormTabProps {
  user: UserInfo;
  eventTypes: EventTypeItem[];
  locations: LocationItem[];
  onEventCreated: (newEvent: SecurityEvent) => void;
}

interface SelectedMedia {
  file: File;
  previewUrl: string;
  isVideo: boolean;
}

const GOOGLE_HYBRID_URL =
  'https://mt{s}.google.com/vt/lyrs=y&hl=he&x={x}&y={y}&z={z}&scale=2';
const GOOGLE_STREETS_URL =
  'https://mt{s}.google.com/vt/lyrs=m&hl=he&x={x}&y={y}&z={z}&scale=2';

const prefetchedTileUrls = new Set<string>();

function createGoogleTileLayer(url: string): L.TileLayer {
  return L.tileLayer(url, {
    subdomains: ['0', '1', '2', '3'],
    attribution: 'Google Maps',
    maxZoom: 21,
    maxNativeZoom: 20,
    detectRetina: true,
    keepBuffer: 8,
    updateWhenIdle: false,
    updateInterval: 100,
  });
}

function prefetchSurroundingTiles(map: L.Map, layer: L.TileLayer, paddingTiles = 3): void {
  const zoom = Math.round(map.getZoom());
  if (zoom < 12 || zoom > 20) return;

  const pixelBounds = map.getPixelBounds();
  const tileSize = 256;
  const minX = Math.floor((pixelBounds.min?.x ?? 0) / tileSize) - paddingTiles;
  const maxX = Math.floor((pixelBounds.max?.x ?? 0) / tileSize) + paddingTiles;
  const minY = Math.floor((pixelBounds.min?.y ?? 0) / tileSize) - paddingTiles;
  const maxY = Math.floor((pixelBounds.max?.y ?? 0) / tileSize) + paddingTiles;

  const maxCoord = (1 << zoom) - 1;
  const getTileUrl = (layer as unknown as { getTileUrl: (coords: L.Coords) => string }).getTileUrl;
  if (typeof getTileUrl !== 'function') return;

  for (let x = Math.max(0, minX); x <= Math.min(maxCoord, maxX); x++) {
    for (let y = Math.max(0, minY); y <= Math.min(maxCoord, maxY); y++) {
      const coords = Object.assign(new L.Point(x, y), { z: zoom }) as L.Coords;
      const url = getTileUrl.call(layer, coords);
      if (url && !prefetchedTileUrls.has(url)) {
        prefetchedTileUrls.add(url);
        const img = new Image();
        img.decoding = 'async';
        img.src = url;
      }
    }
  }
}

export const ReportFormTab: React.FC<ReportFormTabProps> = ({
  user,
  eventTypes,
  locations,
  onEventCreated,
}) => {
  const formId = useId();
  const [eventDate, setEventDate] = useState(getTodayDateStr);
  const [eventTime, setEventTime] = useState(getNowTimeStr);
  const [eventType, setEventType] = useState(eventTypes[0]?.name || '');
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);

  // Location state (no zone filter per requirements)
  const [locationQuery, setLocationQuery] = useState('');
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [lat, setLat] = useState<number>(DEFAULT_CENTER[0]);
  const [lng, setLng] = useState<number>(DEFAULT_CENTER[1]);
  const [hasPinnedLocation, setHasPinnedLocation] = useState(false);
  const [isPresetSelected, setIsPresetSelected] = useState(false);
  const [needsManualLocationName, setNeedsManualLocationName] = useState(false);
  const [mapLayer, setMapLayer] = useState<'hybrid' | 'street'>('hybrid');

  // Text fields
  const [identified, setIdentified] = useState('');
  const [actionsTaken, setActionsTaken] = useState('');
  const [forcesInvolved, setForcesInvolved] = useState('');
  const [notes, setNotes] = useState('');
  const [reporterName, setReporterName] = useState(user.name || '');

  // Media
  const [mediaFiles, setMediaFiles] = useState<SelectedMedia[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<{
    response: SubmitEventResponse;
    originalFiles: File[];
  } | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [shareNotice, setShareNotice] = useState<string | null>(null);

  // Refs for dropdown dismissal, focus routing, and Leaflet mini-map
  const typeDropdownRef = useRef<HTMLDivElement | null>(null);
  const locationDropdownRef = useRef<HTMLDivElement | null>(null);
  const locationNameInputRef = useRef<HTMLInputElement | null>(null);
  const miniMapContainerRef = useRef<HTMLDivElement | null>(null);
  const miniMapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const miniMarkerRef = useRef<L.Marker | null>(null);

  // Keep refs in sync so Leaflet event handlers always read latest state
  const isPresetSelectedRef = useRef(isPresetSelected);
  useEffect(() => {
    isPresetSelectedRef.current = isPresetSelected;
  }, [isPresetSelected]);

  const locationNameRef = useRef(locationName);
  useEffect(() => {
    locationNameRef.current = locationName;
  }, [locationName]);

  const isFormVisible = !submitResult;

  useEffect(() => {
    if (!eventType && eventTypes.length > 0) {
      setEventType(eventTypes[0].name);
    }
  }, [eventTypes, eventType]);

  // Close dropdowns on outside pointerdown or Escape key
  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        locationMenuOpen &&
        locationDropdownRef.current &&
        target &&
        !locationDropdownRef.current.contains(target)
      ) {
        setLocationMenuOpen(false);
      }
      if (
        typeMenuOpen &&
        typeDropdownRef.current &&
        target &&
        !typeDropdownRef.current.contains(target)
      ) {
        setTypeMenuOpen(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLocationMenuOpen(false);
        setTypeMenuOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [locationMenuOpen, typeMenuOpen]);

  const handleManualMapMove = useCallback((nextLat: number, nextLng: number) => {
    const roundedLat = Number(nextLat.toFixed(6));
    const roundedLng = Number(nextLng.toFixed(6));
    setLat(roundedLat);
    setLng(roundedLng);
    setHasPinnedLocation(true);
    setLocationMenuOpen(false);

    // If a preset location was previously chosen, clear its name and prompt the guard to enter a manual name.
    // Also require a manual name whenever pinning on the map without an existing manual name.
    if (isPresetSelectedRef.current) {
      setIsPresetSelected(false);
      setLocationName('');
      setLocationQuery('');
      setNeedsManualLocationName(true);
    } else if (!locationNameRef.current.trim()) {
      setNeedsManualLocationName(true);
    }
  }, []);

  // Initialize Leaflet mini-map with high-resolution Google Maps tiles
  useEffect(() => {
    if (!isFormVisible || !miniMapContainerRef.current || miniMapRef.current) return;

    const map = L.map(miniMapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 16,
      maxZoom: 21,
      zoomControl: true,
    });

    const initialUrl = mapLayer === 'hybrid' ? GOOGLE_HYBRID_URL : GOOGLE_STREETS_URL;
    const layer = createGoogleTileLayer(initialUrl).addTo(map);

    tileLayerRef.current = layer;

    map.on('click', (e: L.LeafletMouseEvent) => {
      handleManualMapMove(e.latlng.lat, e.latlng.lng);
    });

    map.on('moveend zoomend', () => {
      if (tileLayerRef.current) {
        prefetchSurroundingTiles(map, tileLayerRef.current, 3);
      }
    });

    miniMapRef.current = map;

    // Ensure crisp sizing after responsive layout settles, then warm surrounding off-screen tiles
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
      if (tileLayerRef.current) {
        prefetchSurroundingTiles(map, tileLayerRef.current, 3);
      }
    }, 150);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      miniMapRef.current = null;
      tileLayerRef.current = null;
      miniMarkerRef.current = null;
    };
  }, [handleManualMapMove, isFormVisible]); // eslint-disable-line react-hooks/exhaustive-deps

  // Switch between high-res Google Hybrid (satellite + labels) and Google Streets
  useEffect(() => {
    const map = miniMapRef.current;
    if (!isFormVisible || !map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
    }

    const nextUrl = mapLayer === 'hybrid' ? GOOGLE_HYBRID_URL : GOOGLE_STREETS_URL;
    const nextLayer = createGoogleTileLayer(nextUrl).addTo(map);
    tileLayerRef.current = nextLayer;
    prefetchSurroundingTiles(map, nextLayer, 3);
  }, [mapLayer, isFormVisible]);

  // Update draggable tactical reticle marker when lat/lng changes
  useEffect(() => {
    const map = miniMapRef.current;
    if (!isFormVisible || !map) return;

    if (miniMarkerRef.current) {
      miniMarkerRef.current.setLatLng([lat, lng]);
    } else if (hasPinnedLocation) {
      const pinIcon = selectedTypeMeta.pngDataUrl
        ? L.divIcon({
            className: 'custom-div-icon',
            html: `<div style="width:38px;height:48px;display:flex;align-items:center;justify-content:center;cursor:grab;"><img src="${selectedTypeMeta.pngDataUrl}" alt="" draggable="false" style="width:38px;height:48px;object-fit:contain;filter:drop-shadow(0 4px 10px ${selectedTypeMeta.color}99);" /></div>`,
            iconSize: [38, 48],
            iconAnchor: [19, 48],
          })
        : L.divIcon({
            className: 'custom-div-icon',
            html: `<div style="width:34px;height:34px;border-radius:9999px;background:rgba(5,9,16,0.75);border:2.5px solid #38bdf8;box-shadow:0 0 14px rgba(56,189,248,0.65),0 2px 10px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;cursor:grab;"><span style="width:9px;height:9px;border-radius:9999px;background:#38bdf8;box-shadow:0 0 8px #38bdf8;"></span></div>`,
            iconSize: [34, 34],
            iconAnchor: [17, 17],
          });
      const marker = L.marker([lat, lng], {
        icon: pinIcon,
        draggable: true,
      }).addTo(map);

      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        handleManualMapMove(pos.lat, pos.lng);
      });

      miniMarkerRef.current = marker;
    }

    if (hasPinnedLocation) {
      map.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng, hasPinnedLocation, handleManualMapMove, isFormVisible]);

  const filteredLocations = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    if (!q) return locations;
    return locations.filter(
      (loc) =>
        loc.name.toLowerCase().includes(q) || loc.zone.toLowerCase().includes(q)
    );
  }, [locations, locationQuery]);

  const selectedTypeMeta: EventTypeItem = useMemo(
    () =>
      eventTypes.find((t) => t.name === eventType) || {
        name: eventType || 'בחר סוג אירוע',
        color: '#38bdf8',
        icon: '🛡️',
      },
    [eventTypes, eventType]
  );

  // Keep report map marker icon synced with selected event type
  useEffect(() => {
    const marker = miniMarkerRef.current;
    if (!marker) return;
    if (selectedTypeMeta.pngDataUrl) {
      marker.setIcon(
        L.divIcon({
          className: 'custom-div-icon',
          html: `<div style="width:38px;height:48px;display:flex;align-items:center;justify-content:center;cursor:grab;"><img src="${selectedTypeMeta.pngDataUrl}" alt="" draggable="false" style="width:38px;height:48px;object-fit:contain;filter:drop-shadow(0 4px 10px ${selectedTypeMeta.color}99);" /></div>`,
          iconSize: [38, 48],
          iconAnchor: [19, 48],
        })
      );
    } else {
      marker.setIcon(
        L.divIcon({
          className: 'custom-div-icon',
          html: `<div style="width:34px;height:34px;border-radius:9999px;background:rgba(5,9,16,0.75);border:2.5px solid #38bdf8;box-shadow:0 0 14px rgba(56,189,248,0.65),0 2px 10px rgba(0,0,0,0.6);display:flex;align-items:center;justify-content:center;cursor:grab;"><span style="width:9px;height:9px;border-radius:9999px;background:#38bdf8;box-shadow:0 0 8px #38bdf8;"></span></div>`,
          iconSize: [34, 34],
          iconAnchor: [17, 17],
        })
      );
    }
  }, [selectedTypeMeta]);

  const handleSelectPresetLocation = (loc: LocationItem) => {
    setLocationName(loc.name);
    setLocationQuery(loc.name);
    setLat(loc.lat);
    setLng(loc.lng);
    setHasPinnedLocation(true);
    setIsPresetSelected(true);
    setNeedsManualLocationName(false);
    setLocationMenuOpen(false);
    miniMapRef.current?.setView([loc.lat, loc.lng], 18);
  };

  const addMediaFiles = (files: File[]) => {
    if (files.length === 0) return;
    const validFiles = files.filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (validFiles.length === 0) return;

    const added: SelectedMedia[] = validFiles.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      isVideo: file.type.startsWith('video/'),
    }));
    setMediaFiles((prev) => [...prev, ...added]);
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    addMediaFiles(Array.from(e.target.files || []));
    e.target.value = '';
  };

  const handleDropFiles = (e: React.DragEvent<HTMLLabelElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    addMediaFiles(Array.from(e.dataTransfer.files || []));
  };

  const handleRemoveMedia = (index: number) => {
    setMediaFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const canShareData = (data: ShareData): boolean => {
    if (
      typeof navigator === 'undefined' ||
      typeof navigator.share !== 'function' ||
      typeof navigator.canShare !== 'function'
    ) {
      return false;
    }
    try {
      return navigator.canShare(data);
    } catch {
      return false;
    }
  };

  const copySummaryToClipboard = async (text: string): Promise<boolean> => {
    if (!text || typeof navigator === 'undefined' || !navigator.clipboard?.writeText) {
      return false;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2500);
      return true;
    } catch {
      return false;
    }
  };

  const triggerShare = async (
    whatsappText: string,
    files: File[],
    isDirectGesture = true
  ) => {
    setShareNotice(null);

    if (files.length > 0 && canShareData({ files })) {
      // Single media item can carry the caption directly; multiple items must omit `text`
      // so WhatsApp groups them into one album instead of repeating the text per file.
      const shouldIncludeText =
        files.length === 1 && canShareData({ text: whatsappText, files });
      const sharePayload: ShareData = shouldIncludeText
        ? { text: whatsappText, files }
        : { files };

      try {
        const sharePromise = navigator.share(sharePayload);
        const copyPromise = shouldIncludeText
          ? Promise.resolve(false)
          : copySummaryToClipboard(whatsappText).then((copied) => {
              if (copied) {
                setShareNotice(
                  'המדיה נשלחת במרוכז ללא כיתוב כפול. סיכום האירוע הועתק ללוח להדבקה חד-פעמית בווצאפ.'
                );
              }
              return copied;
            });

        const [, copied] = await Promise.all([sharePromise, copyPromise]);
        if (!shouldIncludeText && !copied) {
          setShareNotice(
            'המדיה שותפה במרוכז. לשליחת סיכום האירוע ללא כפילויות, לחץ על "פתח בווצאפ (טקסט)" או "העתק סיכום".'
          );
        }
        return;
      } catch (err) {
        const errorName = (err as Error)?.name;
        if (errorName === 'AbortError') {
          setShareNotice(null);
          return;
        }
        if (!isDirectGesture && errorName === 'NotAllowedError') {
          setShareNotice(
            'האירוע נשמר. לחץ על כפתור השיתוף למטה כדי לשלוח את קבצי המדיה במרוכז.'
          );
          return;
        }
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);
    setShareNotice(null);

    if (!eventType) {
      setSubmitError('יש לבחור סוג אירוע');
      return;
    }

    if ((needsManualLocationName || hasPinnedLocation) && !locationName.trim()) {
      setNeedsManualLocationName(true);
      setSubmitError('נבחר מיקום במפה — יש להזין ידנית את שם המיקום לפני השליחה');
      locationNameInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    if (!eventDate) {
      setSubmitError('יש להזין תאריך אירוע');
      return;
    }

    if (!eventTime) {
      setSubmitError('יש להזין שעת אירוע');
      return;
    }

    if (!reporterName.trim()) {
      setSubmitError('יש להזין שם מדווח');
      return;
    }

    setSubmitting(true);
    const originalFiles = mediaFiles.map((m) => m.file);

    try {
      const encodedMedia = await Promise.all(
        originalFiles.map((file) => fileToBase64Payload(file))
      );

      const payload = {
        email: user.email,
        Event_Date: eventDate,
        Event_Time: eventTime,
        Event_Type: eventType,
        Location_Name: locationName.trim() || `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        Lat: lat,
        Lng: lng,
        Identified: identified.trim(),
        Actions_Taken: actionsTaken.trim(),
        Forces_Involved: forcesInvolved.trim(),
        Notes: notes.trim(),
        Reporter_Name: reporterName.trim() || user.name,
        mediaFiles: encodedMedia,
      };

      const res = await submitSecurityEvent(payload);

      const createdEvent: SecurityEvent = {
        id: res.eventId || `local-${Date.now()}`,
        Event_Date: eventDate,
        Event_Time: eventTime,
        Event_Type: eventType,
        Location_Name: payload.Location_Name,
        Lat: lat,
        Lng: lng,
        Identified: payload.Identified,
        Actions_Taken: payload.Actions_Taken,
        Forces_Involved: payload.Forces_Involved,
        Notes: payload.Notes,
        Reporter_Name: payload.Reporter_Name,
        Media_JSON: res.mediaList || [],
        timestampMs: new Date(`${eventDate}T${eventTime}:00`).getTime() || Date.now(),
      };

      onEventCreated(createdEvent);

      const whatsappText = buildWhatsappSummary(createdEvent, res.folderUrl);
      setSubmitResult({
        response: { ...res, whatsappText },
        originalFiles,
      });

      await triggerShare(whatsappText, originalFiles, false);
    } catch (err) {
      setSubmitError((err as Error).message || 'אירעה שגיאה בשמירת האירוע');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForm = () => {
    mediaFiles.forEach((m) => URL.revokeObjectURL(m.previewUrl));
    setMediaFiles([]);
    setEventDate(getTodayDateStr());
    setEventTime(getNowTimeStr());
    setIdentified('');
    setActionsTaken('');
    setForcesInvolved('');
    setNotes('');
    setLocationName('');
    setLocationQuery('');
    setLat(DEFAULT_CENTER[0]);
    setLng(DEFAULT_CENTER[1]);
    setHasPinnedLocation(false);
    setIsPresetSelected(false);
    setNeedsManualLocationName(false);
    setSubmitResult(null);
    setSubmitError(null);
    setShareNotice(null);
  };

  const handleCopyWhatsapp = (text: string) => {
    void copySummaryToClipboard(text);
  };

  const quickTypes = useMemo(() => eventTypes.slice(0, 6), [eventTypes]);

  if (submitResult) {
    const { response, originalFiles } = submitResult;
    const waText = response.whatsappText || '';
    const canShareFiles =
      originalFiles.length > 0 && canShareData({ files: originalFiles });
    const hasMultipleFiles = originalFiles.length > 1;

    return (
      <div
        role="status"
        aria-live="polite"
        className="max-w-2xl mx-auto hud-card hud-reticle relative rounded-2xl p-6 space-y-5"
      >
        <div className="flex items-center gap-3 text-emerald-400">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center shrink-0">
            <Check className="w-7 h-7" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-xl font-bold">האירוע נשמר בהצלחה במערכת!</h2>
            {response.eventId && (
              <p className="text-xs font-mono-num" style={{ color: 'var(--text-secondary)' }}>
                מזהה אירוע: {response.eventId}
              </p>
            )}
          </div>
        </div>

        {waText && (
          <div className="hud-elevated rounded-xl p-4 space-y-2">
            <div className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
              סיכום לווצאפ:
            </div>
            <pre className="text-sm whitespace-pre-wrap font-sans leading-relaxed">{waText}</pre>
          </div>
        )}

        {(shareNotice || (canShareFiles && hasMultipleFiles)) && (
          <div
            className="hud-elevated rounded-xl border border-sky-400/35 px-3.5 py-2.5 text-xs leading-relaxed"
            style={{ color: 'var(--text-secondary)' }}
          >
            {shareNotice ||
              'כשמצורפים מספר קבצי מדיה, הקבצים נשלחים במרוכז ללא כיתוב כדי למנוע שליחה נפרדת וכפולה של הטקסט. לחיצה על כפתור השיתוף תעתיק את הסיכום ללוח להדבקה חד-פעמית.'}
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          {canShareFiles && (
            <button
              type="button"
              onClick={() => triggerShare(waText, originalFiles, true)}
              className="touch-target flex-1 min-w-[200px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>
                {hasMultipleFiles
                  ? `שתף מדיה במרוכז בווצאפ (${originalFiles.length})`
                  : `שתף בווצאפ עם קבצי מדיה (${originalFiles.length})`}
              </span>
            </button>
          )}

          <a
            href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="touch-target flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>פתח בווצאפ (טקסט)</span>
          </a>

          <button
            type="button"
            onClick={() => handleCopyWhatsapp(waText)}
            className="touch-target py-3 px-4 rounded-xl hud-elevated hover:border-sky-400/50 text-sm font-semibold flex items-center gap-2 transition cursor-pointer"
          >
            {copiedText ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                <span className="text-emerald-400">הועתק!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>העתק סיכום לווצאפ</span>
              </>
            )}
          </button>
        </div>

        <div
          className="pt-4 border-t flex flex-wrap items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {response.folderUrl ? (
            <a
              href={response.folderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-sky-400 hover:underline inline-flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>פתח תיקיית מדיה בדרייב</span>
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={handleResetForm}
            className="touch-target py-2.5 px-5 rounded-xl bg-sky-400 hover:bg-sky-300 text-[#001E2C] font-bold text-sm flex items-center gap-2 transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>דיווח אירוע חדש</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <form
        id={formId}
        noValidate
        onSubmit={handleSubmit}
        className="max-w-5xl lg:max-w-6xl mx-auto space-y-4 sm:space-y-5 pb-20 md:pb-2"
        aria-label="טופס דיווח אירוע חדש"
      >
        {submitError && (
          <div
            role="alert"
            aria-live="assertive"
            className="flex items-start gap-2.5 p-3.5 sm:p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-sm"
          >
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{submitError}</span>
          </div>
        )}

        {/* Responsive Stitch Layout:
            - Mobile portrait: 1 col
            - Mobile landscape (<=900px landscape) & Tablet portrait (md): 2 cols / 12-col split
            - Tablet landscape & Desktop (lg): 5 cols right (RTL start) + 7 cols left (RTL end) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 max-md:landscape:grid-cols-12 gap-4 md:gap-5 lg:gap-6 items-start">
          {/* Right Column (RTL Start): Event Type + Location & High-Res Google Map */}
          <div className="lg:col-span-5 max-md:landscape:col-span-5 flex flex-col gap-4 md:gap-5">
            {/* Quick-Tap Event Type Chips + Full Dropdown */}
            <section className="relative rounded-2xl hud-card hud-reticle p-4 md:p-5 flex flex-col gap-3.5">
              <div
                className="flex items-center justify-between border-b pb-2.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <h2 className="text-base font-bold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" aria-hidden="true" />
                  <span>סוג אירוע</span>
                </h2>
                <span className="text-[11px] font-medium" style={{ color: 'var(--text-muted)' }}>
                  בחירה מהירה
                </span>
              </div>

              {quickTypes.length > 0 && (
                <div
                  className="grid grid-cols-2 gap-2.5 max-md:landscape:gap-1.5"
                  role="group"
                  aria-label="בחירה מהירה לסוג אירוע"
                >
                  {quickTypes.map((t) => {
                    const active = t.name === eventType;
                    return (
                      <button
                        key={t.name}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setEventType(t.name);
                          setTypeMenuOpen(false);
                        }}
                        className={`touch-target min-h-12 max-md:landscape:min-h-10 px-3 py-2 rounded-xl border text-xs sm:text-[13px] font-semibold flex items-center gap-2 text-right transition-colors duration-100 cursor-pointer ${
                          active
                            ? 'shadow-md'
                            : 'hud-elevated hover:border-sky-400/55'
                        }`}
                        style={
                          active
                            ? {
                                backgroundColor: `${t.color}26`,
                                borderColor: t.color,
                              }
                            : undefined
                        }
                      >
                        <EventTypeIcon meta={t} size="xs" />
                        <span className="truncate">{t.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Full Event Type Dropdown */}
              <div ref={typeDropdownRef} className="relative">
                <button
                  type="button"
                  aria-expanded={typeMenuOpen}
                  aria-haspopup="listbox"
                  onClick={() => setTypeMenuOpen((o) => !o)}
                  className="w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm flex items-center justify-between gap-2 cursor-pointer"
                >
                  <span className="flex items-center gap-2 truncate">
                    <EventTypeIcon meta={selectedTypeMeta} size="xs" />
                    <span className="font-semibold truncate">{selectedTypeMeta.name}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
                      typeMenuOpen ? 'rotate-180' : ''
                    }`}
                    aria-hidden="true"
                  />
                </button>

                {typeMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="רשימת סוגי אירועים"
                    className="absolute z-[500] mt-1.5 w-full hud-card rounded-xl py-1 max-h-60 overflow-y-auto shadow-2xl"
                  >
                    {eventTypes.map((t) => (
                      <button
                        key={t.name}
                        type="button"
                        role="option"
                        aria-selected={t.name === eventType}
                        onClick={() => {
                          setEventType(t.name);
                          setTypeMenuOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 text-sm flex items-center gap-2.5 text-right hover:bg-sky-500/15 transition cursor-pointer ${
                          t.name === eventType ? 'bg-sky-500/20 font-bold' : ''
                        }`}
                      >
                        <EventTypeIcon meta={t} size="xs" />
                        <span className="truncate">{t.name}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Location & High-Res Google Maps Mini-Map */}
            <section className="relative rounded-2xl hud-card p-4 md:p-5 flex flex-col gap-3.5">
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <h2 className="text-base font-bold flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-sky-400" aria-hidden="true" />
                  <span>מיקום וגזרה</span>
                </h2>
                <span
                  dir="ltr"
                  className="text-[11px] font-mono-num text-sky-400 px-2.5 py-0.5 rounded-full hud-elevated"
                >
                  {lat.toFixed(4)}°N {lng.toFixed(4)}°E
                </span>
              </div>

              {/* Searchable Preset Location Combobox (properly dismisses on outside click / Escape / X) */}
              <div ref={locationDropdownRef} className="relative">
                <label
                  htmlFor={`${formId}-location-search`}
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  חיפוש מרשימת מיקומים מוכנה
                </label>
                <div className="relative">
                  <Search
                    className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    style={{ color: 'var(--text-muted)' }}
                    aria-hidden="true"
                  />
                  <input
                    id={`${formId}-location-search`}
                    type="text"
                    role="combobox"
                    aria-expanded={locationMenuOpen}
                    aria-controls={`${formId}-location-listbox`}
                    aria-autocomplete="list"
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    value={locationQuery}
                    onFocus={() => setLocationMenuOpen(true)}
                    onChange={(e) => {
                      setLocationQuery(e.target.value);
                      setLocationMenuOpen(true);
                    }}
                    placeholder="הקלד לחיפוש מיקום..."
                    className="w-full min-h-11 hud-input rounded-xl py-2.5 pr-9 pl-9 text-base sm:text-sm"
                  />
                  {(locationMenuOpen || locationQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (locationMenuOpen) {
                          setLocationMenuOpen(false);
                        } else {
                          setLocationQuery('');
                        }
                      }}
                      aria-label={locationMenuOpen ? 'סגור רשימת מיקומים' : 'נקה חיפוש'}
                      title={locationMenuOpen ? 'סגור רשימה' : 'נקה'}
                      className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg hover:bg-sky-500/15 flex items-center justify-center transition cursor-pointer"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {locationMenuOpen && (
                  <div
                    id={`${formId}-location-listbox`}
                    role="listbox"
                    aria-label="רשימת מיקומים"
                    className="absolute z-[500] mt-1.5 w-full hud-card rounded-xl py-1 max-h-52 overflow-y-auto shadow-2xl"
                  >
                    {filteredLocations.length > 0 ? (
                      filteredLocations.map((loc) => (
                        <button
                          key={`${loc.zone}-${loc.name}`}
                          type="button"
                          role="option"
                          aria-selected={locationName === loc.name && isPresetSelected}
                          onClick={() => handleSelectPresetLocation(loc)}
                          className="w-full px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 text-right hover:bg-sky-500/15 transition cursor-pointer"
                        >
                          <span className="font-medium truncate">{loc.name}</span>
                          {loc.zone && (
                            <span
                              className="text-[11px] px-2 py-0.5 rounded-md hud-elevated shrink-0"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {loc.zone}
                            </span>
                          )}
                        </button>
                      ))
                    ) : (
                      <div
                        className="px-3.5 py-3 text-xs text-center"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        לא נמצאו מיקומים תואמים
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Manual Location Name Field with Prompt When Pin Moved */}
              <div>
                <label
                  htmlFor={`${formId}-location-name`}
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  שם המיקום (או הזנה ידנית לאחר דקירה במפה)
                  {needsManualLocationName && (
                    <span className="text-amber-400 font-bold mr-1">*</span>
                  )}
                </label>

                {needsManualLocationName && (
                  <div
                    role="status"
                    aria-live="polite"
                    className="mb-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-400/45 text-amber-300 text-xs font-medium flex items-center gap-2"
                  >
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" aria-hidden="true" />
                    <span>נבחר מיקום ידני במפה — יש להזין את שם המיקום</span>
                  </div>
                )}

                <input
                  ref={locationNameInputRef}
                  id={`${formId}-location-name`}
                  name="locationName"
                  type="text"
                  required={needsManualLocationName}
                  aria-invalid={needsManualLocationName && !locationName.trim() ? 'true' : undefined}
                  value={locationName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocationName(val);
                    if (val.trim()) {
                      setNeedsManualLocationName(false);
                    }
                  }}
                  placeholder={
                    needsManualLocationName
                      ? 'הקלד כאן את שם המיקום החדש...'
                      : 'לדוגמה: שער מזרחי / עמדה 3'
                  }
                  className={`w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm transition ${
                    needsManualLocationName
                      ? '!border-amber-400 ring-2 ring-amber-400/25'
                      : ''
                  }`}
                />
              </div>

              {/* Interactive High-Res Google Maps Mini-Map */}
              <div
                className="rounded-xl overflow-hidden border h-48 sm:h-56 max-md:landscape:h-36 relative"
                style={{ borderColor: 'var(--border-color)' }}
              >
                <div ref={miniMapContainerRef} className="w-full h-full z-10" />

                {/* Map Layer Switcher Pill */}
                <button
                  type="button"
                  onClick={() => setMapLayer((prev) => (prev === 'hybrid' ? 'street' : 'hybrid'))}
                  className="absolute top-2.5 left-2.5 z-[400] px-2.5 py-1.5 rounded-full hud-glass border text-[11px] font-bold flex items-center gap-1.5 hover:border-sky-400 transition cursor-pointer"
                  title="החלף תצוגת מפה"
                >
                  <Layers className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
                  <span>{mapLayer === 'hybrid' ? 'מפה' : 'לוויין'}</span>
                </button>

                {/* Stitch Tactical Floating Coordinate Hint Pill */}
                <div className="absolute bottom-2.5 right-2.5 z-[400] px-2.5 py-1 rounded-full hud-glass border flex items-center gap-1.5 pointer-events-none">
                  <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" aria-hidden="true" />
                  <span className="text-[11px] font-semibold">לחץ או גרור לעדכון נ.צ.</span>
                </div>
              </div>
            </section>
          </div>

          {/* Left Column (RTL End): Event Details + Media Dropzone + Desktop/Tablet Submit */}
          <div className="lg:col-span-7 max-md:landscape:col-span-7 flex flex-col gap-4 md:gap-5">
            {/* Structured Event Details Card ("פרטי האירוע") */}
            <section className="relative rounded-2xl hud-card hud-reticle p-4 md:p-5 flex flex-col gap-4">
              <div
                className="flex items-center justify-between border-b pb-2.5"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <h2 className="text-base font-bold flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" aria-hidden="true" />
                  <span>פרטי האירוע</span>
                </h2>
                <span className="text-[11px] font-mono-num text-sky-400">LOG ENTRY</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor={`${formId}-date`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    תאריך
                  </label>
                  <input
                    id={`${formId}-date`}
                    name="eventDate"
                    type="date"
                    required
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-time`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    שעה
                  </label>
                  <input
                    id={`${formId}-time`}
                    name="eventTime"
                    type="time"
                    required
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm font-mono-num"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-identified`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    זוהה (מה היה הזיהוי שגרם לאירוע)
                  </label>
                  <textarea
                    id={`${formId}-identified`}
                    name="identified"
                    rows={3}
                    value={identified}
                    onChange={(e) => setIdentified(e.target.value)}
                    placeholder="תאר את מה שזוהה בשטח..."
                    className="w-full hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm resize-y"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-actions`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    מה בוצע (פעולות שננקטו באירוע)
                  </label>
                  <textarea
                    id={`${formId}-actions`}
                    name="actionsTaken"
                    rows={3}
                    value={actionsTaken}
                    onChange={(e) => setActionsTaken(e.target.value)}
                    placeholder="תאר את הפעולות שבוצעו..."
                    className="w-full hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm resize-y"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-forces`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    כוחות מעורבים (מי היה באירוע)
                  </label>
                  <input
                    id={`${formId}-forces`}
                    name="forcesInvolved"
                    type="text"
                    value={forcesInvolved}
                    onChange={(e) => setForcesInvolved(e.target.value)}
                    placeholder="לדוגמה: רבש״ץ, סיור, כוח צבאי..."
                    className="w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`${formId}-reporter`}
                    className="block text-xs font-medium mb-1.5"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    שם המדווח
                  </label>
                  <input
                    id={`${formId}-reporter`}
                    name="reporterName"
                    type="text"
                    required
                    autoComplete="name"
                    value={reporterName}
                    onChange={(e) => setReporterName(e.target.value)}
                    className="w-full min-h-11 hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor={`${formId}-notes`}
                  className="block text-xs font-medium mb-1.5"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  הערות נוספות
                </label>
                <textarea
                  id={`${formId}-notes`}
                  name="notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="מידע נוסף רלוונטי..."
                  className="w-full hud-input rounded-xl px-3.5 py-2.5 text-base sm:text-sm resize-y"
                />
              </div>
            </section>

            {/* Tactical Media Upload Dropzone (Stitch Style) */}
            <section className="rounded-2xl hud-card p-4 md:p-5 flex flex-col gap-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold">תיעוד ומדיה</h2>
                <span
                  dir="ltr"
                  className="text-[11px] font-mono-num"
                  style={{ color: 'var(--text-muted)' }}
                >
                  JPG / MP4
                </span>
              </div>

              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={handleDropFiles}
                className={`w-full rounded-xl border border-dashed p-5 flex flex-col items-center justify-center gap-1.5 text-center cursor-pointer transition-colors ${
                  isDragOver
                    ? 'border-sky-400 bg-sky-500/15'
                    : 'border-sky-400/40 bg-[var(--bg-elevated)]/60 hover:bg-[var(--bg-elevated)]'
                }`}
              >
                <UploadCloud className="w-7 h-7 text-sky-400" aria-hidden="true" />
                <span className="text-sm font-semibold">הוסף תמונות או סרטונים מהשטח</span>
                <span className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  גרור לכאן או לחץ לבחירה מהמכשיר
                </span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleFilesSelected}
                  className="sr-only"
                />
              </label>

              {mediaFiles.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                  {mediaFiles.map((item, idx) => (
                    <div
                      key={`${item.file.name}-${idx}`}
                      className="relative aspect-square rounded-xl overflow-hidden hud-elevated group border border-[var(--border-subtle)]"
                    >
                      {item.isVideo ? (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-900 text-slate-300 p-2 text-center">
                          <Film className="w-8 h-8 text-sky-400 mb-1" aria-hidden="true" />
                          <span className="text-[11px] truncate w-full">{item.file.name}</span>
                        </div>
                      ) : (
                        <img
                          src={item.previewUrl}
                          alt={item.file.name}
                          className="w-full h-full object-cover"
                        />
                      )}
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-950/85 font-mono-num text-[10px] text-sky-400">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveMedia(idx)}
                        className="touch-target absolute top-1.5 left-1.5 p-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white shadow cursor-pointer flex items-center justify-center"
                        title="הסר קובץ"
                        aria-label={`הסר קובץ ${item.file.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Desktop & Tablet Submit Button (Sticky bar used on mobile portrait below) */}
            <div className="hidden md:flex max-md:landscape:flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={submitting}
                className="touch-target w-full sm:w-auto min-h-12 py-3.5 px-7 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-60 text-[#001E2C] font-extrabold text-sm lg:text-base flex items-center justify-center gap-2.5 shadow-lg shadow-sky-400/20 transition cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                    <span>שומר דיווח ומעלה מדיה...</span>
                  </>
                ) : (
                  <>
                    <Send className="w-5 h-5" aria-hidden="true" />
                    <span>סיום, שמירה במערכת ושליחה בווצאפ</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </form>

      {/* Sticky Bottom Submit Bar on Mobile Portrait (above Bottom Nav, matching Stitch Mobile) */}
      <div className="md:hidden max-md:landscape:hidden fixed bottom-[60px] inset-x-0 z-[850] hud-glass border-t px-3.5 py-2.5">
        <button
          type="submit"
          form={formId}
          disabled={submitting}
          className="touch-target w-full min-h-12 py-3 px-5 rounded-xl bg-sky-400 hover:bg-sky-300 disabled:opacity-60 text-[#001E2C] font-extrabold text-sm flex items-center justify-center gap-2 shadow-lg shadow-sky-400/20 transition cursor-pointer"
        >
          {submitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              <span>שומר דיווח ומעלה מדיה...</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>סיום, שמירה במערכת ושליחה בווצאפ</span>
            </>
          )}
        </button>
      </div>
    </>
  );
};
