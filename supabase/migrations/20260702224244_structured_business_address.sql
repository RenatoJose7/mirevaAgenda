alter table public.businesses
add column if not exists postal_code text,
add column if not exists street text,
add column if not exists number text,
add column if not exists complement text,
add column if not exists neighborhood text,
add column if not exists city text,
add column if not exists state text;

alter table public.businesses
drop constraint if exists businesses_postal_code_length_check,
drop constraint if exists businesses_street_length_check,
drop constraint if exists businesses_number_length_check,
drop constraint if exists businesses_complement_length_check,
drop constraint if exists businesses_neighborhood_length_check,
drop constraint if exists businesses_city_length_check,
drop constraint if exists businesses_state_length_check;

alter table public.businesses
add constraint businesses_postal_code_length_check check (postal_code is null or length(trim(postal_code)) between 8 and 9),
add constraint businesses_street_length_check check (street is null or length(trim(street)) <= 120),
add constraint businesses_number_length_check check (number is null or length(trim(number)) <= 20),
add constraint businesses_complement_length_check check (complement is null or length(trim(complement)) <= 80),
add constraint businesses_neighborhood_length_check check (neighborhood is null or length(trim(neighborhood)) <= 80),
add constraint businesses_city_length_check check (city is null or length(trim(city)) <= 80),
add constraint businesses_state_length_check check (state is null or length(trim(state)) = 2);

update public.businesses
set postal_code = substring(address from '([0-9]{5}[- ]?[0-9]{3})')
where postal_code is null
  and address ~ '[0-9]{5}[- ]?[0-9]{3}';
