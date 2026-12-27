-- 小橘账本 V3.0. Run once as the Supabase project administrator.
-- Enable Email auth + Confirm email. Keep mikan_private outside exposed schemas.
-- Only the two security-invoker RPCs in public are exposed to the Data API.
begin;

create schema mikan_private;
revoke all on schema mikan_private from public, anon, authenticated;
grant usage on schema mikan_private to authenticated;

-- auth.users requires privileged access. This private helper only returns the
-- caller's own verified ID, never a supplied UUID or a row from auth.users.
create function mikan_private.email_owner()
returns uuid language sql stable security definer
set search_path = ''
as $$
  select u.id
  from auth.users as u
  where u.id = auth.uid()
    and (auth.jwt() -> 'app_metadata' ->> 'provider') = 'email'
    and not coalesce(u.is_anonymous, false)
    and nullif(u.email, '') is not null
    and u.email_confirmed_at is not null
    and u.deleted_at is null
    and (u.banned_until is null or u.banned_until <= now());
$$;
revoke all on function mikan_private.email_owner() from public, anon, authenticated;
grant execute on function mikan_private.email_owner() to authenticated;

-- An old tab may still hold a different account's ledger after sign-in changes.
-- The expected user can veto access. It can never select the ledger owner.
create function mikan_private.check_user(expected_user uuid)
returns uuid language plpgsql stable security invoker
set search_path = ''
as $$
declare
  caller uuid := mikan_private.email_owner();
begin
  if caller is null then
    raise exception using errcode = '42501', message = 'MIKAN_LOGIN_REQUIRED';
  end if;
  if expected_user is distinct from caller then
    raise exception using errcode = '42501', message = 'MIKAN_ACCOUNT_CHANGED';
  end if;
  return caller;
end;
$$;
revoke all on function mikan_private.check_user(uuid) from public, anon, authenticated;
grant execute on function mikan_private.check_user(uuid) to authenticated;

-- Enforce the Ledger envelope, bounded arrays and key field types. Detailed
-- field validation also runs in the application when a snapshot is loaded.
create function mikan_private.valid_ledger(doc jsonb)
returns boolean language plpgsql immutable strict security invoker
set search_path = ''
as $$
begin
  if jsonb_typeof(doc) is distinct from 'object' then return false; end if;
  if (doc - array['cats','months','rows','revision']) <> '{}'::jsonb
     or jsonb_typeof(doc->'cats') is distinct from 'array'
     or jsonb_typeof(doc->'rows') is distinct from 'array'
     or jsonb_typeof(doc->'months') is distinct from 'object'
     or jsonb_typeof(doc->'revision') is distinct from 'number'
     or (doc->>'revision') !~ '^[0-9]{1,16}$'
  then return false; end if;
  if (doc->>'revision')::bigint > 9007199254740991
     or jsonb_array_length(doc->'rows') > 10000
     or jsonb_array_length(doc->'cats') > 5000
  then return false; end if;

  if exists (
    select 1 from jsonb_array_elements(doc->'rows') as t(item)
    where jsonb_typeof(item->'id') is distinct from 'string'
       or jsonb_typeof(item->'parent') is distinct from 'string'
       or jsonb_typeof(item->'child') is distinct from 'string'
       or jsonb_typeof(item->'amount') is distinct from 'number'
       or (item->>'amount') !~ '^[1-9][0-9]{0,9}$'
       or jsonb_typeof(item->'spent') is distinct from 'string'
       or jsonb_typeof(item->'note') is distinct from 'string'
       or jsonb_typeof(item->'created') is distinct from 'number'
       or jsonb_typeof(item->'version') is distinct from 'number'
  ) then return false; end if;

  if exists (
    select 1 from jsonb_array_elements(doc->'cats') as t(item)
    where jsonb_typeof(item->'id') is distinct from 'string'
       or jsonb_typeof(item->'name') is distinct from 'string'
       or jsonb_typeof(item->'icon') is distinct from 'number'
       or jsonb_typeof(item->'children') is distinct from 'array'
  ) then return false; end if;

  if exists (
    select 1 from jsonb_each(doc->'months') as t(month_name, item)
    where month_name !~ '^(19|20|21)[0-9]{2}-(0[1-9]|1[0-2])$'
       or jsonb_typeof(item->'note') is distinct from 'string'
       or coalesce(jsonb_typeof(item->'budget'), '') not in ('number','null')
  ) then return false; end if;
  return true;
