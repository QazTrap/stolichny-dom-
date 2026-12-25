"use strict";
const express = require("express");
const helmet = require("helmet");
const path = require("path");
const app = express();
const PORT = Number(process.env.PORT || 3000);

app.disable("x-powered-by");
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://cdn.sheetjs.com"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'", "https://stoldom-api-production.up.railway.app", "http://*:18765", "http://127.0.0.1:18766", "http://127.0.0.1:18767"],
      upgradeInsecureRequests: null,
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"]
    }
  },
  referrerPolicy: { policy: "no-referrer" }
}));

app.get(["/esf.html", "/esf.js"], (req,res) => {
  res.set("Cache-Control","no-store");
  res.sendFile(path.join(__dirname,req.path === "/esf.js" ? "esf.js" : "esf.html"));
});
app.get("/vendor/xlsx.full.min.js", (_req,res) => {
  res.set("Cache-Control","public, max-age=86400");
  res.type("application/javascript");
  res.sendFile(path.join(__dirname,"node_modules","xlsx","dist","xlsx.full.min.js"));
});
app.use("/vendor/pdfjs",express.static(path.join(__dirname,"vendor","pdfjs")));
for(const name of ["workspace-core.js","app.js","visitors.js","alatau-pdf.mjs","kgd-export.js","statement-export.js","kgd-brand.js","vendor/qrcode.js"]){
  app.get("/"+name,(_req,res)=>{
    res.set("Cache-Control","no-store");
    res.type("application/javascript");
    res.sendFile(path.join(__dirname,name));
  });
}
app.get("/stoldom-people-logo.webp",(_req,res)=>res.sendFile(path.join(__dirname,"stoldom-people-logo.webp")));
app.get(["/apple-touch-icon.png","/apple-touch-icon-precomposed.png"],(_req,res)=>res.sendFile(path.join(__dirname,"apple-touch-icon.png")));
require("./kgd-api")(app);
const {createHash,timingSafeEqual}=require("node:crypto");
const exportOrigins=new Set(["https://stoldom.site","https://www.stoldom.site"]);
const exportAuthPath="/api/export/access";
function exportHeaders(req,res,next){
  res.set("Cache-Control","no-store");
  const origin=req.get("Origin");
  if(origin){if(!exportOrigins.has(origin))return res.sendStatus(403);
    res.set("Access-Control-Allow-Origin",origin);res.vary("Origin");
    res.set("Access-Control-Allow-Methods","POST, OPTIONS");
    res.set("Access-Control-Allow-Headers","Authorization");}
  next();
}
// Legacy export endpoint now accepts only a valid STOLDOM login session.
app.options(exportAuthPath,exportHeaders,(_req,res)=>res.sendStatus(204));
app.post(exportAuthPath,exportHeaders,adminAuth,(_req,res)=>res.json({ok:true}));
app.get("/api/health",(_req,res)=>{
  res.set("Cache-Control","no-store");
  res.json({ok:true,service:"STOLDOM.SITE",module:"bank-statement-workspace",dataProcessing:"browser-only"});
});
app.get("/salary",(_req,res)=>{res.set("Cache-Control","no-store");res.sendFile(path.join(__dirname,"salary-2026.html"));});
app.get("/salary-2026.js",(_req,res)=>{res.set("Cache-Control","no-store");res.type("application/javascript");res.sendFile(path.join(__dirname,"salary-2026.js"));});
app.get("/",(_req,res)=>{
  res.set("Cache-Control","no-store");
  res.sendFile(path.join(__dirname,"index.html"));
});

