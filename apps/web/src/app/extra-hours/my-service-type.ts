import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { MemberService } from '../members/member.service';

/**
 * Whether the signed-in user is a professional (SCRUM-84). The session does not say it, their own record does. Not
 * known yet, or not loaded (offline), is no; the API checks it anyway.
 */
@Injectable({ providedIn: 'root' })
export class MyServiceType {
  private readonly members = inject(MemberService);
  private readonly auth = inject(AuthService);

  private readonly isProfessional = signal(false);
  readonly professional = this.isProfessional.asReadonly();

  private readonly memberId = computed(() => this.auth.session()?.memberId);

  constructor() {
    effect((onCleanup) => {
      const memberId = this.memberId();
      untracked(() => this.isProfessional.set(false));
      if (memberId) {
        const request = this.members.get(memberId).subscribe({
          next: (member) => this.isProfessional.set(member.serviceType === 'PROFESSIONAL'),
          error: () => this.isProfessional.set(false),
        });
        onCleanup(() => request.unsubscribe());
      }
    });
  }
}
