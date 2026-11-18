-- Disposable PostgreSQL contract tests. Uses synthetic fixtures, never live users.
begin;

create function pg_temp.expect_error(statement text, expected_state text)
returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    if sqlstate = expected_state then return; end if;
    raise exception 'Expected %, got %: %', expected_state, sqlstate, sqlerrm;
  end;
  raise exception 'Expected SQLSTATE %, statement unexpectedly succeeded: %', expected_state, statement;
end;
$$;
create function pg_temp.assert_true(condition boolean, label text)
returns void language plpgsql as $$
begin
  if condition is not true then raise exception 'Assertion failed: %', label; end if;
  raise notice 'PASS %', label;
end;
$$;

insert into auth.users(id) values
 ('11111111-1111-4111-8111-111111111111'),
 ('22222222-2222-4222-8222-222222222222'),
 ('33333333-3333-4333-8333-333333333333'),
 ('44444444-4444-4444-8444-444444444444');
insert into avictria_private.accounts(id, auth_user_id, role, terms_version, privacy_version, accepted_at) values
 ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','provider','DEMO','DEMO',now()),
 ('22222222-2222-4222-8222-222222222222','22222222-2222-4222-8222-222222222222','client','DEMO','DEMO',now()),
 ('33333333-3333-4333-8333-333333333333','33333333-3333-4333-8333-333333333333','client','DEMO','DEMO',now()),
 ('44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444','provider','DEMO','DEMO',now());
insert into avictria_private.platform_credentials(account_id,site_id,platform_vai,level,status,valid_until,originating,masked_prior,authority_mode,authority_receipt_id) values
 ('11111111-1111-4111-8111-111111111111','avictria','DEM00001','PRO','active',now()+interval '1 day',true,'{XXX-XX987}','demo','demo-a'),
 ('22222222-2222-4222-8222-222222222222','avictria','DEM00002','PRO','active',now()+interval '1 day',false,'{}','demo','demo-b'),
 ('33333333-3333-4333-8333-333333333333','avictria','DEM00003','PRO','active',now()+interval '1 day',false,'{}','demo','demo-c'),
 ('44444444-4444-4444-8444-444444444444','avictria','DEM00004','PRO','lapsed',now()-interval '1 day',false,'{}','demo','demo-d');
insert into public.directory_cities(id,country,country_slug,state,state_slug,name,slug,enabled) values
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','DEMO Country','demo-country','DEMO State','demo-state','DEMO City','demo-city',true),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','DEMO Country','demo-country','DEMO State','demo-state','Hidden City','hidden-city',false);
insert into public.directory_categories(slug,name,enabled) values('demo','DEMO Category',true),('hidden','Hidden',false);
insert into public.directory_cms(kind,slug,title,body,canonical_path,published,copy_pending) values
 ('about','demo-about','DEMO About','Approved synthetic text','/about',true,false),
 ('faq','pending-copy','COPY PENDING','[COPY PENDING]','/faq/pending',true,true);
insert into avictria_private.profiles(id,account_id,slug,display_name,title,bio,city_id,gender,status) values
 ('11111111-1111-4111-8111-111111111111','11111111-1111-4111-8111-111111111111','demo-provider','DEMO Provider','DEMO title','Synthetic description','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Female','approved'),
 ('44444444-4444-4444-8444-444444444444','44444444-4444-4444-8444-444444444444','lapsed-provider','DEMO Lapsed','DEMO title','Synthetic description','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Male','approved');
insert into public.directory_profiles(id,slug,display_name,title,bio,city_id,platform_vai,credential_valid_until,authority_mode,approved,gender) values
 ('11111111-1111-4111-8111-111111111111','demo-provider','DEMO Provider','DEMO title','Synthetic description','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','DEM00001',now()+interval '1 hour','demo',true,'Female');

select pg_temp.expect_error($q$insert into public.directory_profiles(id,slug,display_name,title,bio,city_id,platform_vai,credential_valid_until,authority_mode,approved,gender) values
 ('44444444-4444-4444-8444-444444444444','lapsed-provider','DEMO Lapsed','DEMO title','Synthetic description','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','DEM00004',now()+interval '1 hour','demo',true,'Male')$q$, '23514');
select pg_temp.expect_error($q$update avictria_private.platform_credentials set platform_vai = 'DEM99999' where account_id='11111111-1111-4111-8111-111111111111'$q$,'23514');
select pg_temp.expect_error($q$update avictria_private.platform_credentials set masked_prior='{DEM00002}' where account_id='11111111-1111-4111-8111-111111111111'$q$,'23514');
select pg_temp.assert_true(not exists(select 1 from information_schema.columns where table_schema in ('avictria_private','public') and column_name ~* 'root|legal_name|kyc_identity|phone|whatsapp|telegram'), 'no private identity/contact columns');
select pg_temp.assert_true(not exists(select 1 from pg_tables t join pg_class c on c.relname=t.tablename join pg_namespace n on c.relnamespace=n.oid and n.nspname=t.schemaname where t.schemaname='avictria_private' and not c.relrowsecurity), 'all private tables enable RLS');
select pg_temp.assert_true(not exists(select 1 from information_schema.columns where table_schema='public' and table_name='directory_profiles' and column_name in ('rate_minor','email','show_reviews_visitors','password_hash')), 'public projection excludes visitor-private values');

