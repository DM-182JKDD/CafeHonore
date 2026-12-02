import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AccountSessionService } from './account-session.service';
import { ApiService } from './api.service';
import { AppComponent } from './app.component';
import { PageComponent } from './page.component';

describe('Carrusel automático', () => {
  let reduceMotion = false;
  beforeEach(() => {
    vi.useFakeTimers();
    reduceMotion = false;
    vi.stubGlobal('matchMedia', () => ({ matches: reduceMotion, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    TestBed.configureTestingModule({
      imports: [PageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ page: 'inicio' }) } },
        { provide: ApiService, useValue: { ready: signal(false) } }
      ]
    });
  });

  afterEach(() => { TestBed.resetTestingModule(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('recorre las tres marcas y vuelve a la primera cada cinco segundos', () => {
    const fixture = TestBed.createComponent(PageComponent);
    expect(fixture.componentInstance.slide()).toBe(0);
    vi.advanceTimersByTime(5000);
    expect(fixture.componentInstance.slide()).toBe(1);
    vi.advanceTimersByTime(10000);
    expect(fixture.componentInstance.slide()).toBe(0);
  });

  it('se detiene al pausar, pasar el puntero o enfocar sus controles', () => {
    const fixture = TestBed.createComponent(PageComponent);
    const page = fixture.componentInstance;
    page.hovering.set(true); vi.advanceTimersByTime(5000);
    expect(page.slide()).toBe(0);
    page.hovering.set(false); page.focusWithin.set(true); vi.advanceTimersByTime(5000);
    expect(page.slide()).toBe(0);
    page.focusWithin.set(false); page.playing.set(false); vi.advanceTimersByTime(5000);
    expect(page.slide()).toBe(0);
    page.playing.set(true); vi.advanceTimersByTime(5000);
    expect(page.slide()).toBe(1);
  });

  it('no reproduce automáticamente con movimiento reducido y limpia su temporizador al salir', () => {
    reduceMotion = true;
    const fixture = TestBed.createComponent(PageComponent);
    expect(fixture.componentInstance.playing()).toBe(false);
    vi.advanceTimersByTime(10000);
    expect(fixture.componentInstance.slide()).toBe(0);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('Vistas autenticadas de Mi Cuenta', () => {
  let apiLogout: ReturnType<typeof vi.fn>;
  let apiLogin: ReturnType<typeof vi.fn>;
  let apiGetMovements: ReturnType<typeof vi.fn>;
  let apiGetPoints: ReturnType<typeof vi.fn>;
  let apiGetEstablishments: ReturnType<typeof vi.fn>;
  let apiGetRewards: ReturnType<typeof vi.fn>;
  let apiUpdateProfile: ReturnType<typeof vi.fn>;
  let apiChangePassword: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    apiLogout = vi.fn().mockResolvedValue(undefined);
    apiLogin = vi.fn();
    apiGetMovements = vi.fn().mockResolvedValue({
      items: [{
        id: 'm1',
        transactionCode: 'TX-001',
        establishmentName: 'Café Honoré',
        description: 'Compra en tienda',
        occurredAtUtc: '2026-11-25T15:00:00Z',
        debit: 0,
        credit: 12,
        balance: 12
      }],
      page: 1,
      pageSize: 20,
      totalCount: 1
    });
    apiGetPoints = vi.fn().mockResolvedValue({ balance: 12, unitLabel: 'puntos' });
    apiGetEstablishments = vi.fn().mockResolvedValue([
      { id: 'e1', name: 'Café Honoré Palmira', address: 'Colonia Palmira', phone: '2239-7566' }
    ]);
    apiGetRewards = vi.fn().mockResolvedValue([
      { id: 'r1', name: 'Capuchino clásico', description: 'Válido en Café Honoré', pointsCost: 10 }
    ]);
    apiUpdateProfile = vi.fn();
    apiChangePassword = vi.fn().mockResolvedValue(undefined);

    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    TestBed.configureTestingModule({
      imports: [PageComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { data: of({ page: 'cuenta' }) } },
        {
          provide: ApiService,
          useValue: {
            ready: signal(true),
            login: apiLogin,
            logout: apiLogout,
            getMovements: apiGetMovements,
            getPoints: apiGetPoints,
            getEstablishments: apiGetEstablishments,
            getRewards: apiGetRewards,
            updateProfile: apiUpdateProfile,
            changePassword: apiChangePassword
          }
        }
      ]
    });
  });
  afterEach(() => { TestBed.resetTestingModule(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('inicia sesión, muestra perfil y movimientos y actualiza la barra superior', async () => {
    const session = TestBed.inject(AccountSessionService);
    const profile = {
      id: 'acc-1',
      email: 'miembro@example.test',
      firstName: 'Miembro',
      lastName: 'Prueba',
      address: 'Col. Palmira',
      phone: '22397566',
      mobilePhone: '99887766'
    };
    apiLogin.mockImplementation(async () => {
      const account = { name: 'Miembro Prueba', points: 12, unitLabel: 'puntos', profile };
      session.setAccount(account, 'tok-1');
      return account;
    });

    const fixture = TestBed.createComponent(PageComponent);
    fixture.componentInstance.loginForm.setValue({
      username: 'miembro@example.test',
      password: 'password-segura',
      rememberPassword: false
    });
    await fixture.componentInstance.login();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.page-heading')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.account-nav-link').length).toBe(7);
    expect(fixture.nativeElement.textContent).toContain('12');
    expect(fixture.nativeElement.textContent).toContain('miembro@example.test');
    expect(fixture.nativeElement.textContent).toContain('TX-001');

    const appFixture = TestBed.createComponent(AppComponent);
    appFixture.detectChanges();
    expect(appFixture.nativeElement.querySelector('.topbar a')?.textContent?.trim()).toBe('Miembro Prueba');
    expect(appFixture.nativeElement.querySelector('.topbar')?.textContent).not.toContain('Iniciar sesión');
    expect(fixture.nativeElement.querySelector('form#formdata')).toBeNull();
  });

  it('navega por todas las secciones conectadas y carga sus datos de la API', async () => {
    const session = TestBed.inject(AccountSessionService);
    session.setAccount({
      name: 'Miembro Prueba',
      points: 12,
      unitLabel: 'puntos',
      profile: {
        id: 'acc-1',
        email: 'miembro@example.test',
        firstName: 'Miembro',
        lastName: 'Prueba',
        address: null,
        phone: null,
        mobilePhone: null
      }
    }, 'tok-1');

    const fixture = TestBed.createComponent(PageComponent);
    fixture.detectChanges();
    const buttons = Array.from(fixture.nativeElement.querySelectorAll('.account-nav-link') as NodeListOf<HTMLButtonElement>);

    buttons.find(button => button.textContent?.includes('Cambiar contraseña'))!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Contraseña anterior');
    expect((fixture.nativeElement.querySelector('.account-form') as HTMLFieldSetElement).disabled).toBe(false);

    buttons.find(button => button.textContent?.includes('Actualizar datos'))!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Correo electrónico');
    expect(fixture.componentInstance.profileForm.controls.email.value).toBe('miembro@example.test');

    buttons.find(button => button.textContent?.includes('Mis movimientos'))!.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(apiGetMovements).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('TX-001');

    buttons.find(button => button.textContent?.includes('Establecimientos'))!.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(apiGetEstablishments).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Café Honoré Palmira');

    buttons.find(button => button.textContent?.includes('Premios'))!.click();
    await Promise.resolve();
    fixture.detectChanges();
    expect(apiGetRewards).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Capuchino clásico');
  });

  it('cambia la contraseña y cierra la sesión local al completarse', async () => {
    const session = TestBed.inject(AccountSessionService);
    session.setAccount({ name: 'Miembro Prueba', points: 12, unitLabel: 'puntos' }, 'tok-1');
    apiChangePassword.mockImplementation(async () => {
      session.clear();
    });

    const fixture = TestBed.createComponent(PageComponent);
    fixture.componentInstance.selectAccountView('password');
    fixture.componentInstance.passwordForm.setValue({
      currentPassword: 'actual-password',
      newPassword: 'nueva-clave-123',
      confirmPassword: 'nueva-clave-123'
    });
    await fixture.componentInstance.savePassword();
    fixture.detectChanges();

    expect(apiChangePassword).toHaveBeenCalledWith({
      currentPassword: 'actual-password',
      newPassword: 'nueva-clave-123'
    });
    expect(session.account()).toBeNull();
    expect(fixture.nativeElement.querySelector('form#formdata')).not.toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Tu contraseña se actualizó');
  });

  it('colapsa el menú de cuenta y lo cierra al elegir una sección', () => {
    const fixture = TestBed.createComponent(PageComponent);
    fixture.componentInstance.account.set({ name: 'Miembro de prueba', points: 12 });
    fixture.detectChanges();

    expect(fixture.componentInstance.accountMenuOpen()).toBe(false);
    const toggle = fixture.nativeElement.querySelector('.account-menu-toggle') as HTMLButtonElement;
    toggle.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.accountMenuOpen()).toBe(true);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(fixture.nativeElement.querySelector('.account-menu-backdrop')).not.toBeNull();

    const movements = Array.from(fixture.nativeElement.querySelectorAll('.account-nav-link') as NodeListOf<HTMLButtonElement>).find(button => button.textContent?.includes('Mis movimientos'))!;
    movements.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.accountMenuOpen()).toBe(false);
    expect(fixture.nativeElement.querySelector('.account-menu-backdrop')).toBeNull();
    expect(fixture.componentInstance.accountView()).toBe('movimientos');
  });
});
