import { language } from './language';

type Part = Intl.DateTimeFormatPartTypes;

/**
 * Writes a date in the language of the app, with the options of Intl: "Saturday 26 December" or "sábado, 26 de
 * dezembro"; short, "Sat 26 Dec" or "sáb, 26 dez". The browsers write the short Portuguese dates each in its own way
 * ("sábado, 26/12"), so they are put together here.
 */
export function dateFormat(options: Intl.DateTimeFormatOptions): (date: Date) => string {
  const english = new Intl.DateTimeFormat('en-GB', options);
  const portuguese = new Intl.DateTimeFormat('pt-PT', {
    ...options,
    ...(options.weekday && { weekday: 'long' }),
    ...(options.month && { month: 'long' }),
  });
  return (date) =>
    language() === 'pt'
      ? inPortuguese(portuguese.formatToParts(date), options)
      : // Some browsers put a comma after the weekday
        english.format(date).replace(/^([A-Za-z]+),/, '$1');
}

function inPortuguese(parts: Intl.DateTimeFormatPart[], { weekday, month }: Intl.DateTimeFormatOptions): string {
  const part = (type: Part) => parts.find((each) => each.type === type)?.value;
  const day = [part('day'), cut(part('month'), month), part('year')].filter(Boolean);
  const clock = [part('hour'), part('minute')].filter(Boolean);
  return [cut(part('weekday'), weekday), day.join(month === 'short' ? ' ' : ' de '), clock.join(':')]
    .filter(Boolean)
    .join(', ');
}

// "sábado" is "sáb", "dezembro" is "dez"
function cut(word: string | undefined, style: string | undefined): string | undefined {
  return style === 'short' ? word?.slice(0, 3) : word;
}

export function capitalized(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
