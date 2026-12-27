-- A repeated result event with a new row ID must not bill the same job twice.
alter table public.wallet_results add column result_key text;
update public.wallet_results set result_key='legacy:'||job_id;
alter table public.wallet_results alter column result_key set not null;
create unique index wallet_result_once on public.wallet_results(request_id,result_key);

create or replace function public.wallet_record_result() returns trigger
language plpgsql security invoker set search_path = '' as $$
declare r public.wallet_requests%rowtype; identity_key text;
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
    identity_key := coalesce(nullif(btrim(new.job_id::text),''),
      substring(new.link from '/jobs/view/(?:[^/?#]*-)?([0-9]+)'));
    identity_key := case when identity_key is not null then 'job:'||identity_key
      when nullif(btrim(new.link),'') is not null then 'url:'||regexp_replace(lower(split_part(new.link,'?',1)), '/+$','')
      else 'row:'||new.id end;
    insert into public.wallet_results(job_id,request_id,profile_id,result_key)
      values(new.id,r.id,r.profile_id,identity_key) on conflict do nothing;
    -- Duplicates and late completed results are free, never a second unlock.
    new.paid:=1;
  end if;
  return new;
end $$;
revoke execute on function public.wallet_record_result() from public,anon,authenticated;
grant execute on function public.wallet_record_result() to service_role;
