(() => {
  "use strict";
  // Local copies, previews and iframes must not affect production totals.
  if(!["https://stoldom.site","https://www.stoldom.site"].includes(location.origin)||window.top!==window)return;
  const api="https://stoldom-api-production.up.railway.app/api";
  const byId=id=>document.getElementById(id);
  const options={cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"};
  const labels={
    bank:"Банковские выписки",kgd:"Проверка контрагентов",salary:"Калькулятор зарплаты",
    tax:"Калькуляторы ФНО",invoices:"Счета на оплату",library:"Шпаргалки бухгалтера",
    contracts:"Договоры",journal:"Журнал проводок",reconciliation:"Акт сверки"
  };
  const dialogs={
    counterpartyLookupDialog:"kgd",invDialog:"invoices",stContracts:"contracts",
    stJournalDialog:"journal",reconciliationDialog:"reconciliation",cheatDesk:"library"
  };
  function section(){
    if(byId("payroll"))return "salary";
    for(const [id,name] of Object.entries(dialogs)){
      if(!byId(id)?.open)continue;
      if(name==="library"&&byId("refReader")?.hidden===false&&document.querySelector("#refContent .tax-result"))return "tax";
      return name;
    }
    return "bank";
  }

  // One random ID for visible tabs of this origin. No account, form, URL or device fields.
  const storageKey="stoldom.visitor.v1";
  const privacySignal=navigator.globalPrivacyControl||navigator.doNotTrack==="1";
  const footer=document.querySelector("main > footer");
  if(footer){
    const details=document.createElement("details"), summary=document.createElement("summary");
    details.style.cssText="margin:6px auto;max-width:540px;color:#65748b;font-size:12px;line-height:1.5";
    summary.style.cursor="pointer";
    summary.textContent="Как считаем посещения";
    details.append(summary,privacySignal?"В вашем браузере включена защита от отслеживания. Этот визит не учитывается.":
      "Сайт получает случайный код браузера и название открытого раздела. Для подсчёта за 30 дней сохраняется только хеш кода и день последнего визита. Содержимое документов и форм в статистику не попадает.");
    footer.append(details);
  }
  function browserId(){
    const today=Math.floor(Date.now()/86400000);
    const [id,last]=(localStorage.getItem(storageKey)||"").split(".");
    const valid=/^[0-9a-f]{32}$/.test(id)&&today-Number(last)<30&&today>=Number(last);
    const value=valid?id:crypto.randomUUID().replaceAll("-","");
    if(!valid||Number(last)!==today)localStorage.setItem(storageKey,value+"."+today);
    return value;
  }
  let lastSection="",lastPing=0;
  async function ping(){
    if(document.hidden||privacySignal)return;
    try{
      // Serialize the very first visit when two tabs are opened together.
      const id=navigator.locks?await navigator.locks.request(storageKey,browserId):browserId();
      const name=section();
      if(document.hidden||(lastSection===name&&Date.now()-lastPing<1000))return;
      lastSection=name;
      lastPing=Date.now();
      await fetch(api+"/visit",{...options,method:"POST",body:id+"."+name,signal:AbortSignal.timeout(6000)});
    }catch{/* Blocked storage and unavailable stats must not interrupt accounting work. */}
  }
  const changed=new MutationObserver(()=>{if(section()!==lastSection)void ping();});
  for(const id of [...Object.keys(dialogs),"refReader","refContent"]){
    const element=byId(id);
    if(element)changed.observe(element,id==="refContent"?{childList:true}:{attributes:true,attributeFilter:["open","hidden"]});
  }

  const button=byId("visitorsOpen"), dialog=byId("visitorStats");
  const format=new Intl.NumberFormat("ru-RU");
  const time=new Intl.DateTimeFormat("ru-RU",{timeZone:"Asia/Almaty",timeStyle:"medium"});
  const sessionKey="stoldomAdminSession";
  function token(){
    for(const name of ["localStorage","sessionStorage"]){
      try{const value=window[name].getItem(sessionKey);if(value)return value;}catch{}
    }
    return "";
  }
  function clear(){
    button.hidden=true;
    if(dialog.open)dialog.close();
    byId("visitorsData").hidden=true;
    byId("visitorsSections").replaceChildren();
    for(const suffix of ["Count","Live","Today","Week","Month","Time"])byId("visitors"+suffix).textContent="";
    button.removeAttribute("aria-label");
  }
  function render(data){
    const rows=Object.entries(data.bySection).sort((a,b)=>b[1]-a[1]);
    const list=byId("visitorsSections");
    list.replaceChildren();
    for(const [name,count] of rows){
      const row=document.createElement("div"), label=document.createElement("span");
      const bar=document.createElement("div"), fill=document.createElement("i"), number=document.createElement("b");
      row.className="vs-row";
      label.textContent=labels[name]||"Другие разделы";
      bar.className="vs-bar";
      bar.setAttribute("aria-hidden","true");
      fill.style.width=(100*count/data.online)+"%";
      number.textContent=format.format(count);
      bar.append(fill);
      row.append(label,bar,number);
      list.append(row);
    }
    if(!rows.length)list.textContent="Сейчас посетителей нет.";
    byId("visitorsCount").textContent=byId("visitorsLive").textContent=format.format(data.online);
    for(const key of ["today","week","month"]){
      const element=byId("visitors"+key[0].toUpperCase()+key.slice(1));
      element.textContent=data.history?format.format(data.history[key]):"—";
    }
    byId("visitorsHistoryError").hidden=!!data.history;
    byId("visitorsTime").textContent="Обновлено в "+time.format(data.now)+" по Астане · каждые 20 с";
    byId("visitorsData").hidden=false;
    button.setAttribute("aria-label","Посещаемость сайта. Онлайн "+data.online);
    button.classList.remove("vs-offline");
    button.hidden=false;
  }
  let request=0;
  async function refresh(){
    if(!button)return;
    const version=++request, current=token();
    if(!current){clear();return;}
    if(document.hidden)return;
    const valid=()=>request===version&&current===token();
    try{
      const response=await fetch(api+"/admin/visitors",{...options,headers:{Authorization:"Bearer "+current},signal:AbortSignal.timeout(12000)});
      if(!valid())return;
      if(response.status===401||response.status===403){clear();return;}
      if(!response.ok)throw Error();
      const data=await response.json();
      if(valid())render(data);
    }catch{
      if(!valid()||button.hidden)return;
      button.classList.add("vs-offline");
      button.setAttribute("aria-label","Посещаемость временно недоступна");
      byId("visitorsCount").textContent="—";
      byId("visitorsData").hidden=true;
      byId("visitorsTime").textContent="Нет связи со статистикой. Повторим через 20 секунд.";
    }
  }
  if(button){
    button.addEventListener("click",()=>{dialog.showModal();void refresh();});
    window.addEventListener("stoldom:auth-changed",()=>{clear();void refresh();});
    window.addEventListener("storage",event=>{
      if(event.key===sessionKey||event.key===null){clear();void refresh();}
    });
    window.addEventListener("pagehide",()=>{request++;clear();});
  }
  async function tick(){
    if(document.hidden)return;
    await ping();
    await refresh();
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden)void tick();});
  window.addEventListener("pageshow",event=>{if(event.persisted)void tick();});
  setInterval(tick,20000);
  void tick();
})();
