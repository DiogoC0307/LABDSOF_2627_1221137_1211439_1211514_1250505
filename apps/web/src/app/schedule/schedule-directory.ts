import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { Text } from '../shared/language';
import { whyNot } from '../shared/load-error';
import { COMMON } from '../shared/texts';
import { SLOT_ROLES, SlotRole } from './piquete';
import { ScheduleMember } from './schedule-model';
import { SCHEDULE } from './texts';

/**
 * The members of the corps, with their names and functions, for the supervisor's Schedule page (GET /api/v1/members).
 *
 * Who may take a role on a shift is never decided here: the eligibility worker checks it (CandidateChecks, SCRUM-171).
 * Supervisor-only: someone else who signs in on this device never sees what was loaded before.
 */

// A member as GET /api/v1/members answers
interface ApiMember {
  id: string;
  fullName: string;
  serviceType?: string;
  functions: string[];
}

@Injectable({ providedIn: 'root' })
export class ScheduleDirectory {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly owner = computed(() => this.auth.session()?.memberId ?? null);

  // Whose members are held; nothing is shown to anyone else
  private readonly loadedFor = signal<string | null | undefined>(undefined);
  private readonly current = computed(() => this.loadedFor() === this.owner());

  private readonly loadedMembers = signal<ScheduleMember[] | null>(null); // Null until they are here
  private readonly membersError = signal<Text | null>(null);
  private membersAsked = false;

  readonly loaded = computed(() => this.current() && this.loadedMembers() !== null);
  readonly members = computed(() => (this.current() ? (this.loadedMembers() ?? []) : [])); // Members with a role, by name
  readonly error = computed(() => (this.current() ? this.membersError() : null)); // Shown in the shift side panel

  // Loads the members, if not loaded yet; again when they could not be loaded
  load(): void {
    const owner = this.owner();
    if (this.loadedFor() !== owner) {
      this.forget(owner);
    }
    if (this.membersAsked) {
      return;
    }

    this.membersAsked = true;
    this.membersError.set(null);
    this.http.get<ApiMember[]>('/api/v1/members').subscribe({
      next: (list) => {
        if (this.loadedFor() === owner) {
          this.loadedMembers.set(toScheduleMembers(list));
        }
      },
      error: (error: unknown) => {
        if (this.loadedFor() === owner) {
          // Tried again with "Try again", or the next time a shift is opened
          this.membersAsked = false;
          this.membersError.set(() => `${SCHEDULE().membersNotLoaded} ${whyNot(error)}`);
        }
      },
    });
  }

  name(id: string): string {
    return this.members().find((member) => member.id === id)?.name ?? COMMON().unknownMember;
  }

  // Drops what was loaded for the person signed in before
  private forget(owner: string | null): void {
    this.loadedFor.set(owner);
    this.loadedMembers.set(null);
    this.membersError.set(null);
    this.membersAsked = false;
  }
}

// Members with at least one role of a shift, by name; whether they may be scheduled is the worker's (RN01)
function toScheduleMembers(list: ApiMember[]): ScheduleMember[] {
  return list
    .map((member) => ({
      id: member.id,
      name: member.fullName,
      serviceType: member.serviceType,
      roles: member.functions.filter((role): role is SlotRole => (SLOT_ROLES as readonly string[]).includes(role)),
    }))
    .filter((member) => member.roles.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}
