import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Camera,
  Check,
  ChevronDown,
  Copy,
  Crosshair,
  ExternalLink,
  Film,
  Loader2,
  MapPin,
  PlusCircle,
  Search,
  Send,
  Trash2,
  AlertTriangle,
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

export const ReportFormTab: React.FC<ReportFormTabProps> = ({
  user,
  eventTypes,
  locations,
  onEventCreated,
}) => {
  const [eventDate, setEventDate] = useState(getTodayDateStr);
  const [eventTime, setEventTime] = useState(getNowTimeStr);
  const [eventType, setEventType] = useState(eventTypes[0]?.name || '');
  const [typeMenuOpen, setTypeMenuOpen] = useState(false);

  // Location state
  const [zoneFilter, setZoneFilter] = useState('');
  const [locationQuery, setLocationQuery] = useState('');
  const [locationMenuOpen, setLocationMenuOpen] = useState(false);
  const [locationName, setLocationName] = useState('');
  const [lat, setLat] = useState<number>(DEFAULT_CENTER[0]);
  const [lng, setLng] = useState<number>(DEFAULT_CENTER[1]);
  const [hasPinnedLocation, setHasPinnedLocation] = useState(false);

  // Text fields
  const [identified, setIdentified] = useState('');
  const [actionsTaken, setActionsTaken] = useState('');
  const [forcesInvolved, setForcesInvolved] = useState('');
  const [notes, setNotes] = useState('');
  const [reporterName, setReporterName] = useState(user.name || '');

  // Media
  const [mediaFiles, setMediaFiles] = useState<SelectedMedia[]>([]);

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitResult, setSubmitResult] = useState<{
    response: SubmitEventResponse;
    originalFiles: File[];
  } | null>(null);
  const [copiedText, setCopiedText] = useState(false);

  // Mini-map refs
  const miniMapContainerRef = useRef<HTMLDivElement | null>(null);
  const miniMapRef = useRef<L.Map | null>(null);
  const miniMarkerRef = useRef<L.Marker | null>(null);

  useEffect(() => {
    if (!eventType && eventTypes.length > 0) {
      setEventType(eventTypes[0].name);
    }
  }, [eventTypes, eventType]);

  // Initialize Leaflet mini-map
  useEffect(() => {
    if (!miniMapContainerRef.current || miniMapRef.current) return;

    const map = L.map(miniMapContainerRef.current, {
      center: DEFAULT_CENTER,
      zoom: 15,
      zoomControl: true,
    });

    L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Esri',
        maxZoom: 19,
      }
    ).addTo(map);

    map.on('click', (e: L.LeafletMouseEvent) => {
      const clickedLat = Number(e.latlng.lat.toFixed(6));
      const clickedLng = Number(e.latlng.lng.toFixed(6));
      setLat(clickedLat);
      setLng(clickedLng);
      setHasPinnedLocation(true);
    });

    miniMapRef.current = map;

    return () => {
      map.remove();
      miniMapRef.current = null;
      miniMarkerRef.current = null;
    };
  }, []);

  // Update mini-map marker when lat/lng changes
  useEffect(() => {
    const map = miniMapRef.current;
    if (!map) return;

    if (miniMarkerRef.current) {
      miniMarkerRef.current.setLatLng([lat, lng]);
    } else if (hasPinnedLocation) {
      const pinIcon = L.divIcon({
        className: 'custom-div-icon',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#0ea5e9;border:3px solid #fff;box-shadow:0 2px 10px rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;color:#fff;font-size:14px;">📍</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });
      miniMarkerRef.current = L.marker([lat, lng], { icon: pinIcon }).addTo(map);
    }

    if (hasPinnedLocation) {
      map.panTo([lat, lng], { animate: true });
    }
  }, [lat, lng, hasPinnedLocation]);

  const zones = useMemo(() => {
    const set = new Set<string>();
    locations.forEach((l) => {
      if (l.zone) set.add(l.zone);
    });
    return Array.from(set);
  }, [locations]);

  const filteredLocations = useMemo(() => {
    const q = locationQuery.trim().toLowerCase();
    return locations.filter((loc) => {
      if (zoneFilter && loc.zone !== zoneFilter) return false;
      if (q && !loc.name.toLowerCase().includes(q) && !loc.zone.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [locations, zoneFilter, locationQuery]);

  const selectedTypeMeta = useMemo(
    () =>
      eventTypes.find((t) => t.name === eventType) || {
        name: eventType || 'בחר סוג אירוע',
        color: '#38bdf8',
        icon: '🛡️',
      },
    [eventTypes, eventType]
  );

  const handleSelectPresetLocation = (loc: LocationItem) => {
    setLocationName(loc.name);
    setLocationQuery(loc.name);
    setLat(loc.lat);
    setLng(loc.lng);
    setHasPinnedLocation(true);
    setLocationMenuOpen(false);
    miniMapRef.current?.setView([loc.lat, loc.lng], 17);
  };

  const handleFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const added: SelectedMedia[] = files.map((file) => ({
      file,
      previewUrl: URL.createObjectURL(file),
      isVideo: file.type.startsWith('video/'),
    }));
    setMediaFiles((prev) => [...prev, ...added]);
    e.target.value = '';
  };

  const handleRemoveMedia = (index: number) => {
    setMediaFiles((prev) => {
      const target = prev[index];
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((_, i) => i !== index);
    });
  };

  const triggerShare = async (whatsappText: string, files: File[]) => {
    const canShareWithFiles =
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      files.length > 0 &&
      navigator.canShare({ files });

    if (canShareWithFiles) {
      try {
        await navigator.share({
          text: whatsappText,
          files,
        });
        return;
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        // Fall through to wa.me if browser rejected async share
      }
    }

    const waUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError(null);

    if (!eventType) {
      setSubmitError('יש לבחור סוג אירוע');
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

      await triggerShare(whatsappText, originalFiles);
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
    setHasPinnedLocation(false);
    setSubmitResult(null);
    setSubmitError(null);
  };

  const handleCopyWhatsapp = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // ignore
    }
  };

  if (submitResult) {
    const { response, originalFiles } = submitResult;
    const waText = response.whatsappText || '';
    const canShareFiles =
      typeof navigator !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      originalFiles.length > 0 &&
      navigator.canShare({ files: originalFiles });

    return (
      <div className="max-w-2xl mx-auto hud-card rounded-2xl p-6 space-y-5">
        <div className="flex items-center gap-3 text-emerald-400">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center">
            <Check className="w-7 h-7" />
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

        <div className="flex flex-wrap gap-2.5">
          {canShareFiles && (
            <button
              type="button"
              onClick={() => triggerShare(waText, originalFiles)}
              className="flex-1 min-w-[200px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>שתף בווצאפ עם קבצי מדיה ({originalFiles.length})</span>
            </button>
          )}

          <a
            href={`https://wa.me/?text=${encodeURIComponent(waText)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex-1 min-w-[180px] py-3 px-4 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition"
          >
            <Send className="w-4 h-4" />
            <span>פתח בווצאפ (טקסט)</span>
          </a>

          <button
            type="button"
            onClick={() => handleCopyWhatsapp(waText)}
            className="py-3 px-4 rounded-xl hud-elevated hover:border-sky-400/50 text-sm font-semibold flex items-center gap-2 transition cursor-pointer"
          >
            {copiedText ? (
              <>
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-emerald-400">הועתק!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 text-sky-400" />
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
              <ExternalLink className="w-3.5 h-3.5" />
              <span>פתח תיקיית מדיה בדרייב</span>
            </a>
          ) : (
            <span />
          )}

          <button
            type="button"
            onClick={handleResetForm}
            className="py-2.5 px-5 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center gap-2 transition cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            <span>דיווח אירוע חדש</span>
          </button>
        </div>
      </div>
    );
  }

  const quickTypes = useMemo(() => eventTypes.slice(0, 6), [eventTypes]);

  return (
    <form onSubmit={handleSubmit} className="max-w-6xl mx-auto space-y-5">
      {submitError && (
        <div className="flex items-start gap-2.5 p-4 rounded-xl bg-red-500/15 border border-red-500/40 text-red-400 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Right Column (RTL Start, 5 Cols): Quick Event Type Chips + Location & Mini-Map */}
        <div className="lg:col-span-5 space-y-5">
          {/* Event Type Quick Chips + Full Selector */}
          <section className="hud-card hud-reticle rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-base font-bold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-400" aria-hidden="true" />
                <span>סוג אירוע</span>
              </h2>
              <span className="text-[11px] font-mono-num text-sky-400">בחירה מהירה</span>
            </div>

            {quickTypes.length > 0 && (
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="בחירה מהירה לסוג אירוע">
                {quickTypes.map((t) => {
                  const active = t.name === eventType;
                  return (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => {
                        setEventType(t.name);
                        setTypeMenuOpen(false);
                      }}
                      className={`touch-target px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 text-right transition cursor-pointer ${
                        active ? 'shadow-md' : 'hud-elevated hover:border-sky-400/50'
                      }`}
                      style={
                        active
                          ? {
                              backgroundColor: `${t.color}24`,
                              borderColor: t.color,
                            }
                          : undefined
                      }
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="text-sm shrink-0" aria-hidden="true">{t.icon}</span>
                      <span className="truncate">{t.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Full Event Type Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setTypeMenuOpen((o) => !o)}
                className="w-full hud-input rounded-xl px-3 py-2.5 text-sm flex items-center justify-between gap-2 cursor-pointer"
              >
                <span className="flex items-center gap-2 truncate">
                  <span
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: selectedTypeMeta.color }}
                  />
                  <span>{selectedTypeMeta.icon}</span>
                  <span className="font-semibold truncate">{selectedTypeMeta.name}</span>
                </span>
                <ChevronDown className="w-4 h-4 shrink-0" />
              </button>

              {typeMenuOpen && (
                <div className="absolute z-40 mt-1 w-full hud-card rounded-xl py-1 max-h-64 overflow-y-auto shadow-2xl">
                  {eventTypes.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => {
                        setEventType(t.name);
                        setTypeMenuOpen(false);
                      }}
                      className={`w-full px-3 py-2.5 text-sm flex items-center gap-2.5 text-right hover:bg-sky-500/15 transition cursor-pointer ${
                        t.name === eventType ? 'bg-sky-500/20 font-bold' : ''
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: t.color }}
                      />
                      <span className="text-base">{t.icon}</span>
                      <span className="truncate">{t.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Location & Mini-Map */}
          <section className="hud-card hud-reticle rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-base font-bold flex items-center gap-2">
                <MapPin className="w-4 h-4 text-sky-400" aria-hidden="true" />
                <span>מיקום וגזרה</span>
              </h2>
              <span dir="ltr" className="text-[11px] font-mono-num text-sky-400 px-2 py-0.5 rounded-lg hud-elevated">
                {lat.toFixed(4)}°N {lng.toFixed(4)}°E
              </span>
            </div>

            {zones.length > 0 && (
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  סינון לפי אזור
                </label>
                <select
                  value={zoneFilter}
                  onChange={(e) => setZoneFilter(e.target.value)}
                  className="w-full hud-input rounded-xl px-3 py-2 text-sm"
                >
                  <option value="">כל האזורים</option>
                  {zones.map((z) => (
                    <option key={z} value={z}>
                      {z}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative">
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                חיפוש מרשימת מיקומים מוכנה
              </label>
              <div className="relative">
                <Search
                  className="w-4 h-4 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                />
                <input
                  type="text"
                  value={locationQuery}
                  onFocus={() => setLocationMenuOpen(true)}
                  onChange={(e) => {
                    setLocationQuery(e.target.value);
                    setLocationMenuOpen(true);
                  }}
                  placeholder="הקלד לחיפוש מיקום..."
                  className="w-full hud-input rounded-xl py-2.5 pr-9 pl-3 text-sm"
                />
              </div>

              {locationMenuOpen && filteredLocations.length > 0 && (
                <div className="absolute z-30 mt-1 w-full hud-card rounded-xl py-1 max-h-52 overflow-y-auto shadow-2xl">
                  {filteredLocations.map((loc) => (
                    <button
                      key={`${loc.zone}-${loc.name}`}
                      type="button"
                      onClick={() => handleSelectPresetLocation(loc)}
                      className="w-full px-3 py-2 text-sm flex items-center justify-between gap-2 text-right hover:bg-sky-500/15 transition cursor-pointer"
                    >
                      <span className="font-medium truncate">{loc.name}</span>
                      <span
                        className="text-[11px] px-2 py-0.5 rounded-md hud-elevated shrink-0"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {loc.zone}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                שם המיקום (או הזנה ידנית לאחר דקירה במפה)
              </label>
              <input
                type="text"
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                placeholder="לדוגמה: שער מזרחי / עמדה 3"
                className="w-full hud-input rounded-xl px-3 py-2.5 text-sm"
              />
            </div>

            <div className="rounded-xl overflow-hidden border h-52 relative" style={{ borderColor: 'var(--border-color)' }}>
              <div ref={miniMapContainerRef} className="w-full h-full z-10" />
            </div>

            <p className="text-xs flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
              <Crosshair className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              <span>טיפ: ניתן ללחוץ ישירות על המיני-מפה כדי לדקור מיקום מדויק</span>
            </p>
          </section>
        </div>

        {/* Left Column (RTL End, 7 Cols): Date/Time + Investigation + Media + Submit */}
        <div className="lg:col-span-7 space-y-5">
          {/* Date, Time & Investigation Details */}
          <section className="hud-card hud-reticle rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between border-b pb-2" style={{ borderColor: 'var(--border-subtle)' }}>
              <h2 className="text-base font-bold flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-sky-400" aria-hidden="true" />
                <span>תזמון ופרטי תחקיר</span>
              </h2>
              <span className="text-[11px] font-mono-num text-sky-400">LOG ENTRY</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  תאריך
                </label>
                <input
                  type="date"
                  required
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="w-full hud-input rounded-xl px-3 py-2.5 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  שעה
                </label>
                <input
                  type="time"
                  required
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  className="w-full hud-input rounded-xl px-3 py-2.5 text-sm font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  זוהה (מה היה הזיהוי שגרם לאירוע)
                </label>
                <textarea
                  rows={3}
                  value={identified}
                  onChange={(e) => setIdentified(e.target.value)}
                  placeholder="תאר את הזיהוי..."
                  className="w-full hud-input rounded-xl px-3 py-2 text-sm resize-y"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  מה נעשה (פעולות שננקטו באירוע)
                </label>
                <textarea
                  rows={3}
                  value={actionsTaken}
                  onChange={(e) => setActionsTaken(e.target.value)}
                  placeholder="תאר את הפעולות שבוצעו..."
                  className="w-full hud-input rounded-xl px-3 py-2 text-sm resize-y"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  כוחות מעורבים (מי היה באירוע)
                </label>
                <input
                  type="text"
                  value={forcesInvolved}
                  onChange={(e) => setForcesInvolved(e.target.value)}
                  placeholder="לדוגמה: רבש״ץ, סיור, כוח צבאי..."
                  className="w-full hud-input rounded-xl px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                  שם המדווח
                </label>
                <input
                  type="text"
                  required
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  className="w-full hud-input rounded-xl px-3 py-2.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1" style={{ color: 'var(--text-secondary)' }}>
                הערות נוספות
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="מידע נוסף רלוונטי..."
                className="w-full hud-input rounded-xl px-3 py-2 text-sm resize-y"
              />
            </div>
          </section>

          {/* Media Upload */}
          <section className="hud-card hud-reticle rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold">תמונות וסרטונים</h2>
              <label className="touch-target px-4 py-2 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/40 text-sky-400 text-sm font-semibold flex items-center gap-2 cursor-pointer transition">
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>הוסף תמונות / סרטונים</span>
                <input
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleFilesSelected}
                  className="hidden"
                />
              </label>
            </div>

            {mediaFiles.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
                {mediaFiles.map((item, idx) => (
                  <div
                    key={`${item.file.name}-${idx}`}
                    className="relative aspect-square rounded-xl overflow-hidden hud-elevated group"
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
                    <button
                      type="button"
                      onClick={() => handleRemoveMedia(idx)}
                      className="touch-target absolute top-1.5 left-1.5 p-1.5 rounded-lg bg-red-600/90 hover:bg-red-500 text-white shadow cursor-pointer flex items-center justify-center"
                      title="הסר קובץ"
                      aria-label="הסר קובץ"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            className="touch-target w-full py-4 px-6 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-[#002113] font-extrabold text-base sm:text-lg flex items-center justify-center gap-2.5 shadow-xl shadow-emerald-500/20 transition cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-6 h-6 animate-spin" />
                <span>שומר דיווח ומעלה מדיה...</span>
              </>
            ) : (
              <>
                <Send className="w-5 h-5" />
                <span>סיום, שמירה במערכת ושליחה בווצאפ</span>
              </>
            )}
          </button>
        </div>
      </div>
    </form>
  );
};
