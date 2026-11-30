import { createHmac, timingSafeEqual } from 'node:crypto';

export const recoveryCookie = 'siadocs-password-recovery';
export const recoveryDuration = 600;

export function createRecoveryProof(accessToken: string, expiresAt: number) {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Recovery signing key unavailable');
  const signature = createHmac('sha256', key).update(`password-recovery:${expiresAt}:${accessToken}`).digest('hex');
  return `${expiresAt}.${signature}`;
}

export function verifyRecoveryProof(proof: string, accessToken: string, now = Date.now()) {
  const [expiry, signature, extra] = proof.split('.');
  if (!/^\d{13}$/.test(expiry || '') || !/^[a-f0-9]{64}$/.test(signature || '') || extra !== undefined) return false;
  if (Number(expiry) <= now) return false;
  return timingSafeEqual(Buffer.from(proof), Buffer.from(createRecoveryProof(accessToken, Number(expiry))));
}

export function recoveryOrigin() {
  return process.env.VERCEL_ENV === 'production'
    ? 'https://suratdigital-sig.vercel.app'
    : new URL(process.env.SIADOCS_RECOVERY_ORIGIN || 'http://localhost:3000').origin;
}
