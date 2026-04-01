'use client';
import { useState, useEffect, useCallback } from 'react';
import { listDocuments } from '@/lib/api';
import { formatRelative, formatBytes, getFileIcon, getStatusBg } from '@/lib/utils';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { Document, ListFilters } from '@/types';

const STATUSES = ['', 'queued', 'processing', 'completed', 'failed', 'finalized'];
const STATUS_LABELS: Record<string, string> = {
  '': 'All',
  queued: 'Queued',
  processing: 'Processing',
  completed: 'Completed',
  failed: 'Failed',
  finalized: 'Finalized',
};

export default function DashboardPage() {
  const [docs, setDocs] = useState<Document[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<ListFilters>({
    search: '',
    status: '',
    sort_by: 'uploaded_at',
    sort_order: 'desc',
    page: 1,
  });

  const fetchDocs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listDocuments(filters);
      setDocs(res.items);
      setTotal(res.total);
      setTotalPages(res.total_pages);
    } catch {
      // backend may not be running
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    fetchDocs();
    const interval = setInterval(fetchDocs, 5000); // auto-refresh
    return () => clearInterval(interval);
  }, [fetchDocs]);

  const setFilter = (key: keyof ListFilters, val: string | number) => {
    setFilters((prev) => ({ ...prev, [key]: val, page: 1 }));
  };

  const stats = {
    total,
    queued: docs.filter((d) => d.latest_job?.status === 'queued').length,
    processing: docs.filter((d) => d.latest_job?.status === 'processing').length,
    completed: docs.filter((d) => d.latest_job?.status === 'completed').length,
    failed: docs.filter((d) => d.latest_job?.status === 'failed').length,
    finalized: docs.filter((d) => d.latest_job?.status === 'finalized').length,
  };

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between mb-8">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight mb-1">
            Document Dashboard
          </h1>
          <p style={{ color: 'hsl(214 14% 55%)' }} className="text-sm">
            {total} document{total !== 1 ? 's' : ''} · Auto-refreshes every 5s
          </p>
        </div>
        <a href="/upload" className="btn btn-primary">
          ⬆ Upload Documents
        </a>
      </div>

      {/* Stat cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mb-8">
        {(Object.entries(stats) as [string, number][]).map(([key, val]) => (
          <div
            key={key}
            className="card rounded-xl p-4 cursor-pointer card-hover"
            onClick={() => key !== 'total' && setFilter('status', key === filters.status ? '' : key)}
            style={{
              borderColor:
                key === filters.status
                  ? 'hsl(199 89% 48% / 0.4)'
                  : undefined,
            }}
          >
            <p
              className="text-2xl font-display font-bold mb-1"
              style={{
                color: key === 'total' ? 'hsl(210 20% 92%)' : getStatusColor(key),
              }}
            >
              {val}
            </p>
            <p className="text-xs uppercase tracking-widest font-medium" style={{ color: 'hsl(214 14% 45%)' }}>
              {key === 'total' ? 'Total' : STATUS_LABELS[key]}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-5">
        <input
          className="input max-w-64"
          placeholder="Search by filename…"
          value={filters.search}
          onChange={(e) => setFilter('search', e.target.value)}
        />
        <select
          className="input w-auto"
          value={filters.status}
          onChange={(e) => setFilter('status', e.target.value)}
        >
          {STATUSES.map((s) => (
            <option key={s} value={s}>{STATUS_LABELS[s]}</option>
          ))}
        </select>
        <select
          className="input w-auto"
          value={`${filters.sort_by}:${filters.sort_order}`}
          onChange={(e) => {
            const [by, order] = e.target.value.split(':');
            setFilters((prev) => ({ ...prev, sort_by: by, sort_order: order, page: 1 }));
          }}
        >
          <option value="uploaded_at:desc">Newest first</option>
          <option value="uploaded_at:asc">Oldest first</option>
          <option value="original_filename:asc">Name A–Z</option>
          <option value="original_filename:desc">Name Z–A</option>
          <option value="file_size:desc">Largest first</option>
          <option value="file_size:asc">Smallest first</option>
        </select>
        <button className="btn btn-ghost ml-auto" onClick={fetchDocs}>
          ↻ Refresh
        </button>
      </div>

      {/* Table */}
      <div className="card rounded-xl overflow-hidden">
        {loading && docs.length === 0 ? (
          <SkeletonTable />
        ) : docs.length === 0 ? (
          <EmptyState />
        ) : (
          <>
            <table className="w-full">
              <thead>
                <tr style={{ borderBottom: '1px solid hsl(226 10% 16%)' }}>
                  {['Document', 'Type', 'Size', 'Status', 'Progress', 'Uploaded', ''].map((h) => (
                    <th
                      key={h}
                      className="text-left px-4 py-3 text-xs uppercase tracking-widest font-semibold"
                      style={{ color: 'hsl(214 14% 45%)' }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {docs.map((doc) => (
                  <DocumentRow key={doc.id} doc={doc} />
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div
                className="px-4 py-3 flex items-center justify-between border-t"
                style={{ borderColor: 'hsl(226 10% 14%)' }}
              >
                <p className="text-xs" style={{ color: 'hsl(214 14% 45%)' }}>
                  Page {filters.page} of {totalPages}
                </p>
                <div className="flex gap-2">
                  <button
                    className="btn btn-ghost py-1 px-3 text-xs"
                    disabled={filters.page <= 1}
                    onClick={() => setFilter('page', filters.page - 1)}
                  >
                    ← Prev
                  </button>
                  <button
                    className="btn btn-ghost py-1 px-3 text-xs"
                    disabled={filters.page >= totalPages}
                    onClick={() => setFilter('page', filters.page + 1)}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function DocumentRow({ doc }: { doc: Document }) {
  const job = doc.latest_job;
  return (
    <tr
      className="transition-colors"
      style={{ borderBottom: '1px solid hsl(226 10% 13%)' }}
      onMouseEnter={(e) => (e.currentTarget.style.background = 'hsl(224 12% 12%)')}
      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
    >
      <td className="px-4 py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-lg flex-shrink-0">{getFileIcon(doc.file_type)}</span>
          <div className="min-w-0">
            <p className="text-sm font-medium truncate max-w-52" title={doc.original_filename}>
              {doc.original_filename}
            </p>
            <p className="text-xs font-mono" style={{ color: 'hsl(214 14% 42%)' }}>
              {doc.id.slice(0, 8)}…
            </p>
          </div>
        </div>
      </td>
      <td className="px-4 py-3">
        <span
          className="text-xs font-mono px-2 py-0.5 rounded"
          style={{ background: 'hsl(226 10% 18%)', color: 'hsl(199 89% 55%)' }}
        >
          {doc.file_type}
        </span>
      </td>
      <td className="px-4 py-3 text-sm" style={{ color: 'hsl(214 14% 55%)' }}>
        {formatBytes(doc.file_size)}
      </td>
      <td className="px-4 py-3">
        {job ? <StatusBadge status={job.status} animate /> : (
          <span className="text-xs" style={{ color: 'hsl(214 14% 40%)' }}>No job</span>
        )}
      </td>
      <td className="px-4 py-3 w-36">
        {job && (
          <ProgressBar
            pct={job.progress_pct}
            stage={job.current_stage}
            status={job.status}
            showLabel={false}
          />
        )}
      </td>
      <td className="px-4 py-3 text-xs" style={{ color: 'hsl(214 14% 50%)' }}>
        {formatRelative(doc.uploaded_at)}
      </td>
      <td className="px-4 py-3">
        <div className="flex gap-1.5">
          <a
            href={`/documents/${doc.id}`}
            className="btn btn-ghost py-1 px-3 text-xs"
          >
            View
          </a>
          {job && (
            <a
              href={`/jobs/${job.id}`}
              className="btn btn-ghost py-1 px-3 text-xs"
              style={{ color: 'hsl(199 89% 55%)' }}
            >
              Job →
            </a>
          )}
        </div>
      </td>
    </tr>
  );
}

function getStatusColor(key: string): string {
  const map: Record<string, string> = {
    total: 'hsl(210 20% 92%)',
    queued: 'hsl(38 95% 55%)',
    processing: 'hsl(213 90% 62%)',
    completed: 'hsl(152 65% 50%)',
    failed: 'hsl(0 80% 60%)',
    finalized: 'hsl(263 70% 65%)',
  };
  return map[key] ?? 'hsl(210 20% 92%)';
}

function SkeletonTable() {
  return (
    <div className="p-4 space-y-3">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="skeleton h-14 w-full rounded-lg" />
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-20 gap-4">
      <div className="text-5xl opacity-30">📭</div>
      <p className="font-medium" style={{ color: 'hsl(214 14% 50%)' }}>
        No documents yet
      </p>
      <a href="/upload" className="btn btn-primary mt-1">
        Upload your first document
      </a>
    </div>
  );
}
