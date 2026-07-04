alter table public.professional_booking_settings
add column if not exists preferred_weekday smallint,
add column if not exists priority_mode text not null default 'none';

alter table public.professional_booking_settings
drop constraint if exists professional_booking_settings_preferred_weekday_check;

alter table public.professional_booking_settings
add constraint professional_booking_settings_preferred_weekday_check
check (preferred_weekday is null or preferred_weekday between 0 and 6);

alter table public.professional_booking_settings
drop constraint if exists professional_booking_settings_priority_mode_check;

alter table public.professional_booking_settings
add constraint professional_booking_settings_priority_mode_check
check (priority_mode in ('none', 'preferred_day_first'));
