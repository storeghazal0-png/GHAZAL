// Cashier accounts work only on the cashier screen (/pos); every other role works
// only in the admin panel (/admin).
export function isCashierRole(roleName: string | null | undefined): boolean {
  return String(roleName || '').trim().toUpperCase() === 'CASHIER';
}

// Cashiers may be added without an email: they sign in with their name and PIN.
// The database still needs a unique email, so one is generated on a reserved domain.
export const GENERATED_CASHIER_EMAIL_DOMAIN = 'cashier.ghazal.local';

export function generatedCashierEmail(randomId: string): string {
  return `cashier-${randomId.toLowerCase()}@${GENERATED_CASHIER_EMAIL_DOMAIN}`;
}

export function isGeneratedCashierEmail(email: string | null | undefined): boolean {
  return String(email || '').toLowerCase().endsWith(`@${GENERATED_CASHIER_EMAIL_DOMAIN}`);
}
