// Runs on a real local PostgreSQL engine (PGlite) with synthetic Supabase role/schema fixtures.
// It does not emulate SMTP, JWT validation, or the hosted Storage HTTP service.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
const db=new PGlite();
await db.exec(`
create role anon; create role authenticated; create role supabase_auth_admin;
create schema auth; create schema storage;
create table auth.users (id uuid primary key,email text,email_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
create table storage.buckets(id text primary key,name text,public boolean);
create table storage.objects(bucket_id text,name text,primary key(bucket_id,name));
alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;
grant select,insert,update,delete on storage.objects to anon,authenticated;
`);
await db.exec(fs.readFileSync(new URL('../migrations/202612120001_campus_access.sql',import.meta.url),'utf8'));
const campus='10000000-0000-4000-8000-000000000001', admin='10000000-0000-4000-8000-000000000002',
 external='10000000-0000-4000-8000-000000000003', unverified='10000000-0000-4000-8000-000000000004';
await db.query('insert into auth.users values ($1,$2,now()),($3,$4,now()),($5,$6,now()),($7,$8,null)',
 [campus,'student@m.fudan.edu.cn',admin,'admin@fudan.edu.cn',external,'person@example.com',unverified,'unverified@m.fudan.edu.cn']);
await db.query('insert into campus_private.admins values ($1)',[admin]);
await db.exec(`insert into public.campus_resources(title,object_key,filename,published)
values ('Approved demo','approved','demo.enc',true),('Draft demo','draft','draft.enc',false);
insert into storage.objects values ('campus-resources','approved'),('campus-resources','draft'),('campus-resources','unregistered');`);
const role=async (r,id='')=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role '+r);};
const result=async sql=>(await db.query(sql)).rows;
await role('supabase_auth_admin');
for (const email of ['abc@m.fudan.edu.cn','abc@fudan.edu.cn','abc@M.FUDAN.EDU.CN']) {
 const x=await db.query('select public.campus_signup_hook($1::jsonb) as decision',[JSON.stringify({user:{email,app_metadata:{provider:'email'}}})]);
 assert.deepEqual(x.rows[0].decision,{});
}
for(const email of ['abc@example.com','abc@m.fudan.edu.cn.example.com','abc@fudan.edu.cn@other.com','abc@fudan.edu.cn ','@fudan.edu.cn']){
 const x=await db.query('select public.campus_signup_hook($1::jsonb) as decision',[JSON.stringify({user:{email,app_metadata:{provider:'email'}}})]);
 assert.equal(x.rows[0].decision.error.http_code,403);
}
await role('anon');
await assert.rejects(()=>db.query('select * from public.campus_resources'),/permission denied/);
assert.equal((await result('select * from storage.objects')).length,0);
await role('authenticated',campus);
assert.equal((await result('select public.campus_current_role() as role'))[0].role,'campus');
assert.deepEqual((await result('select title from public.campus_resources')).map(x=>x.title),['Approved demo']);
assert.deepEqual((await result('select name from storage.objects')).map(x=>x.name),['approved']);
assert.equal((await result("update public.campus_resources set published=true where title='Draft demo' returning id")).length,0);
await assert.rejects(()=>db.query("insert into public.campus_resources(title,object_key,filename) values ('x','x','x')"),/row-level security/);
await assert.rejects(()=>db.query('select * from campus_private.admins'),/permission denied/);
for(const id of [external,unverified]){
 await role('authenticated',id);
 assert.equal((await result('select public.campus_current_role() as role'))[0].role,'visitor');
 assert.equal((await result('select * from public.campus_resources')).length,0);
 assert.equal((await result('select * from storage.objects')).length,0);
}
await role('authenticated',admin);
assert.equal((await result('select public.campus_current_role() as role'))[0].role,'admin');
assert.equal((await result('select * from public.campus_resources')).length,2);
assert.equal((await result('select * from storage.objects')).length,3);
assert.equal((await result("update public.campus_resources set published=false where title='Approved demo' returning id")).length,1);
await role('authenticated',campus);
assert.equal((await result('select * from public.campus_resources')).length,0);
assert.equal((await result('select * from storage.objects')).length,0);
await db.exec('reset role');await db.query('delete from campus_private.admins where user_id=$1',[admin]);
await role('authenticated',admin);
assert.equal((await result('select public.campus_current_role() as role'))[0].role,'campus');
assert.equal((await result('select * from public.campus_resources')).length,0);
await db.close();
console.log('PASS: real PostgreSQL policy execution, campus domain hook, visitor/campus/admin, draft visibility and revocation (synthetic fixture).');
