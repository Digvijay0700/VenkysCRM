-- Bala Industries test inventory catalogue
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  category text not null,
  description text,
  unit text not null default 'units',
  stock_quantity bigint not null default 100000 check (stock_quantity >= 0),
  is_test_stock boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products enable row level security;
grant select on public.products to authenticated;

drop policy if exists "Active marketing users view products" on public.products;
create policy "Active marketing users view products"
on public.products for select
to authenticated
using (public.is_active_marketing_user());

insert into public.products (name, category, description, unit, stock_quantity, is_test_stock)
values
('Automatic Pan Feeding System', 'Feeding Systems', 'Poultry automatic pan feeding equipment', 'units', 100000, true),
('Poultry Nipple Drinking System', 'Drinking Systems', 'Nipple-based poultry drinking equipment', 'units', 100000, true),
('Manual Poultry Feeders', 'Feeding Systems', 'Manual poultry feeding equipment', 'units', 100000, true),
('Manual Poultry Drinkers', 'Drinking Systems', 'Manual poultry drinking equipment', 'units', 100000, true),
('Auger Feeding System', 'Feeding Systems', 'Poultry feed conveying and distribution system', 'units', 100000, true),
('Poultry Incubator', 'Hatchery Equipment', 'Egg incubation equipment', 'units', 100000, true),
('Poultry Hatcher', 'Hatchery Equipment', 'Egg hatching equipment', 'units', 100000, true),
('Poultry Cages', 'Housing Systems', 'Poultry cage equipment', 'units', 100000, true),
('Poultry Vaccinator', 'Poultry Equipment', 'Poultry vaccination equipment', 'units', 100000, true),
('Poultry Exhaust Fan', 'Ventilation', 'Poultry house exhaust fan', 'units', 100000, true),
('Air Circulation Fan', 'Ventilation', 'Poultry house air circulation fan', 'units', 100000, true),
('Evaporative Cooling Pad', 'Cooling Systems', 'Evaporative cooling pad for poultry houses', 'units', 100000, true),
('Poultry Brooder', 'Heating Systems', 'Poultry brooding equipment', 'units', 100000, true),
('Space Heater', 'Heating Systems', 'Poultry house heating equipment', 'units', 100000, true),
('Poultry Slats', 'Housing Systems', 'Poultry flooring slats', 'units', 100000, true),
('Chick Transport Box', 'Hatchery Equipment', 'Chick transportation box', 'units', 100000, true),
('Hatchery Tray Washing Machine', 'Hatchery Equipment', 'Hatchery tray washing equipment', 'units', 100000, true),
('Hatchery Floor Cleaning Machine', 'Hatchery Equipment', 'Hatchery floor cleaning equipment', 'units', 100000, true),
('High Pressure Washer', 'Cleaning Equipment', 'High pressure cleaning equipment', 'units', 100000, true),
('Thermal Fogger Machine', 'Poultry Equipment', 'Thermal fogging equipment', 'units', 100000, true),
('Poultry Medicator / Doser', 'Drinking Systems', 'Water medication dosing equipment', 'units', 100000, true),
('Poultry LED Light', 'Lighting', 'Poultry house lighting equipment', 'units', 100000, true),
('Environmental Control Equipment', 'Automation', 'Poultry house environmental control equipment', 'units', 100000, true),
('Poultry Manure Scraper', 'Cleaning Equipment', 'Poultry manure removal equipment', 'units', 100000, true),
('Poultry Debeaker', 'Poultry Equipment', 'Poultry debeaking equipment', 'units', 100000, true),
('Feed Silo', 'Feeding Systems', 'Poultry feed storage silo', 'units', 100000, true),
('Poultry Winch', 'Housing Systems', 'Poultry house winch equipment', 'units', 100000, true),
('Roof Insulation', 'Housing Systems', 'Poultry house roof insulation material', 'units', 100000, true),
('Poultry Nipple', 'Drinking Systems', 'Replacement poultry drinking nipple', 'units', 100000, true),
('Atomizer Sprayer', 'Poultry Equipment', 'Poultry house atomizer spraying equipment', 'units', 100000, true)
on conflict (name) do nothing;
