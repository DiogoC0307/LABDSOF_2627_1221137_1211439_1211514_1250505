import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { PersonCircle } from '../shared/person-circle';
import { PlaceToAnswer, PresenceDecision } from './presence';
import { DraftShift } from './schedule-model';
import { ShiftState } from './schedule-rules';
import { SHIFT } from './texts';

/** A shift as a card in the week's grid, or in the phone's list. */
export interface ShiftCardView {
  key: string;
  shift: DraftShift;
  state: ShiftState;
  selected: boolean;
  day: string; // "Saturday 26 December"
  from: string; // "00:00"
  to: string; // "08:00"
  people: string; // "4 of 5 firefighters"
  tag: string; // "Full" or "Needs 1 driver, 2 crew members"
  full: boolean;
  change: string | null; // "New" or "Edited" while unpublished
  mine: string | null; // "You · Driver" on the member's own shift
  crew: { key: string; name: string | null; you: boolean }[]; // Each place: its member, or null when it is open
  coming: boolean; // The member said they are coming
  answer: PlaceToAnswer | null; // The member's own place, while they have not answered
}

/**
 * A shift card (SCRUM-184), the same in the hour grid and on a phone: its times, how many people it has or the member's
 * role on it, the crew as circles, and who it still needs. The left line shows its state and the tag says it in words.
 *
 * The card is one button that opens the shift. On a phone, under it, a member who has not answered yet says if they come.
 */
@Component({
  selector: 'app-shift-card',
  imports: [MatButton, PersonCircle],
  templateUrl: './shift-card.html',
  styleUrl: './shift-card.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.in-grid]': 'inGrid()', '[attr.data-state]': 'card().state', '[class.selected]': 'card().selected' },
})
export class ShiftCard {
  protected readonly t = SHIFT;
  readonly card = input.required<ShiftCardView>();
  readonly inGrid = input(false); // In the hour grid of a computer; on a phone, in a list with the member's answers
  readonly showDay = input(false); // The day is not written above the card
  readonly sending = input(false);
  readonly error = input<string | null>(null);

  readonly opened = output<void>();
  readonly answered = output<PresenceDecision>();
}
