import type { Page } from '@playwright/test';

/** The controls of the page, or of `root`, under 44 px: a checkbox with its label, a Material box with its frame, no link in a sentence. */
export const small = (page: Page, root = 'main') =>
  page.locator(`${root} :is(button, a[href], input, select, textarea):visible`).evaluateAll((controls) =>
    controls
      .filter((control) => !control.matches('p a'))
      .map((control) =>
        (control as HTMLInputElement).type === 'checkbox'
          ? control.closest('label')!
          : (control.closest('.mat-mdc-form-field') ?? control),
      )
      .filter((control) => control.getBoundingClientRect().height < 44 || control.getBoundingClientRect().width < 44)
      .map((control) => control.outerHTML.slice(0, 120)),
  );

/**
 * The parts of the page whose text is wider than their box, or out of the screen, in `root`. Of a Material button, its label: the
 * layers it draws its focus and touches on are wider than the button. `onPurpose`: the parts whose content goes past
 * them by design, as a selector.
 */
export const cut = (page: Page, onPurpose = '', root = 'main') =>
  page.locator(`${root} *:visible`).evaluateAll((parts, wider) =>
    parts
      .filter((part) => !wider || !part.matches(wider))
      .filter((part) => {
        const box = part.getBoundingClientRect();
        const tooWide = part.clientWidth > 1 && part.scrollWidth > part.clientWidth && !part.matches('select, .sr-only, .mat-mdc-button-base');
        return tooWide || box.left < 0 || box.right > window.innerWidth;
      })
      .map((part) => part.outerHTML.slice(0, 120)),
    onPurpose,
  );
