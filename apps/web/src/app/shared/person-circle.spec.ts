import { initials } from './person-circle';

describe('Person circle', () => {
  it.each([
    ['Ana Rocha', 'AR'],
    ['Ana Maria da Silva', 'AS'],
    ['  élio   Óscar ', 'ÉÓ'],
    ['Cher', 'C'],
    ['', ''],
  ])('TC-SCRUM-183-06: the initials of "%s" are "%s"', (name, expected) => {
    expect(initials(name)).toBe(expected);
  });
});
