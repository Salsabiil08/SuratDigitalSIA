import { cookies } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';

const deviceCookie = 'siadocs-push-device';

export function pushEnabled() {
  return Boolean(process.env.WEB_PUSH_PUBLIC_KEY && process.env.WEB_PUSH_PRIVATE_KEY
    && process.env.WEB_PUSH_SUBJECT && process.env.WEB_PUSH_WEBHOOK_SECRET);
}

export function allowedPushEndpoint(value: unknown) {
  if (typeof value !== 'string' || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.port && !url.username && !url.password
      && !url.hash && (
        ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(url.hostname)
        || url.hostname.endsWith('.notify.windows.com')
      );
  } catch {
    return false;
  }
}

export async function hasPushDevice(recipientId: string) {
  const id = (await cookies()).get(deviceCookie)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return false;
  const { data } = await createAdminClient().from('notification_push_devices').select('id')
    .eq('id', id).eq('recipient_id', recipientId).maybeSingle();
  return Boolean(data);
}

export async function rememberPushDevice(id: string) {
  (await cookies()).set(deviceCookie, id, { httpOnly: true, sameSite: 'strict', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 60 * 60 * 24 * 365 });
}

export async function revokePushDevice() {
  const jar = await cookies();
  const id = jar.get(deviceCookie)?.value;
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return;
  const { error } = await createAdminClient().from('notification_push_devices').delete().eq('id', id);
  if (error) throw new Error('Langganan perangkat belum dapat dilepas.');
  jar.delete(deviceCookie);
}
