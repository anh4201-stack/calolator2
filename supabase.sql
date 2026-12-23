-- Chạy toàn bộ file này trong SQL Editor của project Supabase MỚI

create table public.users (
  id             uuid primary key default gen_random_uuid(),
  username       text not null unique,
  pass_hash      text not null,
  sex            text check (sex in ('male','female')),
  weight_kg      numeric,
  height_cm      numeric,
  age            int,
  resting_kcal   int not null default 0,
  gemini_key_enc text,
  gemini_hint    text,
  shortcut_hash  text unique,
  failed_logins  int not null default 0,
  locked_until   timestamptz,
  created_at     timestamptz not null default now()
);

create table public.days (
  user_id      uuid not null references public.users(id) on delete cascade,
  day          date not null,
  active_kcal  int not null default 0,
  resting_kcal int not null default 0,
  primary key (user_id, day)
);

create table public.meals (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  day        date not null,
  name       text not null default '',
  kcal       int not null check (kcal > 0),
  created_at timestamptz not null default now(),
  foreign key (user_id, day) references public.days(user_id, day) on delete cascade
);
create index meals_user_day_idx on public.meals(user_id, day);

-- Bật RLS, không tạo policy: chỉ server (secret key) đọc/ghi được
alter table public.users enable row level security;
alter table public.days  enable row level security;
alter table public.meals enable row level security;

grant usage on schema public to service_role;
grant all on public.users, public.days, public.meals to service_role;
