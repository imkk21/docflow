'use client';
import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { getJob, updateReviewedData, finalizeJob, retryJob, getExportJsonUrl, getExportCsvUrl } from '@/lib/api';
import { useJobProgress } from '@/hooks/useJobProgress';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { formatDate, formatRelative, formatBytes, getFileIcon, downloadUrl } from '@/lib/utils';
import type { Job, ExtractedData } from '@/types';

export default function JobPage() {
  const params = useParams();
  const jobId = params.id as string;

  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [finalizing, setFinalizing] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [editData, setEditData] = useState<ExtractedData | null>(null);
  const [liveMessage, setLiveMessage] = useState<string>('');

  const fetchJob = useCallback(async () => {
    try {
      const j = await getJob(jobId);
      setJob(j);
    } catch {
      toast.error('Job not found');
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => {
    fetchJob();
  }, [fetchJob]);

  // SSE progress
  const isActive = job?.status === 'queued' || job?.status === 'processing';
  useJobProgress(isActive ? jobId : null, {
    onProgress: (evt) => {
      setLiveMessage(evt.message ?? '');
      setJob((prev) =>
        prev
          ? {
              ...prev,
              status: (evt.stage === 'completed' ? 'completed' : prev.status) as any,
              current_stage: (evt.stage as any) ?? prev.current_stage,
              progress_pct: evt.progress_pct ?? prev.progress_pct,
            }
          : prev
      );
    },
    onComplete: () => {
      toast.success('Document processed successfully!');
      fetchJob();
    },
    onFailed: () => {
      toast.error('Processing failed');
      fetchJob();
    },
  });

  const activeData = job?.reviewed_data ?? job?.extracted_data;

  const startEdit = () => {
    setEditData(activeData ? JSON.parse(JSON.stringify(activeData)) : null);
    setEditing(true);
  };

  const cancelEdit = () => {
    setEditing(false);
    setEditData(null);
  };

  const saveReview = async () => {
    if (!editData) return;
    setSaving(true);
    try {
      const updated = await updateReviewedData(jobId, editData);
      setJob(updated);
      setEditing(false);
      toast.success('Changes saved');
    } catch {
      toast.error('Failed to save changes');
    } finally {
      setSaving(false);
    }
  };

  const handleFinalize = async () => {
    setFinalizing(true);
    try {
      const updated = await finalizeJob(jobId);
      setJob(updated);
      toast.success('Job finalized! ✓');
    } catch (e: any) {
      toast.error(e?.response?.data?.detail ?? 'Finalization failed');
    } finally {
      setFinalizing(false);
    }
  };

  const handleRetry = async () => {
    setRetrying(true);
    try {
      const updated = await retryJob(jobId);
      setJob(updated);
      toast.success('Job re-queued for processing');
    } catch {
      toast.error('Retry failed');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) return <LoadingSkeleton />;
  if (!job) return <NotFound />;

  const displayData = job.finalized_data ?? job.reviewed_data ?? job.extracted_data;
  const canEdit = job.status === 'completed';
  const canFinalize = job.status === 'completed';
  const canRetry = job.status === 'failed';
  const canExport = job.status === 'finalized' || job.status === 'completed';

  return (
    <div className="max-w-5xl mx-auto px-6 py-8 animate-fade-in">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: 'hsl(214 14% 45%)' }}>
        <a href="/" style={{ color: 'hsl(199 89% 48%)' }}>Dashboard</a>
        <span>/</span>
        <span>Job {jobId.slice(0, 8)}…</span>
      </div>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-3 mb-1">
            <h1 className="font-display font-bold text-2xl tracking-tight">
              {displayData?.title ?? 'Processing…'}
            </h1>
            <StatusBadge status={job.status} animate />
          </div>
          <p className="text-sm font-mono" style={{ color: 'hsl(214 14% 45%)' }}>
            Job ID: {jobId}
          </p>
        </div>

        {/* Actions */}
        <div className="flex gap-2 flex-wrap">
          {canRetry && (
            <button
              className="btn btn-ghost"
              onClick={handleRetry}
              disabled={retrying}
            >
              {retrying ? '…' : '↻ Retry'}
            </button>
          )}
          {canEdit && !editing && (
            <button className="btn btn-ghost" onClick={startEdit}>
              ✎ Edit
            </button>
          )}
          {canFinalize && (
            <button
              className="btn btn-primary"
              onClick={handleFinalize}
              disabled={finalizing}
            >
              {finalizing ? '…' : '★ Finalize'}
            </button>
          )}
          {canExport && (
            <>
              <a
                href={getExportJsonUrl(jobId)}
                download
                className="btn btn-ghost"
              >
                ↓ JSON
              </a>
              <a
                href={getExportCsvUrl(jobId)}
                download
                className="btn btn-ghost"
              >
                ↓ CSV
              </a>
            </>
          )}
        </div>
      </div>

      {/* Progress card */}
      {(job.status === 'queued' || job.status === 'processing') && (
        <div className="card rounded-xl p-5 mb-6 animate-slide-up glow-accent">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
            <p className="font-medium text-sm">
              {liveMessage || 'Waiting for worker…'}
            </p>
          </div>
          <ProgressBar
            pct={job.progress_pct}
            stage={job.current_stage}
            status={job.status}
          />
        </div>
      )}

      {/* Error */}
      {job.status === 'failed' && job.error_message && (
        <div
          className="card rounded-xl p-4 mb-6"
          style={{ borderColor: 'hsl(0 70% 40% / 0.3)', background: 'hsl(0 70% 10% / 0.3)' }}
        >
          <p className="text-sm font-medium text-red-400 mb-1">Processing Failed</p>
          <p className="text-xs font-mono" style={{ color: 'hsl(0 60% 65%)' }}>
            {job.error_message}
          </p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-5">
          {/* Extracted / Reviewed Data */}
          {displayData && (
            <div className="card rounded-xl overflow-hidden">
              <div
                className="px-5 py-3.5 flex items-center justify-between border-b"
                style={{ borderColor: 'hsl(226 10% 16%)' }}
              >
                <h2 className="font-display font-semibold text-base">
                  {editing ? 'Editing Extracted Data' : job.status === 'finalized' ? 'Finalized Data' : 'Extracted Data'}
                </h2>
                {job.status === 'finalized' && (
                  <span className="badge bg-violet-400/10 text-violet-400 border-violet-400/20">
                    ★ Finalized
                  </span>
                )}
              </div>
              <div className="p-5">
                {editing && editData ? (
                  <EditForm
                    data={editData}
                    onChange={setEditData}
                    onSave={saveReview}
                    onCancel={cancelEdit}
                    saving={saving}
                  />
                ) : (
                  <DataView data={displayData} />
                )}
              </div>
            </div>
          )}

          {/* Raw text preview */}
          {displayData?.raw_text_preview && (
            <div className="card rounded-xl overflow-hidden">
              <div
                className="px-5 py-3.5 border-b"
                style={{ borderColor: 'hsl(226 10% 16%)' }}
              >
                <h2 className="font-display font-semibold text-base">Text Preview</h2>
              </div>
              <div className="p-5">
                <pre
                  className="text-xs font-mono whitespace-pre-wrap leading-relaxed overflow-auto max-h-48"
                  style={{ color: 'hsl(214 14% 60%)' }}
                >
                  {displayData.raw_text_preview}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Timeline */}
          <div className="card rounded-xl p-4">
            <h3 className="font-display font-semibold text-sm mb-4">
              Timeline
            </h3>
            <div className="space-y-3">
              <TimelineItem label="Uploaded" time={job.created_at} done />
              <TimelineItem label="Started" time={job.started_at} done={!!job.started_at} />
              <TimelineItem label="Completed" time={job.completed_at} done={!!job.completed_at} />
              <TimelineItem label="Finalized" time={job.finalized_at} done={!!job.finalized_at} accent />
            </div>
          </div>

          {/* Job metadata */}
          <div className="card rounded-xl p-4">
            <h3 className="font-display font-semibold text-sm mb-4">
              Job Info
            </h3>
            <InfoRow label="Retry count" value={String(job.retry_count)} />
            <InfoRow label="Celery task" value={job.celery_task_id ? job.celery_task_id.slice(0, 12) + '…' : 'N/A'} mono />
            <InfoRow
              label="Progress"
              value={`${Math.round(job.progress_pct)}%`}
              accent
            />
          </div>

          {/* File metadata */}
          {displayData?.metadata && (
            <div className="card rounded-xl p-4">
              <h3 className="font-display font-semibold text-sm mb-4">
                File Info
              </h3>
              <InfoRow label="Filename" value={displayData.metadata.original_filename} />
              <InfoRow label="Type" value={displayData.metadata.file_type} mono />
              <InfoRow label="Size" value={displayData.metadata.file_size_human} />
              <InfoRow label="Words" value={String(displayData.metadata.word_count)} />
              <InfoRow label="MD5" value={displayData.metadata.checksum_md5.slice(0, 12) + '…'} mono />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function DataView({ data }: { data: ExtractedData }) {
  return (
    <div className="space-y-4">
      <Field label="Title" value={data.title} />
      <Field label="Category">
        <span
          className="inline-flex px-2.5 py-1 rounded-lg text-xs font-medium"
          style={{ background: 'hsl(199 89% 48% / 0.12)', color: 'hsl(199 89% 55%)' }}
        >
          {data.category}
        </span>
      </Field>
      <Field label="Summary" value={data.summary} multiline />
      <Field label="Keywords">
        <div className="flex flex-wrap gap-1.5 mt-1">
          {data.keywords?.map((kw) => (
            <span
              key={kw}
              className="px-2 py-0.5 rounded text-xs font-mono"
              style={{ background: 'hsl(226 10% 18%)', color: 'hsl(214 14% 65%)' }}
            >
              {kw}
            </span>
          ))}
        </div>
      </Field>
    </div>
  );
}

function EditForm({
  data,
  onChange,
  onSave,
  onCancel,
  saving,
}: {
  data: ExtractedData;
  onChange: (d: ExtractedData) => void;
  onSave: () => void;
  onCancel: () => void;
  saving: boolean;
}) {
  const set = (key: keyof ExtractedData, val: any) =>
    onChange({ ...data, [key]: val });

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(214 14% 55%)' }}>
          Title
        </label>
        <input
          className="input"
          value={data.title}
          onChange={(e) => set('title', e.target.value)}
        />
      </div>
      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(214 14% 55%)' }}>
          Category
        </label>
        <input
          className="input"
          value={data.category}
          onChange={(e) => set('category', e.target.value)}
        />
      </div>
      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(214 14% 55%)' }}>
          Summary
        </label>
        <textarea
          className="input"
          rows={4}
          value={data.summary}
          onChange={(e) => set('summary', e.target.value)}
        />
      </div>
      <div>
        <label className="block text-xs font-medium mb-1.5" style={{ color: 'hsl(214 14% 55%)' }}>
          Keywords (comma-separated)
        </label>
        <input
          className="input font-mono"
          value={data.keywords?.join(', ')}
          onChange={(e) =>
            set('keywords', e.target.value.split(',').map((k) => k.trim()).filter(Boolean))
          }
        />
      </div>
      <div className="flex gap-2 pt-1">
        <button className="btn btn-primary flex-1" onClick={onSave} disabled={saving}>
          {saving ? 'Saving…' : '✓ Save Changes'}
        </button>
        <button className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  multiline,
  children,
}: {
  label: string;
  value?: string;
  multiline?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wider mb-1" style={{ color: 'hsl(214 14% 42%)' }}>
        {label}
      </p>
      {children ?? (
        <p
          className={`text-sm ${multiline ? 'leading-relaxed' : ''}`}
          style={{ color: 'hsl(210 20% 85%)' }}
        >
          {value || '—'}
        </p>
      )}
    </div>
  );
}

function InfoRow({ label, value, mono, accent }: { label: string; value: string; mono?: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center justify-between py-1.5 border-b" style={{ borderColor: 'hsl(226 10% 14%)' }}>
      <span className="text-xs" style={{ color: 'hsl(214 14% 45%)' }}>{label}</span>
      <span
        className={`text-xs font-medium ${mono ? 'font-mono' : ''}`}
        style={{ color: accent ? 'hsl(199 89% 55%)' : 'hsl(210 20% 80%)' }}
      >
        {value}
      </span>
    </div>
  );
}

function TimelineItem({ label, time, done, accent }: { label: string; time?: string | null; done: boolean; accent?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`w-2 h-2 rounded-full flex-shrink-0 ${done ? (accent ? 'bg-violet-400' : 'bg-emerald-400') : ''}`}
        style={{ background: done ? undefined : 'hsl(226 10% 22%)' }}
      />
      <div className="flex-1">
        <p className="text-xs" style={{ color: done ? 'hsl(210 20% 80%)' : 'hsl(214 14% 38%)' }}>
          {label}
        </p>
        {time && (
          <p className="text-xs font-mono" style={{ color: 'hsl(214 14% 42%)' }}>
            {formatRelative(time)}
          </p>
        )}
      </div>
    </div>
  );
}

function LoadingSkeleton() {
  return (
    <div className="max-w-5xl mx-auto px-6 py-8 space-y-5">
      <div className="skeleton h-8 w-64 rounded-lg" />
      <div className="skeleton h-5 w-96 rounded-lg" />
      <div className="skeleton h-32 rounded-xl" />
      <div className="skeleton h-64 rounded-xl" />
    </div>
  );
}

function NotFound() {
  return (
    <div className="max-w-xl mx-auto px-6 py-20 text-center">
      <p className="text-4xl mb-4">🔍</p>
      <p className="font-display font-bold text-xl mb-2">Job not found</p>
      <p className="text-sm mb-6" style={{ color: 'hsl(214 14% 50%)' }}>
        This job may have been deleted or the ID is incorrect.
      </p>
      <a href="/" className="btn btn-primary">Back to Dashboard</a>
    </div>
  );
}
