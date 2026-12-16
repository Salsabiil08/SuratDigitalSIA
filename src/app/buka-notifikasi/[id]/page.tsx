import { OpenNotificationClient } from './open-notification-client';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/server/auth';
import { createClient } from '@/lib/supabase/server';
import { notificationHref, notificationId } from '@/domain/notification-links';

export default async function OpenNotification({ params }: { params: Promise<{ id: string }> }) {
  const id = notificationId((await params).id);
  if (!id) redirect('/notifikasi');

  const user = await getCurrentUser();
  if (!user) redirect('/login?notifikasi=' + id);

  const db = await createClient();
  const { data } = await db.from('notifications')
    .select('letter_id,disposition_id,registration_id,event_type')
    .eq('id', id)
    .eq('recipient_id', user.id)
    .maybeSingle();
  if (!data) redirect('/notifikasi');
  return <OpenNotificationClient id={id} destination={notificationHref(data)}/>;
}
