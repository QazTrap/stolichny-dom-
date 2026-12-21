"use strict";
const {createHash,createHmac,randomUUID}=require("node:crypto");
const {Readable}=require("node:stream");
const {pipeline}=require("node:stream/promises");
const express=require("express");
const LIMIT=9000000000, PART=8*1024*1024, ROOT="stoldom-library-v1/", INDEX=ROOT+"index.json";
const sha=x=>createHash("sha256").update(x).digest("hex");
const hmac=(k,x)=>createHmac("sha256",k).update(x).digest();
const enc=x=>encodeURIComponent(x).replace(/[!'()*]/g,c=>"%"+c.charCodeAt(0).toString(16).toUpperCase());
const decodeXml=s=>s.replace(/&(?:amp|lt|gt|quot|apos);/g,v=>({"&amp;":"&","&lt;":"<","&gt;":">","&quot;":'"',"&apos;":"'"}[v]));
const escapeXml=s=>String(s).replace(/[&<>"']/g,v=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[v]));
function config(){
 const {R2_ACCOUNT_ID:account,R2_ACCESS_KEY_ID:access,R2_SECRET_ACCESS_KEY:secret,R2_BUCKET_NAME:bucket}=process.env;
 if(!/^[a-f0-9]{32}$/i.test(account||"")||!access||!secret||! /^[a-z0-9][a-z0-9-]{1,62}$/.test(bucket||""))throw Object.assign(Error("R2 не настроено"),{status:503});
 return {account,access,secret,bucket};
}
async function s3(method,key,query={},body=Buffer.alloc(0),extra={},timeout=120000,custom=null){
 const {account,access,secret,bucket,region="auto",endpoint}=custom||config(),host=endpoint?new URL(endpoint).host:account+".r2.cloudflarestorage.com";
 const uri="/"+enc(bucket)+"/"+key.split("/").map(enc).join("/");
 const qs=Object.entries(query).map(([k,v])=>[enc(k),enc(String(v))]).sort((a,b)=>a[0]<b[0]?-1:a[0]>b[0]?1:a[1]<b[1]?-1:a[1]>b[1]?1:0).map(x=>x.join("=")).join("&");
 const date=new Date().toISOString().replace(/[:-]|\.\d{3}/g,""),day=date.slice(0,8),scope=day+"/"+region+"/s3/aws4_request";
 const headers={host,"x-amz-date":date,"x-amz-content-sha256":sha(body),...extra};
 const keys=Object.keys(headers).sort(),signed=keys.join(";"),canonical=keys.map(k=>k+":"+String(headers[k]).trim()+"\n").join("");
 const request=[method,uri,qs,canonical,signed,headers["x-amz-content-sha256"]].join("\n");
 const signing=hmac(hmac(hmac(hmac("AWS4"+secret,day),region),"s3"),"aws4_request");
 headers.authorization="AWS4-HMAC-SHA256 Credential="+access+"/"+scope+", SignedHeaders="+signed+", Signature="+hmac(signing,"AWS4-HMAC-SHA256\n"+date+"\n"+scope+"\n"+sha(request)).toString("hex");
 const response=await fetch("https://"+host+uri+(qs?"?"+qs:""),{method,headers,...(["PUT","POST"].includes(method)?{body}:{}),signal:AbortSignal.timeout(timeout),redirect:"error"});
 if(!response.ok&&response.status!==404){const xml=await response.text();const code=xml.match(/<Code>([A-Za-z0-9_]+)<\/Code>/)?.[1]||"Unknown";console.warn("R2 request failed",method,response.status,code);throw Object.assign(Error("R2 HTTP "+response.status+" ("+code+")"),{status:502});}return response;
}
async function load(){const r=await s3("GET",INDEX);if(r.status===404)return {files:[],pending:[]};const d=await r.json();if(!Array.isArray(d.files)||!Array.isArray(d.pending))throw Error("Индекс библиотеки повреждён");return d;}
async function save(d){const r=await s3("PUT",INDEX,{},Buffer.from(JSON.stringify(d)),{"content-type":"application/json"});if(!r.ok)throw Error("Не удалось сохранить индекс");await r.body?.cancel();}
let tail=Promise.resolve();
function locked(fn){const p=tail.then(fn);tail=p.catch(()=>{});return p;}
const key=id=>ROOT+"objects/"+id;
const used=d=>[...d.files,...d.pending].reduce((n,f)=>n+f.size,0);
function bad(msg,status=400){throw Object.assign(Error(msg),{status});}
function validPath(p){return typeof p==="string"&&p.length>0&&p.length<=2000&&p.split("/").every(x=>x&&x!=="."&&x!==".."&&!/[\x00-\x1f\\]/.test(x))&&/\.(pdf|xls|xlsx|xlsm|csv|doc|docx|txt|png|jpg|jpeg|webp|gif)$/i.test(p);}
function record(d,id){const f=d.files.find(f=>f.id===id);if(!f)bad("Файл не найден",404);return f;}
function pending(d,id){const f=d.pending.find(f=>f.id===id);if(!f)bad("Загрузка не найдена",404);return f;}
async function cleanup(d){let dirty=false;for(const f of [...d.pending])if(Date.now()-f.created>24*3600000){try{if(f.uploadId){const r=await s3("DELETE",key(f.id),{uploadId:f.uploadId});await r.body?.cancel();}const r=await s3("DELETE",key(f.id));await r.body?.cancel();d.pending=d.pending.filter(x=>x.id!==f.id);dirty=true;}catch{}}if(dirty)await save(d);}
module.exports=function(app,auth){
 const base="/api/admin/library";
 const route=(method,suffix,...handlers)=>app[method](base+suffix,auth,...handlers);
 const wrap=fn=>async(req,res)=>{try{await fn(req,res);}catch(e){if(!res.headersSent)res.status(e.status||502).json({error:e.status?e.message:"Ошибка облачного хранилища"});else res.destroy();}};
 route("get","",wrap(async(req,res)=>{const d=await locked(async()=>{const d=await load();await cleanup(d);return d;});res.json({files:d.files,used:used(d),limit:LIMIT,partSize:PART});}));
 route("post","/start",express.json({limit:"16kb"}),wrap(async(req,res)=>{const {path,size}=req.body||{};if(!validPath(path)||!Number.isSafeInteger(size)||size<0||size>LIMIT)bad("Недопустимый файл");const f=await locked(async()=>{const d=await load();await cleanup(d);if(used(d)+size>LIMIT)bad("Лимит библиотеки 9 ГБ",413);if([...d.files,...d.pending].some(x=>x.relativePath===path))bad("Файл с таким названием уже существует",409);const f={id:randomUUID(),name:path.split("/").pop(),relativePath:path,size,created:Date.now(),parts:[]};if(size>0){const r=await s3("POST",key(f.id),{uploads:""},Buffer.alloc(0),{"content-type":"application/octet-stream"});const xml=await r.text(),match=xml.match(/<UploadId>([^<]+)<\/UploadId>/);if(!match)throw Error("Multipart init");f.uploadId=decodeXml(match[1]);}d.pending.push(f);try{await save(d);}catch(e){if(f.uploadId)await s3("DELETE",key(f.id),{uploadId:f.uploadId}).catch(()=>{});throw e;}return f;});res.json({id:f.id,partSize:PART});}));
 route("post","/:id/part/:number",express.raw({type:"application/octet-stream",limit:PART}),wrap(async(req,res)=>{await locked(async()=>{const d=await load(),f=pending(d,req.params.id),n=Number(req.params.number),count=Math.ceil(f.size/PART);if(!Number.isInteger(n)||n<1||n>count||!Buffer.isBuffer(req.body)||req.body.length!==Math.min(PART,f.size-(n-1)*PART))bad("Некорректная часть файла");const r=await s3("PUT",key(f.id),{partNumber:n,uploadId:f.uploadId},req.body);if(!r.ok)throw Error("Upload part");const etag=r.headers.get("etag");await r.body?.cancel();if(!etag)throw Error("ETag");f.parts=f.parts.filter(p=>p.n!==n);f.parts.push({n,etag});await save(d);});res.json({ok:true});}));
 route("post","/:id/finish",wrap(async(req,res)=>{const f=await locked(async()=>{const d=await load(),existing=d.files.find(x=>x.id===req.params.id);if(existing)return existing;const f=pending(d,req.params.id);if(f.parts.length!==Math.ceil(f.size/PART))bad("Загружены не все части");const head=await s3("HEAD",key(f.id));if(head.status===404){if(f.size===0){const r=await s3("PUT",key(f.id));if(!r.ok)throw Error("Empty upload");await r.body?.cancel();}else{const xml="<CompleteMultipartUpload>"+f.parts.sort((a,b)=>a.n-b.n).map(p=>"<Part><PartNumber>"+p.n+"</PartNumber><ETag>"+escapeXml(p.etag)+"</ETag></Part>").join("")+"</CompleteMultipartUpload>";const r=await s3("POST",key(f.id),{uploadId:f.uploadId},Buffer.from(xml),{"content-type":"application/xml"});const result=await r.text();if(!r.ok||/<Error>/.test(result))throw Error("Multipart complete");}}else if(Number(head.headers.get("content-length"))!==f.size)throw Error("Size mismatch");const {parts,uploadId,...done}=f;d.pending=d.pending.filter(x=>x.id!==f.id);d.files.push(done);await save(d);return done;});res.json(f);}));
 route("post","/:id/abort",wrap(async(req,res)=>{await locked(async()=>{const d=await load(),f=d.pending.find(x=>x.id===req.params.id);if(!f)return;if(f.uploadId){const r=await s3("DELETE",key(f.id),{uploadId:f.uploadId});await r.body?.cancel();}const r=await s3("DELETE",key(f.id));await r.body?.cancel();d.pending=d.pending.filter(x=>x.id!==f.id);await save(d);});res.json({ok:true});}));
 route("post","/rename",express.json({limit:"1mb"}),wrap(async(req,res)=>{const changes=req.body?.changes;if(!Array.isArray(changes)||!changes.length)bad("Нет изменений");await locked(async()=>{const d=await load(),map=new Map();for(const x of changes){if(!validPath(x.path))bad("Некорректное имя");const f=record(d,x.id);if(f.name.split(".").pop().toLowerCase()!==x.path.split(".").pop().toLowerCase())bad("Нельзя менять расширение");map.set(x.id,x.path);}const paths=new Set(d.pending.map(x=>x.relativePath));for(const f of d.files){const p=map.get(f.id)||f.relativePath;if(paths.has(p))bad("Такое имя уже существует",409);paths.add(p);if(map.has(f.id)){f.relativePath=p;f.name=p.split("/").pop();}}await save(d);});res.json({ok:true});}));
 route("post","/delete",express.json({limit:"1mb"}),wrap(async(req,res)=>{const ids=req.body?.ids;if(!Array.isArray(ids)||!ids.length)bad("Нет файлов");await locked(async()=>{const d=await load();for(const id of new Set(ids)){const f=record(d,id);const r=await s3("DELETE",key(f.id));await r.body?.cancel();d.files=d.files.filter(x=>x.id!==id);await save(d);}});res.json({ok:true});}));
 route("get","/:id/content",wrap(async(req,res)=>{const f=record(await load(),req.params.id),r=await s3("GET",key(f.id));if(!r.ok)bad("Файл не найден",404);res.set({"Content-Type":"application/octet-stream","Content-Length":String(f.size),"Content-Disposition":"attachment; filename*=UTF-8''"+enc(f.name),"X-Content-Type-Options":"nosniff"});await pipeline(Readable.fromWeb(r.body),res);}));
};

/* Private session metadata; never exposed by the library listing. */
function sessionObject(id){if(!/^[a-f0-9]{64}$/.test(id))throw Error("Invalid session id");return "stoldom-auth-v1/"+id+".json";}
module.exports.sessions={
 async get(id){const r=await s3("GET",sessionObject(id),{},Buffer.alloc(0),{},10000);if(r.status===404){await r.body?.cancel();return null;}return r.json();},
 async put(id,data){const r=await s3("PUT",sessionObject(id),{},Buffer.from(JSON.stringify(data)),{"content-type":"application/json"},10000);if(!r.ok)throw Error("Session write failed");await r.body?.cancel();},
 async remove(id){const r=await s3("DELETE",sessionObject(id),{},Buffer.alloc(0),{},10000);await r.body?.cancel();if(!r.ok&&r.status!==404)throw Error("Session delete failed");}
};

// Only the latest day per anonymous digest. Never list this object among user files.
const VISITORS="stoldom-visitors-v1/days.json";
module.exports.visitorDays={
 async read(){
   const response=await s3("GET",VISITORS,{},Buffer.alloc(0),{},6000);
   if(response.status===404){await response.body?.cancel();return {days:[],etag:null};}
   const etag=response.headers.get("etag");
   if(!etag)throw Error("Missing visitor history revision");
   return {days:await response.json(),etag};
 },
 async write(days,etag){
   // A retiring instance must not replace newer history during a deployment.
   const guard=etag?{"if-match":etag}:{"if-none-match":"*"};
   const response=await s3("PUT",VISITORS,{},Buffer.from(JSON.stringify(days)),{"content-type":"application/json",...guard},6000);
   await response.body?.cancel();
   if(!response.ok||!response.headers.get("etag"))throw Error("Visitor history write failed");
   return response.headers.get("etag");
 }
};

/* A separate, explicitly configured Kazakhstan S3 bucket for supplier records.
   Never silently fall back to the general R2 library bucket. */
function supplierStorageConfig(){
 const e=process.env;
 if(e.STOLDOM_SUPPLIER_STORAGE_KZ!=="1")return null;
 const {STOLDOM_SUPPLIER_S3_ENDPOINT:endpoint,STOLDOM_SUPPLIER_S3_ACCESS:access,STOLDOM_SUPPLIER_S3_SECRET:secret,STOLDOM_SUPPLIER_S3_BUCKET:bucket,STOLDOM_SUPPLIER_S3_REGION:region}=e;
 if(!endpoint||!access||!secret||!bucket||!region)return null;
 try{const u=new URL(endpoint);if(u.protocol!=="https:"||u.username||u.password||u.pathname!=="/"||u.search||u.hash||!/^[a-z0-9][a-z0-9-]{1,62}$/.test(bucket)||!/^[a-z0-9-]+$/.test(region))return null;}catch{return null;}
 return {endpoint,access,secret,bucket,region};
}
module.exports.supplierProfiles={
 enabled:()=>!!supplierStorageConfig(),
 async get(id){const cfg=supplierStorageConfig();if(!cfg||!/^s\d{1,3}$/.test(id))throw Error("Supplier storage not configured");const r=await s3("GET","stoldom-suppliers-v1/"+id+".json",{},Buffer.alloc(0),{},10000,cfg);if(r.status===404){await r.body?.cancel();return null}return r.json();},
 async put(id,data){const cfg=supplierStorageConfig();if(!cfg||!/^s\d{1,3}$/.test(id))throw Error("Supplier storage not configured");const r=await s3("PUT","stoldom-suppliers-v1/"+id+".json",{},Buffer.from(JSON.stringify(data)),{"content-type":"application/json"},10000,cfg);if(!r.ok)throw Error("Supplier write failed");await r.body?.cancel();}
};
