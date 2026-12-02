import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {PGlite} from '@electric-sql/pglite'
import {schedule,profile,validDate} from '../lib/study.js'
test('SQL real: cuotas por cuenta, privilegios y borrado en cascada',async()=>{
 const pg=new PGlite(),a='00000000-0000-4000-8000-000000000001',b='00000000-0000-4000-8000-000000000002'
 try{
 await pg.exec('create schema auth;create table auth.users(id uuid primary key);create role anon;create role authenticated;create role service_role bypassrls;')
 for(const file of ['schema.sql','billing-extra.sql'])await pg.exec(await readFile(file,'utf8'))
 await pg.query('insert into auth.users values ($1),($2)',[a,b])
 await pg.exec('set role service_role')
 const reserve=async id=>(await pg.query('select public.reserve_usage($1) as ok',[id])).rows[0].ok
 const results=await Promise.all(Array.from({length:8},()=>reserve(a)))
 assert.equal(results.filter(Boolean).length,5);assert.equal(await reserve(b),true)
 await pg.query("insert into public.billing(user_id,status) values($1,'active')",[a]);assert.equal(await reserve(a),true)
 await pg.query('insert into public.profiles values ($1,$2)',[a,JSON.stringify(profile({subjects:['Física']}))])
 assert.deepEqual((await pg.query('select data from public.profiles where id=$1',[a])).rows[0].data.subjects,['Física'])
 await pg.exec('set role authenticated')
 await assert.rejects(pg.query('select * from public.profiles'),/permission denied/)
 await assert.rejects(pg.query('select public.reserve_usage($1)',[a]),/permission denied/)
 await pg.exec('reset role');await pg.query('delete from auth.users where id=$1',[a])
 assert.equal((await pg.query('select * from public.profiles')).rows.length,0)
 assert.deepEqual((await pg.query('select user_id from public.usage')).rows,[{user_id:b}])
 }finally{await pg.close()}
})
test('El plan respeta la fecha, los descansos y el presupuesto semanal',()=>{
 const p=profile({subjects:['Física','Historia'],confidence:{Física:1,Historia:4},hours:3})
 const tasks=schedule(p,'2027-01-01');assert.equal(tasks[0].subject,'Física')
 assert.ok(tasks.reduce((s,t)=>s+t.minutes+5,0)<=180);assert.ok(tasks.every(t=>t.day<='2027-01-07'))
 assert.ok(schedule({...p,exam:'2027-01-03'},'2027-01-01').every(t=>t.day<'2027-01-03'))
 assert.deepEqual(schedule({...p,exam:'2027-01-01'},'2027-01-01'),[])
 assert.equal(validDate('2027-02-31'),false)
})
