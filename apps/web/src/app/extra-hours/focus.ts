import { ElementRef, Injector, afterNextRender, inject } from '@angular/core';

/** Moves the focus, once the page shows what just changed, to the first element of this component that matches. */
export function focusAfterRender(): (selector: string) => void {
  const host = inject<ElementRef<HTMLElement>>(ElementRef);
  const injector = inject(Injector);
  return (selector) =>
    afterNextRender(() => host.nativeElement.querySelector<HTMLElement>(selector)?.focus(), { injector });
}
