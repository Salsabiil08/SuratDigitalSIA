import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { allowedPushEndpoint, hasPushDevice, pushEnabled, rememberPushDevice, revokePushDevice } from '@/server/notification-push';

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !pushEnabled()) return NextResponse.json({ publicKey: null });
  return NextResponse.json({ publicKey: process.env.WEB_PUSH_PUBLIC_KEY, enabled: await hasPushDevice(user.id) });
}

export async function POST(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return new Response(null, { status: 403 });
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });
  if (!pushEnabled()) return new Response(null, { status: 503 });
  if (Number(request.headers.get('content-length')) > 4096) return new Response(null, { status: 413 });
  const value = await request.json().catch(() => null);
  if (!allowedPushEndpoint(value?.endpoint) || !/^[A-Za-z0-9_-]{87}$/.test(value?.keys?.p256dh || '')
    || !/^[A-Za-z0-9_-]{22}$/.test(value?.keys?.auth || '')) return new Response(null, { status: 400 });

  await revokePushDevice();
  const db = createAdminClient();
  const { data, error } = await db.from('notification_push_devices').insert({
    recipient_id: user.id, endpoint: value.endpoint, p256dh: value.keys.p256dh, auth_secret: value.keys.auth,
  }).select('id').single();
  if (error || !data) return new Response(null, { status: 409 });
  await rememberPushDevice(data.id);
  return new Response(null, { status: 204 });
}

export async function DELETE(request: NextRequest) {
  if (request.headers.get('origin') !== request.nextUrl.origin) return new Response(null, { status: 403 });
  await revokePushDevice();
  return new Response(null, { status: 204 });
}
