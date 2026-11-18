-- AVICTRIA: UNAPPLIED POSTGRES/SUPABASE FOUNDATION — 2026-11-18.
-- Not a generated migration; see docs/BACKEND-READINESS.md.
-- All business writes require an authenticated server/Edge Function. No live
-- ChainPass, payment, TruRevu or storage connection is enabled by this file.
-- Intended for a fresh, separate Supabase project after local acceptance.
begin;

create schema avictria_private;
revoke all on schema avictria_private from public, anon, authenticated;
grant usage on schema avictria_private to service_role;
alter default privileges in schema avictria_private revoke all on tables from public, anon, authenticated;
alter default privileges in schema avictria_private revoke all on sequences from public, anon, authenticated;
alter default privileges in schema avictria_private revoke execute on functions from public, anon, authenticated;

-- Supabase Auth owns email/password credentials. The local SQLite demo's
-- password hashes and cookies are NOT a production Auth migration strategy.
create table avictria_private.accounts (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid not null unique references auth.users(id) on delete restrict,
  role text not null check (role in ('provider', 'client', 'admin')),
  terms_version text not null,
  privacy_version text not null,
  accepted_at timestamptz not null,
  push_enabled boolean not null default false,
  created_at timestamptz not null default now()
);

create function avictria_private.valid_masked_prior(values_to_check text[])
returns boolean language sql immutable strict set search_path = '' as $$
  select not exists (
    select 1 from unnest(values_to_check) as x(value)
    where value is null or value !~ '^XXX-XX[A-Z0-9]{3}$'
  );
$$;

create table avictria_private.platform_credentials (
  account_id uuid primary key references avictria_private.accounts(id) on delete restrict,
  site_id text not null check (site_id ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
  platform_vai text not null check (platform_vai ~ '^[A-Z]{3}[0-9]{5}$'),
  level text not null check (level in ('GO', 'ACCESS', 'PRO')),
  status text not null check (status in ('active', 'lapsed', 'revoked')),
  valid_until timestamptz not null,
  originating boolean not null,
  masked_prior text[] not null default '{}' check (avictria_private.valid_masked_prior(masked_prior)),
  authority_mode text not null check (authority_mode in ('demo', 'live')),
  authority_receipt_id text not null,
  checked_at timestamptz not null default now(),
  unique (site_id, platform_vai)
);

-- Store digests/nonces only. Never store the private ChainPass identifier,
-- the opaque assertion body, KYC records or bearer provider session keys.
create table avictria_private.vai_challenges (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references avictria_private.accounts(id),
  auth_session_id uuid not null,
  nonce_digest text not null unique check (length(nonce_digest) = 64),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at > created_at),
  check (consumed_at is null or consumed_at >= created_at)
);
create table avictria_private.assertion_receipts (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references avictria_private.accounts(id),
  challenge_id uuid not null unique references avictria_private.vai_challenges(id),
  issuer text not null,
  audience_site_id text not null,
  assertion_id_digest text not null unique,
  authority_mode text not null check (authority_mode in ('demo', 'live')),
  verified_at timestamptz not null,
  expires_at timestamptz not null check (expires_at > verified_at)
);

create table public.directory_cities (
  id uuid primary key default gen_random_uuid(),
  country text not null,
  country_slug text not null check (country_slug ~ '^[a-z0-9-]+$'),
  state text not null,
  state_slug text not null check (state_slug ~ '^[a-z0-9-]+$'),
  name text not null,
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  enabled boolean not null default false,
  unique(country_slug, state_slug, slug)
);
create table public.directory_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name text not null,
  description text not null default '',
  enabled boolean not null default false
);
create table public.directory_cms (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('blog', 'guide', 'glossary', 'legal', 'faq', 'about')),
  slug text not null unique,
  title text not null,
  body text not null,
  description text not null default '',
  canonical_path text not null check (canonical_path like '/%' and canonical_path not like '//%'),
  published boolean not null default false,
  copy_pending boolean not null default true,
  updated_at timestamptz not null default now()
);

-- Published, moderated, privacy-safe projection. It deliberately has no rates,
-- contact fields, session data or review rows. Server endpoints apply visitor
-- preferences before returning private rate/review/attribute data.
create table public.directory_profiles (
  id uuid primary key,
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'),
  display_name text not null check (length(display_name) between 1 and 80),
  title text not null check (length(title) between 1 and 140),
  bio text not null check (length(bio) <= 5000),
  city_id uuid not null references public.directory_cities(id),
  platform_vai text not null check (platform_vai ~ '^[A-Z]{3}[0-9]{5}$'),
  credential_valid_until timestamptz not null,
  authority_mode text not null check (authority_mode in ('demo', 'live')),
  approved boolean not null default false,
  available_now boolean not null default false,
  gender text not null check (gender in ('Female', 'Male', 'Trans', 'Non-binary')),
  updated_at timestamptz not null default now()
);

