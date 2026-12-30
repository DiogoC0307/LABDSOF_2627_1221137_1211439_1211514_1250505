import { Injectable, signal } from '@angular/core';

/**
 * The Mondays of the weeks that opened from the device, with no answer from the server (SCRUM-182): nobody knows yet if
 * the supervisor has a draft of them there. Kept outside the page, as the drafts are, for when they go to another page.
 */
@Injectable({ providedIn: 'root' })
export class DraftNotChecked {
  private readonly mondays = signal<readonly string[]>([]);

  has(monday: string): boolean {
    return this.mondays().includes(monday);
  }

  set(monday: string, notChecked: boolean): void {
    this.mondays.update((all) => [...all.filter((each) => each !== monday), ...(notChecked ? [monday] : [])]);
  }
}
