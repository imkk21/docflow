'use client';
import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { getDocument } from '@/lib/api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { formatDate, formatBytes, getFileIcon } from '@/lib/utils';
import type { Document } from '@/types';

export default function DocumentPage() {
  const { id } = useParams();
  const router = useRouter();
  const [doc, setDoc] = useState<Document | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocument(id as string)
      .then(setDoc)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-10 space-y-4">
        <div className="skeleton h-8 w-52 rounded-lg" />
        <div className="skeleton h-48 rounded-xl" />
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="max-w-xl mx-auto px-6 py-20 text-center">
        <p className="text-4xl mb-4">📭</p>
        <p className="font-display font-bold text-xl mb-4">Document not found</p>
        <a href="/" className="btn btn-primary">Back to Dashboard</a>
      </div>
    );
  }

  const job = doc.latest_job;

  return (
    <div className="max-w-4xl mx-auto px-6 py-8 animate-fade-in">
      <div className="flex items-center gap-2 text-xs mb-6" style={{ color: 'hsl(214 14% 45%)' }}>
        <a href="/" style={{ color: 'hsl(199 89% 48%)' }}>Dashboard</a>
        <span>/</span>
        <span>Document {(id as string).slice(0, 8)}…</span>
      </div>

      <div className="card rounded-xl p-6 mb-5">
        <div className="flex items-start gap-4">
          <div
            className="w-14 h-14 rounded-xl flex items-center justify-center text-3xl flex-shrink-0"
            style={{ background: 'hsl(226 10% 18%)' }}
          >
            {getFileIcon(doc.file_type)}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="font-display font-bold text-2xl tracking-tight mb-1 truncate">
              {doc.original_filename}
            </h1>
            <div className="flex flex-wrap gap-3 text-sm" style={{ color: 'hsl(214 14% 50%)' }}>
              <span className="font-mono">{doc.file_type}</span>
              <span>·</span>
              <span>{formatBytes(doc.file_size)}</span>
              <span>·</span>
              <span>Uploaded {formatDate(doc.uploaded_at)}</span>
            </div>
          </div>
          {job && <StatusBadge status={job.status} animate />}
        </div>
      </div>

      {/* Jobs list */}
      {job && (
        <div className="card rounded-xl p-5">
          <h2 className="font-display font-semibold text-base mb-4">Processing Jobs</h2>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium mb-0.5">Job {job.id.slice(0, 8)}…</p>
              <p className="text-xs font-mono" style={{ color: 'hsl(214 14% 40%)' }}>
                {formatDate(job.created_at)}
              </p>
            </div>
            <div className="flex items-center gap-3">
              <StatusBadge status={job.status} />
              <a href={`/jobs/${job.id}`} className="btn btn-primary py-1.5 px-4 text-sm">
                Open Job →
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
