import { useEffect, useRef, useState, useCallback } from 'react';
import type { ProgressEvent } from '@/types';
import { getProgressStreamUrl } from '@/lib/api';

interface UseJobProgressOptions {
  onComplete?: (event: ProgressEvent) => void;
  onFailed?: (event: ProgressEvent) => void;
  onProgress?: (event: ProgressEvent) => void;
}

export function useJobProgress(
  jobId: string | null,
  options: UseJobProgressOptions = {}
) {
  const [latest, setLatest] = useState<ProgressEvent | null>(null);
  const [connected, setConnected] = useState(false);
  const esRef = useRef<EventSource | null>(null);
  const { onComplete, onFailed, onProgress } = options;

  const connect = useCallback(() => {
    if (!jobId) return;
    if (esRef.current) {
      esRef.current.close();
    }

    const url = getProgressStreamUrl(jobId);
    const es = new EventSource(url);
    esRef.current = es;

    es.onopen = () => setConnected(true);

    es.onmessage = (e) => {
      try {
        const data: ProgressEvent = JSON.parse(e.data);
        setLatest(data);
        onProgress?.(data);

        if (data.event === 'job_completed') {
          onComplete?.(data);
          es.close();
          setConnected(false);
        } else if (data.event === 'job_failed') {
          onFailed?.(data);
          es.close();
          setConnected(false);
        } else if (data.event === 'stream_ended') {
          es.close();
          setConnected(false);
        }
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      setConnected(false);
      es.close();
    };
  }, [jobId, onComplete, onFailed, onProgress]);

  useEffect(() => {
    connect();
    return () => {
      esRef.current?.close();
      setConnected(false);
    };
  }, [connect]);

  return { latest, connected };
}
