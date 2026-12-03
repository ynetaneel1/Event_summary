import React from 'react';
import type { EventTypeItem } from '../types';

interface EventTypeIconProps {
  meta: Pick<EventTypeItem, 'name' | 'icon' | 'pngDataUrl' | 'color'>;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_MAP = {
  xs: 'w-5 h-[25px]',
  sm: 'w-6 h-[30px]',
  md: 'w-8 h-10',
  lg: 'w-10 h-[50px]',
} as const;

export const EventTypeIcon: React.FC<EventTypeIconProps> = ({
  meta,
  size = 'sm',
  className = '',
}) => {
  if (meta.pngDataUrl) {
    return (
      <img
        src={meta.pngDataUrl}
        alt={meta.name}
        className={`${SIZE_MAP[size]} object-contain shrink-0 select-none ${className}`}
        draggable={false}
      />
    );
  }

  return (
    <span className={`inline-flex items-center justify-center shrink-0 ${className}`} aria-hidden="true">
      {meta.icon || '🛡️'}
    </span>
  );
};

export function getSeverityBadgeStyle(severity?: string): {
  bg: string;
  text: string;
  border: string;
} {
  switch (severity) {
    case 'חריג':
      return {
        bg: 'rgba(220, 38, 38, 0.18)',
        text: '#f87171',
        border: 'rgba(220, 38, 38, 0.5)',
      };
    case 'גבוהה':
      return {
        bg: 'rgba(234, 88, 12, 0.18)',
        text: '#fb923c',
        border: 'rgba(234, 88, 12, 0.5)',
      };
    case 'בינונית':
      return {
        bg: 'rgba(234, 179, 8, 0.18)',
        text: '#facc15',
        border: 'rgba(234, 179, 8, 0.5)',
      };
    case 'נמוכה':
    default:
      return {
        bg: 'rgba(56, 189, 248, 0.18)',
        text: '#38bdf8',
        border: 'rgba(56, 189, 248, 0.5)',
      };
  }
}