// Public official-source monitoring; no taxpayer data is sent.
const fnoSources=[["КГД — правила ФНО 2026","https://kgd.gov.kz/ru/news/po-predstavleniyu-nalogovoy-otchetnosti-za-2026-god-1-161486"],["КГД — формы 2026","https://kgd.gov.kz/ru/pages/page-kgd/FNO%202026"]];
const fnoPrevious=new Map();let fnoCache=null,fnoPending=null;
async function checkFno(){
 if(fnoPending)return fnoPending;
 fnoPending=Promise.all(fnoSources.map(async ([name,url])=>{
 try{const response=await fetch(url,{signal:AbortSignal.timeout(15000),redirect:"error"});if(!response.ok)throw Error("HTTP "+response.status);
 const reader=response.body.getReader();let size=0;const parts=[];while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>8000000){await reader.cancel();throw Error("size");}parts.push(Buffer.from(value));}
 const hash=createHash("sha256").update(Buffer.concat(parts)).digest("hex");const old=fnoPrevious.get(url);fnoPrevious.set(url,hash);
 return {name,url,status:!old?"baseline":old===hash?"unchanged":"changed",checkedAt:new Date().toISOString()};
 }catch{return {name,url,status:"unavailable"};}
 })).then(sources=>{fnoCache={checkedAt:new Date().toISOString(),sources};return fnoCache;}).finally(()=>{fnoPending=null;});return fnoPending;
}
app.get("/api/fno/rules",async (_req,res)=>{res.set("Cache-Control","no-store");res.json(fnoCache&&Date.now()-Date.parse(fnoCache.checkedAt)<60000?fnoCache:await checkFno());});
const fnoTimer=setInterval(()=>{checkFno().catch(()=>{});},86400000);fnoTimer.unref();


 // Authenticated, short-lived 1C exchange mailbox. No public accounting data.
 const exchange = new Map();
 const exchangeTTL = 15 * 60 * 1000;
 function exchangeAuth(req,res,next){
   const key=process.env.STOLDOM_CONNECTOR_KEY;
   if(!key || key.length<32)return res.status(503).json({error:"Connector not configured"});
   const digest=v=>createHash("sha256").update(v).digest();
   if(!timingSafeEqual(digest(req.get("Authorization")||""),digest("Bearer "+key)))return res.sendStatus(401);
   next();
 }
 const exchangePath="/api/1c/:bin";
 app.use("/api/1c",exportHeaders,(req,res,next)=>{
   res.set("Access-Control-Allow-Methods","GET, POST, OPTIONS");
   res.set("Access-Control-Allow-Headers","Authorization, Content-Type");
   if(req.method==="OPTIONS")return res.sendStatus(204);
   // Browser reads use the owner session; EPF uploads keep connector authentication.
   if(req.method==="GET")return adminAuth(req,res,next);
   exchangeAuth(req,res,next);
 });
 function exchangeSlot(req,res,next){
   if(!/^\d{12}$/.test(req.params.bin))return res.sendStatus(400);
   const k=req.params.bin; let slot=exchange.get(k);
   if(slot && slot.expires<Date.now()){exchange.delete(k);slot=null;}
   if(!slot){if(exchange.size>=20)return res.sendStatus(429);slot={expires:Date.now()+exchangeTTL};exchange.set(k,slot);}
   req.exchangeSlot=slot;next();
 }
 app.post(exchangePath+"/snapshot",exchangeSlot,express.json({limit:"20mb"}),(req,res)=>{
   const d=req.body;
   if(String(d?.organization?.bin)!==req.params.bin || !Array.isArray(d?.postings)||!Array.isArray(d?.contracts)||!Array.isArray(d?.counterparties))return res.sendStatus(400);
   req.exchangeSlot.snapshot=d;req.exchangeSlot.expires=Date.now()+exchangeTTL;res.json({ok:true,postings:d.postings.length});
 });
 app.get(exchangePath+"/snapshot",exchangeSlot,(req,res)=>req.exchangeSlot.snapshot?res.json(req.exchangeSlot.snapshot):res.sendStatus(404));

 // PDF requisites for the 1C processor. Authenticated by the existing connector key.
 // Raw files and extracted text are not persisted or forwarded to an AI provider.
 let requisitesPdfBusy=false;
 app.post("/api/1c/requisites/pdf",express.raw({type:"application/pdf",limit:"10mb"}),async (req,res)=>{
   if(!Buffer.isBuffer(req.body)||req.body.length<5||req.body.subarray(0,5).toString("ascii")!=="%PDF-")return res.status(400).json({error:"Выберите PDF-файл."});
   if(requisitesPdfBusy)return res.status(429).json({error:"Повторите попытку позже."});
   requisitesPdfBusy=true;
   let task,timer;
   try{
     const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
     task=pdfjs.getDocument({data:new Uint8Array(req.body),isEvalSupported:false,useSystemFonts:true,stopAtErrors:true,verbosity:0});
     const text=await Promise.race([(async()=>{
       const pdf=await task.promise;
       if(pdf.numPages>20)throw Error("PDF должен содержать не более 20 страниц.");
       const lines=[];
       for(let i=1;i<=pdf.numPages;i++){
         const page=await pdf.getPage(i);
         const c=await page.getTextContent();
         let line="",lastY=null;
         for(const item of c.items){
           if(typeof item.str!=="string")continue;
           const y=item.transform?.[5];
           if(lastY!==null&&Number.isFinite(y)&&Math.abs(lastY-y)>3&&line.trim()){lines.push(line.trim());line="";}
           line+=(line?" ":"")+item.str;
           if(Number.isFinite(y))lastY=y;
           if(item.hasEOL){if(line.trim())lines.push(line.trim());line="";lastY=null;}
         }
         if(line.trim())lines.push(line.trim());
         page.cleanup();
         if(lines.join("\n").length>50000)throw Error("Документ слишком длинный. Выберите блок реквизитов.");
       }
       return lines.join("\n").trim();
     })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("Превышено время чтения PDF.")),20000)})]);
     if(!text)return res.status(422).json({error:"PDF не содержит текстового слоя. OCR сканов пока не подключён."});
     res.json({text});
   }catch(e){res.status(422).json({error: ["PDF должен содержать не более 20 страниц.","Документ слишком длинный. Выберите блок реквизитов.","Превышено время чтения PDF."].includes(e.message)?e.message:"Не удалось прочитать PDF. Проверьте файл и отсутствие пароля."});}
   finally{clearTimeout(timer);try{if(task)await task.destroy();}catch{}requisitesPdfBusy=false;}
 });
 const exchangeTimer=setInterval(()=>{for(const [k,v] of exchange)if(v.expires<Date.now())exchange.delete(k);},60000);exchangeTimer.unref();


