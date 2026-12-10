-- Rollback-only integration checks. Synthetic owners; no Stripe/n8n calls.
begin;
do $$
declare owner_id bigint := -9000000000000000000 + floor(random()*100000000)::bigint;
  first_request uuid := gen_random_uuid(); take_request uuid := gen_random_uuid();
  expiry_request uuid := gen_random_uuid(); other_request uuid := gen_random_uuid();
  j bigint; v jsonb; before_balance bigint;
begin
  insert into public.user_info(id,email,"Balance") values(owner_id,'wallet-rollback-fixture-'||owner_id||'@invalid.test',20);
  v:=public.workflow_wallet(owner_id,'reserve',first_request,'find',3);
  assert (v->>'reserved_cents')::bigint=600;
  perform public.workflow_wallet(owner_id,'reserve',first_request,'find',3);
  v:=public.workflow_wallet(owner_id,'balance');
  assert (v->>'available_cents')::bigint=1400;
  assert (public.workflow_wallet(owner_id,'reserve',other_request,'find',1)->>'error')='active_request';
  insert into public.jobs_processed(id,user_id,request_id,resume,cover_letter)
    values(owner_id,owner_id::text,first_request,'resume','letter'),
          (owner_id+1,owner_id::text,first_request,'resume',null);
  update public.jobs_processed set resume='revised resume' where id=owner_id;
  update public.jobs_processed set job_id='fixture-job' where id=owner_id;
  -- The identity is frozen when the result first completes; use a different
  -- request below to exercise a repeated event with a distinct physical row.
  v:=public.workflow_wallet(owner_id,'settle',first_request);
  assert (v->>'captured_cents')::bigint=200;
  assert (v->>'released_cents')::bigint=400;
  perform public.workflow_wallet(owner_id,'settle',first_request);
  assert (select count(*)=1 from public.wallet_results where request_id=first_request);
  assert (select paid=1 from public.jobs_processed where id=owner_id);
  update public.jobs_processed set cover_letter='late letter' where id=owner_id+1;
  assert (public.workflow_wallet(owner_id,'balance')->>'available_cents')::bigint=1800;
  assert (public.workflow_wallet(owner_id,'reserve',take_request,'take',1)->>'reserved_cents')::bigint=100;
  insert into public.jobs_processed(id,user_id,request_id,resume,cover_letter)
    values(owner_id+2,owner_id::text,take_request,'resume','letter');
  assert (public.workflow_wallet(owner_id,'settle',take_request)->>'captured_cents')::bigint=100;
  perform public.workflow_wallet(owner_id,'reserve',expiry_request,'find',2);
  insert into public.jobs_processed(id,user_id,request_id,resume,cover_letter)
    values(owner_id+3,owner_id::text,expiry_request,'resume','letter');
  update public.wallet_requests set expires_at=clock_timestamp()-interval '1 second' where id=expiry_request;
  update public.wallet_results set completed_at=clock_timestamp()-interval '2 seconds' where request_id=expiry_request;
  v:=public.workflow_wallet(owner_id,'balance'); -- worker unavailable: lazy cutoff
  assert (v->>'held_cents')::bigint=0;
  assert (v->>'available_cents')::bigint=1500;
  insert into public.jobs_processed(id,user_id,request_id,resume,cover_letter)
    values(owner_id+4,owner_id::text,expiry_request,'late resume','late letter');
  assert (public.workflow_wallet(owner_id,'balance')->>'available_cents')::bigint=1500;
  perform public.workflow_wallet(owner_id,'reserve',other_request,'find',2);
  insert into public.jobs_processed(id,user_id,request_id,job_id,resume,cover_letter)
    values(owner_id+5,owner_id::text,other_request,'same-result','resume','letter'),
          (owner_id+6,owner_id::text,other_request,'same-result','resume','letter');
  assert (public.workflow_wallet(owner_id,'settle',other_request)->>'captured_cents')::bigint=200;
  assert (select count(*)=1 from public.wallet_results where request_id=other_request);
  assert (select paid=1 from public.jobs_processed where id=owner_id+4);
  assert (public.workflow_wallet(owner_id,'quote',null,'find',2147483647)->>'affordable')::boolean=false;
  before_balance := (public.workflow_wallet(owner_id,'balance')->>'available_cents')::bigint;
  perform public.credit_user_balance_from_stripe('wallet-rollback-fixture-'||owner_id||'@invalid.test',100,'usd',
    'fixture-event-'||owner_id,'fixture-session-'||owner_id,null);
  perform public.credit_user_balance_from_stripe('wallet-rollback-fixture-'||owner_id||'@invalid.test',100,'usd',
    'fixture-event-repeat-'||owner_id,'fixture-session-'||owner_id,null);
  assert (public.workflow_wallet(owner_id,'balance')->>'available_cents')::bigint=before_balance+100;
  assert (select balance_cents from public.wallet_accounts where profile_id=owner_id)=
    (select sum(amount_cents) from public.wallet_entries where profile_id=owner_id);
  assert not has_function_privilege('anon','public.workflow_wallet(bigint,text,uuid,text,integer)','execute');
  assert not has_function_privilege('authenticated','public.credit_user_balance_from_stripe(text,bigint,text,text,text,text)','execute');
end $$;
rollback;
