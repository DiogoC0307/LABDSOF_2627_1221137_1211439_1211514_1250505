import { CdkTrapFocus } from '@angular/cdk/a11y';
import { CdkConnectedOverlay, CdkOverlayOrigin, ConnectedPosition } from '@angular/cdk/overlay';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { AuthService } from '../auth/auth.service';
import { ACCESS_ROLE_LABELS } from '../shared/labels';
import { Language, chooseLanguage, language } from '../shared/language';
import { PersonCircle } from '../shared/person-circle';
import { SHELL } from '../shared/texts';

// Under the circle, its right edge on the circle's
const BELOW_RIGHT: ConnectedPosition[] = [
  { originX: 'end', originY: 'bottom', overlayX: 'end', overlayY: 'top', offsetY: 8 },
];

const LANGUAGES: readonly { code: Language; lang: string; name: string }[] = [
  { code: 'pt', lang: 'pt-PT', name: 'Português' },
  { code: 'en', lang: 'en', name: 'English' },
];

/**
 * The user's circle in the navbar and what opens from it (SCRUM-183): their name and role, the language of the
 * app (SCRUM-199), "Install Escala" when the browser offers it, and "Sign out". On a desktop the name is beside the circle too.
 *
 * It opens as a dialog, like the notifications: the focus stays in it, Escape or a click outside closes it, and the
 * focus goes back to the circle.
 */
@Component({
  selector: 'app-account-menu',
  imports: [CdkConnectedOverlay, CdkOverlayOrigin, CdkTrapFocus, PersonCircle],
  templateUrl: './account-menu.html',
  styleUrl: './account-menu.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'flex' },
})
export class AccountMenu {
  protected readonly t = SHELL;
  protected readonly languages = LANGUAGES;
  protected readonly language = language;
  protected readonly chooseLanguage = chooseLanguage;
  protected readonly session = inject(AuthService).session;
  protected readonly positions = BELOW_RIGHT;
  protected readonly open = signal(false);

  readonly canInstall = input(false);
  readonly install = output<void>();
  readonly signOut = output<void>();

  protected readonly role = computed(() => {
    const role = this.session()?.role;
    return role ? ACCESS_ROLE_LABELS()[role] : '';
  });

  /**
   * Escape is handled here, not by the overlay, which would leave the page before `open` is read again: a menu opened
   * at once after it would count as open and not show.
   */
  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.open.set(false);
    }
  }

  protected choose(action: 'install' | 'signOut'): void {
    this.open.set(false);
    this[action].emit();
  }
}
