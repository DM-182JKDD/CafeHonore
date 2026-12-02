import { Injectable, inject, signal } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { AccountSessionService } from './account-session.service';

export interface PortalContent { title: string; paragraphs: string[]; }
export interface LoginResponse { accessToken: string; tokenType: string; expiresAtUtc: string; }
export interface AccountProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  address: string | null;
  phone: string | null;
  mobilePhone: string | null;
}
export interface ProfileUpdateRequest {
  firstName: string;
  lastName: string;
  email: string;
  address: string | null;
  phone: string | null;
  mobilePhone: string | null;
}
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
}
export interface PointsBalanceResponse {
  balance: number;
  unitLabel: string;
}
export interface MovementItem {
  id: string;
  transactionCode: string;
  establishmentName: string;
  description: string;
  occurredAtUtc: string;
  debit: number;
  credit: number;
  balance: number;
}
export interface PagedMovementsResponse {
  items: MovementItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}
export interface MovementsQuery {
  page?: number;
  pageSize?: number;
  from?: string;
  to?: string;
}
export interface EstablishmentItem {
  id: string;
  name: string;
  address: string | null;
  phone: string | null;
}
export interface RewardItem {
  id: string;
  name: string;
  description: string | null;
  pointsCost: number | null;
}
export interface Account {
  name: string;
  points: number;
  unitLabel?: string;
  profile?: AccountProfile;
}
export interface ContactRequest { firstName: string; lastName: string; phone: string; email: string; cardNumber: string; message: string; }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMPTY_UUID = '00000000-0000-0000-0000-000000000000';

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly session = inject(AccountSessionService);
  readonly ready = signal(false);
  private baseUrl: string | null = null;
  private tenantId: string | null = null;
  private readonly initialization = this.loadConfig();

  private async loadConfig(): Promise<void> {
    try {
      const config = await firstValueFrom(this.http.get<{ apiBaseUrl: unknown; tenantId?: unknown }>('config.json'));
      if (typeof config.apiBaseUrl === 'string' && config.apiBaseUrl.trim()) {
        const url = new URL(config.apiBaseUrl, document.baseURI);
        if (!['https:', 'http:'].includes(url.protocol)) return;
        if (location.protocol === 'https:' && url.protocol !== 'https:') return;
        this.baseUrl = url.href.replace(/\/$/, '');
      }
      if (typeof config.tenantId === 'string') {
        const trimmed = config.tenantId.trim();
        if (UUID_PATTERN.test(trimmed) && trimmed !== EMPTY_UUID) {
          this.tenantId = trimmed;
        }
      }
      this.ready.set(Boolean(this.baseUrl && this.tenantId));
    } catch { /* La interfaz pública también funciona sin API. */ }
  }

  private async endpoint(path: string): Promise<string> {
    await this.initialization;
    if (!this.baseUrl) throw new Error('Este servicio todavía no está disponible.');
    return `${this.baseUrl}/${path}`;
  }

  private authHeaders(explicitToken?: string): HttpHeaders {
    const token = explicitToken ?? this.session.token();
    if (!token) throw new Error('Debes iniciar sesión para continuar.');
    return new HttpHeaders({ Authorization: `Bearer ${token}` });
  }

  async content(page: string): Promise<PortalContent> {
    return firstValueFrom(this.http.get<PortalContent>(await this.endpoint(`content/${page}`)));
  }

  async login(email: string, password: string): Promise<Account> {
    await this.initialization;
    if (!this.baseUrl || !this.tenantId) {
      throw new Error('Este servicio todavía no está disponible.');
    }
    const auth = await firstValueFrom(
      this.http.post<LoginResponse>(
        `${this.baseUrl}/auth/login`,
        { tenantId: this.tenantId, email: email.trim(), password }
      )
    );
    if (typeof auth.accessToken !== 'string' || !auth.accessToken) {
      throw new Error('Respuesta de autenticación inválida.');
    }
    const headers = this.authHeaders(auth.accessToken);
    const [profile, points] = await Promise.all([
      firstValueFrom(this.http.get<AccountProfile>(`${this.baseUrl}/me/profile`, { headers })),
      firstValueFrom(this.http.get<PointsBalanceResponse>(`${this.baseUrl}/me/points`, { headers }))
    ]);
    const name = `${profile.firstName} ${profile.lastName}`.trim() || profile.email;
    const account: Account = {
      name,
      points: points.balance,
      unitLabel: points.unitLabel,
      profile
    };
    this.session.setAccount(account, auth.accessToken);
    return account;
  }

  async logout(): Promise<void> {
    const token = this.session.token();
    if (token) {
      try {
        await firstValueFrom(
          this.http.post(await this.endpoint('auth/logout'), {}, { headers: this.authHeaders(token) })
        );
      } catch (error) {
        if (!(error instanceof HttpErrorResponse && error.status === 401)) {
          throw error;
        }
      }
    }
    this.session.clear();
  }

  async getProfile(): Promise<AccountProfile> {
    const profile = await firstValueFrom(
      this.http.get<AccountProfile>(await this.endpoint('me/profile'), { headers: this.authHeaders() })
    );
    this.session.updateProfile(profile);
    return profile;
  }

  async updateProfile(request: ProfileUpdateRequest): Promise<AccountProfile> {
    const profile = await firstValueFrom(
      this.http.put<AccountProfile>(await this.endpoint('me/profile'), request, { headers: this.authHeaders() })
    );
    this.session.updateProfile(profile);
    return profile;
  }

  async changePassword(request: ChangePasswordRequest): Promise<void> {
    await firstValueFrom(
      this.http.put<void>(await this.endpoint('me/password'), request, { headers: this.authHeaders() })
    );
    this.session.clear();
  }

  async getPoints(): Promise<PointsBalanceResponse> {
    const points = await firstValueFrom(
      this.http.get<PointsBalanceResponse>(await this.endpoint('me/points'), { headers: this.authHeaders() })
    );
    this.session.updatePoints(points.balance, points.unitLabel);
    return points;
  }

  async getMovements(query: MovementsQuery = {}): Promise<PagedMovementsResponse> {
    let params = new HttpParams();
    if (query.page !== undefined) params = params.set('page', String(query.page));
    if (query.pageSize !== undefined) params = params.set('pageSize', String(query.pageSize));
    if (query.from) params = params.set('from', query.from);
    if (query.to) params = params.set('to', query.to);
    return firstValueFrom(
      this.http.get<PagedMovementsResponse>(await this.endpoint('me/movements'), {
        headers: this.authHeaders(),
        params
      })
    );
  }

  async getEstablishments(): Promise<EstablishmentItem[]> {
    return firstValueFrom(
      this.http.get<EstablishmentItem[]>(await this.endpoint('establishments'), { headers: this.authHeaders() })
    );
  }

  async getRewards(): Promise<RewardItem[]> {
    return firstValueFrom(
      this.http.get<RewardItem[]>(await this.endpoint('rewards'), { headers: this.authHeaders() })
    );
  }

  async contact(request: ContactRequest): Promise<void> {
    await firstValueFrom(this.http.post(await this.endpoint('contact'), request));
  }
}
