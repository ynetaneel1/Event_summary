import type {
  EventTypeItem,
  FilterState,
  LocationItem,
  MediaItem,
  SecurityEvent,
  SubmitMediaPayload,
} from './types';
import { EVENT_TYPE_CATALOG, findCatalogEntry } from './data/eventTypeCatalog';

export const DEFAULT_CENTER: [number, number] = [31.6410, 35.1430];

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getNowTimeStr(): string {
  const now = new Date();
  const h = String(now.getHours()).padStart(2, '0');
  const m = String(now.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function normalizeDateStr(val: unknown): string {
  if (!val) return '';
  const str = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;

  // Handle ISO string like 2026-12-01T00:00:00.000Z
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate()
      ).padStart(2, '0')}`;
    }
    return str.slice(0, 10);
  }

  // Handle DD/MM/YYYY or DD.MM.YYYY
  const dmy = str.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (dmy) {
    return `${dmy[3]}-${dmy[2].padStart(2, '0')}-${dmy[1].padStart(2, '0')}`;
  }

  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
      parsed.getDate()
    ).padStart(2, '0')}`;
  }

  return str;
}

export function normalizeTimeStr(val: unknown): string {
  if (!val) return '00:00';
  const str = String(val).trim();

  // HH:MM or HH:MM:SS
  const hm = str.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (hm) {
    return `${hm[1].padStart(2, '0')}:${hm[2]}`;
  }

  // Google Sheets time-only ISO string (e.g. 1899-12-30T14:35:00.000Z)
  if (str.includes('T')) {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  }

  return str.slice(0, 5);
}

export function formatDisplayDate(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export function parseEventTimestamp(dateStr: string, timeStr: string): number {
  if (!dateStr) return 0;
  const normalizedDate = normalizeDateStr(dateStr);
  const normalizedTime = normalizeTimeStr(timeStr);
  const dt = new Date(`${normalizedDate}T${normalizedTime}:00`);
  if (!Number.isNaN(dt.getTime())) return dt.getTime();
  return 0;
}

export function normalizeEventTypes(raw: unknown[]): EventTypeItem[] {
  const fromCatalog = (name: string, fallbackColor: string, fallbackIcon: string): EventTypeItem => {
    const entry = findCatalogEntry(name);
    if (!entry) {
      return { name, color: fallbackColor, icon: fallbackIcon };
    }
    return {
      name,
      color: entry.color_hex || fallbackColor,
      icon: fallbackIcon,
      id: entry.id,
      order: entry.order,
      severity: entry.default_severity,
      description: entry.description,
      pngDataUrl: entry.png_data_url,
    };
  };

  if (!Array.isArray(raw) || raw.length === 0) {
    return EVENT_TYPE_CATALOG.map((entry) => ({
      name: entry.event_type,
      color: entry.color_hex,
      icon: '🛡️',
      id: entry.id,
      order: entry.order,
      severity: entry.default_severity,
      description: entry.description,
      pngDataUrl: entry.png_data_url,
    }));
  }

  return raw
    .map((item) => {
      if (typeof item === 'string') {
        const name = item.trim();
        return name ? fromCatalog(name, '#38bdf8', '🛡️') : null;
      }
      const obj = (item || {}) as Record<string, unknown>;
      const name = String(
        obj.name ?? obj.Event_Type ?? obj.eventType ?? obj.type ?? obj.label ?? ''
      ).trim();
      if (!name) return null;
      const fallbackColor = String(obj.color ?? obj.Color ?? '#38bdf8').trim() || '#38bdf8';
      const fallbackIcon = String(obj.icon ?? obj.Icon ?? '🛡️').trim() || '🛡️';
      return fromCatalog(name, fallbackColor, fallbackIcon);
    })
    .filter((x): x is EventTypeItem => x !== null)
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}

export function normalizeLocations(raw: unknown[]): LocationItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const obj = (item || {}) as Record<string, unknown>;
      const name = String(
        obj.name ?? obj.Location_Name ?? obj.locationName ?? obj.label ?? ''
      ).trim();
      if (!name) return null;
      const zone = String(obj.zone ?? obj.Zone ?? obj.area ?? 'כללי').trim() || 'כללי';
      const lat = Number(obj.lat ?? obj.Lat ?? obj.latitude ?? DEFAULT_CENTER[0]);
      const lng = Number(obj.lng ?? obj.Lng ?? obj.lon ?? obj.longitude ?? DEFAULT_CENTER[1]);
      return {
        name,
        zone,
        lat: Number.isFinite(lat) ? lat : DEFAULT_CENTER[0],
        lng: Number.isFinite(lng) ? lng : DEFAULT_CENTER[1],
      };
    })
    .filter((x): x is LocationItem => x !== null);
}

