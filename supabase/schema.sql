-- Wall: database for profiles, connections and chat (Supabase / Postgres).
-- Run once in Supabase: Dashboard -> SQL Editor -> New query -> paste -> Run.
-- Safe to run again: it only creates what is missing and replaces policies.
--
-- Who sees what (decided with the site owner):
--   * Profiles and CVs: every signed-in member, unless the owner hides the profile.
--   * Chat: topic rooms readable by every signed-in member; private messages only by the two people.
--   * Everyone can edit and delete only their own data.

-- ===================== Profiles =====================
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  full_name     text not null default '' check (char_length(full_name) <= 80),
  headline      text not null default '' check (char_length(headline) <= 140),
  about         text not null default '' check (char_length(about) <= 1500),
  city          text not null default '' check (char_length(city) <= 60),
  region        text not null default '' check (region in ('', 'center', 'north', 'south', 'jerusalem', 'remote')),
  profession    text not null default '' check (char_length(profession) <= 40),   -- a role id from data/roles.json
  looking_for   text not null default '' check (looking_for in ('', 'student', 'intern', 'junior')),
  education     jsonb not null default '[]'::jsonb,   -- [{ school, degree, field, start, end }]
  military      jsonb not null default '[]'::jsonb,   -- [{ unit, role, start, end }]
  experience    jsonb not null default '[]'::jsonb,   -- [{ company, title, start, end, current }]
  avatar_path   text not null default '',             -- storage path in bucket "avatars"
  cv_path       text not null default '',             -- storage path in bucket "cvs"
  visibility    text not null default 'members' check (visibility in ('members', 'hidden')),
  consent_at    timestamptz,                          -- when the person agreed to the privacy note
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);


-- LinkedIn-style profile sections (added 2026-12-02; safe to re-run)
alter table public.profiles add column if not exists skills         text[] not null default '{}';        -- free text, suggestions from data/skills.json
alter table public.profiles add column if not exists languages      jsonb  not null default '[]'::jsonb;  -- [{ name, level }]
alter table public.profiles add column if not exists projects       jsonb  not null default '[]'::jsonb;  -- [{ name, link, description }]
alter table public.profiles add column if not exists certifications jsonb  not null default '[]'::jsonb;  -- [{ name, issuer, year }]
alter table public.profiles add column if not exists links          jsonb  not null default '[]'::jsonb;  -- [{ label, url }] (GitHub, portfolio, LinkedIn)
alter table public.profiles add column if not exists open_to_work   boolean not null default true;
-- Education/experience entries may carry school_id / company_id (ids from data/schools.json and data/companies.json) for logos.
create index if not exists profiles_skills_idx on public.profiles using gin (skills);

alter table public.profiles enable row level security;

drop policy if exists "profiles: members read visible" on public.profiles;
create policy "profiles: members read visible" on public.profiles
  for select to authenticated
  using (visibility = 'members' or id = auth.uid());

drop policy if exists "profiles: insert own" on public.profiles;
create policy "profiles: insert own" on public.profiles
  for insert to authenticated with check (id = auth.uid());

drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "profiles: delete own" on public.profiles;
create policy "profiles: delete own" on public.profiles
  for delete to authenticated using (id = auth.uid());

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

drop trigger if exists profiles_touch on public.profiles;
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- ===================== Connections =====================
create table if not exists public.connections (
  requester   uuid not null references auth.users (id) on delete cascade,
  addressee   uuid not null references auth.users (id) on delete cascade,
  status      text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at  timestamptz not null default now(),
  primary key (requester, addressee),
  check (requester <> addressee)
);

alter table public.connections enable row level security;

drop policy if exists "connections: read own" on public.connections;
create policy "connections: read own" on public.connections
  for select to authenticated using (auth.uid() in (requester, addressee));

drop policy if exists "connections: request" on public.connections;
create policy "connections: request" on public.connections
  for insert to authenticated with check (requester = auth.uid() and status = 'pending');

drop policy if exists "connections: accept" on public.connections;
create policy "connections: accept" on public.connections
  for update to authenticated using (addressee = auth.uid()) with check (addressee = auth.uid());

drop policy if exists "connections: remove" on public.connections;
create policy "connections: remove" on public.connections
  for delete to authenticated using (auth.uid() in (requester, addressee));

-- ===================== Blocks and reports (safety) =====================
create table if not exists public.blocks (
  blocker     uuid not null references auth.users (id) on delete cascade,
  blocked     uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (blocker, blocked)
);

alter table public.blocks enable row level security;

drop policy if exists "blocks: own" on public.blocks;
create policy "blocks: own" on public.blocks
  for all to authenticated using (blocker = auth.uid()) with check (blocker = auth.uid());

create table if not exists public.reports (
  id           bigint generated always as identity primary key,
  reporter     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  target_type  text not null check (target_type in ('profile', 'message')),
  target_id    text not null,
  reason       text not null default '' check (char_length(reason) <= 500),
  created_at   timestamptz not null default now()
);

alter table public.reports enable row level security;

-- Members can file reports; only the site owner (dashboard) reads them.
drop policy if exists "reports: file" on public.reports;
create policy "reports: file" on public.reports
  for insert to authenticated with check (reporter = auth.uid());

-- ===================== Chat =====================
create table if not exists public.rooms (
  id          text primary key,              -- e.g. 'software', 'general'
  name        text not null,
  description text not null default '',
  sort        int not null default 100
);

alter table public.rooms enable row level security;

drop policy if exists "rooms: members read" on public.rooms;
create policy "rooms: members read" on public.rooms
  for select to authenticated using (true);

