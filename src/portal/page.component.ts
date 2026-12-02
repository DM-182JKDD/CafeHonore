import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AbstractControl, FormControl, FormGroup, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import {
  AccountProfile,
  ApiService,
  EstablishmentItem,
  MovementItem,
  RewardItem
} from './api.service';
import { AccountSessionService } from './account-session.service';
import { OriginalSectionComponent } from './original-section.component';

type AccountView = 'inicio' | 'movimientos' | 'password' | 'perfil' | 'establecimientos' | 'premios';

const MOVEMENTS_PAGE_SIZE = 20;
const RECENT_MOVEMENTS_SIZE = 5;

function passwordsMatchValidator(control: AbstractControl): ValidationErrors | null {
  const newPassword = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;
  if (!newPassword || !confirmPassword) return null;
  return newPassword === confirmPassword ? null : { passwordMismatch: true };
}

function toUtcDayBoundary(dateValue: string, endOfDay: boolean): string | undefined {
  const parts = dateValue.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return undefined;
  const [year, month, day] = parts;
  const date = endOfDay
    ? new Date(year, month - 1, day, 23, 59, 59, 999)
    : new Date(year, month - 1, day, 0, 0, 0, 0);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

@Component({ selector: 'app-page', imports: [ReactiveFormsModule, OriginalSectionComponent], templateUrl: './page.component.html' })
export class PageComponent {
  readonly api = inject(ApiService);
  private readonly accountSession = inject(AccountSessionService);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  readonly page = signal('inicio');
  readonly slide = signal(0);
  readonly reducedMotion = signal(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly playing = signal(!this.reducedMotion());
  readonly hovering = signal(false);
  readonly focusWithin = signal(false);
  readonly controlsQuiet = signal(false);
  readonly busy = signal(false);
  readonly message = signal('');
  readonly messageIsError = signal(false);
  readonly account = this.accountSession.account;
  readonly accountView = signal<AccountView>('inicio');
  readonly accountMenuOpen = signal(false);

  readonly recentMovements = signal<MovementItem[]>([]);
  readonly loadingOverview = signal(false);
  readonly overviewError = signal('');

  readonly movements = signal<MovementItem[]>([]);
  readonly movementsPage = signal(1);
  readonly movementsTotal = signal(0);
  readonly totalMovementPages = computed(() => Math.max(1, Math.ceil(this.movementsTotal() / MOVEMENTS_PAGE_SIZE)));
  readonly loadingMovements = signal(false);
  readonly movementsError = signal('');

  readonly establishments = signal<EstablishmentItem[]>([]);
  readonly loadingEstablishments = signal(false);
  readonly establishmentsError = signal('');
  private establishmentsLoaded = false;

  readonly rewards = signal<RewardItem[]>([]);
  readonly loadingRewards = signal(false);
  readonly rewardsError = signal('');
  private rewardsLoaded = false;

  readonly accountNavigation: readonly { id: AccountView; label: string }[] = [
    { id: 'inicio', label: 'Inicio' },
    { id: 'movimientos', label: 'Mis movimientos' },
    { id: 'password', label: 'Cambiar contraseña' },
    { id: 'perfil', label: 'Actualizar datos' },
    { id: 'establecimientos', label: 'Establecimientos' },
    { id: 'premios', label: 'Premios' }
  ];
  readonly slides = [
    { image: 'Slide1.jpg', name: 'Café Honoré', url: 'http://www.cafehonore.hn/' },
    { image: 'Slide2.jpg', name: 'Marco Aldany', url: 'http://marcoaldany.hn/' },
    { image: 'Slide3.jpg', name: 'Flores y Canastas Honoré', url: 'http://floreshonore.hn/' }
  ];
  readonly titles: Record<string, string> = { acerca: 'Acerca de', politicas: 'Políticas', condiciones: 'Condiciones', establecimientos: 'Establecimientos', cuenta: 'Mi Cuenta', contacto: 'Contáctenos' };
  private controlsFadeTimer: number | undefined;
  private readonly dateFormatter = new Intl.DateTimeFormat('es-HN', { dateStyle: 'medium', timeStyle: 'short' });
  private readonly numberFormatter = new Intl.NumberFormat('es-HN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  readonly loginForm = new FormGroup({
    username: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(48)] }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(17)] }),
    rememberPassword: new FormControl(false, { nonNullable: true })
  });

  readonly movementsFilterForm = new FormGroup({
    from: new FormControl('', { nonNullable: true }),
    to: new FormControl('', { nonNullable: true })
  });

  readonly passwordForm = new FormGroup({
    currentPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(128)] }),
    newPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(12), Validators.maxLength(17)] }),
    confirmPassword: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(17)] })
  }, { validators: passwordsMatchValidator });

  readonly profileForm = new FormGroup({
    firstName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    lastName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    address: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(300)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(40)] }),
    mobilePhone: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(40)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(254)] })
  });

  readonly contactForm = new FormGroup({
    firstName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(25)] }),
    lastName: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(25)] }),
    phone: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(8)] }),
    email: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.email, Validators.maxLength(50)] }),
    cardNumber: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(16)] }),
    message: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(150)] })
  });

  constructor() {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotionChange = (event: MediaQueryListEvent): void => {
      this.reducedMotion.set(event.matches);
      if (event.matches) this.playing.set(false);
    };
    motion.addEventListener('change', onMotionChange);
    this.resetCarouselControls();
    const timer = window.setInterval(() => {
      if (this.page() === 'inicio' && this.playing() && !this.hovering() && !this.focusWithin() && !document.hidden) {
        this.slide.update(value => (value + 1) % this.slides.length);
      }
    }, 5000);
    this.destroyRef.onDestroy(() => {
      window.clearInterval(timer);
      if (this.controlsFadeTimer !== undefined) window.clearTimeout(this.controlsFadeTimer);
      motion.removeEventListener('change', onMotionChange);
    });
    this.route.data.pipe(takeUntilDestroyed()).subscribe(data => {
      this.page.set(data['page'] as string);
      this.setFeedback('');
      document.title = `${this.titles[this.page()] ?? 'Inicio'} · +PLUS Café Honoré`;
    });
  }

  moveSlide(direction: number): void { this.slide.update(value => (value + direction + this.slides.length) % this.slides.length); }
  selectSlide(index: number): void { this.slide.set(index); this.resetCarouselControls(); }

  selectAccountView(view: AccountView): void {
    this.accountView.set(view);
    this.accountMenuOpen.set(false);
    this.setFeedback('');
    if (!this.accountSession.token()) return;
    if (view === 'inicio') void this.loadOverview();
    else if (view === 'movimientos') void this.loadMovements(1);
    else if (view === 'perfil') void this.ensureProfileLoaded();
    else if (view === 'establecimientos') void this.loadEstablishments();
    else if (view === 'premios') void this.loadRewards();
  }

  toggleAccountMenu(): void { this.accountMenuOpen.update(open => !open); }

  private resetCarouselControls(): void {
    this.controlsQuiet.set(false);
    if (this.controlsFadeTimer !== undefined) window.clearTimeout(this.controlsFadeTimer);
    this.controlsFadeTimer = window.setTimeout(() => this.controlsQuiet.set(true), 2600);
  }

  onCarouselFocusOut(event: FocusEvent): void {
    if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) this.focusWithin.set(false);
  }

  formatDate(isoUtc: string): string {
    const parsed = new Date(isoUtc);
    return Number.isNaN(parsed.getTime()) ? isoUtc : this.dateFormatter.format(parsed);
  }

  formatAmount(value: number): string {
    return this.numberFormatter.format(value);
  }

  async login(): Promise<void> {
    if (this.busy()) return;
    this.loginForm.markAllAsTouched();
    if (this.loginForm.invalid || !this.api.ready()) return;
    this.busy.set(true);
    this.setFeedback('');
    try {
      const { username, password } = this.loginForm.getRawValue();
      const result = await this.api.login(username, password);
      if (typeof result.name !== 'string' || typeof result.points !== 'number') throw new Error('Respuesta inválida');
      if (!this.accountSession.account()) {
        this.accountSession.setAccount(result);
      }
      if (result.profile) {
        this.syncProfileForm(result.profile);
      }
      this.accountView.set('inicio');
      this.loginForm.reset();
      if (this.accountSession.token()) {
        await this.loadOverview();
      }
    } catch (error) {
      if (error instanceof HttpErrorResponse && error.status === 401) {
        this.setFeedback('Correo electrónico o contraseña incorrectos.', true);
      } else {
        this.setFeedback(this.extractErrorMessage(error, 'No pudimos iniciar sesión. Inténtalo más tarde.'), true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async logout(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.setFeedback('');
    try {
      await this.api.logout();
      this.resetAccountState();
    } catch {
      this.setFeedback('No pudimos cerrar la sesión. Inténtalo de nuevo.', true);
    } finally {
      this.busy.set(false);
    }
  }

  async loadOverview(): Promise<void> {
    if (!this.accountSession.token() || typeof this.api.getMovements !== 'function') return;
    this.loadingOverview.set(true);
    this.overviewError.set('');
    try {
      const [movementsResult] = await Promise.all([
        this.api.getMovements({ page: 1, pageSize: RECENT_MOVEMENTS_SIZE }),
        typeof this.api.getPoints === 'function' ? this.api.getPoints() : Promise.resolve(null)
      ]);
      this.recentMovements.set(movementsResult.items);
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      this.overviewError.set('No pudimos cargar los movimientos recientes.');
    } finally {
      this.loadingOverview.set(false);
    }
  }

  async applyMovementsFilter(): Promise<void> {
    const { from, to } = this.movementsFilterForm.getRawValue();
    if (from && to && from > to) {
      this.movementsError.set('La fecha inicial debe ser anterior o igual a la fecha final.');
      return;
    }
    await this.loadMovements(1);
  }

  async clearMovementsFilter(): Promise<void> {
    this.movementsFilterForm.reset({ from: '', to: '' });
    await this.loadMovements(1);
  }

  async loadMovements(page: number): Promise<void> {
    if (!this.accountSession.token() || typeof this.api.getMovements !== 'function') return;
    const { from, to } = this.movementsFilterForm.getRawValue();
    this.loadingMovements.set(true);
    this.movementsError.set('');
    try {
      const response = await this.api.getMovements({
        page,
        pageSize: MOVEMENTS_PAGE_SIZE,
        from: from ? toUtcDayBoundary(from, false) : undefined,
        to: to ? toUtcDayBoundary(to, true) : undefined
      });
      this.movements.set(response.items);
      this.movementsPage.set(response.page);
      this.movementsTotal.set(response.totalCount);
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      this.movementsError.set(this.extractErrorMessage(error, 'No pudimos cargar tus movimientos.'));
    } finally {
      this.loadingMovements.set(false);
    }
  }

  async savePassword(): Promise<void> {
    if (this.busy()) return;
    this.passwordForm.markAllAsTouched();
    if (this.passwordForm.invalid) return;
    this.busy.set(true);
    this.setFeedback('');
    try {
      const { currentPassword, newPassword } = this.passwordForm.getRawValue();
      await this.api.changePassword({ currentPassword, newPassword });
      this.resetAccountState();
      this.setFeedback('Tu contraseña se actualizó y se cerraron tus sesiones activas. Inicia sesión con tu nueva contraseña.');
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      if (error instanceof HttpErrorResponse && error.status === 400) {
        this.setFeedback(this.extractErrorMessage(error, 'Verifica tu contraseña actual y que la nueva cumpla los requisitos.'), true);
      } else {
        this.setFeedback(this.extractErrorMessage(error, 'No pudimos actualizar tu contraseña. Inténtalo de nuevo.'), true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async saveProfile(): Promise<void> {
    if (this.busy()) return;
    this.profileForm.markAllAsTouched();
    if (this.profileForm.invalid) return;
    this.busy.set(true);
    this.setFeedback('');
    try {
      const raw = this.profileForm.getRawValue();
      const updated = await this.api.updateProfile({
        firstName: raw.firstName.trim(),
        lastName: raw.lastName.trim(),
        email: raw.email.trim(),
        address: raw.address.trim() || null,
        phone: raw.phone.trim() || null,
        mobilePhone: raw.mobilePhone.trim() || null
      });
      this.syncProfileForm(updated);
      this.setFeedback('Tus datos se actualizaron correctamente.');
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      if (error instanceof HttpErrorResponse && error.status === 409) {
        this.setFeedback('Ya existe una cuenta registrada con ese correo electrónico.', true);
      } else {
        this.setFeedback(this.extractErrorMessage(error, 'No pudimos actualizar tus datos. Inténtalo de nuevo.'), true);
      }
    } finally {
      this.busy.set(false);
    }
  }

  async loadEstablishments(force = false): Promise<void> {
    if (!this.accountSession.token() || typeof this.api.getEstablishments !== 'function') return;
    if (this.establishmentsLoaded && !force) return;
    this.loadingEstablishments.set(true);
    this.establishmentsError.set('');
    try {
      const items = await this.api.getEstablishments();
      this.establishments.set(items);
      this.establishmentsLoaded = true;
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      this.establishmentsError.set('No pudimos cargar los establecimientos disponibles.');
    } finally {
      this.loadingEstablishments.set(false);
    }
  }

  async loadRewards(force = false): Promise<void> {
    if (!this.accountSession.token() || typeof this.api.getRewards !== 'function') return;
    if (this.rewardsLoaded && !force) return;
    this.loadingRewards.set(true);
    this.rewardsError.set('');
    try {
      const items = await this.api.getRewards();
      this.rewards.set(items);
      this.rewardsLoaded = true;
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      this.rewardsError.set('No pudimos cargar el catálogo de premios.');
    } finally {
      this.loadingRewards.set(false);
    }
  }

  async sendContact(): Promise<void> {
    if (this.busy()) return;
    this.contactForm.markAllAsTouched();
    if (this.contactForm.invalid || !this.api.ready()) return;
    this.busy.set(true);
    this.setFeedback('');
    try {
      await this.api.contact(this.contactForm.getRawValue());
      this.contactForm.reset();
      this.setFeedback('Tu mensaje se ha enviado. Gracias por contactarnos.');
    } catch {
      this.setFeedback('No pudimos enviar tu mensaje. Tus datos siguen en el formulario para que puedas intentarlo de nuevo.', true);
    } finally {
      this.busy.set(false);
    }
  }

  private async ensureProfileLoaded(): Promise<void> {
    const existing = this.account()?.profile;
    if (existing) {
      this.syncProfileForm(existing);
      return;
    }
    if (typeof this.api.getProfile !== 'function') return;
    try {
      const profile = await this.api.getProfile();
      this.syncProfileForm(profile);
    } catch (error) {
      if (this.handleUnauthorized(error)) return;
      this.setFeedback('No pudimos cargar tu perfil actual.', true);
    }
  }

  private syncProfileForm(profile: AccountProfile): void {
    this.profileForm.reset({
      firstName: profile.firstName,
      lastName: profile.lastName,
      address: profile.address ?? '',
      phone: profile.phone ?? '',
      mobilePhone: profile.mobilePhone ?? '',
      email: profile.email
    });
  }

  private resetAccountState(): void {
    this.accountSession.clear();
    this.accountView.set('inicio');
    this.accountMenuOpen.set(false);
    this.recentMovements.set([]);
    this.movements.set([]);
    this.movementsTotal.set(0);
    this.movementsPage.set(1);
    this.establishments.set([]);
    this.establishmentsLoaded = false;
    this.rewards.set([]);
    this.rewardsLoaded = false;
    this.passwordForm.reset();
    this.profileForm.reset();
    this.movementsFilterForm.reset();
  }

  private handleUnauthorized(error: unknown): boolean {
    if (error instanceof HttpErrorResponse && error.status === 401) {
      this.resetAccountState();
      this.setFeedback('Tu sesión expiró. Por favor, inicia sesión nuevamente.', true);
      return true;
    }
    return false;
  }

  private setFeedback(text: string, isError = false): void {
    this.message.set(text);
    this.messageIsError.set(isError);
  }

  private extractErrorMessage(error: unknown, fallback: string): string {
    if (!(error instanceof HttpErrorResponse) || !error.error || typeof error.error !== 'object') {
      return fallback;
    }
    const payload = error.error as { title?: unknown; errors?: Record<string, string[]> };
    if (payload.errors && typeof payload.errors === 'object') {
      const firstMessages = Object.values(payload.errors).flat().filter(Boolean);
      if (firstMessages.length > 0) return firstMessages[0];
    }
    if (typeof payload.title === 'string' && payload.title.trim()) {
      if (payload.title === 'The current password is incorrect.') return 'La contraseña actual es incorrecta.';
      if (payload.title === 'The tenant, email, or password is incorrect.') return 'Correo electrónico o contraseña incorrectos.';
      return payload.title;
    }
    return fallback;
  }
}
