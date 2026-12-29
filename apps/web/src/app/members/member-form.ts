import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  OnInit,
  computed,
  inject,
  signal,
} from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { FieldError, focusFirstInvalid } from '../shared/field-error';
import { keepFocus } from '../shared/focus';
import { LoadError, whyNot } from '../shared/load-error';
import { FUNCTION_LABELS, RANK_LABELS, ROSTER_LABELS, inWords } from '../shared/labels';
import {
  CertificationType,
  InvalidField,
  LICENCE_CLASSES,
  MemberDetails,
  MemberService,
  Qualifications,
  RANKS,
  ROSTER_STATUSES,
  SERVICE_FUNCTIONS,
  SERVICE_TYPES,
} from './member.service';
import type { MemberSaved } from './members-list';

interface LicenceRow {
  licenceClass: string;
  expiresOn: string;
}

interface CertificationRow {
  type: string;
  issuedOn: string;
  expiresOn: string;
}

/** The fields with a place of their own for what is wrong with them, as the API names them. */
const OWN_FIELD =
  /^(fullName|rank|serviceType|rosterStatus|contact|licences|licences\[\d+\]\.(licenceClass|expiresOn)|certifications\[\d+\]\.(type|issuedOn|expiresOn))$/;

const REQUIRED: Record<string, string> = {
  fullName: 'Enter the name.',
  rank: 'Choose the rank.',
  serviceType: 'Choose professional or volunteer.',
  rosterStatus: 'Choose the roster.',
  licenceClass: 'Choose the licence class.',
  type: 'Choose the certification.',
  issuedOn: 'Enter the issue date.',
  expiresOn: 'Enter the expiry date.',
};

const MESSAGES: Record<string, string> = {
  too_long: 'This is too long: at most 120 characters.',
  duplicate: 'This one is in the list twice.',
  unknown_certification_type: 'Escala does not know this certification. Choose another.',
  expires_before_issued: 'The certification expires before it was issued.',
  driver_without_licence: 'A driver needs a driving licence.',
};

/**
 * Register a member, or edit one, as the admin (SCRUM-77): details, whether they are a professional or a volunteer
 * (SCRUM-159), functions, licences and certifications. The form checks what it can before sending; the API checks
 * everything again and its errors are shown the same way, each under its field and in words (SCRUM-185).
 */
