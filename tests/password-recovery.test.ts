import { afterEach, expect, it, vi } from 'vitest';
import {createRecoveryProof, verifyRecoveryProof} from '@/server/recovery-session';

afterEach(()=>vi.unstubAllEnvs());

it('accepts only the session that completed recovery within its expiry',()=>{
 vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY','local-test-only');
 const now=1796000000000;
 const proof=createRecoveryProof('session-one',now+600000);
 expect(verifyRecoveryProof(proof,'session-one',now)).toBe(true);
 expect(verifyRecoveryProof(proof,'session-two',now)).toBe(false);
 expect(verifyRecoveryProof(proof,'session-one',now+600000)).toBe(false);
 expect(verifyRecoveryProof(proof+'.extra','session-one',now)).toBe(false);
});
