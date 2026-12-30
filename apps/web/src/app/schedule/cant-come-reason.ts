import { LicenceClass } from './piquete';

/** Why the rules refuse a member for a shift, one sentence for each rule (RF22, SCRUM-161). */
export function cantComeReason(rule: string, licence: LicenceClass | null = null): string {
  switch (rule) {
    case 'RN01':
      return 'Not on the active roster.';
    case 'RN02':
      return 'No valid TAS on the day of this shift.';
    case 'RN03':
      return licence
        ? `No valid class ${licence} driving licence on the day of this shift.`
        : 'No valid driving licence of the class this vehicle needs on the day of this shift.';
    case 'RN05':
      return 'Already on another shift then.';
    case 'RN06':
      return "Said they can't come during this shift.";
    case 'RN07':
      return 'Not enough rest between this shift and another one.';
    case 'RN08':
      return 'Past the active-roster age limit.';
    case 'RN12':
      return 'Over the weekly hours limit with this shift.';
    case 'RN13':
      return 'On a night shift the night before or after.';
    case 'RN14':
      return 'Shift too long for a volunteer.';
    default: // A rule the worker has and this page does not know yet
      return `Can't be assigned (${rule}).`;
  }
}
