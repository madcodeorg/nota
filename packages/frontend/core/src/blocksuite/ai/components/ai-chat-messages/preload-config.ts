import type { TemplateResult } from 'lit';

// Legacy AFFiNE demo onboarding ZIPs (~7.9 MiB) are intentionally excluded
// from Nota builds so every desktop installer and update stays lean.
export const AIPreloadConfig: Array<{
  icon: TemplateResult;
  text: string;
  testId: string;
  handler: () => void;
}> = [];