create table avictria_private.profiles (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null unique references avictria_private.accounts(id) on delete restrict,
  slug text not null unique,
  display_name text not null,
  title text not null,
  bio text not null,
  city_id uuid not null references public.directory_cities(id),
  gender text not null check (gender in ('Female', 'Male', 'Trans', 'Non-binary')),
  caters_to text[] not null default '{}',
  ethnicity text,
  attributes jsonb not null default '{}' check (jsonb_typeof(attributes) = 'object'),
  rate_minor bigint check (rate_minor >= 0),
  currency_code text check (currency_code ~ '^[A-Z]{3}$'),
  incall boolean not null default false,
  outcall boolean not null default false,
  hide_rates boolean not null default false,
  show_reviews_visitors boolean not null default false,
  require_client_history boolean not null default false,
  min_client_score numeric(3,2) not null default 0 check (min_client_score between 0 and 5),
  available_now boolean not null default false,
  booking_link text check (booking_link is null or booking_link ~ '^https://([a-z0-9-]+\.)?vairify\.io/'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  updated_at timestamptz not null default now()
);
create table avictria_private.profile_categories (
  profile_id uuid not null references avictria_private.profiles(id),
  category_id uuid not null references public.directory_categories(id),
  primary key (profile_id, category_id)
);
create table avictria_private.profile_tours (
  profile_id uuid not null references avictria_private.profiles(id),
  city_id uuid not null references public.directory_cities(id),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on),
  primary key(profile_id, city_id, starts_on)
);
create table avictria_private.profile_media (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references avictria_private.profiles(id),
  storage_object_path text not null unique,
  content_sha256 text not null check (length(content_sha256) = 64),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);
create table avictria_private.external_review_links (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references avictria_private.profiles(id),
  url text not null check (url ~ '^https://'),
  caption text not null check (length(caption) between 1 and 200),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected'))
);

-- Read-only source snapshots, never local user-written reviews. No public
-- read grant: eligibility, visitor visibility and cross-platform scope must
-- be checked by the consumer API. Only source-issued scores may be stored.
create table avictria_private.trurevu_snapshots (
  id uuid primary key default gen_random_uuid(),
  subject_account_id uuid not null references avictria_private.accounts(id),
  source_review_id text not null unique,
  source_site_id text not null,
  source_mode text not null check (source_mode in ('demo', 'live')),
  encounter_receipt_id text not null,
  reviewer_platform_vai text not null check (reviewer_platform_vai ~ '^[A-Z]{3}[0-9]{5}$'),
  subject_role text not null check (subject_role in ('provider', 'client')),
  punctuality smallint not null check (punctuality between 1 and 5),
  attitude smallint not null check (attitude between 1 and 5),
  communication smallint not null check (communication between 1 and 5),
  experience_or_payment smallint not null check (experience_or_payment between 1 and 5),
  overall numeric generated always as ((punctuality + attitude + communication + experience_or_payment)::numeric / 4) stored,
  comment text not null check (char_length(comment) <= 400),
  published_at timestamptz not null,
  received_at timestamptz not null default now()
);

create table avictria_private.threads (
  id uuid primary key default gen_random_uuid(),
  member_a uuid not null references avictria_private.accounts(id),
  member_b uuid not null references avictria_private.accounts(id),
  created_at timestamptz not null default now(),
  check (member_a < member_b),
  unique(member_a, member_b)
);
create table avictria_private.messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references avictria_private.threads(id),
  sender_id uuid not null references avictria_private.accounts(id),
  body text check (length(body) between 1 and 4000),
  latitude numeric check (latitude between -90 and 90),
  longitude numeric check (longitude between -180 and 180),
  snapshot_permission_at timestamptz,
  created_at timestamptz not null default now(),
  check (
    (body is not null and latitude is null and longitude is null and snapshot_permission_at is null)
    or (body is null and latitude is not null and longitude is not null and snapshot_permission_at is not null)
  )
);
create index on avictria_private.messages(thread_id, created_at, id);
create table avictria_private.thread_reads (
  thread_id uuid not null references avictria_private.threads(id),
  account_id uuid not null references avictria_private.accounts(id),
  last_read_at timestamptz not null default now(),
  primary key(thread_id, account_id)
);
create table avictria_private.blocks (
  owner_id uuid not null references avictria_private.accounts(id),
  target_id uuid not null references avictria_private.accounts(id),
  created_at timestamptz not null default now(),
  primary key(owner_id, target_id),
  check (owner_id <> target_id)
);
create table avictria_private.location_previews (
  token_digest text primary key check (length(token_digest) = 64),
  thread_id uuid not null references avictria_private.threads(id),
  sender_id uuid not null references avictria_private.accounts(id),
  latitude numeric not null check (latitude between -90 and 90),
  longitude numeric not null check (longitude between -180 and 180),
  expires_at timestamptz not null,
  consumed_at timestamptz
);

