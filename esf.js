'use strict';
const local='http://127.0.0.1:18767',state=document.querySelector('#state'),help=document.querySelector('#help');
let waiting=false,timer,policy=false;
document.addEventListener('securitypolicyviolation',ev=>{if(ev.effectiveDirective==='connect-src')policy=true});
async function permission(){
 for(const name of ['loopback-network','local-network-access']){
  try{if((await navigator.permissions.query({name})).state==='denied')return true}catch{}
 }
 return false;
}
async function connect(){
 if(waiting)return;
 clearTimeout(timer);waiting=true;
 try{
  const res=await fetch(local+'/ready',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3500)});
  const ticket=await res.text();
  if(!res.ok||!/^[a-f0-9]{32}$/.test(ticket))throw Object.assign(Error(),{status:res.status});
  state.textContent='Сервер подключён. Открываем ЭСФ…';
  location.replace(local+'/open/'+ticket);
 }catch(err){
  state.textContent=policy?'Политика сайта блокирует подключение. Обновите страницу с Ctrl + F5.':
   err.status?'Сервер ответил HTTP '+err.status+'. Проверьте версию запущенного сервера ЭСФ.':
   await permission()?'Chrome запретил доступ к локальной сети. Откройте настройки сайта слева от адреса и проверьте разрешение для STOLDOM.':
   'Не удалось проверить локальный сервер. Возможно, он выключен или браузер ограничил доступ.';
  help.hidden=false;waiting=false;timer=setTimeout(connect,5000);
 }
}
document.querySelector('#retry').onclick=connect;
connect();
