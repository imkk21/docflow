import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { formatDistanceToNow, format } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export function formatDate(dateStr: string): string {
  try {
    return format(new Date(dateStr), 'MMM d, yyyy HH:mm');
  } catch {
    return dateStr;
  }
}

export function formatRelative(dateStr: string): string {
  try {
    return formatDistanceToNow(new Date(dateStr), { addSuffix: true });
  } catch {
    return dateStr;
  }
}

export function getStatusColor(status: string): string {
  const map: Record<string, string> = {
    queued: 'text-amber-400',
    processing: 'text-blue-400',
    completed: 'text-emerald-400',
    failed: 'text-red-400',
    finalized: 'text-violet-400',
  };
  return map[status] ?? 'text-gray-400';
}

export function getStatusBg(status: string): string {
  const map: Record<string, string> = {
    queued: 'bg-amber-400/10 text-amber-400 border-amber-400/20',
    processing: 'bg-blue-400/10 text-blue-400 border-blue-400/20',
    completed: 'bg-emerald-400/10 text-emerald-400 border-emerald-400/20',
    failed: 'bg-red-400/10 text-red-400 border-red-400/20',
    finalized: 'bg-violet-400/10 text-violet-400 border-violet-400/20',
  };
  return map[status] ?? 'bg-gray-400/10 text-gray-400 border-gray-400/20';
}

export function getFileIcon(ext: string): string {
  const map: Record<string, string> = {
    '.pdf': '📄',
    '.docx': '📝',
    '.txt': '📃',
    '.csv': '📊',
    '.xlsx': '📈',
    '.md': '📋',
  };
  return map[ext.toLowerCase()] ?? '📄';
}

export function stageLabel(stage?: string): string {
  const map: Record<string, string> = {
    received: 'Received',
    parsing_started: 'Parsing Document',
    parsing_completed: 'Parsing Complete',
    extraction_started: 'Extracting Fields',
    extraction_completed: 'Extraction Complete',
    storing: 'Storing Result',
    completed: 'Completed',
    failed: 'Failed',
  };
  return stage ? (map[stage] ?? stage) : 'Waiting';
}

export function downloadUrl(url: string, filename: string) {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