insert into avictria_private.threads(id,member_a,member_b) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
select pg_temp.expect_error($q$insert into avictria_private.threads(member_a,member_b) values('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222')$q$,'23505');
select pg_temp.expect_error($q$insert into avictria_private.threads(member_a,member_b) values('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111')$q$,'23514');
insert into avictria_private.messages(thread_id,sender_id,body) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','DEMO hello');
select pg_temp.expect_error($q$insert into avictria_private.messages(thread_id,sender_id,body) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','33333333-3333-4333-8333-333333333333','Outsider')$q$,'23514');
select pg_temp.expect_error($q$insert into avictria_private.messages(thread_id,sender_id,latitude,longitude) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111',40,-73)$q$,'23514');
insert into avictria_private.blocks(owner_id,target_id) values('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
select pg_temp.expect_error($q$insert into avictria_private.messages(thread_id,sender_id,body) values('cccccccc-cccc-4ccc-8ccc-cccccccccccc','22222222-2222-4222-8222-222222222222','After block')$q$,'23514');
select pg_temp.assert_true((select count(*) from avictria_private.messages)=1,'rejected Chat writes have no DB effect');

insert into avictria_private.trurevu_snapshots(subject_account_id,source_review_id,source_site_id,source_mode,encounter_receipt_id,reviewer_platform_vai,subject_role,punctuality,attitude,communication,experience_or_payment,comment,published_at) values
 ('11111111-1111-4111-8111-111111111111','demo-review-1','avictria','demo','demo-encounter','DEM00002','provider',4,5,4,5,repeat('😀',400),now());
select pg_temp.assert_true((select overall=4.5 and char_length(comment)=400 from avictria_private.trurevu_snapshots limit 1), 'four-criterion score and 400 Unicode-codepoint comment');
select pg_temp.expect_error($q$insert into avictria_private.trurevu_snapshots(subject_account_id,source_review_id,source_site_id,source_mode,encounter_receipt_id,reviewer_platform_vai,subject_role,punctuality,attitude,communication,experience_or_payment,comment,published_at) values
 ('11111111-1111-4111-8111-111111111111','demo-review-2','avictria','demo','demo-encounter-2','DEM00002','provider',4,5,4,5,repeat('😀',401),now())$q$,'23514');
select pg_temp.expect_error($q$update avictria_private.trurevu_snapshots set comment='Changed'$q$,'23514');
insert into avictria_private.wallet_entries(account_id,delta,kind,provider_reference,operation_mode,config_snapshot) values('11111111-1111-4111-8111-111111111111',100,'demo_topup','DEMO-RECEIPT','demo','{}');
select pg_temp.expect_error($q$update avictria_private.wallet_entries set delta=1000$q$,'23514');
select pg_temp.expect_error($q$delete from avictria_private.wallet_entries$q$,'23514');
select pg_temp.expect_error($q$insert into avictria_private.wallet_entries(account_id,delta,kind,provider_reference,operation_mode,config_snapshot) values('11111111-1111-4111-8111-111111111111',100,'demo_topup','DEMO-RECEIPT','demo','{}')$q$,'23505');
insert into avictria_private.reports(kind,details) values('trafficking','DEMO synthetic report');
select pg_temp.assert_true((select priority='urgent' from avictria_private.reports limit 1), 'trafficking reports have mandatory urgent priority');
select pg_temp.expect_error($q$update avictria_private.reports set status='closed'$q$,'23514');

set local role anon;
select pg_temp.assert_true((select count(*) from public.directory_profiles)=1, 'anon reads approved active public listing');
select pg_temp.assert_true((select count(*) from public.directory_cities)=1, 'anon cannot see disabled city');
select pg_temp.assert_true((select count(*) from public.directory_categories)=1, 'anon cannot see disabled category');
select pg_temp.assert_true((select count(*) from public.directory_cms)=1, 'anon cannot see pending CMS copy');
select pg_temp.expect_error('select * from avictria_private.accounts','42501');
select pg_temp.expect_error('select * from avictria_private.messages','42501');
select pg_temp.expect_error('select * from avictria_private.reports','42501');
select pg_temp.expect_error('select * from avictria_private.wallet_entries','42501');
select pg_temp.expect_error($q$update public.directory_profiles set approved=false$q$,'42501');
select pg_temp.expect_error($q$insert into public.directory_categories(slug,name) values('forged','Forged')$q$,'42501');
reset role;
set local role authenticated;
select pg_temp.assert_true((select count(*) from public.directory_profiles)=1,'authenticated reads approved listing');
select pg_temp.expect_error('select * from avictria_private.platform_credentials','42501');
select pg_temp.expect_error('select * from avictria_private.blocks','42501');
select pg_temp.expect_error('delete from public.directory_profiles','42501');
reset role;

update avictria_private.platform_credentials set status='lapsed' where account_id='11111111-1111-4111-8111-111111111111';
set local role anon;
select pg_temp.assert_true((select count(*) from public.directory_profiles)=0,'lapsed credential removes public listing');
reset role;
select pg_temp.assert_true((select count(*) from avictria_private.wallet_entries)=1,'wallet evidence survives rejected mutations');
select pg_temp.assert_true((select count(*) from avictria_private.trurevu_snapshots)=1,'source review survives rejected mutations');
rollback;
