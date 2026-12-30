import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { dateFormat } from '../shared/dates';
import { keepFocus } from '../shared/focus';
import {
  ACCESS_ROLE_LABELS,
  FUNCTION_LABELS,
  RANK_LABELS,
  ROSTER_LABELS,
  SERVICE_TYPE_LABELS,
  inWords,
} from '../shared/labels';
import { Text } from '../shared/language';
import { LoadError, whyNot } from '../shared/load-error';
import { PersonCircle } from '../shared/person-circle';
import { COMMON } from '../shared/texts';
import { ExpiringCertification, ExpiringCertifications, Member, MemberService } from './member.service';
import { MEMBERS } from './texts';

// Null is all of them
const FILTERS = [null, 'CREW_CHIEF', 'DRIVER', 'CREW_MEMBER'] as const;

const DAY = dateFormat({ timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });

/** What the member form gives to the list with the navigation, to be said there. */
export interface MemberSaved {
  saved: Text;
}

/**
 * The members, one row each; a row opens with the rest: rank, roster, role, licences, certifications and, where the
 * API gives it, the contact. Search and filter are on the list already loaded (SCRUM-185). Registering and editing are
 * for the admin only, and so is the box of certifications to renew above the list (SCRUM-81).
 */
@Component({
  selector: 'app-members-list',
  imports: [FormsModule, LoadError, MatButtonModule, MatIconModule, PersonCircle, RouterLink],
  templateUrl: './members-list.html',
  styleUrl: './members-list.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class MembersList implements OnInit {
  private readonly members = inject(MemberService);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly t = MEMBERS;
  protected readonly common = COMMON;
  protected readonly filters = FILTERS;
  protected readonly words = inWords;
  protected readonly ranks = RANK_LABELS;
  protected readonly rosters = ROSTER_LABELS;
  protected readonly roles = ACCESS_ROLE_LABELS;

  /**
   * What "Save member" did, said here because its form is gone. It comes with the navigation: a reload forgets it. That
   * navigation is already over when the files of this page had to be downloaded first (SCRUM-190).
   */
  private readonly arrival = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation();
  protected readonly saved = (this.arrival?.extras.info as MemberSaved | undefined)?.saved;
  private readonly keepFocus = keepFocus();

  /** Null until the members are loaded. */
  protected readonly list = signal<Member[] | null>(null);
  protected readonly error = signal<Text | null>(null);
  protected readonly isAdmin = computed(() => this.auth.session()?.role === 'ADMIN');
  /** SCRUM-81: null until loaded, and for anyone but the admin; the box is not there when nothing is to renew. */
  protected readonly expiring = signal<ExpiringCertifications | null>(null);

  protected readonly search = signal('');
  protected readonly only = signal<string | null>(null);
  protected readonly narrowed = computed(() => plain(this.search()) !== '' || this.only() !== null);
  protected readonly shown = computed(() => {
    const name = plain(this.search());
    const only = this.only();
    return (this.list() ?? []).filter(
      (member) => plain(member.fullName).includes(name) && (only === null || member.functions.includes(only)),
    );
  });
  private readonly open = signal<ReadonlySet<string>>(new Set());

  ngOnInit(): void {
    if (this.saved) {
      this.keepFocus('.saved');
    }
    this.load();
  }

  protected load(): void {
    this.error.set(null);
    this.members.list().subscribe({
      next: (list) => this.list.set(list),
      error: (error: unknown) => this.error.set(() => `${MEMBERS().notLoaded} ${whyNot(error)}`),
    });
    if (this.isAdmin()) {
      // A list that does not load leaves the members as they are: the box is only a reminder
      this.members.expiringCertifications().subscribe({
        next: (expiring) => this.expiring.set(expiring),
        error: () => this.expiring.set(null),
      });
    }
  }

  /** "Expired", "Expires today", "Expires tomorrow" or "Expires in 12 days". */
  protected whenExpires(certification: ExpiringCertification): string {
    if (certification.expired) {
      return MEMBERS().expired;
    }
    if (certification.daysLeft === 0) {
      return MEMBERS().expiresToday;
    }
    return certification.daysLeft === 1 ? MEMBERS().expiresTomorrow : MEMBERS().expiresIn(certification.daysLeft);
  }

  protected isOpen(member: Member): boolean {
    return this.open().has(member.id);
  }

  protected toggle(member: Member): void {
    const open = new Set(this.open());
    if (!open.delete(member.id)) {
      open.add(member.id);
    }
    this.open.set(open);
  }

  protected functions(member: Member): string {
    return member.functions.map((code) => inWords(FUNCTION_LABELS(), code)).join(', ') || MEMBERS().noFunctions;
  }

  /** Professional or Volunteer, as the form shows it (SCRUM-159). */
  protected serviceTypeLabel(member: Member): string {
    return inWords(SERVICE_TYPE_LABELS(), member.serviceType);
  }

  /** "31 March 2027". */
  protected day(date: string): string {
    return DAY(new Date(date));
  }
}

/** Without accents, capitals and spaces around, so "simoes" finds "Simões". */
function plain(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
}
