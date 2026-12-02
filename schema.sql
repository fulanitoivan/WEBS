begin;
create table public.profiles(id uuid primary key references auth.users on delete cascade,data jsonb not null);
create table public.messages(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,subject text not null,role text not null check(role in ('user','assistant')),content text not null,created_at timestamptz not null default now());
create index on public.messages(user_id,subject,id desc);
create table public.tasks(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,subject text not null,day date not null,minutes int not null check(minutes between 1 and 45),done boolean not null default false);
create table public.billing(user_id uuid primary key references auth.users on delete cascade,customer_id text unique,status text not null default 'inactive');
create table public.usage(user_id uuid references auth.users on delete cascade,day date,used int not null,primary key(user_id,day));
alter table public.usage enable row level security;
alter table public.billing enable row level security;
alter table public.messages enable row level security;
alter table public.profiles enable row level security;
alter table public.tasks enable row level security;
revoke all on public.profiles,public.messages,public.tasks,public.usage,public.billing from anon,authenticated;
grant all on public.profiles,public.messages,public.tasks,public.usage,public.billing to service_role;
grant usage,select on all sequences in schema public to service_role;
create function public.reserve_usage(uid uuid) returns boolean language plpgsql set search_path='' as $$
declare cap integer; n integer;
begin
select case when exists(select from public.billing where user_id=uid and status in ('active','trialing')) then 50 else 5 end into cap;
insert into public.usage as u values(uid,(now() at time zone 'UTC')::date,1)
on conflict(user_id,day) do update set used=u.used+1 where u.used<cap returning used into n;
return n is not null;
end $$;
create function public.replace_plan(uid uuid, sessions jsonb) returns void language plpgsql set search_path='' as $$
begin
perform pg_advisory_xact_lock(hashtextextended(uid::text,0));
delete from public.tasks where user_id=uid and not done;
insert into public.tasks(user_id,subject,day,minutes) select uid,t.subject,t.day,t.minutes from jsonb_to_recordset(sessions) as t(subject text,day date,minutes int);
end $$;
revoke all on function public.reserve_usage(uuid),public.replace_plan(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.reserve_usage(uuid),public.replace_plan(uuid,jsonb) to service_role;
commit;
