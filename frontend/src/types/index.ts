export type JobStatus = 'queued' | 'processing' | 'completed' | 'failed' | 'finalized';
export type ProcessingStage =
  | 'received'
  | 'parsing_started'
  | 'parsing_completed'
  | 'extraction_started'
  | 'extraction_completed'
  | 'storing'
  | 'completed'
  | 'failed';

export interface DocumentMetadata {
  original_filename: string;
  file_type: string;
  file_size_bytes: number;
  file_size_human: string;
  mime_type: string;
  checksum_md5: string;
  word_count: number;
  char_count: number;
  processed_at: string;
}

export interface ExtractedData {
  title: string;
  category: string;
  summary: string;
  keywords: string[];
  metadata: DocumentMetadata;
  raw_text_preview: string | null;
  status: string;
}

export interface Job {
  id: string;
  document_id: string;
  celery_task_id?: string;
  status: JobStatus;
  current_stage?: ProcessingStage;
  progress_pct: number;
  retry_count: number;
  error_message?: string;
  extracted_data?: ExtractedData;
  reviewed_data?: ExtractedData;
  finalized_data?: ExtractedData;
  created_at: string;
  started_at?: string;
  completed_at?: string;
  finalized_at?: string;
}

export interface Document {
  id: string;
  original_filename: string;
  stored_filename: string;
  file_size: number;
  file_type: string;
  mime_type?: string;
  uploaded_at: string;
  updated_at: string;
  latest_job?: Job;
}

export interface DocumentListResponse {
  items: Document[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface UploadResponse {
  documents: Document[];
  jobs: Job[];
  message: string;
}

export interface ProgressEvent {
  event: string;
  job_id: string;
  stage?: string;
  progress_pct?: number;
  message?: string;
  timestamp?: string;
}

export interface ListFilters {
  search: string;
  status: string;
  sort_by: string;
  sort_order: string;
  page: number;
}
