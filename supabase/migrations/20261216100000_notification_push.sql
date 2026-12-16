create table public.notification_push_devices (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now()
);
create index notification_push_devices_recipient_idx on public.notification_push_devices(recipient_id);
alter table public.notification_push_devices enable row level security;
revoke all on public.notification_push_devices from public, anon, authenticated;
grant select, insert, update, delete on public.notification_push_devices to service_role;

create table public.notification_push_deliveries (
  notification_id uuid not null references public.notifications(id) on delete cascade,
  device_id uuid not null references public.notification_push_devices(id) on delete cascade,
  primary key (notification_id, device_id)
);
alter table public.notification_push_deliveries enable row level security;
revoke all on public.notification_push_deliveries from public, anon, authenticated;
grant select, insert, delete on public.notification_push_deliveries to service_role;
