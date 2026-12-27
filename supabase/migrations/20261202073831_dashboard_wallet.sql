-- Integer USD ledger. Backend/service-role only; no browser RPC permissions.
create table public.wallet_accounts (
  profile_id bigint primary key references public.user_info(id),
  balance_cents bigint not null check (balance_cents >= 0),
  opened_at timestamptz not null default now()
);
create table public.wallet_requests (
  id uuid primary key,
  profile_id bigint not null references public.wallet_accounts(profile_id),
  mode text not null check (mode in ('find','take')),
  quantity integer not null check (quantity between 1 and 2147483647),
  unit_cents integer not null check (unit_cents > 0),
  reserved_cents bigint not null check (reserved_cents > 0),
  captured_cents bigint not null default 0,
  released_cents bigint not null default 0,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '24 hours'),
  settled_at timestamptz,
  expired boolean not null default false
);
create unique index wallet_one_open_request on public.wallet_requests(profile_id) where settled_at is null;
create index wallet_due_requests on public.wallet_requests(expires_at) where settled_at is null;
create table public.wallet_entries (
  event_key text primary key,
  profile_id bigint not null references public.wallet_accounts(profile_id),
  request_id uuid references public.wallet_requests(id),
  kind text not null check (kind in ('opening','topup','reserve','capture','release')),
  amount_cents bigint not null,
  reserved_delta_cents bigint not null default 0,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default clock_timestamp()
);
create index wallet_entries_owner on public.wallet_entries(profile_id, created_at);
alter table public.search_history add column request_id uuid references public.wallet_requests(id);
alter table public.jobs_processed add column request_id uuid references public.wallet_requests(id);
create index jobs_processed_request on public.jobs_processed(request_id) where request_id is not null;
create table public.wallet_results (
  job_id bigint primary key references public.jobs_processed(id),
  request_id uuid not null references public.wallet_requests(id),
  profile_id bigint not null references public.wallet_accounts(profile_id),
  completed_at timestamptz not null default clock_timestamp()
);
create index wallet_results_request on public.wallet_results(request_id, completed_at);
alter table public.wallet_accounts enable row level security;
alter table public.wallet_requests enable row level security;
alter table public.wallet_entries enable row level security;
alter table public.wallet_results enable row level security;
revoke all on public.wallet_accounts, public.wallet_requests, public.wallet_entries, public.wallet_results from anon, authenticated;
grant all on public.wallet_accounts, public.wallet_requests, public.wallet_entries, public.wallet_results to service_role;

-- Reject invalid opening balances rather than silently losing debt/credit. Preserve
-- the source float in the audit entry; round once to the nearest USD cent.
do $$ begin
  if exists(select 1 from public.user_info where "Balance" < 0 or "Balance"::text in ('NaN','Infinity','-Infinity')) then
    raise exception 'Opening balances require review';
  end if;
end $$;
insert into public.wallet_accounts(profile_id,balance_cents)
select id,round(coalesce("Balance",0)::numeric*100)::bigint from public.user_info;
insert into public.wallet_entries(event_key,profile_id,kind,amount_cents,metadata)
select 'opening:'||u.id,u.id,'opening',a.balance_cents,
       jsonb_build_object('source','user_info.Balance','original_balance',u."Balance")
from public.user_info u join public.wallet_accounts a on a.profile_id=u.id;

