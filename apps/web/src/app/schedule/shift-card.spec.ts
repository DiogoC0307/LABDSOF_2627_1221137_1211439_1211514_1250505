import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShiftCard, ShiftCardView } from './shift-card';

/** What a narrow card of the hour grid draws in place of its words (SCRUM-184); how it fits is checked in the browser. */
describe('ShiftCard (SCRUM-184)', () => {
  const place = (key: string, name: string | null, you = false) => ({ key, name, you });

  async function render(card: Partial<ShiftCardView>): Promise<ComponentFixture<ShiftCard>> {
    await TestBed.configureTestingModule({ imports: [ShiftCard] }).compileComponents();
    const fixture = TestBed.createComponent(ShiftCard);
    fixture.componentRef.setInput('inGrid', true);
    fixture.componentRef.setInput('card', {
      key: 'c1',
      shift: { id: 's1' },
      state: 'short',
      selected: false,
      day: 'Saturday 28 November',
      from: '08:00',
      to: '20:00',
      people: '2 of 5 firefighters',
      tag: 'Needs 1 driver, 2 crew members',
      change: null,
      mine: null,
      crew: [place('a', 'Rita Colega'), place('b', null), place('c', 'Synthetic Member', true), place('d', null), place('e', null)],
      coming: false,
      answer: null,
      ...card,
    });
    fixture.detectChanges();
    return fixture;
  }

  const page = (fixture: ComponentFixture<ShiftCard>) => fixture.nativeElement as HTMLElement;
  const drawn = (fixture: ComponentFixture<ShiftCard>) =>
    Array.from(page(fixture).querySelectorAll('[data-short]'), (each) => each.getAttribute('data-short'));

  it('TC-SCRUM-184-12a a short shift draws how many people it needs, and its name still says whom', async () => {
    const fixture = await render({ mine: 'You · Crew member', coming: true });
    expect(drawn(fixture)).toEqual(['You', 'Needs 3', 'Coming']);
    expect(page(fixture).querySelector('button')!.textContent!.replace(/\s+/g, ' ').trim()).toBe(
      "Saturday 28 November 08:00 – 20:00 You · Crew member 2 of 5 firefighters Needs 1 driver, 2 crew members You said you're coming",
    );
    expect(page(fixture).querySelector('.shift-card')!.classList).toContain('shift-card--mine');
  });

  it.each([
    ['Full', [place('a', 'Rita Colega')]],
    ['No roles yet', []],
  ])('TC-SCRUM-184-12b "%s" is short already', async (tag, crew) => {
    const fixture = await render({ tag, crew });
    expect(drawn(fixture)).toEqual([tag]);
    expect(page(fixture).querySelector('.shift-card')!.classList).not.toContain('shift-card--mine');
  });
});
