"use strict";
function payroll2026({gross,prior=0,deduction=true,regime="too",opvr=true,advance=0}){
  for(const v of [gross,prior,advance])if(!Number.isFinite(v)||v<0||v>1e9)throw new Error("Укажите сумму от 0 до 1 млрд ₸.");
  if(!["too","ip","simple"].includes(regime))throw new Error("Неизвестный налоговый режим.");
  const mrp=4325,mzp=85000,threshold=8500*mrp;
  const round=v=>Math.round((v+Number.EPSILON)*100)/100;
  gross=round(gross);
  const opv=round(Math.min(gross,50*mzp)*.10),vosms=round(Math.min(gross,20*mzp)*.02);
  const base=round(Math.max(0,gross-opv-vosms-(deduction?30*mrp:0)));
  const tax=v=>Math.min(v,threshold)*.10+Math.max(0,v-threshold)*.15;
  const ipn=round(tax(prior+base)-tax(prior));
  const employerOpvr=gross&&opvr?round(Math.min(50*mzp,Math.max(mzp,gross))*.035):0;
  const so=gross?round(Math.min(7*mzp,Math.max(mzp,gross-opv))*.05):0;
  const oosms=round(Math.min(gross,40*mzp)*.03);
  const sn=!gross||regime==="simple"?0:regime==="ip"?mrp:round(Math.max(14*mrp,gross-opv-vosms)*.06);
  const withheld=round(opv+vosms+ipn),employer=round(employerOpvr+so+oosms+sn),net=round(gross-withheld);
  return {gross,opv,vosms,base,ipn,opvr:employerOpvr,so,oosms,sn,withheld,employer,net,total:round(gross+employer),balance:round(net-advance)};
}
if(typeof module!=="undefined")module.exports=payroll2026;
if(typeof document!=="undefined"){
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("ru-KZ",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+" ₸";
function recalc(){
try{
 const result=payroll2026({gross:$("gross").valueAsNumber,prior:$("prior").valueAsNumber,deduction:$("deduction").checked,regime:$("regime").value,opvr:$("opvr").checked,advance:$("advance").valueAsNumber});
 for(const [key,value] of Object.entries(result)){const el=document.querySelector('[data-result="'+key+'"]');if(el)el.textContent=money(value);}
 $("status").textContent=result.balance<0?"Аванс превышает сумму на руки. Проверьте данные.":"";
 $("print").disabled=false;
}catch(e){document.querySelectorAll("[data-result]").forEach(el=>el.textContent="—");$("status").textContent=e.message;$("print").disabled=true;}
}
$("payroll").addEventListener("input",recalc);
$("payroll").addEventListener("change",recalc);
$("payroll").addEventListener("submit",e=>{e.preventDefault();recalc();});
$("print").addEventListener("click",()=>window.print());
const month=new Date().getMonth()+1;
$("period").value=String(month);
recalc();
}
