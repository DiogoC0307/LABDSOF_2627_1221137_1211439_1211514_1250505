import { TestBed } from '@angular/core/testing';
import { http, testProviders } from '../testing/test-support';
import { SignIn } from './sign-in';

describe('Sign in', () => {
  afterEach(() => http().verify());

  it('TC-SCRUM-183-07: supervisors and admins first, then the members, each with the role in words', async () => {
    await TestBed.configureTestingModule({
      imports: [SignIn],
      providers: testProviders,
    }).compileComponents();
    const fixture = TestBed.createComponent(SignIn);
    fixture.detectChanges();
    http()
      .expectOne('/api/v1/auth/mock-users')
      .flush([
        { id: '1', fullName: 'Ana Rocha', role: 'MEMBER' },
        { id: '2', fullName: 'Sara Uva', role: 'SUPERVISOR' },
        { id: '3', fullName: 'Bruno Lopes', role: 'MEMBER' },
        { id: '4', fullName: 'Alda Dias', role: 'ADMIN' },
      ]);
    fixture.detectChanges();

    const page = fixture.nativeElement as HTMLElement;
    const people = Array.from(page.querySelectorAll('ul'), (list) =>
      Array.from(list.querySelectorAll('button'), (row) =>
        Array.from(row.querySelectorAll('span'), (text) => text.textContent).join(', '),
      ),
    );
    expect(people).toEqual([
      ['Sara Uva, Supervisor', 'Alda Dias, Admin'],
      ['Ana Rocha, Member', 'Bruno Lopes, Member'],
    ]);
    expect(page.textContent).toContain('Simulated sign-in');
  });

  it('TC-SCRUM-182-17 "Loading…", then an error that can be tried again, and then the people', async () => {
    await TestBed.configureTestingModule({ imports: [SignIn], providers: testProviders }).compileComponents();
    const fixture = TestBed.createComponent(SignIn);
    const page = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    expect(page.textContent).toContain('Loading…');

    http().expectOne('/api/v1/auth/mock-users').error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(page.textContent).not.toContain('Loading…');
    expect(page.querySelector('[role="alert"]')!.textContent).toBe(
      'Could not load the people. There is no network. Check it, then try again.',
    );

    page.querySelector<HTMLButtonElement>('app-load-error button')!.click();
    fixture.detectChanges();
    expect(page.querySelector('[role="alert"]')).toBeNull();
    http().expectOne('/api/v1/auth/mock-users').flush([{ id: '1', fullName: 'Ana Rocha', role: 'MEMBER' }]);
    fixture.detectChanges();
    expect(page.querySelector('.users')!.textContent).toContain('Ana Rocha');
    expect(page.textContent).not.toContain('Loading…');
  });
});
