'use strict';
const local='http://127.0.0.1:18767',state=document.querySelector('#state'),help=document.querySelector('#help');
let waiting=false,timer;
async function connect(){
 if(waiting)return;
 clearTimeout(timer);waiting=true;
 try{
  const res=await fetch(local+'/ready',{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(3500)});
  const ticket=await res.text();
  if(!res.ok||!/^[a-f0-9]{32}$/.test(ticket))throw Error();
  state.textContent='Сервер подключён. Открываем ЭСФ…';
  location.replace(local+'/open/'+ticket);
 }catch{
  state.textContent='Нет связи с сервером ЭСФ 2.3. Проверяем каждые 5 секунд.';
  help.hidden=false;waiting=false;timer=setTimeout(connect,5000);
 }
}
document.querySelector('#retry').onclick=connect;
connect();
