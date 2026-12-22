(() => {
'use strict';
const local='http://127.0.0.1:18767';
async function destination(signal){
 const res=await fetch(local+'/ready',{credentials:'omit',cache:'no-store',redirect:'error',signal});
 const ticket=await res.text();
 if(!res.ok||!/^[a-f0-9]{32}$/.test(ticket))throw Object.assign(Error(),{status:res.status});
 return local+'/open/'+ticket;
}
const link=document.querySelector('a[href="/esf.html"]');
if(link){
 let opening=false;
 link.addEventListener('click',async ev=>{
  if(ev.defaultPrevented||ev.button!==0||ev.ctrlKey||ev.shiftKey||ev.altKey||ev.metaKey)return;
  if(opening){ev.preventDefault();return}
  // Reserve a single tab during the click, keeping the user's working page intact.
  const tab=window.open('about:blank','_blank');
  if(!tab)return;
  ev.preventDefault();
  opening=true;
  const doc=tab.document;
  tab.opener=null;
  doc.title='Контроль ЭСФ · STOLDOM';
  doc.documentElement.lang='ru';
  doc.body.style.cssText='margin:0;background:#f1f5fa;color:#172d46;font:16px system-ui;text-align:center;padding-top:20vh';
  const slow=setTimeout(()=>{if(!tab.closed)doc.body.textContent='Подключение к ЭСФ…'},350);
  const fallback=new URL(link.href);
  fallback.hash='offline';
  try{
   const target=await destination(AbortSignal.timeout(5000)).catch(()=>fallback.href);
   if(!tab.closed&&tab.document===doc)tab.location.replace(target);
  }catch{/* The user already navigated away. */}
  finally{
   clearTimeout(slow);
   setTimeout(()=>{opening=false},650);
  }
 });
 return;
}
const state=document.querySelector('#state'),help=document.querySelector('#help');
if(!state||!help)return;
let waiting=false,timer,policy=false,leaving=false;
document.addEventListener('securitypolicyviolation',ev=>{if(ev.effectiveDirective==='connect-src')policy=true});
async function permission(){
 for(const name of ['loopback-network','local-network-access']){
  try{if((await navigator.permissions.query({name})).state==='denied')return true}catch{}
 }
 return false;
}

async function connect(){
 if(waiting||leaving)return;
 clearTimeout(timer);waiting=true;
 try{
  const target=await destination(AbortSignal.timeout(5000));
  if(leaving)return;
  leaving=true;
  location.replace(target);
 }catch(err){
  if(leaving)return;
  const message=policy?'Политика сайта блокирует подключение. Обновите страницу с Ctrl + F5.':
   err.status?'Сервер ответил HTTP '+err.status+'. Проверьте версию запущенного сервера ЭСФ.':
   await permission()?'Chrome запретил доступ к локальной сети. Проверьте разрешение слева от адреса сайта.':
   'Не удалось проверить локальный сервер. Проверьте, запущен ли он и разрешён ли доступ в браузере.';
  if(leaving)return;
  if(state.textContent!==message)state.textContent=message;
  help.hidden=false;waiting=false;timer=setTimeout(connect,5000);
 }
}
document.querySelector('#retry').onclick=connect;
const direct=help.querySelector('a');
if(direct)direct.addEventListener('click',ev=>{
 if(!ev.ctrlKey&&!ev.metaKey&&!ev.shiftKey&&!ev.altKey){leaving=true;clearTimeout(timer)}
});
window.addEventListener('pagehide',()=>{leaving=true;clearTimeout(timer)});
window.addEventListener('pageshow',ev=>{if(ev.persisted){leaving=false;waiting=false;connect()}});
if(location.hash==='#offline'){
 state.textContent='Не удалось подключиться. Проверьте запуск сервера и доступ к локальной сети.';
 help.hidden=false;
 history.replaceState(null,'',location.pathname+location.search);
 timer=setTimeout(connect,5000);
}else connect();
})();