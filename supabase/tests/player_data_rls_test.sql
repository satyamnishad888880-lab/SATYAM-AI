begin;

create extension if not exists pgtap with schema extensions;
select plan(27);

insert into auth.users (id, email)
values
  ('a1000000-0000-4000-8000-000000000001', 'rls-a-1000001@test.invalid'),
  ('a1000000-0000-4000-8000-000000000002', 'rls-b-1000002@test.invalid'),
  ('a1000000-0000-4000-8000-000000000003', 'rls-c-1000003@test.invalid');

delete from public.player_profiles where user_id = 'a1000000-0000-4000-8000-000000000003';
delete from public.player_preferences where user_id = 'a1000000-0000-4000-8000-000000000003';

insert into public.player_inventory (user_id, item_id, item_name, quantity)
values
  ('a1000000-0000-4000-8000-000000000001', 'test_item_a', 'Test Item A', 1),
  ('a1000000-0000-4000-8000-000000000002', 'test_item_b', 'Test Item B', 1);

set local role authenticated;
set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is((select count(*) from public.player_profiles where user_id = auth.uid()), 1::bigint, 'A reads own profile');
select is((select count(*) from public.player_preferences where user_id = auth.uid()), 1::bigint, 'A reads own preferences');
select is((select count(*) from public.player_houses where user_id = auth.uid()), 1::bigint, 'A reads own house');
select is((select count(*) from public.player_progress where user_id = auth.uid()), 1::bigint, 'A reads own progress');
select is((select count(*) from public.player_currencies where user_id = auth.uid()), 1::bigint, 'A reads own currencies');
select is((select count(*) from public.player_inventory where user_id = auth.uid()), 1::bigint, 'A reads own inventory row');

select is((select count(*) from public.player_profiles where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B profile');
select is((select count(*) from public.player_preferences where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B preferences');
select is((select count(*) from public.player_houses where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B house');
select is((select count(*) from public.player_progress where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B progress');
select is((select count(*) from public.player_currencies where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B currencies');
select is((select count(*) from public.player_inventory where user_id = 'a1000000-0000-4000-8000-000000000002'), 0::bigint, 'A cannot read B inventory');

select lives_ok($$update public.player_profiles set display_name = 'RLS A' where user_id = auth.uid()$$, 'A updates own safe profile field');
select lives_ok($$update public.player_preferences set settings = '{"theme":"dark"}'::jsonb where user_id = auth.uid()$$, 'A updates own preferences');
select lives_ok($$update public.player_houses set house_style = 'starter_house' where user_id = auth.uid()$$, 'A updates own house style');

select is_empty($$update public.player_profiles set display_name = 'cross-user-write' where user_id = 'a1000000-0000-4000-8000-000000000002' returning user_id$$, 'A cannot update B profile');
select is_empty($$update public.player_preferences set settings = '{"hacked":true}'::jsonb where user_id = 'a1000000-0000-4000-8000-000000000002' returning user_id$$, 'A cannot update B preferences');
select is_empty($$update public.player_houses set house_style = 'cross-user-write' where user_id = 'a1000000-0000-4000-8000-000000000002' returning user_id$$, 'A cannot update B house');

set local "request.jwt.claim.sub" = 'a1000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"sub":"a1000000-0000-4000-8000-000000000003","role":"authenticated"}';
select lives_ok($$insert into public.player_profiles (user_id, display_name) values (auth.uid(), 'RLS C')$$, 'C can insert own profile row');
select lives_ok($$insert into public.player_preferences (user_id, settings) values (auth.uid(), '{"theme":"light"}'::jsonb)$$, 'C can insert own preferences row');
select throws_ok($$insert into public.player_profiles (user_id, display_name) values ('a1000000-0000-4000-8000-000000000002', 'forbidden')$$, '42501', NULL, 'C cannot insert B profile');
select throws_ok($$insert into public.player_preferences (user_id, settings) values ('a1000000-0000-4000-8000-000000000002', '{}'::jsonb)$$, '42501', NULL, 'C cannot insert B preferences');

select throws_ok($$update public.player_houses set house_level = 99 where user_id = auth.uid()$$, '42501', NULL, 'house level is server-controlled');
select throws_ok($$update public.player_houses set furniture = '[{"item_id":"admin_only"}]'::jsonb where user_id = auth.uid()$$, '42501', NULL, 'house furniture is server-controlled');
select throws_ok($$update public.player_progress set xp = xp + 999999 where user_id = auth.uid()$$, '42501', NULL, 'progress writes are server-side only');
select throws_ok($$update public.player_currencies set coins = coins + 999999 where user_id = auth.uid()$$, '42501', NULL, 'currency writes are server-side only');
select throws_ok($$insert into public.player_inventory (user_id, item_id, item_name, quantity) values (auth.uid(), 'admin_only', 'Admin Only', 1)$$, '42501', NULL, 'inventory writes are server-side only');

select * from finish();
rollback;
