import { Injectable } from '@angular/core';
import { Subject } from 'rxjs';

/**
 * Says the published roster changed outside the week on screen (SCRUM-176): a cover or a swap accepted from the bell.
 * The week on screen then loads again.
 */
@Injectable({ providedIn: 'root' })
export class RosterChanges {
  readonly changed = new Subject<void>();
}
