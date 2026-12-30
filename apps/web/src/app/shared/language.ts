import { signal } from '@angular/core';

export type Language = 'en' | 'pt';

/** A sentence written when it is shown, so that one kept in a signal changes with the language too (ADR 0025). */
export type Text = () => string;

const LANGUAGE_KEY = 'escala.language';

const current = signal<Language>(savedLanguage() ?? deviceLanguage());

/** The language of the app: the one chosen on this device, or else the language of the device (SCRUM-199). */
export const language = current.asReadonly();
showPageLanguage();

/** The user's own choice. It belongs to the device, not to the session: it stays after "Sign out". */
export function chooseLanguage(chosen: Language): void {
  current.set(chosen);
  showPageLanguage();
  try {
    localStorage.setItem(LANGUAGE_KEY, chosen);
  } catch {
    // Storage can be unavailable (private mode); the choice then lasts only while the page is open.
  }
}

/**
 * The texts of a feature in both languages, read as `texts().save`. The build fails, and names the text, when one of
 * them is not in Portuguese.
 */
export function texts<T>(en: T, pt: NoInfer<T>): () => T {
  return () => (current() === 'pt' ? pt : en);
}

/** Portuguese for a device in any Portuguese; English for all the others. */
export function deviceLanguage(): Language {
  return /^pt\b/i.test(navigator.language) ? 'pt' : 'en';
}

function savedLanguage(): Language | null {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    return saved === 'en' || saved === 'pt' ? saved : null;
  } catch {
    return null;
  }
}

// European Portuguese, for screen readers and hyphenation
function showPageLanguage(): void {
  document.documentElement.lang = current() === 'pt' ? 'pt-PT' : 'en';
}