end;
$$;
revoke all on function mikan_private.valid_ledger(jsonb) from public, anon, authenticated;
grant execute on function mikan_private.valid_ledger(jsonb) to authenticated;

create table mikan_private.ledgers (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  version bigint not null check (version between 1 and 9007199254740991),
  ledger jsonb not null check (
    octet_length(ledger::text) <= 8388608 and mikan_private.valid_ledger(ledger)
  )
);
alter table mikan_private.ledgers enable row level security;
alter table mikan_private.ledgers force row level security;
revoke all on mikan_private.ledgers from public, anon, authenticated;
grant select, insert, update(version, ledger) on mikan_private.ledgers to authenticated;
create policy mikan_own_book on mikan_private.ledgers
  for all to authenticated
  using (owner_id = (select mikan_private.email_owner()))
  with check (owner_id = (select mikan_private.email_owner()));

create function public.mikan_read(expected_user uuid, known_version bigint default null)
returns jsonb language plpgsql stable security invoker
set search_path = ''
as $$
declare
  caller uuid := mikan_private.check_user(expected_user);
  snapshot jsonb;
begin
  -- Compare and read in one snapshot. A matching poll never serializes the ledger.
  select case when b.version = known_version
      then jsonb_build_object('version', b.version, 'unchanged', true)
      else jsonb_build_object('version', b.version, 'ledger', b.ledger)
    end
    into snapshot from mikan_private.ledgers as b where b.owner_id = caller;
  return coalesce(snapshot, '{"version":0,"ledger":null}'::jsonb);
end;
$$;

create function public.mikan_write(
  expected_user uuid,
  expected_version bigint,
  next_ledger jsonb
)
returns jsonb language plpgsql volatile security invoker
set search_path = ''
as $$
declare
  caller uuid := mikan_private.check_user(expected_user);
  saved_version bigint;
begin
  if next_ledger is null then
    raise exception using errcode = '22023', message = 'MIKAN_INVALID_LEDGER';
  end if;
  if octet_length(next_ledger::text) > 8388608 then
    raise exception using errcode = '22023', message = 'MIKAN_TOO_LARGE';
  end if;
  -- Use a single conditional write per operation. A stale update never
  -- overwrites the winner, even when both devices create the first row.
  if expected_version = 0 then
    insert into mikan_private.ledgers(owner_id, version, ledger)
      values (caller, 1, next_ledger)
      on conflict (owner_id) do nothing
      returning version into saved_version;
  elsif expected_version between 1 and 9007199254740990 then
    update mikan_private.ledgers as b
      set ledger = next_ledger, version = b.version + 1
      where b.owner_id = caller and b.version = expected_version
      returning b.version into saved_version;
  end if;
  if saved_version is null then
    raise exception using errcode = 'P0001', message = 'MIKAN_CONFLICT';
  end if;
  return jsonb_build_object('version', saved_version);
exception
  when check_violation then
    raise exception using errcode = '22023', message = 'MIKAN_INVALID_LEDGER';
end;
$$;

revoke all on function public.mikan_read(uuid,bigint) from public, anon, authenticated;
revoke all on function public.mikan_write(uuid, bigint, jsonb) from public, anon, authenticated;
grant execute on function public.mikan_read(uuid,bigint) to authenticated;
grant execute on function public.mikan_write(uuid, bigint, jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
