// src/lib/repeat.ts
export type RepeatRule = "none" | "hourly" | "daily" | "weekdays" | "weekly" | "monthly";

export const REPEAT_LABEL: Record<RepeatRule, string> = {
  none: "", hourly: "Every hour", daily: "Every day", weekdays: "Weekdays", weekly: "Every week", monthly: "Every month",
};

function step(date: Date, rule: RepeatRule): Date {
  const next = new Date(date);
  if (rule === "hourly") next.setHours(next.getHours() + 1);
  if (rule === "daily") next.setDate(next.getDate() + 1);
  if (rule === "weekly") next.setDate(next.getDate() + 7);
  if (rule === "monthly") next.setMonth(next.getMonth() + 1);
  if (rule === "weekdays") {
    next.setDate(next.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) next.setDate(next.getDate() + 1);
  }
  return next;
}

// Next due date strictly after `after` (defaults to now), so a reminder that's
// been overdue for a while jumps to its next upcoming slot instead of another past one
export function nextOccurrence(date: Date, rule: RepeatRule, after: Date = new Date()): Date {
  if (rule === "none") return date;
  let next = step(date, rule);
  while (next.getTime() <= after.getTime()) next = step(next, rule);
  return next;
}
