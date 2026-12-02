import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { AccountSessionService } from './account-session.service';
import { ApiService } from './api.service';

const TENANT_ID = '2d7f9c1a-4b5e-4c8d-9a1b-3e6f7a8b9c0d';

describe('Integración preparada para API', () => {
  let api: ApiService;
  let session: AccountSessionService;
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(AccountSessionService);
    api = TestBed.inject(ApiService);
  });
  afterEach(() => http.verify());

  it('sin configuración no intenta autenticar ni simula una cuenta', async () => {
    http.expectOne('config.json').flush({ apiBaseUrl: null });
    await expect(api.login('usuario@example.test', 'secreto-seguro')).rejects.toThrow('todavía no está disponible');
    expect(api.ready()).toBe(false);
    http.expectNone(request => request.url.includes('auth/login'));
  });

  it('sin tenantId válido no habilita el acceso', async () => {
    http.expectOne('config.json').flush({ apiBaseUrl: 'https://api.example.test/v1/', tenantId: null });
    await expect(api.login('usuario@example.test', 'secreto-seguro')).rejects.toThrow('todavía no está disponible');
    expect(api.ready()).toBe(false);
  });

  it('un error al cargar configuración permite mantener el modo sin API', async () => {
    http.expectOne('config.json').flush('No disponible', { status: 404, statusText: 'Not Found' });
    await expect(api.content('politicas')).rejects.toThrow('todavía no está disponible');
    expect(api.ready()).toBe(false);
  });

  it('envía tenantId y credenciales en auth/login y consulta perfil y puntos con Bearer token', async () => {
    http.expectOne('config.json').flush({ apiBaseUrl: 'https://api.example.test/v1/', tenantId: TENANT_ID });
    const result = api.login('usuario@example.test', 'secreto-seguro');
    await new Promise(resolve => setTimeout(resolve, 0));

    const loginReq = http.expectOne('https://api.example.test/v1/auth/login');
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.body).toEqual({
      tenantId: TENANT_ID,
      email: 'usuario@example.test',
      password: 'secreto-seguro'
    });
    loginReq.flush({ accessToken: 'tok-123', tokenType: 'Bearer', expiresAtUtc: '2026-11-26T00:00:00Z' });
    await new Promise(resolve => setTimeout(resolve, 0));

    const profileReq = http.expectOne('https://api.example.test/v1/me/profile');
    expect(profileReq.request.headers.get('Authorization')).toBe('Bearer tok-123');
    const pointsReq = http.expectOne('https://api.example.test/v1/me/points');
    expect(pointsReq.request.headers.get('Authorization')).toBe('Bearer tok-123');

    const profile = {
      id: 'acc-1',
      email: 'usuario@example.test',
      firstName: 'Ana',
      lastName: 'Pérez',
      address: 'Col. Palmira',
      phone: '22397566',
      mobilePhone: '99998888'
    };
    profileReq.flush(profile);
    pointsReq.flush({ balance: 45, unitLabel: 'puntos' });

    await expect(result).resolves.toEqual({
      name: 'Ana Pérez',
      points: 45,
      unitLabel: 'puntos',
      profile
    });
    expect(session.token()).toBe('tok-123');
  });

  it('consulta movimientos, catálogos y limpia sesión al cambiar contraseña o cerrar sesión', async () => {
    http.expectOne('config.json').flush({ apiBaseUrl: 'https://api.example.test/v1', tenantId: TENANT_ID });
    session.setAccount({ name: 'Ana Pérez', points: 45, unitLabel: 'puntos' }, 'tok-abc');

    const movementsPromise = api.getMovements({ page: 2, pageSize: 20, from: '2026-11-01T00:00:00.000Z' });
    await new Promise(resolve => setTimeout(resolve, 0));
    const movReq = http.expectOne(req =>
      req.url === 'https://api.example.test/v1/me/movements'
      && req.params.get('page') === '2'
      && req.params.get('pageSize') === '20'
      && req.params.get('from') === '2026-11-01T00:00:00.000Z');
    expect(movReq.request.headers.get('Authorization')).toBe('Bearer tok-abc');
    movReq.flush({ items: [], page: 2, pageSize: 20, totalCount: 0 });
    await expect(movementsPromise).resolves.toEqual({ items: [], page: 2, pageSize: 20, totalCount: 0 });

    const estPromise = api.getEstablishments();
    await new Promise(resolve => setTimeout(resolve, 0));
    const estReq = http.expectOne('https://api.example.test/v1/establishments');
    expect(estReq.request.headers.get('Authorization')).toBe('Bearer tok-abc');
    estReq.flush([{ id: 'e1', name: 'Café Honoré', address: 'Col. Palmira', phone: '2239-7566' }]);
    await expect(estPromise).resolves.toHaveLength(1);

    const rewardsPromise = api.getRewards();
    await new Promise(resolve => setTimeout(resolve, 0));
    const rewardsReq = http.expectOne('https://api.example.test/v1/rewards');
    expect(rewardsReq.request.headers.get('Authorization')).toBe('Bearer tok-abc');
    rewardsReq.flush([{ id: 'r1', name: 'Capuchino', description: 'Bebida caliente', pointsCost: 25 }]);
    await expect(rewardsPromise).resolves.toHaveLength(1);

    const pwdPromise = api.changePassword({ currentPassword: 'old-password-1', newPassword: 'new-password-1' });
    await new Promise(resolve => setTimeout(resolve, 0));
    const pwdReq = http.expectOne('https://api.example.test/v1/me/password');
    expect(pwdReq.request.method).toBe('PUT');
    expect(pwdReq.request.headers.get('Authorization')).toBe('Bearer tok-abc');
    pwdReq.flush(null, { status: 204, statusText: 'No Content' });
    await pwdPromise;
    expect(session.account()).toBeNull();
    expect(session.token()).toBeNull();
  });

  it('propaga los errores de envío para no anunciar un éxito falso', async () => {
    http.expectOne('config.json').flush({ apiBaseUrl: 'https://api.example.test/v1', tenantId: TENANT_ID });
    const payload = { firstName: 'Ana', lastName: 'Pérez', phone: '22224444', email: 'ana@example.test', cardNumber: '123456', message: 'Consulta' };
    const result = api.contact(payload);
    const assertion = expect(result).rejects.toMatchObject({ status: 503 });
    await new Promise(resolve => setTimeout(resolve, 0));
    const request = http.expectOne('https://api.example.test/v1/contact');
    expect(request.request.body).toEqual(payload);
    request.flush('No disponible', { status: 503, statusText: 'Unavailable' });
    await assertion;
  });
});