create table avictria_private.site_config (
  key text primary key,
  value jsonb not null,
  version bigint not null default 1 check (version > 0),
  changed_by uuid references avictria_private.accounts(id),
  changed_at timestamptz not null default now()
);
create table avictria_private.config_audit (
  id uuid primary key default gen_random_uuid(),
  key text not null,
  old_value jsonb,
  new_value jsonb not null,
  version bigint not null,
  changed_by uuid not null references avictria_private.accounts(id),
  changed_at timestamptz not null default now(),
  unique(key, version)
);
-- Prices/credit ratios/terms/reminder lead time are intentionally UNSEEDED.
-- Payment receipt validation and atomic credit accounting are server work.
create table avictria_private.wallet_entries (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references avictria_private.accounts(id),
  delta bigint not null check (delta <> 0),
  kind text not null check (kind in ('demo_topup', 'verified_topup', 'placement', 'refund')),
  provider_reference text not null unique,
  operation_mode text not null check (operation_mode in ('demo', 'live')),
  config_snapshot jsonb not null check (jsonb_typeof(config_snapshot) = 'object'),
  created_at timestamptz not null default now(),
  check ((kind = 'demo_topup' and operation_mode = 'demo') or kind <> 'demo_topup'),
  check ((kind = 'verified_topup' and operation_mode = 'live') or kind <> 'verified_topup')
);
create index on avictria_private.wallet_entries(account_id, created_at);
create table avictria_private.placements (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references avictria_private.accounts(id),
  starts_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > starts_at),
  operation_mode text not null check (operation_mode in ('demo', 'live')),
  config_snapshot jsonb not null,
  updated_at timestamptz not null default now()
);
create table avictria_private.placement_cities (
  placement_id uuid not null references avictria_private.placements(id),
  city_id uuid not null references public.directory_cities(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  primary key(placement_id, city_id, starts_at)
);
create table avictria_private.placement_metrics (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references avictria_private.placements(id),
  city_id uuid not null references public.directory_cities(id),
  kind text not null check (kind in ('impression', 'click')),
  day date not null,
  visitor_digest text not null,
  created_at timestamptz not null default now(),
  unique(placement_id, city_id, kind, day, visitor_digest)
);
create table avictria_private.renewal_reminders (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references avictria_private.placements(id),
  for_expiry timestamptz not null,
  scheduled_at timestamptz not null,
  delivered_at timestamptz,
  delivery_mode text not null check (delivery_mode in ('demo_inbox', 'live_email')),
  unique(placement_id, for_expiry)
);

create table avictria_private.moderation (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references avictria_private.accounts(id),
  profile_id uuid references avictria_private.profiles(id),
  candidate jsonb not null check (jsonb_typeof(candidate) = 'object'),
  flags text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  review_action text,
  reviewed_by uuid references avictria_private.accounts(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (status = 'pending' or (reviewed_by is not null and reviewed_at is not null and length(review_action) > 0))
);
create table avictria_private.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references avictria_private.accounts(id),
  target_id uuid references avictria_private.accounts(id),
  kind text not null check (kind in ('trafficking', 'abuse', 'profile', 'chat')),
  details text not null check (length(details) between 1 and 10000),
  priority text generated always as (case when kind = 'trafficking' then 'urgent' else 'normal' end) stored,
  status text not null default 'pending' check (status in ('pending', 'reviewing', 'closed')),
  review_action text,
  reviewed_by uuid references avictria_private.accounts(id),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (status <> 'closed' or (reviewed_by is not null and reviewed_at is not null and length(review_action) > 0))
);
create table avictria_private.leads (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('newsletter', 'partnership', 'support')),
  email text not null,
  name text,
  message text,
  consent_at timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'newsletter' or consent_at is not null)
);

-- Guard the public projection even against an accidental privileged copy.
create function avictria_private.guard_directory_projection()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not exists (
    select 1 from avictria_private.profiles p
    join avictria_private.accounts a on a.id = p.account_id
    join avictria_private.platform_credentials c on c.account_id = a.id
    where p.id = new.id and a.role = 'provider' and p.status = 'approved'
      and c.level = 'PRO' and c.status = 'active' and c.valid_until > now()
      and c.platform_vai = new.platform_vai and c.authority_mode = new.authority_mode
      and new.credential_valid_until <= c.valid_until
  ) and new.approved then
    raise exception 'Approved listing requires its provider active PRO credential' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger directory_projection_guard before insert or update on public.directory_profiles
  for each row execute function avictria_private.guard_directory_projection();

