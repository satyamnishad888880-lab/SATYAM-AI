begin;

create extension if not exists pgtap with schema extensions;
select plan(5);

insert into auth.users (id, email)
values
  ('a2000000-0000-4000-8000-000000000001', 'guild-a-2000001@test.invalid'),
  ('a2000000-0000-4000-8000-000000000002', 'guild-b-2000002@test.invalid'),
  ('a2000000-0000-4000-8000-000000000003', 'guild-c-2000003@test.invalid'),
  ('a2000000-0000-4000-8000-000000000004', 'guild-d-2000004@test.invalid');

insert into public.player_guilds (guild_id, guild_name, leader_id)
values
  ('b2000000-0000-4000-8000-000000000001', 'RLS Guild One', 'a2000000-0000-4000-8000-000000000001'),
  ('b2000000-0000-4000-8000-000000000002', 'RLS Guild Two', 'a2000000-0000-4000-8000-000000000003');

insert into public.guild_members (guild_id, user_id, member_rank)
values
  ('b2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000001', 'leader'),
  ('b2000000-0000-4000-8000-000000000001', 'a2000000-0000-4000-8000-000000000002', 'member'),
  ('b2000000-0000-4000-8000-000000000002', 'a2000000-0000-4000-8000-000000000003', 'leader');

set local role authenticated;
set local "request.jwt.claim.sub" = 'a2000000-0000-4000-8000-000000000001';
set local "request.jwt.claims" = '{"sub":"a2000000-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (select count(*) from public.guild_members),
  2::bigint,
  'Guild One member can read all membership rows in Guild One'
);
select is(
  (select count(*) from public.guild_members where guild_id = 'b2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'Guild One member cannot read Guild Two membership rows'
);

set local "request.jwt.claim.sub" = 'a2000000-0000-4000-8000-000000000003';
set local "request.jwt.claims" = '{"sub":"a2000000-0000-4000-8000-000000000003","role":"authenticated"}';

select is(
  (select count(*) from public.guild_members),
  1::bigint,
  'Guild Two member can read only Guild Two membership rows'
);

set local "request.jwt.claim.sub" = 'a2000000-0000-4000-8000-000000000002';
set local "request.jwt.claims" = '{"sub":"a2000000-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  (select count(*) from public.guild_members where guild_id = 'b2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'Member of Guild One cannot read Guild Two membership rows'
);

set local "request.jwt.claim.sub" = 'a2000000-0000-4000-8000-000000000004';
set local "request.jwt.claims" = '{"sub":"a2000000-0000-4000-8000-000000000004","role":"authenticated"}';

select is(
  (select count(*) from public.guild_members),
  0::bigint,
  'User with no guild membership cannot read any guild membership rows'
);

select * from finish();
rollback;
