// Provider-neutral KYC result shape. Concrete providers map into this at the webhook edge.

export type KycStatus = 'pending' | 'passed' | 'failed';

export interface KycResult {
  wallet: string;
  status: KycStatus;
  providerRef?: string;
  eventId?: string;
}

const PASSED = new Set(['passed', 'approved', 'verified', 'success', 'GREEN']);
const FAILED = new Set(['failed', 'rejected', 'declined', 'red']);

export function normalizeKycStatus(raw: string): KycStatus {
  const value = raw.trim().toLowerCase();
  if (PASSED.has(value) || PASSED.has(raw)) return 'passed';
  if (FAILED.has(value) || FAILED.has(raw)) return 'failed';
  return 'pending';
}

export function normalizeKycWebhook(body: unknown): KycResult {
  const b = body as Record<string, unknown>;
  const wallet = String(b.wallet ?? b.address ?? b.account ?? '');
  if (!wallet) throw new Error('missing wallet in KYC webhook');
  const raw = String(b.status ?? b.decision ?? b.result ?? 'pending');
  return {
    wallet,
    status: normalizeKycStatus(raw),
    providerRef: b.providerRef ? String(b.providerRef) : undefined,
    eventId: b.eventId ? String(b.eventId) : undefined,
  };
}
