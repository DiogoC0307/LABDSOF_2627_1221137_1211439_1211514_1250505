import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { AuthService, MockUser } from '../auth/auth.service';
import { ACCESS_ROLE_LABELS } from '../shared/labels';
import { LoadError, whyNot } from '../shared/load-error';
import { PersonCircle } from '../shared/person-circle';

/** Pick one of the seeded synthetic users (mocked sign-in, ADR 0006). */
@Component({
  selector: 'app-sign-in',
  imports: [LoadError, MatIcon, PersonCircle],
  templateUrl: './sign-in.html',
  styleUrl: './sign-in.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class SignIn implements OnInit {
  private readonly auth = inject(AuthService);

  readonly signedIn = output<void>();

  /** Null until they are here. */
  protected readonly users = signal<MockUser[] | null>(null);
  protected readonly roles = ACCESS_ROLE_LABELS;
  // Supervisors and admins first, then the members
  protected readonly groups = computed(() => {
    const users = this.users() ?? [];
    return [
      users.filter((user) => user.role !== 'MEMBER'),
      users.filter((user) => user.role === 'MEMBER'),
    ].filter((group) => group.length > 0);
  });
  protected readonly loadError = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    this.load();
  }

  protected load(): void {
    this.loadError.set(null);
    this.auth.users().subscribe({
      next: (users) => this.users.set(users),
      error: (error: unknown) => this.loadError.set(`Could not load the people. ${whyNot(error)}`),
    });
  }

  protected signIn(user: MockUser): void {
    this.error.set(null);
    this.auth.signIn(user.id).subscribe({
      next: () => this.signedIn.emit(),
      error: (error: unknown) => this.error.set(`Could not sign in. ${whyNot(error)}`),
    });
  }
}
