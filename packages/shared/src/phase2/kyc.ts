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

/** Persona webhook events that carry a usable identity decision. */
export function normalizePersonaWebhook(body: unknown): KycResult | null {
  const event = (body as { data?: { type?: string; id?: string; attributes?: Record<string, unknown> } })?.data;
  if (!event || event.type !== 'event') return null;
  const attributes = event.attributes ?? {};
  const name = String(attributes.name ?? '');
  const inquiry = (attributes.payload as { data?: { id?: string; attributes?: Record<string, unknown> } } | undefined)?.data;
  if (!inquiry) return null;
  const attrs = inquiry.attributes ?? {};
  const wallet = String(attrs['reference-id'] ?? '');
  if (!wallet) return null;

  const statusEvent = name.startsWith('inquiry.') ? name.slice('inquiry.'.length) : '';
  const status: KycStatus =
    statusEvent === 'approved' || statusEvent === 'completed' ? 'passed'
      : statusEvent === 'declined' || statusEvent === 'failed' ? 'failed'
        : 'pending';

  return {
    wallet,
    status,
    providerRef: String(inquiry.id ?? ''),
    eventId: String(event.id ?? ''),
  };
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