insert into public.rooms (id, name, description, sort) values
  ('general',     'General',                         'Say hi, ask anything about the first job hunt', 1),
  ('software',    'Software Development',            'Developers, interviews, take-home tasks', 10),
  ('qa',          'QA & Testing',                    'Manual and automation QA', 11),
  ('data',        'Data, AI & Research',             'Data, ML, algorithms, research', 12),
  ('hardware',    'Hardware, Chips & Embedded',      'Electronics, chips, verification, embedded', 13),
  ('engineering', 'Engineering',                     'Mechanical, industrial, aerospace, civil', 14),
  ('cyber',       'Cybersecurity',                   'SOC, security research, pentesting', 15),
  ('it',          'IT & Tech Support',               'Helpdesk, sysadmin, technical support', 16),
  ('product',     'Product & Design',                'Product, UX/UI, design', 17),
  ('sales',       'Sales & Business Development',    'BDR, sales, partnerships', 18),
  ('marketing',   'Marketing & Content',             'Marketing, content, growth', 19),
  ('customer',    'Customer Success & Service',      'Support and customer success', 20),
  ('finance',     'Finance & Accounting',            'Finance, accounting, economics', 21),
  ('hr',          'HR & Recruiting',                 'HR, recruiting, people', 22),
  ('operations',  'Operations, Logistics & Production', 'Operations, logistics, production, procurement', 23),
  ('admin',       'Admin & Office',                  'Office and administration', 24),
  ('legal',       'Legal',                           'Law students and legal roles', 25)
on conflict (id) do update set name = excluded.name, description = excluded.description, sort = excluded.sort;

-- Private conversations between exactly two people (user_a < user_b keeps one row per pair)
create table if not exists public.conversations (
  id          uuid primary key default gen_random_uuid(),
  user_a      uuid not null references auth.users (id) on delete cascade,
  user_b      uuid not null references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now(),
  last_at     timestamptz not null default now(),
  unique (user_a, user_b),
  check (user_a < user_b)
);

alter table public.conversations enable row level security;

drop policy if exists "conversations: participants read" on public.conversations;
create policy "conversations: participants read" on public.conversations
  for select to authenticated using (auth.uid() in (user_a, user_b));

drop policy if exists "conversations: participants create" on public.conversations;
create policy "conversations: participants create" on public.conversations
  for insert to authenticated with check (auth.uid() in (user_a, user_b));

create table if not exists public.messages (
  id               bigint generated always as identity primary key,
  room_id          text references public.rooms (id) on delete cascade,
  conversation_id  uuid references public.conversations (id) on delete cascade,
  sender_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body             text not null check (char_length(body) between 1 and 2000),
  created_at       timestamptz not null default now(),
  check ((room_id is null) <> (conversation_id is null))   -- exactly one of room / conversation
);

create index if not exists messages_room_idx on public.messages (room_id, created_at desc);
create index if not exists messages_conv_idx on public.messages (conversation_id, created_at desc);

alter table public.messages enable row level security;

drop policy if exists "messages: read" on public.messages;
create policy "messages: read" on public.messages
  for select to authenticated using (
    room_id is not null
    or exists (select 1 from public.conversations c
               where c.id = conversation_id and auth.uid() in (c.user_a, c.user_b))
  );

drop policy if exists "messages: send" on public.messages;
create policy "messages: send" on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and (
      room_id is not null
      or exists (
        select 1 from public.conversations c
        where c.id = conversation_id
          and auth.uid() in (c.user_a, c.user_b)
          -- you can't message someone who blocked you
          and not exists (select 1 from public.blocks b
                          where b.blocker = case when c.user_a = auth.uid() then c.user_b else c.user_a end
                            and b.blocked = auth.uid())
      )
    )
  );

drop policy if exists "messages: delete own" on public.messages;
create policy "messages: delete own" on public.messages
  for delete to authenticated using (sender_id = auth.uid());

-- Keep conversations sorted by latest message
create or replace function public.bump_conversation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.conversation_id is not null then
    update public.conversations set last_at = new.created_at where id = new.conversation_id;
  end if;
  return new;
end $$;

drop trigger if exists messages_bump on public.messages;
create trigger messages_bump after insert on public.messages
  for each row execute function public.bump_conversation();

-- Live updates for chat
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null; end $$;
-- New private messages move their conversation to the top, which lights the unread dot
do $$ begin
  alter publication supabase_realtime add table public.conversations;
exception when duplicate_object then null; end $$;

-- ===================== Delete my account =====================
-- Lets a signed-in person delete their own account and everything linked to it
-- (profile, connections, messages cascade). The site deletes the person's photo
-- and CV through the Storage API first, since Supabase blocks deleting files in SQL.
create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ===================== File storage =====================
-- Photos and CVs live in private buckets; files go in a folder named after the owner's id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('cvs',     'cvs',     false, 5242880, array['application/pdf'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "files: members read" on storage.objects;
create policy "files: members read" on storage.objects
  for select to authenticated using (
    bucket_id in ('avatars', 'cvs')
    and exists (select 1 from public.profiles p
                where p.id::text = (storage.foldername(name))[1]
                  and (p.visibility = 'members' or p.id = auth.uid()))
  );

drop policy if exists "files: upload own" on storage.objects;
create policy "files: upload own" on storage.objects
  for insert to authenticated with check (
    bucket_id in ('avatars', 'cvs') and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "files: replace own" on storage.objects;
create policy "files: replace own" on storage.objects
  for update to authenticated using (
    bucket_id in ('avatars', 'cvs') and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "files: delete own" on storage.objects;
create policy "files: delete own" on storage.objects
  for delete to authenticated using (
    bucket_id in ('avatars', 'cvs') and (storage.foldername(name))[1] = auth.uid()::text
  );