export function parseMediaJson(raw: unknown): MediaItem[] {
  if (!raw) return [];
  let arr: unknown[] = [];
  if (Array.isArray(raw)) {
    arr = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) arr = parsed;
    } catch {
      return [];
    }
  }
  return arr
    .map((m) => {
      if (!m || typeof m !== 'object') return null;
      const item = m as Record<string, unknown>;
      return {
        id: item.id ? String(item.id) : undefined,
        name: item.name ? String(item.name) : undefined,
        mimeType: item.mimeType ? String(item.mimeType) : undefined,
        type: item.type ? String(item.type) : undefined,
        url: item.url ? String(item.url) : undefined,
        thumbnailUrl: item.thumbnailUrl ? String(item.thumbnailUrl) : undefined,
        embedUrl: item.embedUrl ? String(item.embedUrl) : undefined,
      } as MediaItem;
    })
    .filter((x): x is MediaItem => x !== null);
}

export function normalizeEvents(raw: unknown[]): SecurityEvent[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item, idx) => {
      const obj = (item || {}) as Record<string, unknown>;
      const eventDate = normalizeDateStr(obj.Event_Date ?? obj.eventDate ?? obj.date ?? '');
      const eventTime = normalizeTimeStr(obj.Event_Time ?? obj.eventTime ?? obj.time ?? '');
      const lat = Number(obj.Lat ?? obj.lat ?? DEFAULT_CENTER[0]);
      const lng = Number(obj.Lng ?? obj.lng ?? DEFAULT_CENTER[1]);

      return {
        id: String(obj.Event_ID ?? obj.eventId ?? obj.id ?? `evt-${idx}`),
        Event_Date: eventDate,
        Event_Time: eventTime,
        Event_Type: String(obj.Event_Type ?? obj.eventType ?? obj.type ?? 'כללי').trim(),
        Location_Name: String(obj.Location_Name ?? obj.locationName ?? obj.location ?? '').trim(),
        Lat: Number.isFinite(lat) ? lat : DEFAULT_CENTER[0],
        Lng: Number.isFinite(lng) ? lng : DEFAULT_CENTER[1],
        Identified: String(obj.Identified ?? obj.identified ?? '').trim(),
        Actions_Taken: String(obj.Actions_Taken ?? obj.actionsTaken ?? '').trim(),
        Forces_Involved: String(obj.Forces_Involved ?? obj.forcesInvolved ?? '').trim(),
        Notes: String(obj.Notes ?? obj.notes ?? '').trim(),
        Reporter_Name: String(obj.Reporter_Name ?? obj.reporterName ?? '').trim(),
        Media_JSON: parseMediaJson(obj.Media_JSON ?? obj.mediaList ?? obj.media),
        timestampMs: parseEventTimestamp(eventDate, eventTime),
      };
    })
    .sort((a, b) => b.timestampMs - a.timestampMs);
}

export function extractDriveFileId(media: MediaItem): string | null {
  if (media.id && /^[a-zA-Z0-9_-]{15,}$/.test(media.id.trim())) {
    return media.id.trim();
  }
  const candidates = [media.url, media.thumbnailUrl, media.embedUrl];
  for (const raw of candidates) {
    if (!raw) continue;
    const byPath = raw.match(/\/d\/([a-zA-Z0-9_-]{15,})/);
    if (byPath) return byPath[1];
    const byQuery = raw.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
    if (byQuery) return byQuery[1];
  }
  return null;
}

