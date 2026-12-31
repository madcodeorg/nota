// Shared by the app, the settings disclosure and the standalone receiver.
// Changes to the data collected require a new consent version in usage.ts.
export const usageFeatures = {
  note_created: 'Notes created',
  search_result_opened: 'Notes opened from search',
  ai_reply_completed: 'AI chat replies',
  meeting_started: 'Meeting recordings started',
  import_completed: 'Imports',
  export_completed: 'Exports',
} as const;

export const usagePlatforms = ['desktop', 'android', 'ios', 'web'] as const;
export const maxUsageCount = 100;

export type UsageFeature = keyof typeof usageFeatures;
export type UsageReport = {
  platform: (typeof usagePlatforms)[number];
  counts: Partial<Record<UsageFeature, number>>;
};
