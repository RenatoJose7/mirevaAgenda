alter table public.professional_booking_settings
add column if not exists attendance_mode text not null default 'in_person',
add column if not exists online_meeting_note text;

alter table public.professional_booking_settings
drop constraint if exists professional_booking_settings_attendance_mode_check,
drop constraint if exists professional_booking_settings_online_note_check;

alter table public.professional_booking_settings
add constraint professional_booking_settings_attendance_mode_check
  check (attendance_mode in ('in_person', 'online', 'hybrid')),
add constraint professional_booking_settings_online_note_check
  check (online_meeting_note is null or length(trim(online_meeting_note)) <= 500);

create table public.professional_attendance_locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  professional_id uuid not null references public.professionals(id) on delete cascade,
  name text not null,
  address text,
  notes text,
  is_active boolean not null default true,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint professional_attendance_locations_name_not_blank check (length(trim(name)) >= 2),
  constraint professional_attendance_locations_name_length_check check (length(trim(name)) <= 120),
  constraint professional_attendance_locations_address_length_check check (address is null or length(trim(address)) <= 180),
  constraint professional_attendance_locations_notes_length_check check (notes is null or length(trim(notes)) <= 300),
  constraint professional_attendance_locations_sort_order_check check (sort_order >= 0)
);

create unique index professional_attendance_locations_primary_unique
on public.professional_attendance_locations (business_id, professional_id)
where is_primary = true and is_active = true;

create index professional_attendance_locations_business_professional_idx
on public.professional_attendance_locations (business_id, professional_id, is_active, sort_order);

create trigger professional_attendance_locations_set_updated_at
before update on public.professional_attendance_locations
for each row execute function public.set_updated_at();

create trigger professional_attendance_locations_validate
before insert or update on public.professional_attendance_locations
for each row execute function private.ensure_schedule_professional_business_match();

alter table public.appointments
add column if not exists attendance_format text not null default 'in_person',
add column if not exists attendance_location_id uuid references public.professional_attendance_locations(id) on delete set null,
add column if not exists attendance_location_name text,
add column if not exists attendance_location_address text,
add column if not exists attendance_online_note text;

alter table public.appointments
drop constraint if exists appointments_attendance_format_check,
drop constraint if exists appointments_attendance_location_name_length_check,
drop constraint if exists appointments_attendance_location_address_length_check,
drop constraint if exists appointments_attendance_online_note_length_check;

alter table public.appointments
add constraint appointments_attendance_format_check check (attendance_format in ('in_person', 'online')),
add constraint appointments_attendance_location_name_length_check
  check (attendance_location_name is null or length(trim(attendance_location_name)) <= 120),
add constraint appointments_attendance_location_address_length_check
  check (attendance_location_address is null or length(trim(attendance_location_address)) <= 180),
add constraint appointments_attendance_online_note_length_check
  check (attendance_online_note is null or length(trim(attendance_online_note)) <= 500);

create index if not exists appointments_attendance_format_idx
on public.appointments (business_id, professional_id, attendance_format, appointment_date);

create index if not exists appointments_attendance_location_idx
on public.appointments (business_id, professional_id, attendance_location_id, appointment_date)
where attendance_location_id is not null;

create or replace function private.ensure_appointment_business_match()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  service_business_id uuid;
  link_business_id uuid;
  location_business_id uuid;
  location_professional_id uuid;
begin
  perform private.ensure_professional_owned_by_business(new.business_id, new.professional_id);

  select business_id
  into service_business_id
  from public.services
  where id = new.service_id
    and deleted_at is null;

  if service_business_id is null then
    raise exception 'Servico invalido.';
  end if;

  if service_business_id <> new.business_id then
    raise exception 'Servico pertence a outro estabelecimento.';
  end if;

  if new.professional_service_id is not null then
    select business_id
    into link_business_id
    from public.professional_services
    where id = new.professional_service_id
      and professional_id = new.professional_id
      and service_id = new.service_id;

    if link_business_id is null or link_business_id <> new.business_id then
      raise exception 'Vinculo servico-profissional invalido.';
    end if;
  end if;

  if new.attendance_location_id is not null then
    select business_id, professional_id
    into location_business_id, location_professional_id
    from public.professional_attendance_locations
    where id = new.attendance_location_id;

    if location_business_id is null
      or location_business_id <> new.business_id
      or location_professional_id <> new.professional_id then
      raise exception 'Local de atendimento invalido.';
    end if;
  end if;

  if new.status <> 'cancelled' and exists (
    select 1
    from public.appointments existing
    where existing.id <> new.id
      and existing.business_id = new.business_id
      and existing.professional_id = new.professional_id
      and existing.appointment_date = new.appointment_date
      and existing.status <> 'cancelled'
      and new.start_time < existing.end_time
      and new.end_time > existing.start_time
  ) then
    raise exception 'Agendamento conflita com outro horario.';
  end if;

  return new;
end;
$$;

alter table public.professional_attendance_locations enable row level security;

create policy "professional_attendance_locations_select_member"
on public.professional_attendance_locations
for select
to authenticated
using (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = professional_attendance_locations.business_id
      and bm.user_id = (select auth.uid())
  )
);

create policy "professional_attendance_locations_insert_member"
on public.professional_attendance_locations
for insert
to authenticated
with check (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = professional_attendance_locations.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
);

create policy "professional_attendance_locations_update_member"
on public.professional_attendance_locations
for update
to authenticated
using (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = professional_attendance_locations.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
)
with check (
  exists (
    select 1
    from public.business_members bm
    where bm.business_id = professional_attendance_locations.business_id
      and bm.user_id = (select auth.uid())
      and bm.role in ('owner', 'staff')
  )
);

grant select, insert, update on public.professional_attendance_locations to authenticated;
grant select, insert, update, delete on public.professional_attendance_locations to service_role;

notify pgrst, 'reload schema';
