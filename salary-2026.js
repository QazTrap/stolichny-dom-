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

/* Independent A4 print layout; the interactive calculator and formulas stay unchanged. */
const printStyle=document.createElement("style");
printStyle.textContent=`
.salary-print-sheet{display:none}
@page{size:A4 portrait;margin:14mm 15mm}
@media print{
 html,body{margin:0!important;padding:0!important;background:#fff!important;color:#172333!important}
 body>main{display:none!important}
 .salary-print-sheet{display:block!important;width:100%;font:10.5pt/1.35 Arial,sans-serif;color:#172333;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .salary-print-sheet *{box-sizing:border-box}
 .sp-head{display:flex;align-items:center;justify-content:space-between;gap:12mm;border-bottom:2px solid #244a70;padding-bottom:4mm;margin-bottom:5mm}
 .sp-brand{font-size:16pt;font-weight:800;letter-spacing:.6px;color:#244a70}
 .sp-brand small{display:block;font-size:8.5pt;font-weight:400;letter-spacing:0;color:#52647a}
 .sp-date{text-align:right;font-size:9pt;color:#52647a}
 .salary-print-sheet h1{font-size:21pt;line-height:1.15;margin:0 0 2mm}
 .sp-sub{font-size:10pt;color:#52647a;margin-bottom:5mm}
 .sp-meta{display:grid;grid-template-columns:1fr 1fr;gap:2mm 7mm;border:1px solid #c9d6e3;border-radius:2mm;padding:3mm 4mm;margin-bottom:5mm}
 .sp-meta div{display:flex;flex-direction:column;gap:1mm}
 .sp-meta span{font-size:8.5pt;color:#52647a}
 .sp-meta strong{font-size:10pt}
 .sp-section{break-inside:avoid;margin:0 0 4mm}
 .salary-print-sheet h2{font-size:12pt;color:#244a70;margin:0 0 2mm}
 .sp-table{width:100%;border-collapse:collapse;font-size:10pt;font-variant-numeric:tabular-nums}
 .sp-table th,.sp-table td{padding:1.7mm 3mm;border-bottom:1px solid #d9e1e9;text-align:left}
 .sp-table th{font-size:9pt;background:#edf3f8;color:#244a70}
 .sp-table th:last-child,.sp-table td:last-child{text-align:right;white-space:nowrap}
 .sp-table .sp-total td{font-weight:700;border-top:1px solid #a8bacb;background:#f2f6fa}
 .sp-table .sp-context td{color:#52647a}
 .sp-pay{display:flex;justify-content:space-between;align-items:center;gap:4mm;border:2px solid #244a70;border-radius:2mm;padding:4mm;margin:1mm 0 4mm;break-inside:avoid}
 .sp-pay span{font-weight:700;font-size:11pt}
 .sp-pay strong{font-size:21pt;color:#244a70;white-space:nowrap;font-variant-numeric:tabular-nums}
 .sp-note{font-size:8pt;line-height:1.35;color:#52647a;border-top:1px solid #d9e1e9;padding-top:3mm}
 .sp-warning{font-size:9pt;color:#a23c21;margin:0 0 3mm}
 .salary-print-sheet.sp-invalid .sp-section,.salary-print-sheet.sp-invalid .sp-pay,.salary-print-sheet.sp-invalid .sp-meta{display:none}
}
`;
document.head.appendChild(printStyle);
const printSheet=document.createElement("article");
printSheet.className="salary-print-sheet";
printSheet.innerHTML=`
<div class="sp-head"><div class="sp-brand">STOLDOM.SITE<small>Бухгалтерские инструменты</small></div><div class="sp-date">Республика Казахстан<br>Дата формирования: <span data-print="date"></span></div></div>
<h1>Расчёт заработной платы</h1><div class="sp-sub">Расчётный период: <strong data-print="period"></strong></div>
<div class="sp-meta">
<div><span>Работодатель / налоговый режим</span><strong data-print="regime"></strong></div>
<div><span>Базовый вычет 30 МРП</span><strong data-print="deduction"></strong></div>
<div><span>Облагаемый доход до расчётного месяца</span><strong data-print="prior"></strong></div>
<div><span>Уплата ОПВР</span><strong data-print="opvrFlag"></strong></div>
</div>
<div class="sp-section"><h2>01. Начисления и удержания работника</h2>
<table class="sp-table"><thead><tr><th>Наименование</th><th>Сумма, ₸</th></tr></thead><tbody>
<tr><td>Начисленная заработная плата</td><td data-print="gross"></td></tr>
<tr><td>ОПВ — 10%</td><td data-print="opv"></td></tr>
<tr><td>ВОСМС — 2%</td><td data-print="vosms"></td></tr>
<tr class="sp-context"><td>Облагаемый доход для ИПН (справочно)</td><td data-print="base"></td></tr>
<tr><td>ИПН — 10% / 15%</td><td data-print="ipn"></td></tr>
<tr class="sp-total"><td>Итого удержано</td><td data-print="withheld"></td></tr>
<tr><td>Заработная плата на руки</td><td data-print="net"></td></tr>
<tr><td>Выплаченный аванс</td><td data-print="advance"></td></tr>
</tbody></table></div>
<div class="sp-section"><h2>02. Налоги и отчисления работодателя</h2>
<table class="sp-table"><thead><tr><th>Наименование</th><th>Сумма, ₸</th></tr></thead><tbody>
<tr><td>ОПВР — 3,5%</td><td data-print="opvr"></td></tr>
<tr><td>Социальные отчисления — 5%</td><td data-print="so"></td></tr>
<tr><td>ООСМС — 3%</td><td data-print="oosms"></td></tr>
<tr><td>Социальный налог</td><td data-print="sn"></td></tr>
<tr class="sp-total"><td>Итого за счёт работодателя</td><td data-print="employer"></td></tr>
<tr class="sp-total"><td>Полная стоимость сотрудника</td><td data-print="total"></td></tr>
</tbody></table></div>
<div class="sp-pay"><span>Остаток к выплате после аванса</span><strong data-print="balance"></strong></div>
<p class="sp-warning" data-print="warning"></p>
<div class="sp-note">МРП — 4 325 ₸ · МЗП — 85 000 ₸ · 2026 год.<br>Предварительный расчёт для обычного наёмного работника — гражданина РК, без специальных льгот и исключений. Требуется сверка с 1С. Не является расчётным листком из учётной системы.</div>
`;
document.body.appendChild(printSheet);
function prepareSalaryPrint(){
 recalc();
 const set=(key,value)=>{const el=printSheet.querySelector('[data-print="'+key+'"]');if(el)el.textContent=value;};
 const valid=!$("print").disabled;
 printSheet.classList.toggle("sp-invalid",!valid);
 set("date",new Intl.DateTimeFormat("ru-KZ",{day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()));
 set("period",$("period").selectedOptions[0].textContent+" 2026");
 set("regime",$("regime").selectedOptions[0].textContent);
 set("deduction",$("deduction").checked?"Применяется (129 750 ₸)":"Не применяется");
 set("opvrFlag",$("opvr").checked?"Применяется":"Не применяется");
 set("prior",valid?money($("prior").valueAsNumber):"—");
 set("advance",valid?money($("advance").valueAsNumber):"—");
 document.querySelectorAll("[data-result]").forEach(el=>set(el.dataset.result,el.textContent));
 set("warning",valid?$("status").textContent:"Расчёт не выполнен: "+$("status").textContent);
}
window.addEventListener("beforeprint",prepareSalaryPrint);

$("print").addEventListener("click",()=>{prepareSalaryPrint();if(!$("print").disabled)window.print();});
const month=new Date().getMonth()+1;
$("period").value=String(month);
recalc();
}
