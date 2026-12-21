"use strict";
const {createHash}=require("node:crypto");
const express=require("express");

const sections=new Set(["bank","kgd","salary","tax","invoices","library","contracts","journal","reconciliation"]);
const calendar=new Intl.DateTimeFormat("sv-SE",{timeZone:"Asia/Almaty"});
const dayOf=now=>Date.parse(calendar.format(now)+"T00:00:00Z")/86400000;
const ONLINE_MS=60000, MAX_ACTIVE=10000, MAX_HISTORY=100000;

// The single API process owns live presence. Only the latest visit day survives a restart.
function createCounter(storage, clock=Date.now){
  const active=new Map(), days=new Map();
  let loaded=false, dirty=false, writing=false, etag=null, lastPruned;
  function prune(now){
    for(const [key,visit] of active)if(now-visit.time>=ONLINE_MS)active.delete(key);
    const today=dayOf(now);
    if(today===lastPruned)return;
    lastPruned=today;
    for(const [key,day] of days)if(today-day>=30){days.delete(key);dirty=true;}
  }
  function visit(body){
    if(typeof body!=="string")return 400;
    const match=/^([0-9a-f]{32})\.([a-z]{1,16})$/.exec(body);
    if(!match||!sections.has(match[2]))return 400;
    const key=createHash("sha256").update(match[1]).digest("hex");
    if((active.size>=MAX_ACTIVE&&!active.has(key))||(days.size>=MAX_HISTORY&&!days.has(key)))return 429;
    const now=clock(), day=dayOf(now);
    active.set(key,{time:now,section:match[2]});
    if(days.get(key)!==day){days.set(key,day);dirty=true;}
    return 204;
  }
  async function sync(){
    if(writing)return;
    writing=true;
    try{
      prune(clock());
      if(!loaded){
        const saved=await storage.read();
        if(!Array.isArray(saved.days)||saved.days.length>MAX_HISTORY||
           !saved.days.every(row=>Array.isArray(row)&&row.length===2&&/^[0-9a-f]{64}$/.test(row[0])&&Number.isSafeInteger(row[1])))
          throw Error("Invalid visitor history");
        // Preserve visits that arrived while storage was unavailable or loading.
        for(const [key,day] of saved.days)days.set(key,Math.max(days.get(key)??0,day));
        etag=saved.etag;
        loaded=true;
        lastPruned=undefined;
        prune(clock());
      }
      if(dirty){
        dirty=false;
        etag=await storage.write([...days],etag);
      }
    }catch{
      // Read and merge again before retrying. Never overwrite unread history.
      loaded=false;
      dirty=true;
      console.warn("Visitor history temporarily unavailable");
    }finally{writing=false;}
  }
  function snapshot(){
    const now=clock(), today=dayOf(now);
    prune(now);
    const bySection={};
    for(const {section} of active.values())bySection[section]=(bySection[section]||0)+1;
    const history={today:0,week:0,month:0};
    for(const day of days.values()){
      const age=today-day;
      if(age===0)history.today++;
      if(age>=0&&age<7)history.week++;
      if(age>=0&&age<30)history.month++;
    }
    return {now,online:active.size,bySection,history:loaded?history:null};
  }
  return {visit,snapshot,sync};
}

function mount(app,adminAuth,origins,storage){
  const counter=createCounter(storage);
  void counter.sync();
  setInterval(counter.sync,20000).unref();
  app.post("/api/visit",(req,res,next)=>{
    const origin=req.get("Origin");
    if(!origins.has(origin))return res.sendStatus(403);
    res.set({"Access-Control-Allow-Origin":origin,"Cache-Control":"no-store"});
    res.vary("Origin");
    next();
  },express.text({type:"text/plain",limit:64,inflate:false}),
  (req,res)=>res.sendStatus(counter.visit(req.body)),
  (error,_req,res,_next)=>res.sendStatus(error.status===413?413:400));
  app.get("/api/admin/visitors",adminAuth,(_req,res)=>res.json(counter.snapshot()));
  return counter;
}

module.exports={mount,createCounter};
