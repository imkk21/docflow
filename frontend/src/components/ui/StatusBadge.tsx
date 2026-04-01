'use client';
import { getStatusBg } from '@/lib/utils';
import type { JobStatus } from '@/types';

const STATUS_ICONS: Record<string, string> = {
  queued: '⏳',
  processing: '⚙️',
  completed: '✓',
  failed: '✕',
  finalized: '★',
};

const STATUS_LABELS: Record<string, string> = {
  queued: 'Queued',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  finalized: 'Finalized',
};

interface StatusBadgeProps {
  status: JobStatus | string;
  animate?: boolean;
}

export function StatusBadge({ status, animate }: StatusBadgeProps) {
  return (
    <span className={`badge ${getStatusBg(status)}`}>
      {animate && status === 'processing' ? (
        <span className="inline-block w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
      ) : (
        <span>{STATUS_ICONS[status] ?? '•'}</span>
      )}
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}
