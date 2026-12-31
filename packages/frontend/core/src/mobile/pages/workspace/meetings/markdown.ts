export interface MobileMeetingMarkdownInput {
  title?: string;
  startedAt: Date;
  durationMs: number;
  notes?: string;
  transcript?: string;
  summary?: string;
}

export function formatMeetingDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatMeetingNoteMarkdown({
  title,
  startedAt,
  durationMs,
  notes,
  transcript,
  summary,
}: MobileMeetingMarkdownInput): string {
  const sections: string[] = [];
  const heading = title?.trim() || `Voice Note · ${startedAt.toLocaleString()}`;

  sections.push(`# ${heading}`);
  sections.push(
    `- Captured: ${startedAt.toLocaleString()}\n- Duration: ${formatMeetingDuration(durationMs)}\n- Source: Device microphone`
  );

  if (summary?.trim()) {
    sections.push(`## Summary\n\n${summary.trim()}`);
  }

  if (notes?.trim()) {
    sections.push(`## Notes\n\n${notes.trim()}`);
  }

  if (transcript?.trim()) {
    sections.push(`## Transcript\n\n${transcript.trim()}`);
  }

  return sections.join('\n\n');
}