create function public.wallet_open(p_profile_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare u public.user_info%rowtype;
begin
  -- All wallet writers lock the account first. user_info is only a mirror after
  -- migration; new accounts receive their audited opening balance once.
  if not exists(select 1 from public.wallet_accounts where profile_id=p_profile_id) then
    select * into strict u from public.user_info where id=p_profile_id for update;
    insert into public.wallet_accounts(profile_id,balance_cents)
    values(p_profile_id,round(coalesce(u."Balance",0)::numeric*100)::bigint) on conflict do nothing;
    insert into public.wallet_entries(event_key,profile_id,kind,amount_cents,metadata)
    select 'opening:'||p_profile_id,p_profile_id,'opening',balance_cents,
           jsonb_build_object('source','user_info.Balance','original_balance',u."Balance")
    from public.wallet_accounts where profile_id=p_profile_id on conflict do nothing;
  end if;
  perform 1 from public.wallet_accounts where profile_id=p_profile_id for update;
end $$;

create function public.wallet_settle(p_profile_id bigint,p_request_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare r public.wallet_requests%rowtype; n bigint; cost bigint;
begin
  perform public.wallet_open(p_profile_id);
  select * into strict r from public.wallet_requests where id=p_request_id and profile_id=p_profile_id for update;
  if r.settled_at is not null then return; end if;
  select count(*) into n from (
    select j.job_id from public.wallet_results j
    where j.request_id=r.id and j.profile_id=r.profile_id and j.completed_at<=r.expires_at
    order by j.completed_at,j.job_id limit r.quantity
  ) verified;
  cost := n*r.unit_cents;
  insert into public.wallet_entries(event_key,profile_id,request_id,kind,amount_cents,reserved_delta_cents)
  values('capture:'||r.id,r.profile_id,r.id,'capture',-cost,-cost),
        ('release:'||r.id,r.profile_id,r.id,'release',0,-(r.reserved_cents-cost));
  update public.wallet_accounts set balance_cents=balance_cents-cost where profile_id=r.profile_id;
  update public.wallet_requests set captured_cents=cost,released_cents=reserved_cents-cost,
         settled_at=clock_timestamp(),expired=(clock_timestamp()>=expires_at) where id=r.id;
  update public.user_info set "Balance"=(select balance_cents::numeric/100 from public.wallet_accounts where profile_id=r.profile_id)
    where id=r.profile_id;
end $$;

create function public.workflow_wallet(p_profile_id bigint,p_operation text,
 p_request_id uuid default null,p_mode text default 'find',p_quantity integer default 1)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare r public.wallet_requests%rowtype; due uuid; available bigint; held bigint; unit integer;
begin
  if p_operation not in ('balance','quote','reserve','inspect','settle') then raise exception 'Invalid operation'; end if;
  perform public.wallet_open(p_profile_id);
  -- Lazy expiry is transactional, including on quote/reserve/balance reads.
  for due in select id from public.wallet_requests where profile_id=p_profile_id
      and settled_at is null and expires_at<=clock_timestamp() order by id loop
    perform public.wallet_settle(p_profile_id,due);
  end loop;
  select coalesce(sum(reserved_cents),0) into held from public.wallet_requests where profile_id=p_profile_id and settled_at is null;
  select balance_cents-held into available from public.wallet_accounts where profile_id=p_profile_id;
  unit := case p_mode when 'find' then 200 when 'take' then 100 else null end;
  if p_operation in ('quote','reserve') and (unit is null or p_quantity<1 or (p_mode='take' and p_quantity<>1)) then
    raise exception 'Invalid quote';
  end if;
  if p_operation='reserve' then
    select * into r from public.wallet_requests where id=p_request_id;
    if found then
      if r.profile_id<>p_profile_id or r.mode<>p_mode or r.quantity<>p_quantity then raise exception 'Idempotency conflict'; end if;
    else
      if exists(select 1 from public.wallet_requests where profile_id=p_profile_id and settled_at is null) then
        return jsonb_build_object('error','active_request');
      end if;
      if available < p_quantity::bigint*unit then return jsonb_build_object('error','insufficient_funds','available_cents',available); end if;
      insert into public.wallet_requests(id,profile_id,mode,quantity,unit_cents,reserved_cents)
        values(p_request_id,p_profile_id,p_mode,p_quantity,unit,p_quantity::bigint*unit) returning * into r;
      insert into public.wallet_entries(event_key,profile_id,request_id,kind,amount_cents,reserved_delta_cents)
        values('reserve:'||r.id,p_profile_id,r.id,'reserve',0,r.reserved_cents);
    end if;
  elsif p_operation in ('inspect','settle') then
    if p_operation='settle' then perform public.wallet_settle(p_profile_id,p_request_id); end if;
    select * into strict r from public.wallet_requests where id=p_request_id and profile_id=p_profile_id;
  end if;
  if r.id is not null then
    return to_jsonb(r)||jsonb_build_object('result_ids',coalesce((select jsonb_agg(job_id order by completed_at,job_id)
      from public.wallet_results where request_id=r.id),'[]'::jsonb),
      'completed_cents',least(r.quantity,(select count(*) from public.wallet_results where request_id=r.id and completed_at<=r.expires_at))*r.unit_cents);
  end if;
  return jsonb_build_object('available_cents',available,'held_cents',held,'unit_cents',unit,
    'required_cents',p_quantity::bigint*unit,'affordable',available>=p_quantity::bigint*unit);
end $$;

-- Correlation must be supplied by the workflow, never guessed from the newest
-- active request or a timestamp. Legacy rows remain unbilled.
create function public.wallet_record_result() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare r public.wallet_requests%rowtype;
begin
  if TG_OP='UPDATE' and old.request_id is not null and
     (new.request_id is distinct from old.request_id or new.user_id is distinct from old.user_id) then
    raise exception 'Result ownership is immutable';
  end if;
  if new.request_id is null then return new; end if;
  select * into strict r from public.wallet_requests where id=new.request_id;
  if new.user_id<>r.profile_id::text or new.user_id is null then raise exception 'Result owner mismatch'; end if;
  perform public.wallet_open(r.profile_id);
  select * into r from public.wallet_requests where id=new.request_id for update;
  if nullif(btrim(new.resume),'') is not null and nullif(btrim(new.cover_letter),'') is not null then
    insert into public.wallet_results(job_id,request_id,profile_id) values(new.id,r.id,r.profile_id) on conflict do nothing;
    -- Late results are accessible but cannot trigger a further debit.
    new.paid:=1;
  end if;
  return new;
end $$;
-- AFTER is necessary because wallet_results references the newly inserted job.
-- Use a deferred constraint for the result's job FK with the BEFORE trigger.
alter table public.wallet_results drop constraint wallet_results_job_id_fkey;
alter table public.wallet_results add constraint wallet_results_job_id_fkey foreign key(job_id)
  references public.jobs_processed(id) deferrable initially deferred;
create trigger wallet_result_completed before insert or update on public.jobs_processed
for each row execute function public.wallet_record_result();

-- Keep Stripe's external contract and idempotency keys. Topups and holds serialize
-- through the same account lock; the legacy Balance column is a read-only mirror.
create or replace function public.credit_user_balance_from_stripe(p_email text,p_amount_cents bigint,p_currency text,
 p_event_id text,p_checkout_session_id text,p_payment_intent_id text default null)
returns numeric language plpgsql security invoker set search_path = '' as $$
declare owner_id bigint; tx bigint;
begin
  if lower(p_currency)<>'usd' or p_amount_cents<=0 then raise exception 'Invalid topup'; end if;
  select id into strict owner_id from public.user_info where email=p_email;
  perform public.wallet_open(owner_id);
  insert into public.stripe_balance_transactions(user_email,stripe_event_id,stripe_checkout_session_id,
    stripe_payment_intent_id,amount_cents,currency)
    values(p_email,p_event_id,p_checkout_session_id,p_payment_intent_id,p_amount_cents,'usd')
    on conflict do nothing returning id into tx;
  if tx is not null then
    insert into public.wallet_entries(event_key,profile_id,kind,amount_cents,metadata)
      values('stripe:'||p_checkout_session_id,owner_id,'topup',p_amount_cents,jsonb_build_object('stripe_event_id',p_event_id));
    update public.wallet_accounts set balance_cents=balance_cents+p_amount_cents where profile_id=owner_id;
    update public.user_info set "Balance"=(select balance_cents::numeric/100 from public.wallet_accounts where profile_id=owner_id) where id=owner_id;
  end if;
  return (select balance_cents::numeric/100 from public.wallet_accounts where profile_id=owner_id);
end $$;

revoke execute on function public.wallet_open(bigint),public.wallet_settle(bigint,uuid),
 public.workflow_wallet(bigint,text,uuid,text,integer),public.wallet_record_result(),
 public.credit_user_balance_from_stripe(text,bigint,text,text,text,text) from public,anon,authenticated;
grant execute on function public.wallet_open(bigint),public.wallet_settle(bigint,uuid),
 public.workflow_wallet(bigint,text,uuid,text,integer),public.wallet_record_result(),
 public.credit_user_balance_from_stripe(text,bigint,text,text,text,text) to service_role;
