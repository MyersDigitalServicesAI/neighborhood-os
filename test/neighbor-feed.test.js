import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, fixtures, rpc, actors } from './db.js';

let db;
const call = (who,op,data) => rpc(db,actors[who] ?? who,op,data);
const titles = async (who,data) => (await call(who,'feed',data)).map((p)=>p.title);

before(async()=>{ db = await initDatabase(); await fixtures(db); });
after(async()=>{ await db?.close(); });

test('the main feed shows only what neighbors write, and events stay on the Events page',async()=>{
  await call('ava','create_post',{kind:'discussion',title:'Best pierogi nearby?',body:'Looking for a good spot this weekend.'});
  const event = await call('ava','create_post',{kind:'event',title:'Block party',body:'Bring a dish.',when:new Date(Date.now()+86400000).toISOString(),place:'Memphis Ave',category:'community'});
  await db.query("insert into neighborhood.posts(author_id,area_id,kind,reach,title,body,source_url) values($1,'old-brooklyn','discussion','members','Imported library notice','From a feed.','https://example.org/notice')",[actors.rina]);

  for (const scope of ['','nearby','region']) {
    const seen = await titles('ava',{scope});
    assert.ok(seen.includes('Best pierogi nearby?'),'neighbor posts show ('+scope+')');
    assert.ok(!seen.includes('Block party'),'events stay out of the feed ('+scope+')');
    assert.ok(!seen.includes('Imported library notice'),'imported posts stay out ('+scope+')');
  }
  assert.ok((await titles('ava',{kind:'event'})).includes('Block party'),'a direct request for events still works');
  assert.ok((await call('ava','events',{})).events.some((e)=>e.id===event.id),'the Events page lists it');
});
