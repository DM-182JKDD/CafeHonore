import { Injectable, signal } from '@angular/core';
import { Account, AccountProfile } from './api.service';

@Injectable({ providedIn: 'root' })
export class AccountSessionService {
  readonly account = signal<Account | null>(null);
  readonly token = signal<string | null>(null);

  setAccount(account: Account, accessToken?: string): void {
    this.account.set(account);
    if (accessToken !== undefined) {
      this.token.set(accessToken);
    }
  }

  updateProfile(profile: AccountProfile): void {
    const current = this.account();
    if (!current) return;
    const fullName = `${profile.firstName} ${profile.lastName}`.trim() || profile.email;
    this.account.set({
      ...current,
      name: fullName,
      profile
    });
  }

  updatePoints(points: number, unitLabel: string): void {
    const current = this.account();
    if (!current) return;
    this.account.set({
      ...current,
      points,
      unitLabel
    });
  }

  clear(): void {
    this.account.set(null);
    this.token.set(null);
  }
}
