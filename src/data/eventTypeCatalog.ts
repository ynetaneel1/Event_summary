export interface EventTypeCatalogEntry {
  order: number;
  id: string;
  event_type: string;
  color_hex: string;
  default_severity: 'חריג' | 'גבוהה' | 'בינונית' | 'נמוכה';
  description: string;
  png_data_url: string;
}

export const EVENT_TYPE_CATALOG: EventTypeCatalogEntry[] = [
  {
    order: 1,
    id: 'tomahawk',
    event_type: 'נוהל טומהוק',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'התקרבות חריגה לגדר היישוב',
    png_data_url: '/event-icons/01_tomahawk.png',
  },
  {
    order: 2,
    id: 'night_knight_g',
    event_type: "אביר לילה ג'",
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'חדירה ליישוב',
    png_data_url: '/event-icons/02_night_knight_g.png',
  },
  {
    order: 3,
    id: 'night_knight_b_full',
    event_type: "אביר לילה ב' מלא",
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'התראה מודיעינית',
    png_data_url: '/event-icons/03_night_knight_b_full.png',
  },
  {
    order: 4,
    id: 'night_knight_b_mil',
    event_type: "אביר לילה ב' צבאי",
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'התראה מודיעינית חריגה',
    png_data_url: '/event-icons/04_night_knight_b_mil.png',
  },
  {
    order: 5,
    id: 'open_circle',
    event_type: 'מעגל פתוח',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'פיגוע בתוך היישוב',
    png_data_url: '/event-icons/05_open_circle.png',
  },
  {
    order: 6,
    id: 'hot_hammer',
    event_type: 'פטיש חם',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'פיגוע מחוץ ליישוב',
    png_data_url: '/event-icons/06_hot_hammer.png',
  },
  {
    order: 7,
    id: 'suspicious_person',
    event_type: 'אדם חשוד',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'אדם חשוד',
    png_data_url: '/event-icons/07_suspicious_person.png',
  },
  {
    order: 8,
    id: 'suspicious_vehicle',
    event_type: 'רכב חשוד',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'רכב חשוד',
    png_data_url: '/event-icons/08_suspicious_vehicle.png',
  },
  {
    order: 9,
    id: 'stone_throwing',
    event_type: 'זריקות אבנים',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'זריקות אבנים',
    png_data_url: '/event-icons/09_stone_throwing.png',
  },
  {
    order: 10,
    id: 'molotov',
    event_type: 'בקבוק תבערה',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'בקבוק תבערה',
    png_data_url: '/event-icons/10_molotov.png',
  },
  {
    order: 11,
    id: 'fence_approach',
    event_type: 'התקרבות לגדר',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'התקרבות לגדר היישוב',
    png_data_url: '/event-icons/11_fence_approach.png',
  },
  {
    order: 12,
    id: 'gunfire_explosion',
    event_type: 'קולות ירי/נפץ',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'שמיעת קולות ירי או נפץ',
    png_data_url: '/event-icons/12_gunfire_explosion.png',
  },
  {
    order: 13,
    id: 'drone',
    event_type: 'רחפן',
    color_hex: '#EAB308',
    default_severity: 'בינונית',
    description: 'רחפן זוהה במרחב מסביב או בתוך היישוב',
    png_data_url: '/event-icons/13_drone.png',
  },
  {
    order: 14,
    id: 'civil_disorder',
    event_type: 'הפרת סדר',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'הפרת סדר / התקהלות חריגה',
    png_data_url: '/event-icons/14_civil_disorder.png',
  },
  {
    order: 15,
    id: 'criminal_theft',
    event_type: 'אירוע פלילי/גניבה',
    color_hex: '#EAB308',
    default_severity: 'בינונית',
    description: 'אירוע פלילי או גניבה',
    png_data_url: '/event-icons/15_criminal_theft.png',
  },
  {
    order: 16,
    id: 'resident_report',
    event_type: 'דיווח תושב',
    color_hex: '#EAB308',
    default_severity: 'בינונית',
    description: 'דיווח תושב',
    png_data_url: '/event-icons/16_resident_report.png',
  },
  {
    order: 17,
    id: 'fence_fault',
    event_type: 'תקלת גדר',
    color_hex: '#38BDF8',
    default_severity: 'נמוכה',
    description: 'תקלה טכנית בגדר ההיקפית',
    png_data_url: '/event-icons/17_fence_fault.png',
  },
  {
    order: 18,
    id: 'camera_fault',
    event_type: 'תקלת מצלמה',
    color_hex: '#38BDF8',
    default_severity: 'נמוכה',
    description: 'תקלה טכנית במצלמה',
    png_data_url: '/event-icons/18_camera_fault.png',
  },
  {
    order: 19,
    id: 'routine_other',
    event_type: 'בדיקת שגרה / אחר',
    color_hex: '#38BDF8',
    default_severity: 'נמוכה',
    description: 'בדיקת שגרה או אירוע כללי',
    png_data_url: '/event-icons/19_routine_other.png',
  },
];

const EVENT_TYPE_ALIASES: Record<string, EventTypeCatalogEntry> = {
  'כלי טיס': {
    order: 13.5,
    id: 'aircraft',
    event_type: 'כלי טיס',
    color_hex: '#EAB308',
    default_severity: 'בינונית',
    description: 'כלי טיס במרחב היישוב',
    png_data_url: '/event-icons/13_drone.png',
  },
  'התקהלות': {
    order: 14.5,
    id: 'gathering',
    event_type: 'התקהלות',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'התקהלות חריגה',
    png_data_url: '/event-icons/14_civil_disorder.png',
  },
  'אירוע רפואי': {
    order: 14.6,
    id: 'medical',
    event_type: 'אירוע רפואי',
    color_hex: '#EA580C',
    default_severity: 'גבוהה',
    description: 'אירוע רפואי או פינוי',
    png_data_url: '/event-icons/20_medical.png',
  },
  'שריפה': {
    order: 10.5,
    id: 'fire',
    event_type: 'שריפה',
    color_hex: '#DC2626',
    default_severity: 'חריג',
    description: 'שריפה או דליקה',
    png_data_url: '/event-icons/21_fire.png',
  },
  'אחר': {
    order: 19.5,
    id: 'other',
    event_type: 'אחר',
    color_hex: '#38BDF8',
    default_severity: 'נמוכה',
    description: 'אירוע אחר',
    png_data_url: '/event-icons/19_routine_other.png',
  },
};

const catalogByName = new Map<string, EventTypeCatalogEntry>();
for (const entry of EVENT_TYPE_CATALOG) {
  catalogByName.set(entry.event_type.trim(), entry);
}

export function findCatalogEntry(eventTypeName: string): EventTypeCatalogEntry | undefined {
  const key = (eventTypeName || '').trim();
  return catalogByName.get(key) || EVENT_TYPE_ALIASES[key];
}
