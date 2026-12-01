export type ThemeMode = 'dark' | 'light';

export type TabId = 'report' | 'map' | 'table';

export interface UserInfo {
  email: string;
  name: string;
  role: string;
}

export interface EventTypeItem {
  name: string;
  color: string;
  icon: string;
}

export interface LocationItem {
  name: string;
  zone: string;
  lat: number;
  lng: number;
}

export interface MediaItem {
  id?: string;
  name?: string;
  mimeType?: string;
  type?: 'image' | 'video' | string;
  url?: string;
  thumbnailUrl?: string;
  embedUrl?: string;
}

export interface SecurityEvent {
  id: string;
  Event_Date: string;
  Event_Time: string;
  Event_Type: string;
  Location_Name: string;
  Lat: number;
  Lng: number;
  Identified: string;
  Actions_Taken: string;
  Forces_Involved: string;
  Notes: string;
  Reporter_Name: string;
  Media_JSON: MediaItem[];
  timestampMs: number;
}

export interface ApiBootstrapResponse {
  status: string;
  message?: string;
  user?: UserInfo;
  events?: unknown[];
  locations?: unknown[];
  eventTypes?: unknown[];
}

export interface SubmitMediaPayload {
  name: string;
  mimeType: string;
  base64: string;
}

export interface SubmitEventPayload {
  email: string;
  Event_Date: string;
  Event_Time: string;
  Event_Type: string;
  Location_Name: string;
  Lat: number;
  Lng: number;
  Identified: string;
  Actions_Taken: string;
  Forces_Involved: string;
  Notes: string;
  Reporter_Name: string;
  mediaFiles: SubmitMediaPayload[];
}

export interface SubmitEventResponse {
  status: string;
  message?: string;
  eventId?: string;
  whatsappText?: string;
  folderUrl?: string;
  mediaList?: MediaItem[];
}

export type DatePreset = '24h' | '7d' | '30d' | 'all' | 'custom';

export interface FilterState {
  datePreset: DatePreset;
  dateFrom: string;
  dateTo: string;
  timeFrom: string;
  timeTo: string;
  eventType: string;
  locationName: string;
  searchText: string;
}
