import { FocusMonitor, InputModalityDetector } from '@angular/cdk/a11y';
import { DOCUMENT, ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Moves the focus, once the page shows what just changed, to the first element of this component that matches. */
export function focusAfterRender(): (selector: string) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const injector = inject(Injector);
  return (selector) =>
    afterNextRender(() => host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector });
}

/**
 * For a button that goes away when it is pressed, or when its answer comes (WCAG 2.4.3, SCRUM-189): once the page shows
 * it, the focus goes to the first of these that is there. Give the next control of the same block, and then its title.
 *
 * Only when nothing has the focus: whoever went on to something else while the answer came stays there. With a mouse or
 * a finger the screen does not change: no ring, no scroll, and no field that would open the keyboard of the phone.
 */
export function keepFocus(): (...selectors: string[]) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  const page = inject(DOCUMENT);
  const monitor = inject(FocusMonitor);
  const byKeyboard = pressedByKeyboard();
  const injector = inject(Injector);
  return (...selectors) =>
    afterNextRender(
      () => {
        if (page.activeElement && page.activeElement !== page.body) {
          return;
        }
        const keyboard = byKeyboard();
        const target = selectors
          .map((each) => host.querySelector<HTMLElement>(each))
          .find((each) => each !== null && (keyboard || !each.matches('input, select, textarea')));
        if (target) {
          if (target.tabIndex < 0) {
            target.tabIndex = -1; // A title takes the focus only with a tabindex
          }
          monitor.focusVia(target, keyboard ? 'keyboard' : 'mouse', { preventScroll: !keyboard });
        }
      },
      { injector },
    );
}

/** Whether the last press was with the keyboard or a screen reader, and not with a mouse or a finger. */
export function pressedByKeyboard(): () => boolean {
  const last = inject(InputModalityDetector);
  return () => last.mostRecentModality !== 'mouse' && last.mostRecentModality !== 'touch';
}
