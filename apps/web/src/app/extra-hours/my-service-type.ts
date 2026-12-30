import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Subscription } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { MemberService } from '../members/member.service';
import { Text } from '../shared/language';
import { whyNot } from '../shared/load-error';
import { EXTRA_HOURS } from './texts';

/**
 * Whether the signed-in user is a professional (SCRUM-84). The session does not say it, their own record does. Null
 * until that is known, so that nobody is told that they are not one before it is (SCRUM-182). The API checks it anyway.
 */
@Injectable({ providedIn: 'root' })
export class MyServiceType {
  private readonly members = inject(MemberService);
  private readonly auth = inject(AuthService);

  private readonly isProfessional = signal<boolean | null>(null);
  readonly professional = this.isProfessional.asReadonly();
  private readonly loadError = signal<Text | null>(null);
  /** Their record did not load: what to say, with "Try again". */
  readonly error = this.loadError.asReadonly();

  private readonly memberId = computed(() => this.auth.session()?.memberId);
  private request?: Subscription;

  constructor() {
    effect(() => {
      this.memberId();
      untracked(() => this.load());
    });
  }

  load(): void {
    const memberId = this.memberId();
    this.request?.unsubscribe();
    this.isProfessional.set(null);
    this.loadError.set(null);
    if (memberId) {
      this.request = this.members.get(memberId).subscribe({
        next: (member) => {
          const professional = member.serviceType === 'PROFESSIONAL';
          this.isProfessional.set(professional);
          this.auth.keepProfessional(memberId, professional);
        },
        error: (error: unknown) =>
          this.loadError.set(() => `${EXTRA_HOURS().serviceTypeNotLoaded} ${whyNot(error)}`),
      });
    }
  }
}