create function avictria_private.guard_platform_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.account_id, new.site_id, new.platform_vai) is distinct from (old.account_id, old.site_id, old.platform_vai) then
    raise exception 'Platform credential ownership is immutable' using errcode = '23514';
  end if;
  if new.status <> 'active' or new.level <> 'PRO' or new.valid_until <= now() then
    update public.directory_profiles d set approved = false, credential_valid_until = least(d.credential_valid_until, now())
    where d.id in (select p.id from avictria_private.profiles p where p.account_id = new.account_id);
  elsif new.valid_until < old.valid_until then
    update public.directory_profiles d set credential_valid_until = new.valid_until
    where d.id in (select p.id from avictria_private.profiles p where p.account_id = new.account_id);
  end if;
  return new;
end;
$$;
create trigger platform_ownership_and_lapse before update on avictria_private.platform_credentials
  for each row execute function avictria_private.guard_platform_update();

create function avictria_private.guard_chat_participation()
returns trigger language plpgsql set search_path = '' as $$
declare conversation avictria_private.threads%rowtype;
begin
  select * into conversation from avictria_private.threads where id = new.thread_id;
  if not found or new.sender_id not in (conversation.member_a, conversation.member_b) then
    raise exception 'Conversation unavailable' using errcode = '23514';
  end if;
  if exists (select 1 from avictria_private.blocks b where
    (b.owner_id = conversation.member_a and b.target_id = conversation.member_b)
    or (b.owner_id = conversation.member_b and b.target_id = conversation.member_a)) then
    raise exception 'Conversation unavailable' using errcode = '23514';
  end if;
  if not exists (select 1 from avictria_private.platform_credentials c where c.account_id = new.sender_id
    and c.level = 'PRO' and c.status = 'active' and c.valid_until > now()) then
    raise exception 'Active PRO credential required' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger chat_participant_guard before insert on avictria_private.messages
  for each row execute function avictria_private.guard_chat_participation();

-- The app is intentionally server-mediated: no browser role has table-write
-- access. API authorization must bind auth.uid()/session to account and pass
-- no client-supplied sender/owner/role through unchecked.
do $$
declare item record;
begin
  for item in select tablename from pg_tables where schemaname = 'avictria_private' loop
    execute format('alter table avictria_private.%I enable row level security', item.tablename);
    execute format('alter table avictria_private.%I force row level security', item.tablename);
    execute format('revoke all on table avictria_private.%I from public, anon, authenticated', item.tablename);
    execute format('grant select, insert, update, delete on table avictria_private.%I to service_role', item.tablename);
  end loop;
end $$;

alter table public.directory_cities enable row level security;
alter table public.directory_categories enable row level security;
alter table public.directory_cms enable row level security;
alter table public.directory_profiles enable row level security;
revoke all on public.directory_cities, public.directory_categories, public.directory_cms, public.directory_profiles from public, anon, authenticated;
grant select on public.directory_cities, public.directory_categories, public.directory_cms, public.directory_profiles to anon, authenticated;
grant select, insert, update, delete on public.directory_cities, public.directory_categories, public.directory_cms, public.directory_profiles to service_role;
create policy enabled_cities on public.directory_cities for select to anon, authenticated using (enabled);
create policy enabled_categories on public.directory_categories for select to anon, authenticated using (enabled);
create policy published_copy on public.directory_cms for select to anon, authenticated using (published and not copy_pending);
create policy active_approved_profiles on public.directory_profiles for select to anon, authenticated
  using (approved and credential_valid_until > now() and exists (
    select 1 from public.directory_cities as city where city.id = city_id and city.enabled
  ));

create function avictria_private.immutable_evidence()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Immutable evidence: append a compensating record instead' using errcode = '23514';
end;
$$;
create trigger wallet_append_only before update or delete on avictria_private.wallet_entries
  for each row execute function avictria_private.immutable_evidence();
create trigger config_audit_append_only before update or delete on avictria_private.config_audit
  for each row execute function avictria_private.immutable_evidence();
create trigger review_source_immutable before update or delete on avictria_private.trurevu_snapshots
  for each row execute function avictria_private.immutable_evidence();
revoke execute on all functions in schema avictria_private from public, anon, authenticated;
grant execute on all functions in schema avictria_private to service_role;

comment on schema avictria_private is 'Internal Avictria data; never add to exposed Data API schemas. Unapplied foundation draft.';
comment on table avictria_private.platform_credentials is 'Only site-scoped platform V.A.I. and masked prior values. No private ChainPass identifier or KYC identity.';
comment on table avictria_private.trurevu_snapshots is 'VAIRIFY source consumer only; four-criterion, 400-codepoint current canon. Live cross-platform scope remains blocked.';
comment on table public.directory_profiles is 'Moderated public projection without visitor-private rates/review history. Service must copy only eligible active PRO providers.';

commit;