@Component({
  selector: 'app-member-form',
  imports: [FieldError, FormsModule, LoadError, MatButtonModule, MatIconModule, RouterLink],
  templateUrl: './member-form.html',
  styleUrl: './member-form.scss',
  changeDetection: ChangeDetectionStrategy.Eager,
})
export class MemberForm implements OnInit {
  private readonly members = inject(MemberService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly keepFocus = keepFocus();
  private readonly page = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly memberId = inject(ActivatedRoute).snapshot.paramMap.get('id');

  protected readonly ranks = RANKS;
  protected readonly serviceTypes = SERVICE_TYPES;
  protected readonly rosterStatuses = ROSTER_STATUSES;
  protected readonly licenceClasses = LICENCE_CLASSES;
  protected readonly serviceFunctions = SERVICE_FUNCTIONS;
  protected readonly words = inWords;
  protected readonly rankLabels = RANK_LABELS;
  protected readonly rosterLabels = ROSTER_LABELS;
  protected readonly functionLabels = FUNCTION_LABELS;
  protected readonly editing = this.memberId !== null;

  protected readonly types = signal<CertificationType[]>([]);
  protected readonly errors = signal<InvalidField[]>([]);
  /** A problem that is of no field of the form: not saved. */
  protected readonly formError = computed(() =>
    this.errors().some(({ field }) => !OWN_FIELD.test(field)) ? 'The member was not saved. Try again.' : null,
  );
  /** What did not load: the member, and the types a certification can have. Without the member there is no form. */
  private readonly memberError = signal<string | null>(null);
  private readonly typesError = signal<string | null>(null);
  protected readonly loadError = computed(() => this.memberError() ?? this.typesError());
  /** True while the save is in flight: the button is disabled, so a second click sends nothing (SCRUM-158). */
  protected readonly saving = signal(false);
  /**
   * False until the member being edited is here: the form is not shown and Save is disabled, so an empty form is never
   * saved over the member. Setting it after the fields are filled is also what renders them: the app is
   * zoneless and the fields are not signals, so without it the form stayed empty when the member arrived last.
   */
  protected readonly ready = signal(this.memberId === null);

  protected fullName = '';
  protected rank: string = 'FIREFIGHTER_3RD_CLASS';
  /** Empty until the admin chooses: a new member has no default, as the API requires one (SCRUM-159). */
  protected serviceType = '';
  protected rosterStatus: string = 'ACTIVE_ROSTER';
  protected withinAgeLimit = true;
  protected contact = '';
  protected functions: Record<string, boolean> = { CREW_CHIEF: false, DRIVER: false, CREW_MEMBER: false };
  protected licences: LicenceRow[] = [];
  protected certifications: CertificationRow[] = [];

  ngOnInit(): void {
    this.load();
  }

  /** Loads what is not here yet, and never what the admin is writing over: "Try again" keeps the form. */
  protected load(): void {
    if (this.types().length === 0) {
      this.typesError.set(null);
      this.members.certificationTypes().subscribe({
        next: (types) => this.types.set(types),
        error: (error: unknown) => this.typesError.set(`Could not load the certification types. ${whyNot(error)}`),
      });
    }
    if (this.memberId && !this.ready()) {
      this.memberError.set(null);
      this.members.get(this.memberId).subscribe({
        next: (member) => {
          this.fullName = member.fullName;
          this.rank = member.rank ?? 'FIREFIGHTER_3RD_CLASS';
          this.serviceType = member.serviceType;
          this.rosterStatus = member.rosterStatus;
          this.withinAgeLimit = member.withinAgeLimit;
          this.contact = member.contact ?? '';
          SERVICE_FUNCTIONS.forEach((fn) => (this.functions[fn] = member.functions.includes(fn)));
          this.licences = member.licences.map((licence) => ({ ...licence }));
          this.certifications = member.certifications.map(({ type, issuedOn, expiresOn }) => ({ type, issuedOn, expiresOn }));
          this.ready.set(true);
        },
        error: (error: unknown) => this.memberError.set(`Could not load the member. ${whyNot(error)}`),
      });
    }
  }

  protected addLicence(): void {
    this.licences.push({ licenceClass: '', expiresOn: '' });
  }

  protected removeLicence(index: number): void {
    this.licences.splice(index, 1);
    this.forgetErrors('licences');
    this.keepFocus('.add-licence');
  }

  protected addCertification(): void {
    this.certifications.push({ type: this.types()[0]?.code ?? 'TAS', issuedOn: '', expiresOn: '' });
  }

  protected removeCertification(index: number): void {
    this.certifications.splice(index, 1);
    this.forgetErrors('certifications');
    this.keepFocus('.add-certification');
  }

  protected typeName(code: string): string {
    return this.types().find((type) => type.code === code)?.name ?? '';
  }

  /** What is wrong with a field, in words. */
  protected text(field: string): string | null {
    const error = this.errors().find((each) => each.field === field);
    if (!error) {
      return null;
    }
    const name = field.slice(field.lastIndexOf('.') + 1);
    return (error.code === 'required' ? REQUIRED[name] : MESSAGES[error.code]) ?? 'Check this field.';
  }

  protected save(): void {
    if (!this.ready() || this.saving()) {
      return;
    }
    const errors = this.check();
    this.showErrors(errors);
    if (errors.length > 0) {
      return;
    }
    const details: MemberDetails = {
      fullName: this.fullName.trim(),
      rank: this.rank,
      serviceType: this.serviceType,
      rosterStatus: this.rosterStatus,
      withinAgeLimit: this.withinAgeLimit,
      contact: this.contact.trim() === '' ? null : this.contact.trim(),
      functions: SERVICE_FUNCTIONS.filter((fn) => this.functions[fn]),
    };
    const qualifications: Qualifications = {
      licences: this.licences.map(({ licenceClass, expiresOn }) => ({ licenceClass, expiresOn })),
      certifications: this.certifications.map(({ type, issuedOn, expiresOn }) => ({ type, issuedOn, expiresOn })),
    };
    const request = this.memberId
      ? this.members.update(this.memberId, details, qualifications)
      : this.members.register(details, qualifications);
    this.saving.set(true);
    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        const saved = this.memberId ? `The changes to ${details.fullName} were saved.` : `${details.fullName} was added.`;
        void this.router.navigateByUrl('/members', { info: { saved } satisfies MemberSaved });
      },
      error: (error: unknown) => this.showErrors(this.apiErrors(error)),
    });
  }

  private showErrors(errors: InvalidField[]): void {
    this.errors.set(errors);
    if (errors.length > 0) {
      focusFirstInvalid(this.page, this.injector);
    }
  }

  /** The rows of a list changed, so its errors, which go by row number, are no longer of the right rows. */
  private forgetErrors(list: string): void {
    this.errors.update((errors) => errors.filter(({ field }) => !field.startsWith(list)));
  }

  /** What the form can check before sending: the API checks the same and more. */
  private check(): InvalidField[] {
    const errors: InvalidField[] = [];
    if (this.fullName.trim() === '') {
      errors.push({ field: 'fullName', code: 'required' });
    }
    if (this.serviceType === '') {
      errors.push({ field: 'serviceType', code: 'required' });
    }
    this.licences.forEach((licence, i) => {
      if (licence.licenceClass === '') {
        errors.push({ field: `licences[${i}].licenceClass`, code: 'required' });
      }
      if (licence.expiresOn === '') {
        errors.push({ field: `licences[${i}].expiresOn`, code: 'required' });
      }
    });
    this.certifications.forEach((certification, i) => {
      if (certification.issuedOn === '') {
        errors.push({ field: `certifications[${i}].issuedOn`, code: 'required' });
      }
      if (certification.expiresOn === '') {
        errors.push({ field: `certifications[${i}].expiresOn`, code: 'required' });
      } else if (certification.issuedOn !== '' && certification.expiresOn < certification.issuedOn) {
        errors.push({ field: `certifications[${i}].expiresOn`, code: 'expires_before_issued' });
      }
    });
    if (this.functions['DRIVER'] && this.licences.length === 0) {
      errors.push({ field: 'licences', code: 'driver_without_licence' });
    }
    return errors;
  }

  private apiErrors(error: unknown): InvalidField[] {
    const body = error instanceof HttpErrorResponse ? (error.error as { errors?: InvalidField[] } | null) : null;
    if (body?.errors && body.errors.length > 0) {
      return body.errors;
    }
    return [{ field: 'member', code: 'not_saved' }];
  }
}
