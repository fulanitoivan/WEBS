begin;
alter table public.billing add column if not exists cancel_at_period_end boolean not null default false;
alter table public.billing add column if not exists sync_version bigint not null default 0;
create sequence if not exists public.billing_sync_seq;
revoke all on public.billing_sync_seq from public, anon, authenticated;
grant usage on sequence public.billing_sync_seq to service_role;
create or replace function public.billing_next_version() returns bigint
language sql volatile security invoker set search_path = '' as $$
  select nextval('public.billing_sync_seq'::regclass)
$$;
revoke all on function public.billing_next_version() from public, anon, authenticated;
grant execute on function public.billing_next_version() to service_role;
commit;
