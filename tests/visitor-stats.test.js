"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const {once}=require("node:events");
const express=require("express");
const {createCounter,mount}=require("../visitor-stats");

const a="a".repeat(32), b="b".repeat(32), c="c".repeat(32);
const minute=60000, day=minute*1440;
function memory(){
  return {
    days:[],etag:null,writes:0,
    async read(){return {days:this.days,etag:this.etag};},
    async write(days,etag){
      assert.equal(etag,this.etag);
      this.days=days;
      return this.etag=String(++this.writes);
    }
  };
}

test("one count for repeated tabs, last section wins and idle visitors expire",async()=>{
  let now=Date.parse("2026-12-21T13:00:00Z");
  const counter=createCounter(memory(),()=>now);
  await counter.sync();
  assert.equal(counter.visit(a+".bank"),204);
  counter.visit(b+".bank");
  now+=20000;
  counter.visit(a+".kgd");
  counter.visit(a+".kgd");
  assert.deepEqual(counter.snapshot(),{now,online:2,bySection:{bank:1,kgd:1},history:{today:2,week:2,month:2}});
  now+=40000;
  assert.deepEqual(counter.snapshot().bySection,{kgd:1});
  now+=20000;
  assert.equal(counter.snapshot().online,0);
  assert.equal(counter.snapshot().history.today,2);
});

test("unique 1, 7 and 30 day windows roll at midnight in Astana, including a year boundary",async()=>{
  const storage=memory();
  let now=Date.parse("2026-12-31T18:59:59Z");
  const counter=createCounter(storage,()=>now);
  await counter.sync();
  counter.visit(a+".salary");
  counter.visit(b+".contracts");
  now+=1000;
  // A browser can still be live across midnight, before its first visit of the new day.
  assert.equal(counter.snapshot().online,2);
  assert.equal(counter.snapshot().history.today,0);
  counter.visit(a+".bank");
  counter.visit(c+".journal");
  assert.deepEqual(counter.snapshot().history,{today:2,week:3,month:3});
  now+=6*day;
  assert.deepEqual(counter.snapshot().history,{today:0,week:2,month:3});
  now+=23*day;
  assert.deepEqual(counter.snapshot().history,{today:0,week:0,month:2});
  now+=day;
  await counter.sync();
  assert.deepEqual(storage.days,[]);
});

test("restart restores only last days, never browser IDs, pages or live sessions",async()=>{
  const storage=memory(), counter=createCounter(storage);
  await counter.sync();
  counter.visit(a+".invoices");
  await counter.sync();
  counter.visit(a+".bank");
  await counter.sync();
  assert.equal(storage.writes,1);
  assert.equal(storage.days.length,1);
  assert.match(storage.days[0][0],/^[a-f0-9]{64}$/);
  assert.ok(Number.isInteger(storage.days[0][1]));
  assert.doesNotMatch(JSON.stringify(storage.days),new RegExp(a+"|bank|invoices"));
  const next=createCounter(storage);
  await next.sync();
  assert.equal(next.snapshot().online,0);
  next.visit(a+".salary");
  next.visit(b+".tax");
  await next.sync();
  assert.deepEqual(next.snapshot().history,{today:2,week:2,month:2});
  assert.equal(storage.writes,2);
});

test("failed read does not overwrite history and retries include new visits",async()=>{
  const storage=memory(), previous=createCounter(storage);
  previous.visit(a+".bank");
  await previous.sync();
  const current=createCounter(storage), read=storage.read;
  storage.read=async()=>{throw Error("offline");};
  current.visit(b+".library");
  await current.sync();
  assert.equal(current.snapshot().history,null);
  assert.equal(current.snapshot().online,1);
  assert.equal(storage.writes,1);
  storage.read=read;
  await current.sync();
  assert.equal(current.snapshot().history.today,2);
  assert.equal(storage.days.length,2);
});

test("two deployments merge after a conditional write conflict",async()=>{
  const storage=memory(), old=createCounter(storage), fresh=createCounter(storage);
  await Promise.all([old.sync(),fresh.sync()]);
  old.visit(a+".bank");
  fresh.visit(b+".salary");
  await old.sync();
  await fresh.sync();
  assert.equal(fresh.snapshot().history,null);
  await fresh.sync();
  assert.equal(fresh.snapshot().history.today,2);
  assert.equal(storage.days.length,2);
});

test("public visit returns no statistics, admin totals require a session and contain no IDs",async t=>{
  const app=express(), origin="https://stoldom.site";
  const auth=(req,res,next)=>req.get("Authorization")==="Bearer test-session"?next():res.sendStatus(401);
  mount(app,auth,new Set([origin]),memory());
  const server=app.listen(0,"127.0.0.1");
  t.after(()=>server.close());
  await once(server,"listening");
  const base="http://127.0.0.1:"+server.address().port+"/api/";
  const send=(body,site=origin)=>fetch(base+"visit",{method:"POST",body,headers:{Origin:site}});
  assert.equal((await send(a+".bank","https://example.org")).status,403);
  assert.equal((await send("invalid")).status,400);
  assert.equal((await send(a+".unsupported")).status,400);
  assert.equal((await send(a+".bank.extra")).status,400);
  assert.equal((await send("0".repeat(65))).status,413);
  const accepted=await send(a+".bank");
  assert.equal(accepted.status,204);
  assert.equal(accepted.headers.get("access-control-allow-origin"),origin);
  assert.equal(await accepted.text(),"");
  assert.equal((await fetch(base+"admin/visitors")).status,401);
  const data=await (await fetch(base+"admin/visitors",{headers:{Authorization:"Bearer test-session"}})).json();
  assert.deepEqual(data,{now:data.now,online:1,bySection:{bank:1},history:{today:1,week:1,month:1}});
});
