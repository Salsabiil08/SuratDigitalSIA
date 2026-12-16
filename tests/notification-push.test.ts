import { afterEach, expect, it, vi } from 'vitest';
import { allowedPushEndpoint } from '../src/server/notification-push';
import { POST } from '../src/app/api/notifikasi/push/dispatch/route';

afterEach(() => vi.unstubAllEnvs());

it('only accepts supported HTTPS push service endpoints', () => {
  expect(allowedPushEndpoint('https://fcm.googleapis.com/fcm/send/device')).toBe(true);
  expect(allowedPushEndpoint('https://web.push.apple.com/device')).toBe(true);
  for (const endpoint of [
    'http://fcm.googleapis.com/device',
    'https://fcm.googleapis.com.example.com/device',
    'https://admin@fcm.googleapis.com/device',
    'https://fcm.googleapis.com:8080/device',
    'https://127.0.0.1/device',
  ]) expect(allowedPushEndpoint(endpoint)).toBe(false);
});

it('fails closed when push is disabled or the caller lacks the webhook secret', async () => {
  const request = new Request('https://siadocs.test/api/notifikasi/push/dispatch', { method: 'POST' });
  vi.stubEnv('WEB_PUSH_WEBHOOK_SECRET', '');
  expect((await POST(request)).status).toBe(503);
  vi.stubEnv('WEB_PUSH_PUBLIC_KEY', 'test');
  vi.stubEnv('WEB_PUSH_PRIVATE_KEY', 'test');
  vi.stubEnv('WEB_PUSH_SUBJECT', 'mailto:test@example.test');
  vi.stubEnv('WEB_PUSH_WEBHOOK_SECRET', 'test');
  expect((await POST(request)).status).toBe(401);
});