const {randomBytes,createHmac}=require("node:crypto");
const adminSessionStore=require("./r2-library").sessions;
function adminSessionId(token){const secret=process.env.R2_SECRET_ACCESS_KEY;if(!secret||!process.env.STOLDOM_ADMIN_LOGIN||!process.env.STOLDOM_ADMIN_PASSWORD)throw Error("Session storage is not configured");return createHmac("sha256",secret).update(JSON.stringify(["stoldom-admin-session-v1",process.env.STOLDOM_ADMIN_LOGIN,process.env.STOLDOM_ADMIN_PASSWORD,token])).digest("hex");}

let adminFailures=0,adminWindow=0;
function adminHeaders(req,res,next){
 res.set("Cache-Control","no-store");
 const origin=req.get("Origin");
 if(origin){if(!exportOrigins.has(origin)&&origin!=="https://stoldom-api-production.up.railway.app")return res.sendStatus(403);
 res.set("Access-Control-Allow-Origin",origin);res.vary("Origin");}
 res.set("Access-Control-Allow-Methods","GET, POST, OPTIONS");
 res.set("Access-Control-Allow-Headers","Authorization, Content-Type");next();
}
app.use("/api/admin",adminHeaders);
app.options("/api/admin/*",(_req,res)=>res.sendStatus(204));
app.post("/api/admin/login",express.json({limit:"4kb"}),async(req,res)=>{
 const login=process.env.STOLDOM_ADMIN_LOGIN,password=process.env.STOLDOM_ADMIN_PASSWORD;
 if(!login||!password||password.length<8)return res.status(503).json({error:"Настройте пароль не короче 8 символов"});
 const now=Date.now();if(now-adminWindow>60000){adminWindow=now;adminFailures=0;}
 if(adminFailures>=8)return res.status(429).json({error:"Повторите через минуту"});
 const eq=(a,b)=>timingSafeEqual(createHash("sha256").update(a).digest(),createHash("sha256").update(b).digest());
 if(typeof req.body?.login!=="string"||typeof req.body?.password!=="string"||!eq(req.body.login,login)||!eq(req.body.password,password)){adminFailures++;return res.status(401).json({error:"Неверный логин или пароль"});}
 const token=randomBytes(32).toString("hex");try{await adminSessionStore.put(adminSessionId(token),{expiresAt:now+7*24*3600000});return res.json({ok:true,token});}catch(e){console.warn("Admin session storage unavailable");return res.status(503).json({error:"Хранилище сессий временно недоступно. Повторите вход."});}
});
async function adminAuth(req,res,next){const token=(req.get("Authorization")||"").replace(/^Bearer /,"");if(!/^[a-f0-9]{64}$/.test(token))return res.sendStatus(401);try{const id=adminSessionId(token),session=await adminSessionStore.get(id);if(!session||!Number.isFinite(session.expiresAt)||session.expiresAt<=Date.now()){if(session)await adminSessionStore.remove(id).catch(()=>{});return res.sendStatus(401);}req.adminToken=token;req.adminSessionId=id;}catch(e){console.warn("Admin session verification unavailable");return res.status(503).json({error:"Хранилище сессий временно недоступно."});}return next();}
app.get("/api/admin/session",adminAuth,(_req,res)=>res.json({ok:true}));
require("./visitor-stats").mount(app,adminAuth,exportOrigins,require("./r2-library").visitorDays);
// Private defaults for the administrator's contract forms only.
app.get("/api/admin/contract-provider",adminAuth,(_req,res)=>{
 try{
  const profile=JSON.parse(process.env.STOLDOM_CONTRACT_PROVIDER_V1||"null");
  const fields=["seller","sellerId","sellerSign","sellerAddress","sellerIik","sellerBank","sellerBik","sellerKbe","authority"];
  if(!fields.every(k=>typeof profile?.[k]==="string"&&profile[k].trim()))return res.sendStatus(503);
  return res.json(Object.fromEntries(fields.map(k=>[k,profile[k]])));
 }catch{return res.sendStatus(503)}
});
app.get("/api/admin/invoice-suppliers",adminAuth,(_req,res)=>{
  res.set("Cache-Control","no-store");
  try{
    const suppliers=JSON.parse(process.env.STOLDOM_INVOICE_SUPPLIERS||"null");
    if(!Array.isArray(suppliers)||!suppliers.length||suppliers.some(x=>!x||typeof x.id!=="string"||typeof x.name!=="string"))return res.status(503).json({ok:false,error:"Список поставщиков не настроен."});
    return res.json({ok:true,suppliers});
  }catch{return res.status(503).json({ok:false,error:"Список поставщиков недоступен."});}
});


