begin;

-- Runs after 20261210090000_neighbor_only_feed.sql, which defines dispatch23.
-- Faster ways to become a verified neighbor. Nothing here keeps an address, a photo of an ID, or a location.
--   1. Neighbor invites. A verified neighbor can make a single-use invite link (3 per 30 days, 14 days to use,
--      for their own neighborhood). When the person who joins with it lives in the same or a bordering
--      neighborhood, the invite counts as one vouch. A second vouch, a postcard or a check-in finishes the job.
--   2. Automatic postcards. When the server holds a mail-service key it claims waiting address requests, hands the
--      address straight to the printer and records the card as mailed, which erases the address exactly as a
--      moderator's "mailed" button does. A request that fails twice stays in the moderators' queue.
--   3. Location check. A member can confirm their phone is in their neighborhood. Only the time of the check is
--      kept (never the coordinates), it shows as "Location checked" for 30 days, and it never counts as verified.

alter table neighborhood.members add column located_at timestamptz;
alter table neighborhood.invites add column vouches boolean not null default false;
alter table neighborhood.residency_checks add column auto_attempts integer not null default 0, add column claimed_at timestamptz;

create function neighborhood.dispatch24(op text,d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  me neighborhood.members%rowtype;
  target uuid;
  inv neighborhood.invites%rowtype;
  inviter neighborhood.members%rowtype;
  code_text text;
  had_member boolean;
  result jsonb;
  vouched boolean := false;
  received integer;
  here neighborhood.areas%rowtype;
  lat double precision;
  lng double precision;
  invited_email text;
begin
  if op not in ('bootstrap','profile','join','invite_info','create_member_invite','my_invites','revoke_my_invite','confirm_location') then
    return neighborhood.dispatch23(op,d);
  end if;

  if op = 'bootstrap' then
    result := neighborhood.dispatch23(op,d);
    return result || jsonb_build_object('located',coalesce((select m.located_at > now() - interval '30 days' from neighborhood.members m where m.id = actor),false));
  elsif op = 'profile' then
    result := neighborhood.dispatch23(op,d);
    target := coalesce(nullif(d->>'id','')::uuid,actor);
    return result || jsonb_build_object('located',coalesce((select m.located_at > now() - interval '30 days' from neighborhood.members m
      where m.id = target and m.verified_at is null),false));
  elsif op = 'invite_info' then
    result := neighborhood.dispatch23(op,d);
    code_text := upper(btrim(coalesce(d->>'invite','')));
    select * into inv from neighborhood.invites i where i.code = code_text and i.vouches;
    if found and (result->>'valid')::boolean then
      return result || jsonb_build_object('inviter',(select split_part(m.name,' ',1) from neighborhood.members m where m.id = inv.created_by));
    end if;
    return result;
  elsif op = 'join' then
    had_member := exists(select 1 from neighborhood.members m where m.id = actor);
    result := neighborhood.dispatch23(op,d);
    code_text := upper(btrim(coalesce(d->>'invite','')));
    if had_member or code_text = '' then return result; end if;
    select * into inv from neighborhood.invites i where i.code = code_text and i.vouches and i.max_uses = 1
      and exists(select 1 from neighborhood.invite_uses u where u.invite_id = i.id and u.user_id = actor);
    if not found then return result; end if;
    select * into me from neighborhood.members m where m.id = actor;
    select * into inviter from neighborhood.members m where m.id = inv.created_by and m.verified_at is not null and not m.sample;
    -- The invite still admits the person if any of these fail. It just doesn't count as a vouch.
    if me.id is not null and me.verified_at is null and inviter.id is not null and inviter.id <> me.id
        and neighborhood.same_or_bordering(inviter.area_id,me.area_id)
        and not exists(select 1 from neighborhood.vouches v where v.voucher_id = inviter.id and v.member_id = me.id)
        and (select count(*) from neighborhood.vouches v where v.voucher_id = inviter.id and v.created_at > now() - interval '30 days') < 5 then
      insert into neighborhood.vouches(voucher_id,member_id) values(inviter.id,me.id);
      insert into neighborhood.audit(actor,action,subject,details) values(inviter.id,'vouch',me.id,jsonb_build_object('via','invite'));
      received := (select count(*) from neighborhood.vouches v where v.member_id = me.id);
      vouched := true;
      if received >= 2 then perform neighborhood.mark_verified(me.id,'vouch'); end if;
    end if;
    return result || jsonb_build_object('invitedBy',case when vouched then split_part(inviter.name,' ',1) end,'vouched',vouched);
  end if;

  if actor is null or not exists (select 1 from auth.users u where u.id = actor and u.email_confirmed_at is not null) then
    raise exception 'Sign in with a confirmed email first.' using errcode = '42501';
  end if;
  if d is null or jsonb_typeof(d) <> 'object' or pg_column_size(d) > 20000 then
    raise exception 'Invalid request.' using errcode = '22023';
  end if;
  select * into me from neighborhood.members m where m.id = actor;
  if me.id is null then raise exception 'Choose your neighborhood first.' using errcode = '42501'; end if;

  case op
  when 'create_member_invite' then
    if me.verified_at is null or me.sample then raise exception 'Only verified neighbors can invite.' using errcode = '42501'; end if;
    perform neighborhood.limit_action(actor,op,10);
    if (select count(*) from neighborhood.invites i where i.created_by = actor and i.vouches and i.revoked_at is null and i.created_at > now() - interval '30 days') >= 3 then
      raise exception 'You can invite up to 3 neighbors every 30 days. An unused link can be withdrawn to free a place.';
    end if;
    invited_email := nullif(lower(btrim(coalesce(d->>'email',''))),'');
    insert into neighborhood.invites(code,created_by,note,email,area_id,max_uses,expires_at,vouches)
      values(translate(upper(substr(md5(gen_random_uuid()::text || clock_timestamp()::text),1,10)),'01','XY'),actor,
        nullif(left(btrim(coalesce(d->>'note','')),120),''),invited_email,me.area_id,1,now() + interval '14 days',true)
      returning * into inv;
    if invited_email is not null then
      insert into neighborhood.outbox(to_email,kind,payload) values(invited_email,'invite',
        jsonb_build_object('code',inv.code,'inviter',me.name,'area',(select a.name from neighborhood.areas a where a.id = me.area_id)));
    end if;
    insert into neighborhood.audit(actor,action,subject,details) values(actor,op,inv.id,jsonb_build_object('emailed',invited_email is not null));
    return jsonb_build_object('id',inv.id,'code',inv.code,'emailed',invited_email is not null);
  when 'my_invites' then
    return (select coalesce(jsonb_agg(jsonb_build_object('id',i.id,'code',i.code,'note',i.note,'expires_at',i.expires_at,
      'used',i.uses > 0,'revoked',i.revoked_at is not null,'created_at',i.created_at) order by i.created_at desc),'[]'::jsonb)
      from (select * from neighborhood.invites x where x.created_by = actor and x.vouches order by x.created_at desc limit 10) i);
  when 'revoke_my_invite' then
    update neighborhood.invites set revoked_at = now()
      where id = nullif(d->>'id','')::uuid and created_by = actor and vouches and uses = 0 and revoked_at is null;
    if not found then raise exception 'Invite unavailable.' using errcode = '42501'; end if;
    return jsonb_build_object('ok',true);
  when 'confirm_location' then
    perform neighborhood.limit_action(actor,op,10);
    if me.verified_at is not null then return jsonb_build_object('ok',true,'message','You are already verified.'); end if;
    if jsonb_typeof(d->'lat') <> 'number' or jsonb_typeof(d->'lng') <> 'number' then raise exception 'Location unavailable.'; end if;
    lat := (d->>'lat')::double precision;
    lng := (d->>'lng')::double precision;
    if lat not between -90 and 90 or lng not between -180 and 180 then raise exception 'Location unavailable.'; end if;
    select * into here from neighborhood.areas a where a.id = me.area_id;
    -- Roughly 8 km from the middle of the neighborhood, using flat-earth distances good for Northeast Ohio.
    if here.lat is null or sqrt(power((lat - here.lat) * 111.0,2) + power((lng - here.lng) * 83.4,2)) > 8 then
      return jsonb_build_object('ok',false,'message','Your phone doesn’t seem to be in '||here.name||' right now. Try again from home, or use a postcard or neighbors.');
    end if;
    update neighborhood.members set located_at = now() where id = actor;
    return jsonb_build_object('ok',true);
  end case;
  return neighborhood.dispatch23(op,d);
end
$$;

-- Server-only postcard queue, called with the backend key. 'claim' hands out up to 5 waiting requests with the
-- address and code and counts the attempt; 'done' records the card as mailed (erasing both) when the printer took it.
create function neighborhood.postcards(d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  rc neighborhood.residency_checks%rowtype;
  batch jsonb;
begin
  if d->>'op' = 'claim' then
    with taken as (
      update neighborhood.residency_checks r set claimed_at = now(),auto_attempts = r.auto_attempts + 1
        where r.member_id in (
          select c.member_id from neighborhood.residency_checks c
          where c.status = 'pending' and c.auto_attempts < 2 and (c.claimed_at is null or c.claimed_at < now() - interval '10 minutes')
          order by c.created_at limit least(greatest(coalesce((d->>'limit')::integer,5),1),10) for update skip locked)
        returning r.member_id,r.address,r.code,r.auto_attempts)
    select coalesce(jsonb_agg(jsonb_build_object('id',t.member_id,'address',t.address,'code',t.code,'attempt',t.auto_attempts)),'[]'::jsonb)
      into batch from taken t;
    return batch;
  elsif d->>'op' = 'done' then
    if (d->>'ok')::boolean is not true then return jsonb_build_object('ok',false); end if;
    select * into rc from neighborhood.residency_checks r where r.member_id = (d->>'id')::uuid and r.status = 'pending' for update;
    if not found then return jsonb_build_object('ok',false); end if;
    update neighborhood.residency_checks set status = 'mailed',code_hash = neighborhood.residency_hash(rc.member_id,rc.code),
      address = null,code = null,mailed_at = now() where member_id = rc.member_id;
    perform neighborhood.notify(rc.member_id,null,'residency',null,null,null);
    insert into neighborhood.audit(actor,action,subject,details) values(null,'decide_residency',rc.member_id,jsonb_build_object('outcome','mailed','auto',true));
    return jsonb_build_object('ok',true);
  end if;
  raise exception 'Unknown operation.' using errcode = '22023';
end
$$;
create function public.neighborhood_postcards(d jsonb) returns jsonb
language sql security invoker set search_path = '' as $$ select neighborhood.postcards(d) $$;

revoke all on all tables in schema neighborhood from public, anon, authenticated, service_role;
revoke all on function neighborhood.dispatch24(text,jsonb),neighborhood.postcards(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.neighborhood_postcards(jsonb) from public, anon, authenticated, service_role;
grant execute on function neighborhood.dispatch24(text,jsonb) to authenticated;
grant execute on function neighborhood.postcards(jsonb) to service_role;
grant execute on function public.neighborhood_postcards(jsonb) to service_role;
create or replace function public.neighborhood_app(op text,d jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select case when op = 'map' then neighborhood.map_summary() else neighborhood.dispatch24(op,d) end
$$;
commit;
