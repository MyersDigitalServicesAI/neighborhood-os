import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase, fixtures, rpc, actors, postcards } from './db.js';
import { parseAddress, sendPostcards } from '../server/postcards.js';

let db;
const call = (who,op,data) => rpc(db,actors[who] ?? who,op,data);
const verify = (who,via = 'postcard') => db.query('update neighborhood.members set verified_at = now(),verified_via = $2 where id = $1',[actors[who] ?? who,via]);
const newUser = async (n,email,admitted = false) => {
  const id = '00000000-0000-4000-a000-0000000001'+String(n).padStart(2,'0');
  await db.query("insert into auth.users(id,email_confirmed_at,email) values($1,now(),$2)",[id,email]);
  if (admitted) await db.query('insert into neighborhood.pilot_access(user_id) values($1) on conflict do nothing',[id]);
  return id;
};

before(async()=>{
  db = await initDatabase();
  await fixtures(db);
  await db.query('update neighborhood.launch_settings set public_enrollment = false');
});
after(async()=>{ await db?.close(); });

test('a neighbor invite counts as one vouch, and a second finishes verification',async()=>{
  await assert.rejects(call('luis','create_member_invite',{}),/Only verified neighbors/);
  await verify('ava'); await verify('jamal');
  const area = (await call('ava','bootstrap')).member.area_id;
  const made = await call('ava','create_member_invite',{note:'Sam'});
  assert.match(made.code,/^[A-Z0-9]{10}$/);
  assert.equal((await call('ava','my_invites')).length,1);
  const info = await rpc(db,await newUser(1,'sam@neighborhood.test'),'invite_info',{invite:made.code});
  assert.equal(info.valid,true);
  const sam = await newUser(2,'sam2@neighborhood.test');
  const joined = await rpc(db,sam,'join',{name:'Sam S.',attest:true,area,invite:made.code});
  assert.equal(joined.vouched,true);
  const boot = await rpc(db,sam,'bootstrap');
  assert.equal(boot.vouches,1);
  assert.equal(boot.member.verified_at,null,'one vouch is not enough');
  await call('jamal','vouch',{id:sam});
  assert.equal((await rpc(db,sam,'bootstrap')).verifiedVia,'vouch');
});

test('invites are capped, withdrawable, and only vouch for single-use member links',async()=>{
  await call('ava','create_member_invite',{});
  const last = await call('ava','create_member_invite',{});
  await assert.rejects(call('ava','create_member_invite',{}),/up to 3 neighbors/);
  const invites = await call('ava','my_invites');
  const unused = invites.find((i)=>i.code === last.code);
  await call('ava','revoke_my_invite',{id:unused.id});
  assert.ok(await call('ava','create_member_invite',{}),'withdrawing an unused link frees a place');
});

test('an admin invite admits without vouching',async()=>{
  const code = await db.query("insert into neighborhood.invites(code,created_by,max_uses,expires_at) values('ABCDEFGHJK',$1,1,now()+interval '3 days') returning code",[actors.ava]);
  const id = await newUser(3,'plain@neighborhood.test');
  const area = (await call('ava','bootstrap')).member.area_id;
  const joined = await rpc(db,id,'join',{name:'Pat P.',attest:true,area,invite:code.rows[0].code});
  assert.ok(!joined.vouched);
});

test('location check stores only a time, rejects far-away phones, and is not verification',async()=>{
  const a = (await db.query("select lat,lng from neighborhood.areas where id = (select area_id from neighborhood.members where id = $1)",[actors.luis])).rows[0];
  const far = await call('luis','confirm_location',{lat:a.lat + 1,lng:a.lng});
  assert.equal(far.ok,false);
  assert.equal((await call('luis','bootstrap')).located,false);
  assert.deepEqual(await call('luis','confirm_location',{lat:a.lat,lng:a.lng}),{ok:true});
  const boot = await call('luis','bootstrap');
  assert.equal(boot.located,true);
  assert.equal(boot.member.verified_at,null);
  assert.equal((await call('ava','profile',{id:actors.luis})).located,true);
  await assert.rejects(call('luis','confirm_location',{lat:'x',lng:1}),/Location unavailable/);
});

test('addresses are parsed for the printer, and anything odd stays with moderators',()=>{
  assert.deepEqual(parseAddress('4200 Pearl Rd, Cleveland, 44109'),{address_line1:'4200 Pearl Rd',address_city:'Cleveland',address_state:'OH',address_zip:'44109'});
  assert.equal(parseAddress('4200 Pearl Rd, Cleveland, OH 44109-1234').address_zip,'44109');
  assert.equal(parseAddress('4200 Pearl Rd, Buffalo, NY 14201'),null);
  assert.equal(parseAddress('by the big tree'),null);
});

test('automatic postcards erase the address once the printer accepts the card, and failures stay for moderators',async()=>{
  await db.query("insert into neighborhood.residency_checks(member_id,address,code) values($1,'4200 Pearl Rd, Cleveland, 44109','ABC123')",[actors.luis]);
  const database = { postcards:(d)=>postcards(db,d) };
  const sent = [];
  const lob = { enabled:true,send:async(item)=>{ sent.push(item); return false; } };
  assert.deepEqual(await sendPostcards(database,lob,{budget:1000,limit:1}),{mailed:0,failed:1});
  assert.equal((await db.query("select count(*)::int n from neighborhood.residency_checks where status = 'pending'")).rows[0].n,1,'a failed card stays pending');
  lob.send = async(item)=>{ sent.push(item); return true; };
  await db.query("update neighborhood.residency_checks set claimed_at = now() - interval '1 hour'");
  assert.deepEqual(await sendPostcards(database,lob,{budget:1000,limit:1}),{mailed:1,failed:0});
  const row = (await db.query('select * from neighborhood.residency_checks')).rows[0];
  assert.deepEqual([row.status,row.address,row.code],['mailed',null,null]);
  assert.equal(sent.at(-1).code,'ABC123');
  assert.equal((await postcards(db,{op:'claim',limit:5})).length,0);
});

test('a card that fails twice is left for a moderator',async()=>{
  await db.query('delete from neighborhood.residency_checks');
  await db.query("insert into neighborhood.residency_checks(member_id,address,code) values($1,'1 Odd Place, Nowhere','ZZZ999')",[actors.luis]);
  for (let i = 0; i < 2; i++) {
    await db.query("update neighborhood.residency_checks set claimed_at = null");
    assert.equal((await postcards(db,{op:'claim',limit:5})).length,1);
  }
  await db.query("update neighborhood.residency_checks set claimed_at = null");
  assert.equal((await postcards(db,{op:'claim',limit:5})).length,0);
});
