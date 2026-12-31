import { ruleText } from '../shared/refusals';
import { LicenceClass } from './piquete';
import { CANNOT_COME } from './shift-texts';

/** Why the rules refuse a member for a shift, one sentence for each rule (RF22, SCRUM-161). */
export function cantComeReason(rule: string, licence: LicenceClass | null = null): string {
  const { rules, noLicence, unknown } = CANNOT_COME();
  return rule === 'RN03' && licence ? noLicence(licence) : (rules[rule] ?? ruleText(rule) ?? unknown);
}
