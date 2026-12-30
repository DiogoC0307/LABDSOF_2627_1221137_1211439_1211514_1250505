import { HttpClient } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { AuthService } from '../auth/auth.service';

/** GET and PUT /api/v1/members/{id}/cover-balance (SCRUM-82). */
export interface CoverBalanceView {
  given: number;
  received: number;
  hidden: boolean;
  since: string;
}

/**
 * The member's own cover balance, last 12 months (SCRUM-82, RF44): covers given and received, with Hide and Show. Only
 * the member sees it; no comparison with anyone, no average and no ranking. Hiding is kept on the server, so it holds
 * on every device. If the balance can't be read, nothing is shown: the week stays as it is.
 */
@Component({
  selector: 'app-cover-balance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (balance(); as current) {
      @if (current.hidden) {
        <p class="cover-balance-hidden m-0 flex flex-wrap items-center gap-x-2 text-[15px] text-ink-soft">
          Cover balance hidden ·
          <button type="button" class="show-balance min-h-11 min-w-11 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-semibold text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2" [attr.aria-disabled]="saving() || null" (click)="setHidden(false)">
            Show
          </button>
        </p>
      } @else {
        <section class="cover-balance flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-line bg-surface px-4 py-2" aria-labelledby="cover-balance-title">
          <h2 id="cover-balance-title" class="m-0 basis-full text-base font-semibold">My covers, last 12 months</h2>
          <p class="cover-balance-counts m-0 text-[15px]">Covers given: {{ current.given }} · received: {{ current.received }}</p>
          <button type="button" class="hide-balance min-h-11 min-w-11 cursor-pointer border-0 bg-transparent p-0 text-[15px] font-semibold text-primary underline focus-visible:outline-2 focus-visible:outline-offset-2" aria-describedby="cover-balance-title" [attr.aria-disabled]="saving() || null" (click)="setHidden(true)">
            Hide
          </button>
        </section>
      }
      @if (error()) {
        <p class="cover-balance-error m-0 text-sm text-error" role="alert">{{ error() }}</p>
      }
    }
  `,
  host: { class: 'block pt-3 lg:px-2 lg:pt-0 lg:pb-4' },
})
export class CoverBalance implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly balance = signal<CoverBalanceView | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  ngOnInit(): void {
    const memberId = this.auth.session()?.memberId;
    if (!memberId) {
      return;
    }
    this.http.get<CoverBalanceView>(this.url(memberId)).subscribe({
      next: (balance) => this.balance.set(balance),
      error: () => this.balance.set(null),
    });
  }

  /** Hide or Show; the card changes once the server kept it, and the keyboard focus moves to the other link. */
  protected setHidden(hidden: boolean): void {
    const memberId = this.auth.session()?.memberId;
    if (!memberId || this.saving()) {
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    this.http.put<CoverBalanceView>(this.url(memberId), { hidden }).subscribe({
      next: (balance) => {
        this.saving.set(false);
        this.balance.set(balance);
        afterNextRender(
          () => this.host.nativeElement.querySelector<HTMLButtonElement>(hidden ? '.show-balance' : '.hide-balance')?.focus(),
          { injector: this.injector },
        );
      },
      error: () => {
        this.saving.set(false);
        this.error.set('Could not save. Try again.');
      },
    });
  }

  private url(memberId: string): string {
    return `/api/v1/members/${memberId}/cover-balance`;
  }
}
