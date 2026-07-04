create table public.customer_attendance_controls (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  professional_id uuid not null references public.professionals(id) on delete cascade,
  customer_name text not null,
  customer_whatsapp text not null,
  no_show_count integer not null default 0,
  last_no_show_at timestamptz,
  blocked_at timestamptz,
  blocked_by_appointment_id uuid references public.appointments(id) on delete set null,
  unblocked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customer_attendance_controls_name_not_blank check (length(trim(customer_name)) >= 2),
  constraint customer_attendance_controls_whatsapp_not_blank check (length(trim(customer_whatsapp)) >= 8),
  constraint customer_attendance_controls_no_show_count_check check (no_show_count >= 0),
  constraint customer_attendance_controls_unique_contact unique (business_id, professional_id, customer_whatsapp)
);

create table public.customer_no_show_events (
  id uuid primary key default gen_random_uuid(),
  attendance_control_id uuid not null references public.customer_attendance_controls(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  professional_id uuid not null references public.professionals(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  customer_name text not null,
  customer_whatsapp text not null,
  no_show_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint customer_no_show_events_unique_appointment unique (appointment_id),
  constraint customer_no_show_events_name_not_blank check (length(trim(customer_name)) >= 2),
  constraint customer_no_show_events_whatsapp_not_blank check (length(trim(customer_whatsapp)) >= 8)
);

create index customer_attendance_controls_business_professional_idx
on public.customer_attendance_controls (business_id, professional_id, blocked_at, no_show_count);

create index customer_attendance_controls_contact_idx
on public.customer_attendance_controls (business_id, professional_id, customer_whatsapp);

create index customer_no_show_events_control_idx
on public.customer_no_show_events (attendance_control_id, no_show_at desc);

create index customer_no_show_events_business_professional_idx
on public.customer_no_show_events (business_id, professional_id, no_show_at desc);

create trigger customer_attendance_controls_set_updated_at
before update on public.customer_attendance_controls
for each row execute function public.set_updated_at();

alter table public.customer_attendance_controls enable row level security;
alter table public.customer_no_show_events enable row level security;

create policy "customer_attendance_controls_select_member"
on public.customer_attendance_controls
for select
to authenticated
using (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_attendance_controls.business_id
      and bm.user_id = (select auth.uid())
  )
);

create policy "customer_attendance_controls_insert_member"
on public.customer_attendance_controls
for insert
to authenticated
with check (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_attendance_controls.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
);

create policy "customer_attendance_controls_update_member"
on public.customer_attendance_controls
for update
to authenticated
using (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_attendance_controls.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
)
with check (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_attendance_controls.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
);

create policy "customer_no_show_events_select_member"
on public.customer_no_show_events
for select
to authenticated
using (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_no_show_events.business_id
      and bm.user_id = (select auth.uid())
  )
);

create policy "customer_no_show_events_insert_member"
on public.customer_no_show_events
for insert
to authenticated
with check (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = customer_no_show_events.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
);

grant select, insert, update on public.customer_attendance_controls to authenticated;
grant select, insert on public.customer_no_show_events to authenticated;

grant select, insert, update, delete on public.customer_attendance_controls to service_role;
grant select, insert, update, delete on public.customer_no_show_events to service_role;

notify pgrst, 'reload schema';
