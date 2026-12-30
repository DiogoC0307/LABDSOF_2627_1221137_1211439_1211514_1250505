import { isoWeek, mondayOf, mondayOfIsoWeek, todayInLisbon } from './iso-week';

/**
 * The week in the address of the Schedule, "/?week=2027-W01" (SCRUM-221): a notification opens its week, Back returns to
 * the one before it, and a reload stays. This week has none, so "/" is always the week of today.
 */
export function weekParam(monday: string): string | null {
  return monday === mondayOf(todayInLisbon()) ? null : isoWeek(monday);
}

/** The Monday of the week in the address: this week's when there is none, or when it is not a week. */
export function mondayOfParam(week: string | null): string {
  return mondayOfWeek(week) ?? mondayOf(todayInLisbon());
}

/** The Schedule on that week, in My Shifts for who has it. */
export function scheduleOn(monday: string): string {
  const week = weekParam(monday);
  return week ? `/?week=${week}` : '/';
}

/** The Monday of an ISO week that comes from outside the app, or null when it is not one: "2026-W54", or nothing. */
export function mondayOfWeek(week: string | null | undefined): string | null {
  if (!week || !/^20\d\d-W\d\d$/.test(week)) {
    return null;
  }
  const monday = mondayOfIsoWeek(week);
  return isoWeek(monday) === week ? monday : null;
}
