import type { accomplishmentProgress } from "./accomplishment-model";

/** Preparation only. No authentication, association or Apple reporting exists. */
export function preparedAchievementPercent(milestone: ReturnType<typeof accomplishmentProgress>["milestones"][number]) {
  if (milestone.earnedAt) return 100;
  if (!Number.isFinite(milestone.progress) || !Number.isFinite(milestone.target) || milestone.target <= 0) return 0;
  return Math.min(100, Math.max(0, milestone.progress / milestone.target * 100));
}