const supplierProfileStorage=require("./r2-library").supplierProfiles;
const supplierFields=["Seller","SellerBin","Kbe","Account","Bank","Bic","SellerAddress","Signer"];
function allowedSupplier(id){try{const roster=JSON.parse(process.env.STOLDOM_INVOICE_SUPPLIERS||"[]");return Array.isArray(roster)&&roster.some(x=>x.id===id);}catch{return false;}}
function cleanSupplierProfile(body){
 if(!body||typeof body!=="object"||Array.isArray(body))return null;
 const d={};for(const k of supplierFields){if(typeof body[k]!=="string"||body[k].length>1000)return null;d[k]=body[k].trim()}
 d.Account=d.Account.replace(/\s/g,"").toUpperCase();d.Bic=d.Bic.toUpperCase();
 if(!d.Seller||!/^\d{12}$/.test(d.SellerBin)||d.Account&&!/^KZ[A-Z0-9]{18}$/.test(d.Account)||d.Bic&&!/^[A-Z0-9]{8}(?:[A-Z0-9]{3})?$/.test(d.Bic)||d.Kbe&&!/^\d{2}$/.test(d.Kbe))return null;
 return d;
}
app.get("/api/admin/invoice-supplier-profiles",adminAuth,async(req,res)=>{
 if(!supplierProfileStorage.enabled())return res.json({ok:true,enabled:false,profiles:{}});
 try{const roster=JSON.parse(process.env.STOLDOM_INVOICE_SUPPLIERS||"[]");const entries=await Promise.all(roster.map(async e=>[e.id,await supplierProfileStorage.get(e.id)]));return res.json({ok:true,enabled:true,profiles:Object.fromEntries(entries.filter(([,v])=>v))});}catch{return res.status(503).json({ok:false,error:"Хранилище реквизитов временно недоступно."});}
});
let supplierWriteQueue=Promise.resolve();
app.post("/api/admin/invoice-supplier-profiles/:id",adminAuth,express.json({limit:"16kb"}),async(req,res)=>{
 if(!supplierProfileStorage.enabled())return res.status(503).json({ok:false,error:"Облачное хранилище реквизитов не подключено."});
 const id=req.params.id,d=cleanSupplierProfile(req.body?.profile);
 if(!allowedSupplier(id)||!d)return res.status(400).json({ok:false,error:"Проверьте реквизиты выбранного поставщика."});
 const task=supplierWriteQueue.then(async()=>{const roster=JSON.parse(process.env.STOLDOM_INVOICE_SUPPLIERS||"[]");const profiles=await Promise.all(roster.map(async e=>[e.id,await supplierProfileStorage.get(e.id)]));
 const previous=profiles.find(([k])=>k===id)?.[1];if(previous&&previous.SellerBin!==d.SellerBin&&req.body?.previousBin!==previous.SellerBin)return {status:409,error:"ИИН/БИН сохранённой карточки изменился. Обновите список."};
 if(profiles.some(([k,v])=>k!==id&&v?.SellerBin===d.SellerBin))return {status:409,error:"Этот ИИН/БИН уже привязан к другому поставщику."};
 const profile={...d,updatedAt:Date.now()};await supplierProfileStorage.put(id,profile);return {status:200,profile};});
 supplierWriteQueue=task.catch(()=>{});
 try{const result=await task;return res.status(result.status).json(result.profile?{ok:true,profile:result.profile}:{ok:false,error:result.error});}catch{return res.status(503).json({ok:false,error:"Не удалось сохранить реквизиты на сервере."});}
});

require("./r2-library")(app,adminAuth);
app.post("/api/admin/logout",adminAuth,async(req,res)=>{try{await adminSessionStore.remove(req.adminSessionId);res.json({ok:true});}catch(e){return res.status(503).json({error:"Не удалось завершить сессию на сервере. Повторите выход."});}});



app.listen(PORT,()=>console.log("STOLDOM.SITE listening on port "+PORT));