export function getMediaImageSources(media: MediaItem): string[] {
  const fileId = extractDriveFileId(media);
  const raw = [
    fileId ? `https://lh3.googleusercontent.com/d/${fileId}=w1200` : undefined,
    fileId ? `https://drive.google.com/thumbnail?id=${fileId}&sz=w1200` : undefined,
    media.thumbnailUrl,
    media.url && !media.url.includes("/view") ? media.url : undefined,
    media.embedUrl && !media.embedUrl.includes("/preview") ? media.embedUrl : undefined,
  ];
  const seen = new Set<string>();
  for (const u of raw) {
    if (u && u.trim()) seen.add(u.trim());
  }
  return Array.from(seen);
}

export function getMediaVideoInfo(media: MediaItem): {
  videoUrl?: string;
  embedUrl?: string;
  openUrl?: string;
} {
  const fileId = extractDriveFileId(media);
  const isDriveHtml = (u?: string) =>
    Boolean(u && (u.includes("drive.google.com/file/") || u.includes("drive.google.com/open")));
  const videoUrl = media.url && !isDriveHtml(media.url) && !media.url.includes("drive.google.com/uc")
    ? media.url
    : undefined;
  const embedUrl =
    media.embedUrl ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/preview` : undefined);
  const openUrl =
    media.url ||
    (fileId ? `https://drive.google.com/file/d/${fileId}/view` : undefined) ||
    embedUrl;
  return { videoUrl, embedUrl, openUrl };
}
export function isVideoMedia(media: MediaItem): boolean {
  if (media.type === 'video') return true;
  if (media.mimeType && media.mimeType.startsWith('video/')) return true;
  if (media.name && /\.(mp4|mov|webm|avi|mkv|m4v)$/i.test(media.name)) return true;
  return false;
}

export function canShareFiles(files: File[]): boolean {
  if (
    files.length === 0 ||
    typeof navigator === 'undefined' ||
    typeof navigator.share !== 'function' ||
    typeof navigator.canShare !== 'function'
  ) {
    return false;
  }
  try {
    return navigator.canShare({ files });
  } catch {
    return false;
  }
}

function mimeToExt(mimeType: string): string {
  if (mimeType.includes('png')) return 'png';
  if (mimeType.includes('webp')) return 'webp';
  if (mimeType.includes('gif')) return 'gif';
  return 'jpg';
}

function buildImageFileName(media: MediaItem, index: number, mimeType: string): string {
  const rawName = (media.name || '').trim();
  if (rawName && /\.(jpe?g|png|webp|gif|heic)$/i.test(rawName)) {
    return rawName;
  }
  const base = rawName ? rawName.replace(/\.[^.]+$/, '') : `event-image-${index + 1}`;
  return `${base}.${mimeToExt(mimeType)}`;
}

async function fetchSingleMediaImageFile(
  media: MediaItem,
  index: number,
  signal?: AbortSignal
): Promise<File | null> {
  const fileId = extractDriveFileId(media);
  const candidates = [
    ...(fileId ? [`/.netlify/functions/media?id=${encodeURIComponent(fileId)}`] : []),
    ...getMediaImageSources(media),
  ];

  for (const url of candidates) {
    if (signal?.aborted) return null;
    try {
      const res = await fetch(url, {
        signal,
        mode: 'cors',
        referrerPolicy: 'no-referrer',
      });
      if (!res.ok) continue;

      const blob = await res.blob();
      if (blob.size === 0) continue;
      if (blob.type && !blob.type.startsWith('image/')) continue;

      const mimeType = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
      const fileName = buildImageFileName(media, index, mimeType);
      return new File([blob], fileName, { type: mimeType });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') return null;
    }
  }
  return null;
}

export async function fetchMediaImageFiles(
  images: MediaItem[],
  signal?: AbortSignal
): Promise<File[]> {
  const results = await Promise.all(
    images.map((media, idx) => fetchSingleMediaImageFile(media, idx, signal))
  );
  return results.filter((f): f is File => f !== null);
}

function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function isTimeInWindow(eventTime: string, fromTime: string, toTime: string): boolean {
  if (!fromTime || !toTime) return true;
  if (fromTime === '00:00' && (toTime === '23:59' || toTime === '24:00')) return true;
  const t = timeToMinutes(eventTime || '00:00');
  const start = timeToMinutes(fromTime);
  const end = timeToMinutes(toTime);
  if (start <= end) {
    return t >= start && t <= end;
  }
  // Crosses midnight (e.g., 22:00 to 04:00)
  return t >= start || t <= end;
}

