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
function allocateWrits(net,docs){
 const cents=n=>Math.round(n*100),N=Math.max(0,cents(net)),cap=Math.floor(N/2),ordinary=Math.max(0,Math.min(cap,N-5085100));
 const rows=docs.map(d=>{
  if(!Number.isFinite(d.amount)||d.amount<0||d.amount>1e9||d.mode==="percent"&&d.amount>100||d.debt!==null&&(!Number.isFinite(d.debt)||d.debt<0||d.debt>1e9))throw Error("Проверьте размер удержания и остаток долга.");
  const request=Math.min(d.debt===null?Infinity:cents(d.debt),d.mode==="fixed"?cents(d.amount):Math.round(N*(d.mode==="quarter"?1/4:d.mode==="third"?1/3:d.mode==="half"?1/2:d.amount/100)));
  return {...d,request,paid:0};
 });
 let used=0,review=false;
 for(let p=1;p<=5;p++){
  const group=rows.filter(d=>d.priority===p&&d.request>0);
  if(!group.length)continue;
  const total=group.reduce((s,d)=>s+d.request,0);
  const mixed=group.some(d=>d.exempt)&&group.some(d=>!d.exempt);
  const room=Math.max(0,(group.every(d=>d.exempt)?cap:ordinary)-used);
  const available=Math.min(total,room);
  if(mixed&&available<Math.min(total,Math.max(0,cap-used)))review=true;
  const parts=group.map(d=>{const n=available*d.request/total;d.paid=Math.floor(n);return {d,r:n-d.paid};}).sort((a,b)=>b.r-a.r);
  let rest=available-group.reduce((s,d)=>s+d.paid,0);
  for(const {d} of parts){if(rest<=0)break;if(d.paid<d.request){d.paid++;rest--;}}
  used+=available-rest;
  if(available<total)break;
 }
 return {total:used/100,review,rows:rows.map(d=>({...d,request:d.request/100,paid:d.paid/100,remaining:d.debt===null?null:(cents(d.debt)-d.paid)/100}))};
}
if(typeof module!=="undefined"){module.exports=payroll2026;module.exports.allocateWrits=allocateWrits;}
if(typeof document!=="undefined"){
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("ru-KZ",{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+" ₸";
const flag=id=>$(id).tagName==="SELECT"?$(id).value==="yes":$(id).checked;
const optionalAmount=id=>$(id).value===""?0:$(id).valueAsNumber;
function clearResult(){
 writUI.display.hidden=true;
 writCalc={total:0,rows:[],review:false};
 writUI.root.querySelectorAll(".writ-output").forEach(el=>el.textContent="");
 document.querySelectorAll("[data-result]").forEach(el=>el.textContent="—");
 $("print").disabled=true;
}
function writNotice(net,wr,balance,format){
 const cap=Math.floor(Math.max(0,Math.round(net*100))/2)/100;
 const limited=wr.rows.some(d=>d.paid<d.request), multiple=wr.rows.length>1;
 const error=balance<0;
 const messages=[];
 if(error)messages.push("Аванс превышает остаток после взысканий. Проверьте данные.");
 if(limited||multiple){
  messages.push(limited&&wr.total===cap?"Достигнут общий лимит удержаний — 50%.":limited?"Удержания ограничены допустимым размером или очередностью.":"Несколько исполнительных документов.");
  messages.push("Общий предел 50%: "+format(cap)+" · Фактически удержано: "+format(wr.total)+".");
  if(limited)messages.push("При обычных взысканиях дополнительно учитывается прожиточный минимум.");
 }
 if(wr.review)messages.push("Смешанные требования одной очереди: распределение предварительное, согласуйте его с ЧСИ.");
 else if(multiple)messages.push("Сверьте очерёдность и распределение с постановлениями ЧСИ.");
 return {text:messages.join("\n"),kind:error?"error":messages.length?"info":""};
}
function setStatus(message,kind=""){const el=$("status");el.textContent=message;el.dataset.kind=kind;}
function recalc(){
try{
 const missing=[$("regime"),$("period"),$("gross"),$("deduction"),$("opvr")].some(el=>el.type!=="checkbox"&&el.value==="");
 if(missing){clearResult();setStatus("");return;}
 const result=payroll2026({gross:$("gross").valueAsNumber,prior:optionalAmount("prior"),deduction:flag("deduction"),regime:$("regime").value,opvr:flag("opvr"),advance:optionalAmount("advance")});
 const wr=readWrits(result.net);
 result.balance=Math.round((result.balance-wr.total)*100)/100;
 for(const [key,value] of Object.entries(result)){const el=document.querySelector('[data-result="'+key+'"]');if(el)el.textContent=money(value);}
 const notice=writNotice(result.net,wr,result.balance,money);
 setStatus(notice.text,notice.kind);
 $("print").disabled=false;
}catch(e){clearResult();setStatus(e.message,"error");}
}
function initWritUI(){
 const root=document.createElement("div");
 root.innerHTML='<details class="writ-box"><summary>Алименты</summary><div id="alimony-list"></div><button type="button" data-add="alimony">+ Добавить алименты</button></details><details class="writ-box"><summary>Исполнительные листы</summary><div id="writ-list"></div><button type="button" data-add="writ">+ Добавить исполнительный лист</button></details><small>Размер по постановлению ЧСИ / исполнительному документу. Общий предел 50%; для обычных взысканий сохраняется ПМ 50 851 ₸. <a href="https://adilet.zan.kz/rus/docs/Z100000261_" target="_blank" rel="noopener">Ст. 94–95, 110–112</a>.</small>';
 root.className="writ-root";
 $("payroll").insertBefore(root,$("payroll").querySelector('button[type="submit"]'));
 const style=document.createElement("style");
 style.textContent=".writ-root{display:grid;gap:8px}.writ-box{border:1px solid #dce5ee;border-radius:10px;padding:10px;background:#f8fafc}.writ-box summary{cursor:pointer;font-weight:700;color:#173e69}.writ-box[open] summary{margin-bottom:10px}.writ-row{background:white;border:1px solid #dce5ee;border-radius:8px;padding:10px;display:grid;gap:8px;margin-bottom:8px}.writ-row label{font-size:13px;display:grid;gap:4px}.writ-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}.writ-row button{justify-self:end;padding:5px 9px;font-size:12px}.writ-output{font-size:12px;color:#244a70;overflow-wrap:anywhere}.writ-root small{font-size:12px}.writ-result{margin:0 0 12px;padding:9px 0;border-bottom:1px solid #dce5ee}.writ-result[hidden],.sp-writ[hidden]{display:none!important}.sp-writ{break-inside:auto!important}.sp-writ tr{break-inside:avoid}.sp-writ td{overflow-wrap:anywhere}@media(max-width:460px){.writ-grid{grid-template-columns:1fr}}";
 style.textContent += '@media screen{#status[data-kind="info"]:not(:empty){position:relative;padding:9px 10px 9px 32px;background:#fffaf0;border:1px solid #eadab0;border-radius:8px;color:#70531a;white-space:pre-line;font-size:12px;line-height:1.45}#status[data-kind="info"]:not(:empty)::before{content:"i";position:absolute;left:10px;top:10px;width:15px;height:15px;border:1px solid currentColor;border-radius:50%;text-align:center;line-height:14px;font-size:11px;font-weight:700}#status[data-kind="error"]:not(:empty){color:#a23c21;white-space:pre-line}}';
 document.head.appendChild(style);
 const display=document.createElement("div");display.className="writ-result";display.hidden=true;document.querySelector(".summary").after(display);
 const add=type=>{
  const a=type==="alimony",row=document.createElement("div");row.className="writ-row";row.dataset.type=type;
  row.innerHTML='<label>Номер документа (необязательно)<input data-w="number" type="text" maxlength="80" placeholder="№ исполнительного документа"></label>'+
  (a?'<label>Размер алиментов<select data-w="mode"><option value="quarter">1 ребёнок — 1/4</option><option value="third">2 детей — 1/3</option><option value="half">3 и более — 1/2</option><option value="percent">Другой процент</option><option value="fixed">Фиксированная сумма</option></select></label>':'<label>Вид взыскания / очередь<select data-w="category"><option value="5:0">Кредит / прочие — 5 очередь</option><option value="1:1">Долг по алиментам / вред здоровью / смерть кормильца — 1 очередь</option><option value="1:0">Трудовые требования — 1 очередь</option><option value="2:0">Требования 2 очереди</option><option value="3:0">Требования 3 очереди</option><option value="4:0">Налоги и обязательные платежи — 4 очередь</option></select></label><label>Способ удержания<select data-w="mode"><option value="percent">Процент</option><option value="fixed">Фиксированная сумма</option></select></label>')+
  '<div class="writ-grid"><label data-amount>Размер (% или ₸)<input data-w="amount" type="number" min="0" max="1000000000" step="0.01" value="'+(a?"0":"50")+'"></label><label>Остаток долга, ₸ (если есть)<input data-w="debt" type="number" min="0" max="1000000000" step="0.01" placeholder="Не ограничен"></label></div><div class="writ-output" aria-live="polite"></div><button type="button" data-remove>Удалить</button>';
  const mode=row.querySelector('[data-w="mode"]'),amount=row.querySelector('[data-w="amount"]');
  const sync=()=>{amount.parentElement.style.display=["fixed","percent"].includes(mode.value)?"grid":"none";amount.max=mode.value==="percent"?"100":"1000000000";};
  mode.addEventListener("change",sync);
  row.querySelector("[data-remove]").addEventListener("click",()=>{row.remove();recalc();});
  $(a?"alimony-list":"writ-list").appendChild(row);sync();recalc();
 };
 root.querySelectorAll("[data-add]").forEach(btn=>btn.addEventListener("click",()=>add(btn.dataset.add)));
 return {root,display};
}
function readWrits(net){
 const nodes=Array.from(writUI.root.querySelectorAll(".writ-row"));
 const docs=nodes.map((row,i)=>{
  const get=k=>row.querySelector('[data-w="'+k+'"]');
  const a=row.dataset.type==="alimony",category=a?["1","1"]:get("category").value.split(":");
  const mode=get("mode").value,amount=["fixed","percent"].includes(mode)?get("amount").valueAsNumber:0;
  return {mode,amount,debt:get("debt").value===""?null:get("debt").valueAsNumber,priority:Number(category[0]),exempt:category[1]==="1",name:(a?"Алименты":"Исполнительный лист")+(get("number").value.trim()?" № "+get("number").value.trim():" "+(i+1)),category:a?get("mode").selectedOptions[0].textContent:get("category").selectedOptions[0].textContent};
 });
 writCalc=allocateWrits(net,docs);
 const display=writUI.display;display.hidden=!nodes.length;display.replaceChildren();
 const line=(label,value)=>{const d=document.createElement("div");d.className="detail";const s=document.createElement("span"),v=document.createElement("strong");s.textContent=label;v.textContent=money(value);d.append(s,v);display.appendChild(d);};
 writCalc.rows.forEach((d,i)=>{nodes[i].querySelector(".writ-output").textContent="По документу: "+money(d.request)+" · Удержать: "+money(d.paid)+(d.remaining===null?"":" · Остаток долга: "+money(d.remaining));line(d.name,d.paid);});
 if(nodes.length)line("Всего исполнительные удержания",writCalc.total);
 return writCalc;
}
let writCalc={total:0,rows:[],review:false};
const writUI=initWritUI();
$("payroll").addEventListener("input",recalc);
$("payroll").addEventListener("change",recalc);
$("payroll").addEventListener("submit",e=>{e.preventDefault();recalc();});

/* Independent A4 print layout; the interactive calculator and formulas stay unchanged. */
const printStyle=document.createElement("style");
printStyle.textContent=`
.salary-print-sheet{display:none}
@page{size:A4 portrait;margin:12mm 12mm}
@media print{
 html,body{margin:0!important;padding:0!important;background:#fff!important;color:#172333!important}
 body>main{display:none!important}
 .salary-print-sheet{display:block!important;width:100%;font:12pt/1.28 Arial,sans-serif;color:#14243a;print-color-adjust:exact;-webkit-print-color-adjust:exact}
 .salary-print-sheet *{box-sizing:border-box}
 .sp-head{display:flex;align-items:center;justify-content:space-between;gap:8mm;border-bottom:3px solid #203c5d;padding-bottom:4mm;margin-bottom:5mm}
 .sp-brand{display:flex;align-items:center;gap:3mm;font-size:19pt;font-weight:800;letter-spacing:.5px;color:#203c5d}
 .sp-brand img{width:13mm;height:13mm;object-fit:contain;flex:none}
 .sp-brand small{display:block;font-size:9.5pt;font-weight:400;letter-spacing:0;color:#52647a;margin-top:1mm}
 .sp-date{text-align:right;font-size:10pt;color:#52647a;line-height:1.4}
 .salary-print-sheet h1{font-size:24pt;font-weight:750;letter-spacing:-.45pt;line-height:1.13;margin:0 0 2mm;color:#14243a}
 .sp-sub{font-size:11.5pt;color:#52647a;margin-bottom:4mm}
 .sp-meta{display:grid;grid-template-columns:1fr 1fr;gap:2.5mm 6mm;border:1px solid #aebed0;border-left:3px solid #203c5d;border-radius:2mm;padding:3mm 4mm;margin-bottom:5mm;background:#f6f8fb;break-inside:avoid}
 .sp-meta div{display:flex;flex-direction:column;gap:.6mm}
 .sp-meta span{font-size:9.5pt;color:#52647a}
 .sp-meta strong{font-size:11pt}
 .sp-section{break-inside:avoid;margin:0 0 4mm}
 .salary-print-sheet h2{font-size:13.5pt;font-weight:750;color:#203c5d;margin:0 0 2mm;break-after:avoid}
 .sp-table{width:100%;border-collapse:collapse;font-size:11.5pt;line-height:1.2;font-variant-numeric:tabular-nums}
 .sp-table th,.sp-table td{padding:2.1mm 3mm;border-bottom:1px solid #d6dee7;text-align:left}
 .sp-table th{font-size:10pt;background:#e7edf4;color:#203c5d;border-top:1px solid #aebed0;border-bottom:1px solid #aebed0}
 .sp-table th:last-child,.sp-table td:last-child{text-align:right;white-space:nowrap}
 .sp-table:not(.sp-writ .sp-table) td:last-child{font-weight:600}
 .sp-table .sp-total td{font-weight:700;border-top:1px solid #9dafc3;background:#eef2f7}
 .sp-table .sp-context td{color:#52647a}
 .sp-pay{display:flex;justify-content:space-between;align-items:center;gap:5mm;border:2px solid #203c5d;border-left:5px solid #203c5d;border-radius:2mm;background:#eef3f8;padding:4mm 5mm;margin:1mm 0 4mm;break-inside:avoid}
 .sp-pay span{font-weight:700;font-size:12pt;max-width:55%}
 .sp-pay strong{font-size:26pt;color:#203c5d;white-space:nowrap;font-variant-numeric:tabular-nums}
 .sp-note{font-size:9pt;line-height:1.35;color:#52647a;border-top:1px solid #b5c2d0;padding-top:3mm;break-inside:avoid}
 .sp-warning{font-size:10pt;color:#8b3926;margin:0 0 3mm}
 .sp-warning:empty{display:none}
 .sp-writ .sp-table{font-size:10pt;table-layout:auto}
 .sp-writ .sp-table th:not(:first-child),.sp-writ .sp-table td:not(:first-child){text-align:right;white-space:nowrap}
 .sp-writ .sp-table th,.sp-writ .sp-table td{padding:1.8mm 2mm}
 .sp-writ .sp-table thead{display:table-header-group}
 .sp-writ tr{break-inside:avoid}
 .salary-print-sheet.sp-has-writs .sp-table{font-size:10.5pt}
 .salary-print-sheet.sp-has-writs .sp-table td,.salary-print-sheet.sp-has-writs .sp-table th{padding-top:1.45mm;padding-bottom:1.45mm}
 .salary-print-sheet.sp-has-writs .sp-meta{margin-bottom:3mm;padding-top:2mm;padding-bottom:2mm}
 .salary-print-sheet.sp-has-writs .sp-section{margin-bottom:3mm}
 .salary-print-sheet.sp-has-writs .sp-writ .sp-table{font-size:9.5pt}
 .salary-print-sheet.sp-invalid .sp-section,.salary-print-sheet.sp-invalid .sp-pay,.salary-print-sheet.sp-invalid .sp-meta{display:none}
}
`;
document.head.appendChild(printStyle);
const printSheet=document.createElement("article");
printSheet.className="salary-print-sheet";
printSheet.innerHTML=`
<div class="sp-head"><div class="sp-brand"><img src="/stoldom-people-logo.webp?v=7" alt=""><div>STOLDOM.SITE<small>Бухгалтерские инструменты</small></div></div><div class="sp-date">Республика Казахстан<br>Дата формирования: <span data-print="date"></span></div></div>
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
<div class="sp-section sp-writ" hidden><h2>03. Удержания по исполнительным документам</h2><table class="sp-table"><thead><tr><th>Документ</th><th>Запрошено</th><th>Удержано</th><th>Остаток долга</th></tr></thead><tbody></tbody></table></div><div class="sp-pay"><span>Остаток к выплате после удержаний и аванса</span><strong data-print="balance"></strong></div>
<p class="sp-warning" data-print="warning"></p>
<div class="sp-note">МРП — 4 325 ₸ · МЗП — 85 000 ₸ · 2026 год.<br>Предварительный расчёт для обычного наёмного работника — гражданина РК, без специальных льгот и исключений. Требуется сверка с 1С. Не является расчётным листком из учётной системы.</div>
`;
document.body.appendChild(printSheet);
function renderWritPrint(valid){
 const ws=printSheet.querySelector(".sp-writ"),tbody=ws.querySelector("tbody");ws.hidden=!valid||!writCalc.rows.length;tbody.replaceChildren();
 printSheet.classList.toggle("sp-has-writs",!ws.hidden);
 if(ws.hidden)return;
 const add=(values,total=false)=>{const tr=document.createElement("tr");if(total)tr.className="sp-total";values.forEach(v=>{const td=document.createElement("td");td.textContent=v;tr.appendChild(td);});tbody.appendChild(tr);};
 writCalc.rows.forEach(d=>add([d.name+" · "+d.category,money(d.request),money(d.paid),d.remaining===null?"—":money(d.remaining)]));
 add(["Всего удержано","",money(writCalc.total),""],true);
}
function prepareSalaryPrint(){
 recalc();
 const set=(key,value)=>{const el=printSheet.querySelector('[data-print="'+key+'"]');if(el)el.textContent=value;};
 const valid=!$("print").disabled;
 printSheet.classList.toggle("sp-invalid",!valid);
 set("date",new Intl.DateTimeFormat("ru-KZ",{day:"2-digit",month:"2-digit",year:"numeric"}).format(new Date()));
 set("period",$("period").selectedOptions[0].textContent+" 2026");
 set("regime",$("regime").selectedOptions[0].textContent);
 set("deduction",flag("deduction")?"Применяется (129 750 ₸)":"Не применяется");
 set("opvrFlag",flag("opvr")?"Применяется":"Не применяется");
 set("prior",valid?money(optionalAmount("prior")):"—");
 set("advance",valid?money(optionalAmount("advance")):"—");
 document.querySelectorAll("[data-result]").forEach(el=>set(el.dataset.result,el.textContent));
 renderWritPrint(valid);
 printSheet.querySelector(".sp-warning").style.color=$("status").dataset.kind==="info"?"#52647a":"#8b3926";
 set("warning",valid?$("status").textContent:"Расчёт не выполнен. "+($("status").textContent||"Заполните обязательные параметры."));
}
window.addEventListener("beforeprint",prepareSalaryPrint);

$("print").addEventListener("click",()=>{prepareSalaryPrint();if(!$("print").disabled)window.print();});
document.querySelector('[data-result="balance"]').parentElement.firstChild.textContent="Остаток к выплате после удержаний и аванса";
const reset=document.getElementById("resetPayroll");
function resetPayroll(){
 $("payroll").reset();
 writUI.root.querySelectorAll(".writ-row").forEach(el=>el.remove());
 writUI.root.querySelectorAll("details").forEach(el=>el.open=false);
 recalc();
}
if(reset){
 reset.addEventListener("click",resetPayroll);
 resetPayroll();
 window.addEventListener("pageshow",event=>{if(event.persisted)resetPayroll();});
}else{
 $("period").value=String(new Date().getMonth()+1);
 recalc();
}
}
