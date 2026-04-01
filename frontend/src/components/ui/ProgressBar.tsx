'use client';
import { stageLabel } from '@/lib/utils';

interface ProgressBarProps {
  pct: number;
  stage?: string;
  status?: string;
  showLabel?: boolean;
}

export function ProgressBar({ pct, stage, status, showLabel = true }: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, pct));
  const isActive = status === 'processing';
  const isFailed = status === 'failed';

  return (
    <div className="w-full space-y-1.5">
      {showLabel && (
        <div className="flex items-center justify-between text-xs">
          <span style={{ color: 'hsl(214 14% 60%)' }}>
            {stageLabel(stage)}
          </span>
          <span
            className="font-mono font-medium"
            style={{ color: isFailed ? 'hsl(0 80% 65%)' : 'hsl(199 89% 55%)' }}
          >
            {isFailed ? 'Error' : `${Math.round(clamped)}%`}
          </span>
        </div>
      )}
      <div className="progress-bar">
        <div
          className="progress-fill"
          style={{
            width: `${clamped}%`,
            background: isFailed
              ? 'hsl(0 80% 55%)'
              : 'linear-gradient(90deg, hsl(199 89% 48%), hsl(199 89% 65%))',
          }}
        />
      </div>

      {isActive && (
        <div className="flex gap-1 pt-0.5">
          {[0, 1, 2, 3, 4, 5, 6].map((i) => {
            const stages = [
              'received', 'parsing_started', 'parsing_completed',
              'extraction_started', 'extraction_completed', 'storing', 'completed',
            ];
            const currentIdx = stages.indexOf(stage ?? '');
            const done = i <= currentIdx;
            return (
              <div
                key={i}
                className="flex-1 h-0.5 rounded-full transition-all duration-500"
                style={{
                  background: done
                    ? 'hsl(199 89% 48%)'
                    : 'hsl(226 10% 22%)',
                }}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