export function filterEvents(events: SecurityEvent[], filters: FilterState): SecurityEvent[] {
  const now = Date.now();
  let minTs = 0;
  let maxTs = Number.POSITIVE_INFINITY;

  if (filters.datePreset === '24h') {
    minTs = now - 24 * 60 * 60 * 1000;
  } else if (filters.datePreset === '7d') {
    minTs = now - 7 * 24 * 60 * 60 * 1000;
  } else if (filters.datePreset === '30d') {
    minTs = now - 30 * 24 * 60 * 60 * 1000;
  } else if (filters.datePreset === 'custom') {
    if (filters.dateFrom) {
      minTs = new Date(`${filters.dateFrom}T00:00:00`).getTime();
    }
    if (filters.dateTo) {
      maxTs = new Date(`${filters.dateTo}T23:59:59`).getTime();
    }
  }

  const searchLower = filters.searchText.trim().toLowerCase();

  return events.filter((ev) => {
    if (filters.datePreset !== 'all') {
      if (ev.timestampMs < minTs || ev.timestampMs > maxTs) return false;
    }

    if (!isTimeInWindow(ev.Event_Time, filters.timeFrom, filters.timeTo)) {
      return false;
    }

    if (filters.eventType && ev.Event_Type !== filters.eventType) {
      return false;
    }

    if (filters.locationName && ev.Location_Name !== filters.locationName) {
      return false;
    }

    if (searchLower) {
      const haystack = [
        ev.Event_Type,
        ev.Location_Name,
        ev.Identified,
        ev.Actions_Taken,
        ev.Forces_Involved,
        ev.Notes,
        ev.Reporter_Name,
        ev.Event_Date,
        ev.Event_Time,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchLower)) return false;
    }

    return true;
  });
}

export function buildWhatsappSummary(ev: SecurityEvent): string {
  const dateStr = formatDisplayDate(ev.Event_Date);
  const timeStr = ev.Event_Time?.trim() || '';
  const locationStr = ev.Location_Name?.trim() || `${ev.Lat.toFixed(5)}, ${ev.Lng.toFixed(5)}`;

  const lines: string[] = [
    `*סיכום אירוע חריג | ${dateStr} | ${timeStr}*`,
    '',
    `*מיקום / גזרה:* ${locationStr}`,
    `*סוג אירוע:* ${ev.Event_Type?.trim() || ''}`,
  ];

  if (ev.Identified?.trim()) {
    lines.push(`*מה זוהה:* ${ev.Identified.trim()}`);
  }
  if (ev.Actions_Taken?.trim()) {
    lines.push(`*מה בוצע:* ${ev.Actions_Taken.trim()}`);
  }
  if (ev.Forces_Involved?.trim()) {
    lines.push(`*כוחות בשטח:* ${ev.Forces_Involved.trim()}`);
  }
  if (ev.Notes?.trim()) {
    lines.push(`*הערות נוספות:* ${ev.Notes.trim()}`);
  }

  return lines.join('\n');
}

export async function fileToBase64Payload(file: File): Promise<SubmitMediaPayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIndex = result.indexOf(',');
      const base64 = commaIndex >= 0 ? result.slice(commaIndex + 1) : result;
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      });
    };
    reader.onerror = () => reject(new Error(`שגיאה בקריאת הקובץ ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function getEventTypeMeta(
  eventTypeName: string,
  eventTypes: EventTypeItem[]
): EventTypeItem {
  const found = eventTypes.find((t) => t.name === eventTypeName);
  if (found) return found;
  const catalogEntry = findCatalogEntry(eventTypeName);
  if (catalogEntry) {
    return {
      name: catalogEntry.event_type,
      color: catalogEntry.color_hex,
      icon: '🛡️',
      id: catalogEntry.id,
      order: catalogEntry.order,
      severity: catalogEntry.default_severity,
      description: catalogEntry.description,
      pngDataUrl: catalogEntry.png_data_url,
    };
  }
  return { name: eventTypeName || 'כללי', color: '#38bdf8', icon: '🛡️' };
}
