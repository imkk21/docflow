import axios from 'axios';
import type {
  DocumentListResponse,
  Document,
  Job,
  UploadResponse,
  ExtractedData,
  ListFilters,
} from '@/types';

const BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

const api = axios.create({
  baseURL: `${BASE}/api/v1`,
  timeout: 30000,
});

// ─── Documents ────────────────────────────────────────────────────────────────

export async function uploadDocuments(files: File[]): Promise<UploadResponse> {
  const form = new FormData();
  files.forEach((f) => form.append('files', f));
  const { data } = await api.post<UploadResponse>('/documents/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
}

export async function listDocuments(filters: Partial<ListFilters>): Promise<DocumentListResponse> {
  const params: Record<string, string | number> = {
    page: filters.page ?? 1,
    page_size: 20,
  };
  if (filters.search) params.search = filters.search;
  if (filters.status) params.status = filters.status;
  if (filters.sort_by) params.sort_by = filters.sort_by;
  if (filters.sort_order) params.sort_order = filters.sort_order;
  const { data } = await api.get<DocumentListResponse>('/documents', { params });
  return data;
}

export async function getDocument(documentId: string): Promise<Document> {
  const { data } = await api.get<Document>(`/documents/${documentId}`);
  return data;
}

// ─── Jobs ─────────────────────────────────────────────────────────────────────

export async function getJob(jobId: string): Promise<Job> {
  const { data } = await api.get<Job>(`/jobs/${jobId}`);
  return data;
}

export async function pollJobProgress(jobId: string) {
  const { data } = await api.get(`/jobs/${jobId}/progress`);
  return data;
}

export async function updateReviewedData(jobId: string, reviewed_data: ExtractedData): Promise<Job> {
  const { data } = await api.put<Job>(`/jobs/${jobId}/review`, { reviewed_data });
  return data;
}

export async function finalizeJob(jobId: string, finalized_data?: ExtractedData): Promise<Job> {
  const { data } = await api.post<Job>(`/jobs/${jobId}/finalize`, { finalized_data: finalized_data ?? null });
  return data;
}

export async function retryJob(jobId: string): Promise<Job> {
  const { data } = await api.post<Job>(`/jobs/${jobId}/retry`);
  return data;
}

// ─── Exports ──────────────────────────────────────────────────────────────────

export function getExportJsonUrl(jobId: string) {
  return `${BASE}/api/v1/jobs/${jobId}/export/json`;
}

export function getExportCsvUrl(jobId: string) {
  return `${BASE}/api/v1/jobs/${jobId}/export/csv`;
}

export function getProgressStreamUrl(jobId: string) {
  return `${BASE}/api/v1/jobs/${jobId}/progress/stream`;
}

export default api;
