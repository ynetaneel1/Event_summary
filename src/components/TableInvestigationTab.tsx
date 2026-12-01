import React from 'react';
import * as XLSX from 'xlsx';
import { Download, Eye, Film, Image as ImageIcon } from 'lucide-react';
import type {
  EventTypeItem,
  FilterState,
  LocationItem,
  SecurityEvent,
} from '../types';
import { formatDisplayDate, getEventTypeMeta, getTodayDateStr } from '../utils';
import { FilterToolbar } from './FilterToolbar';

interface TableInvestigationTabProps {
  events: SecurityEvent[];
  filteredEvents: SecurityEvent[];
  filters: FilterState;
  onFiltersChange: (next: FilterState) => void;
  eventTypes: EventTypeItem[];
  locations: LocationItem[];
  onSelectEvent: (ev: SecurityEvent) => void;
}

export const TableInvestigationTab: React.FC<TableInvestigationTabProps> = ({
  events,
  filteredEvents,
  filters,
  onFiltersChange,
  eventTypes,
  locations,
  onSelectEvent,
}) => {
  const handleExportExcel = () => {
    const rows = filteredEvents.map((ev) => ({
      'תאריך': formatDisplayDate(ev.Event_Date),
      'שעה': ev.Event_Time,
      'סוג אירוע': ev.Event_Type,
      'מיקום': ev.Location_Name,
      'קו רוחב (Lat)': ev.Lat,
      'קו אורך (Lng)': ev.Lng,
      'זוהה': ev.Identified,
      'מה נעשה': ev.Actions_Taken,
      'כוחות מעורבים': ev.Forces_Involved,
      'הערות': ev.Notes,
      'מדווח': ev.Reporter_Name,
      'כמות קבצי מדיה': ev.Media_JSON.length,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws['!views'] = [{ RTL: true }];
    ws['!cols'] = [
      { wch: 12 },
      { wch: 8 },
      { wch: 18 },
      { wch: 22 },
      { wch: 12 },
      { wch: 12 },
      { wch: 28 },
      { wch: 28 },
      { wch: 22 },
      { wch: 26 },
      { wch: 16 },
      { wch: 14 },
    ];

    const wb = XLSX.utils.book_new();
    if (!wb.Workbook) wb.Workbook = {};
    wb.Workbook.Views = [{ RTL: true }];
    XLSX.utils.book_append_sheet(wb, ws, 'תחקור אירועים');

    XLSX.writeFile(wb, `migdal-oz-events-${getTodayDateStr()}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <FilterToolbar
        filters={filters}
        onChange={onFiltersChange}
        eventTypes={eventTypes}
        locations={locations}
        filteredCount={filteredEvents.length}
        totalCount={events.length}
        showSearch
      />

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg font-bold">
          טבלת תחקור אירועים ({filteredEvents.length})
        </h2>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={filteredEvents.length === 0}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-sm font-bold flex items-center gap-2 transition cursor-pointer shadow-lg shadow-emerald-600/20"
        >
          <Download className="w-4 h-4" />
          <span>ייצוא לאקסל (.xlsx)</span>
        </button>
      </div>

      <div className="hud-card rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-right text-sm border-collapse">
            <thead>
              <tr
                className="border-b text-xs uppercase"
                style={{
                  borderColor: 'var(--border-color)',
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap">תאריך ושעה</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap">סוג אירוע</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap">מיקום</th>
                <th className="py-3 px-3.5 font-semibold">זוהה</th>
                <th className="py-3 px-3.5 font-semibold">מה נעשה</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap">כוחות</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap">מדווח</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap text-center">מדיה</th>
                <th className="py-3 px-3.5 font-semibold whitespace-nowrap text-center">פרטים</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredEvents.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="py-12 text-center text-sm"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    לא נמצאו אירועים התואמים לסינון הנוכחי
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => {
                  const meta = getEventTypeMeta(ev.Event_Type, eventTypes);
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => onSelectEvent(ev)}
                      className="hover:bg-sky-500/10 transition cursor-pointer"
                    >
                      <td className="py-3 px-3.5 whitespace-nowrap font-mono-num text-xs">
                        <div className="font-semibold">{formatDisplayDate(ev.Event_Date)}</div>
                        <div style={{ color: 'var(--text-muted)' }}>{ev.Event_Time}</div>
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <span
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border"
                          style={{
                            backgroundColor: `${meta.color}18`,
                            borderColor: `${meta.color}55`,
                          }}
                        >
                          <span>{meta.icon}</span>
                          <span>{ev.Event_Type}</span>
                        </span>
                      </td>

                      <td className="py-3 px-3.5 max-w-[180px] truncate font-medium">
                        {ev.Location_Name || '—'}
                      </td>

                      <td className="py-3 px-3.5 max-w-[200px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {ev.Identified || '—'}
                      </td>

                      <td className="py-3 px-3.5 max-w-[200px] truncate" style={{ color: 'var(--text-secondary)' }}>
                        {ev.Actions_Taken || '—'}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap text-xs">
                        {ev.Forces_Involved || '—'}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap text-xs">
                        {ev.Reporter_Name || '—'}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap text-center">
                        {ev.Media_JSON.length > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 text-xs font-mono-num">
                            <ImageIcon className="w-3 h-3" />
                            <Film className="w-3 h-3" />
                            {ev.Media_JSON.length}
                          </span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>—</span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 whitespace-nowrap text-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEvent(ev);
                          }}
                          className="p-1.5 rounded-lg hover:bg-sky-500/20 text-sky-400 transition cursor-pointer"
                          title="צפה בפרטי אירוע"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
