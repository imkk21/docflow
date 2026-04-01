'use client';
import { useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import toast from 'react-hot-toast';
import { uploadDocuments } from '@/lib/api';
import { formatBytes, getFileIcon } from '@/lib/utils';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { StatusBadge } from '@/components/ui/StatusBadge';
import type { UploadResponse } from '@/types';

const ALLOWED = ['.pdf', '.docx', '.txt', '.csv', '.xlsx', '.md'];

interface FileEntry {
  file: File;
  id: string;
}

export default function UploadPage() {
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState<UploadResponse | null>(null);

  const onDrop = useCallback((accepted: File[]) => {
    const entries = accepted.map((f) => ({ file: f, id: crypto.randomUUID() }));
    setFiles((prev) => [...prev, ...entries]);
    setResult(null);
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'application/pdf': ['.pdf'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
      'text/plain': ['.txt'],
      'text/csv': ['.csv'],
      'text/markdown': ['.md'],
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx'],
    },
    maxSize: 50 * 1024 * 1024,
    onDropRejected: (rejected) => {
      rejected.forEach(({ errors }) => {
        toast.error(errors[0]?.message ?? 'File rejected');
      });
    },
  });

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
  };

  const handleUpload = async () => {
    if (files.length === 0) return;
    setUploading(true);
    try {
      const res = await uploadDocuments(files.map((f) => f.file));
      setResult(res);
      setFiles([]);
      toast.success(`${res.documents.length} document(s) queued for processing!`);
    } catch (err: any) {
      toast.error(err?.response?.data?.detail ?? 'Upload failed. Is the backend running?');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-6 py-10 animate-fade-in">
      <div className="mb-8">
        <h1 className="font-display font-bold text-3xl tracking-tight mb-1.5">
          Upload Documents
        </h1>
        <p style={{ color: 'hsl(214 14% 60%)' }} className="text-sm">
          Upload one or more files — they'll be processed asynchronously in the background.
          Supported: {ALLOWED.join(', ')}
        </p>
      </div>

      {/* Dropzone */}
      <div
        {...getRootProps()}
        className={`card rounded-2xl border-dashed border-2 transition-all cursor-pointer p-12 text-center mb-6 ${
          isDragActive ? 'dropzone-active' : ''
        }`}
        style={{
          borderColor: isDragActive
            ? 'hsl(199 89% 48%)'
            : 'hsl(226 10% 22%)',
          background: isDragActive
            ? 'hsl(199 89% 48% / 0.04)'
            : 'hsl(222 14% 11%)',
        }}
      >
        <input {...getInputProps()} />
        <div className="flex flex-col items-center gap-3">
          <div
            className="w-16 h-16 rounded-2xl flex items-center justify-center text-3xl mb-1"
            style={{ background: 'hsl(199 89% 48% / 0.1)' }}
          >
            {isDragActive ? '📂' : '📁'}
          </div>
          {isDragActive ? (
            <p className="font-medium" style={{ color: 'hsl(199 89% 55%)' }}>
              Drop files here...
            </p>
          ) : (
            <>
              <p className="font-medium text-base" style={{ color: 'hsl(210 20% 92%)' }}>
                Drag & drop files here
              </p>
              <p className="text-sm" style={{ color: 'hsl(214 14% 55%)' }}>
                or{' '}
                <span style={{ color: 'hsl(199 89% 55%)' }} className="font-medium">
                  click to browse
                </span>
              </p>
              <p className="text-xs font-mono" style={{ color: 'hsl(216 10% 38%)' }}>
                Max 50 MB · Up to 10 files
              </p>
            </>
          )}
        </div>
      </div>

      {/* File list */}
      {files.length > 0 && (
        <div className="card rounded-xl mb-6 overflow-hidden animate-slide-up">
          <div
            className="px-4 py-3 flex items-center justify-between border-b"
            style={{ borderColor: 'hsl(226 10% 16%)' }}
          >
            <span className="text-sm font-medium" style={{ color: 'hsl(214 14% 65%)' }}>
              {files.length} file{files.length > 1 ? 's' : ''} selected
            </span>
            <button
              className="text-xs btn btn-ghost py-1 px-3"
              onClick={() => setFiles([])}
            >
              Clear all
            </button>
          </div>
          <div className="divide-y" style={{ borderColor: 'hsl(226 10% 14%)' }}>
            {files.map(({ file, id }) => (
              <div key={id} className="flex items-center gap-3 px-4 py-3">
                <span className="text-xl">{getFileIcon(file.name.slice(file.name.lastIndexOf('.')))}</span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">{file.name}</p>
                  <p className="text-xs font-mono" style={{ color: 'hsl(214 14% 50%)' }}>
                    {formatBytes(file.size)}
                  </p>
                </div>
                <button
                  onClick={() => removeFile(id)}
                  className="btn btn-ghost py-1 px-2 text-xs"
                  style={{ color: 'hsl(0 70% 55%)' }}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Upload button */}
      <button
        className="btn btn-primary w-full py-3 text-base font-semibold"
        onClick={handleUpload}
        disabled={files.length === 0 || uploading}
      >
        {uploading ? (
          <span className="flex items-center gap-2">
            <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
            Uploading…
          </span>
        ) : (
          `Upload ${files.length > 0 ? files.length : ''} Document${files.length !== 1 ? 's' : ''}`
        )}
      </button>

      {/* Upload result */}
      {result && (
        <div
          className="mt-6 card rounded-xl p-5 animate-slide-up"
          style={{ borderColor: 'hsl(145 60% 35% / 0.3)', background: 'hsl(145 60% 10% / 0.2)' }}
        >
          <div className="flex items-center gap-2 mb-4">
            <span className="text-emerald-400 text-lg">✓</span>
            <p className="font-medium text-emerald-400">{result.message}</p>
          </div>
          <div className="space-y-3">
            {result.jobs.map((job) => (
              <div
                key={job.id}
                className="flex items-center justify-between p-3 rounded-lg"
                style={{ background: 'hsl(220 16% 8%)' }}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {result.documents.find((d) =>
                      result.jobs.indexOf(job) === result.documents.indexOf(
                        result.documents.find((dd) => dd.id === job.document_id)!
                      )
                    )?.original_filename ?? 'Document'}
                  </p>
                  <p className="text-xs font-mono mt-0.5" style={{ color: 'hsl(214 14% 45%)' }}>
                    Job: {job.id.slice(0, 8)}…
                  </p>
                </div>
                <div className="flex items-center gap-3 ml-3">
                  <StatusBadge status={job.status} animate />
                  <a
                    href={`/jobs/${job.id}`}
                    className="btn btn-ghost py-1 px-3 text-xs"
                  >
                    Track →
                  </a>
                </div>
              </div>
            ))}
          </div>
          <a
            href="/"
            className="btn btn-ghost w-full mt-4 text-sm"
          >
            View Dashboard
          </a>
        </div>
      )}
    </div>
  );
}
