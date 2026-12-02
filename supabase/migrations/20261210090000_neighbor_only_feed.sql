begin;

-- Runs after 20261209100000_owner_role_guard.sql, which defines dispatch22.
-- The main feed is now only what neighbors post.
--   * The unfiltered feed leaves out events (posted by neighbors or imported) and anything imported from outside Nabora.
--     Events live in the Neighborhood guide and on the Events page instead. Choosing a post type, a profile, or the
--     safety-alert strip works as before.
--   * The daily "Today across Cleveland" roundup stops posting, and any roundup still pinned comes down. The guide's
--     events section and the Events page cover the same ground.
create function neighborhood.dispatch23(op text,d jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
  me neighborhood.members%rowtype;
  scope text;
  cursor_time timestamptz;
  cursor_id uuid;
begin
  if op = 'feed' and jsonb_typeof(d) = 'object' and nullif(d->>'kind','') is null and nullif(d->>'author','') is null then
    select * into me from neighborhood.members m where m.id = actor;
    if me.id is null or not exists(select 1 from auth.users u where u.id = actor and u.email_confirmed_at is not null) then
      return neighborhood.dispatch22(op,d);
    end if;
    scope := coalesce(nullif(d->>'scope',''),'area');
    cursor_time := coalesce(nullif(d->>'before','')::timestamptz,'infinity'::timestamptz);
    cursor_id := coalesce(nullif(d->>'cursor','')::uuid,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid);
    return (select coalesce(jsonb_agg(neighborhood.post_json(f,actor) order by f.created_at desc,f.id desc),'[]'::jsonb) from (
      select f.* from neighborhood.posts f
      where f.removed_at is null and (f.created_at,f.id) < (cursor_time,cursor_id)
        and f.kind <> 'event' and f.source_url is null
        and case when scope = 'region' then neighborhood.visible(f,me.area_id)
              when scope = 'nearby' then f.area_id = me.area_id or (f.reach <> 'area'
                and exists(select 1 from neighborhood.area_links l where l.area_id = me.area_id and l.nearby_id = f.area_id))
              else f.area_id = me.area_id end
        and (nullif(d->>'fresh','') is null or (not f.closed and f.created_at > now() - interval '48 hours'))
        and not exists(select 1 from neighborhood.blocks k where k.owner_id = actor and k.blocked_id = f.author_id)
      order by f.created_at desc,f.id desc limit 25
    ) f);
  end if;
  return neighborhood.dispatch22(op,d);
end
$$;

-- Roundups already pinned come down now.
update neighborhood.posts p set pinned_until = now()
  where p.source_url like 'https://nabora.us/#events?day=%' and neighborhood.pinned_now(p);

-- The daily job keeps running but no longer posts: it only takes down any roundup left pinned.
create or replace function neighborhood.daily_roundup() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update neighborhood.posts p set pinned_until = now() where p.source_url like 'https://nabora.us/#events?day=%' and neighborhood.pinned_now(p);
  return jsonb_build_object('roundup','retired');
end
$$;

revoke all on all tables in schema neighborhood from public, anon, authenticated, service_role;
revoke all on function neighborhood.dispatch23(text,jsonb),neighborhood.dispatch22(text,jsonb),neighborhood.daily_roundup()
  from public, anon, authenticated, service_role;
grant execute on function neighborhood.dispatch23(text,jsonb) to authenticated;
grant execute on function neighborhood.daily_roundup() to service_role;
create or replace function public.neighborhood_app(op text,d jsonb default '{}'::jsonb) returns jsonb
language sql security invoker set search_path = '' as $$
  select case when op = 'map' then neighborhood.map_summary() else neighborhood.dispatch23(op,d) end
$$;
commit;
