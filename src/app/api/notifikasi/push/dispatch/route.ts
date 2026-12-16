import { timingSafeEqual } from 'node:crypto';
import webPush from 'web-push';
import { createAdminClient } from '@/lib/supabase/admin';
import { notificationId, notificationEntryHref } from '@/domain/notification-links';
import { allowedPushEndpoint, pushEnabled } from '@/server/notification-push';

export async function POST(request: Request) {
  if (!pushEnabled()) return new Response(null, { status: 503 });
  const given = Buffer.from(request.headers.get('authorization') || '');
  const secret = Buffer.from('Bearer ' + process.env.WEB_PUSH_WEBHOOK_SECRET);
  if (given.length !== secret.length || !timingSafeEqual(given, secret)) return new Response(null, { status: 401 });
  const event = await request.json().catch(() => null);
  const id = notificationId(event?.record?.id);
  if (!id || event?.type !== 'INSERT' || event?.table !== 'notifications') return new Response(null, { status: 400 });
  const db = createAdminClient();
  const { data: notification, error } = await db.from('notifications')
    .select('recipient_id,created_at,is_read').eq('id', id).maybeSingle();
  if (error) return new Response(null, { status: 502 });
  if (!notification || notification.is_read) return new Response(null, { status: 204 });
  const { data: profile } = await db.from('profiles').select('id').eq('id', notification.recipient_id).eq('is_active', true).maybeSingle();
  if (!profile) return new Response(null, { status: 204 });

  const { data: devices, error: deviceError } = await db.from('notification_push_devices').select('*')
    .eq('recipient_id', notification.recipient_id).lte('created_at', notification.created_at);
  if (deviceError) return new Response(null, { status: 502 });
  const results = await Promise.all((devices || []).filter(device => allowedPushEndpoint(device.endpoint)).map(async device => {
    const match = { notification_id: id, device_id: device.id };
    const { error: claim } = await db.from('notification_push_deliveries').insert(match);
    if (claim) return claim.code === '23505';
    try {
      await webPush.sendNotification({
        endpoint: device.endpoint, keys: { auth: device.auth_secret, p256dh: device.p256dh },
      }, JSON.stringify({ url: notificationEntryHref(id), id }), {
        vapidDetails: {
          subject: process.env.WEB_PUSH_SUBJECT!,
          publicKey: process.env.WEB_PUSH_PUBLIC_KEY!,
          privateKey: process.env.WEB_PUSH_PRIVATE_KEY!,
        },
        TTL: 600,
        timeout: 5000,
      });
      return true;
    } catch (error) {
      if (error instanceof webPush.WebPushError && [404,410].includes(error.statusCode)) {
        await db.from('notification_push_devices').delete().eq('id', device.id);
        return true;
      }
      await db.from('notification_push_deliveries').delete().match(match);
      return false;
    }
  }));
  return new Response(null, { status: results.every(Boolean) ? 204 : 502 });
}
