'use strict';
const $=id=>document.getElementById(id);
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'","&#39;");
const cents=n=>Math.round(n*100);
const fmt=n=>Number.isFinite(n)?n.toLocaleString('ru-RU',{maximumFractionDigits:2}):'—';
const money=(n,c)=>fmt(n)+' '+(c==='KZT'?'₸':esc(c||''));
const date=d=>d?d.split('-').reverse().join('.'):'—';
const label=s=>String(s||'').trim().replace(/^товарищество\s+с\s+ограниченной\s+ответ\S*ностью/i,'ТОО').replace(/^индивидуальный\s+предприниматель/i,'ИП');
const text=v=>typeof v==='string'&&v.length>0;
const pack=new Map();
let records=[],visible=[],issues=true;
function validate(data){
 if(!['stoldom.esf.preview.1','stoldom.esf.preview.2'].includes(data?.schema)||!text(data.organization_id)||!/^\d{4}-(0[1-9]|1[0-2])$/.test(data.month)||!Array.isArray(data.esf))throw Error('Нужна выгрузка STOLDOM Export ESF Preview.');
 if(data.errors!==0)throw Error('Неполная выгрузка. Проверь ошибки чтения в 1С.');
 indexInventory(data);
 const ids=new Set();
 for(const e of data.esf){
  if(!text(e.id)||ids.has(e.id)||!text(e.date)||!e.date.startsWith(data.month+'-')||typeof e.turnover_date!=='string'||!Number.isFinite(e.total)||!Number.isFinite(e.vat)||
   !['primary','invoices','items','suppliers','buyers'].every(k=>Array.isArray(e[k])&&e[k].every(i=>i&&typeof i==='object'))||
   e.primary.some(p=>!text(p.id)||typeof p.date!=='string')||e.items.some(i=>!Number.isFinite(i.total)||!Number.isFinite(i.vat)))throw Error('Проверь строки, даты и идентификаторы ЭСФ.');
  ids.add(e.id);
 }
}
const primaryKind=incoming=>incoming?'ПоступлениеТоваровУслуг':'РеализацияТоваровУслуг';
const normalize=v=>label(v).toLowerCase().replace(/[^a-zа-яёәғқңөұүһі0-9]/giu,'');
function indexInventory(data){
 const index=new Map();
 if(data.schema!=='stoldom.esf.preview.2')return index;
 for(const b of data.inventory||[]){
  const k=b.kind+'/'+b.month;
  if(index.has(k)||!Array.isArray(b.docs)||b.count!==b.docs.length||new Set(b.docs.map(d=>d?.id)).size!==b.count||
    b.docs.some(d=>!d||!text(d.id)||typeof d.posted!=='boolean'||!text(d.date)||d.date.slice(0,7)!==b.month||!Number.isFinite(d.total)))throw Error('Проверь полноту списка первичных документов.');
  const days=new Map();
  for(const d of b.docs){
   if(!days.has(d.date))days.set(d.date,[]);
   days.get(d.date).push(d);
  }
  index.set(k,days);
 }
 return index;
}
function compareUnlinked(r,reasons,links){
 const {e,org,incoming,inventory}=r;
 const noun=incoming?'Поступление':'Реализация';
 const day=e.turnover_date,kind=primaryKind(incoming);
 const parties=incoming?e.suppliers:e.buyers;
 const missing=incoming?'Не найдена связь с поступлением':'Не найдена связь с реализацией';
 if(!day){reasons.push('Нет даты оборота');return}
 const days=inventory.get(kind+'/'+day.slice(0,7));
 if(!days){reasons.push(missing+' · Нет выгрузки первички');return}
 if(parties.length!==1||(!parties[0].party_id&&!normalize(parties[0].name))||!e.currency){
  reasons.push('Недостаточно реквизитов для поиска');return;
 }
 const party=parties[0],docs=days.get(day)||[];
 const possible=[];
 for(const d of docs){
  const sameAmount=cents(d.total)===cents(e.total);
  const byID=!!(party.party_id&&d.party_id&&party.party_id===d.party_id);
  const byName=!!(normalize(party.name)&&normalize(party.name)===normalize(d.party));
  const matchCurrency=d.currency_id&&e.currency_id?d.currency_id===e.currency_id:
   !!d.currency&&String(d.currency).trim().toUpperCase()===e.currency.trim().toUpperCase();
  const conflicts=[];
  if(!byID&&!byName)conflicts.push('Проверь контрагента');
  if(byName&&!byID&&party.party_id&&d.party_id)conflicts.push('Разные карточки контрагента');
  if(!matchCurrency)conflicts.push('Проверь валюту');
  if(links.has(org+'/'+d.id))conflicts.push('Уже есть связь с другой ЭСФ');
  if(!d.posted)conflicts.push('Не проведено');
  const candidate={...d,kind,conflicts};
  if(sameAmount&&(byID||byName))r.candidates.push(candidate);
  else if(sameAmount)possible.push(candidate);
 }
 if(!r.candidates.length&&possible.length)r.candidates=possible;
 const a=r.candidates;
 if(a.length===1){
  reasons.push((a[0].conflicts.length?'Возможное совпадение':noun+' без привязки'),...a[0].conflicts);
 }else if(a.length>1)reasons.push('Несколько кандидатов ('+a.length+')');
 else if(reasons.length)reasons.push(missing);
 else{
  r.red=true;
  reasons.push(noun+' не '+(incoming?'найдено':'найдена')+' по дате и сумме');
 }
}
function candidateDetails(r){
 if(!r.candidates.length)return '';
 return '<h3>Возможные документы в 1С</h3>'+r.candidates.map(d=>'<p><b>'+docName(d.kind)+' № '+esc(shortNo(d.number))+'</b> от '+esc(date(d.date))+' · '+esc(d.party)+' · '+money(d.total,d.currency)+' · '+(d.posted?'Проведено':'Не проведено')+'</p><small>'+esc(d.conflicts.join(' · '))+'</small>').join('')+'<p class="hint">Сравни позиции и основание в 1С. Совпадение не создаёт привязку.</p>';
}

function model(){
 const rows=[],counts=new Map(),links=new Map();
 for(const data of pack.values()){
 const inventory=indexInventory(data);
 for(const e of data.esf){
  const incoming=e.direction==='Входящий',org=data.organization_id;
  const parties=incoming?e.suppliers:e.buyers,own=incoming?e.buyers:e.suppliers;
  const company=own.length===1?label(own[0].name):'';
  const party=parties.map(x=>label(x.name)).join(', ')||'Без названия';
  const bins=parties.map(x=>x.bin).join(' ');
  const key=JSON.stringify([org,e.direction,e.registration||e.id]);
  counts.set(key,(counts.get(key)||0)+1);
  for(const p of e.primary){const k=org+'/'+p.id;links.set(k,(links.get(k)||0)+1)}
  rows.push({e,org,incoming,party,company,bins,key,inventory,candidates:[],red:false});
 }
 }
 for(const r of rows){
  const {e,org,incoming,key}=r,reasons=[];
  if(counts.get(key)>1)reasons.push('Повтор номера');
  if(!['Входящий','Исходящий'].includes(e.direction))reasons.push('Нет направления');
  if(!['Созданный','Доставленный'].includes(e.status))reasons.push(e.status||'Проверить статус');
  if(e.kind!=='Обычный')reasons.push(e.kind||'Проверить вид');
  if(!e.registration)reasons.push('Нет рег. номера');
  if(e.invoices.some(i=>i.deleted||!i.posted))reasons.push('Проверить счёт-фактуру');

  if(e.primary.length>1)reasons.push('Несколько оснований');
  for(const p of e.primary){
   if(p.deleted)reasons.push('Пометка удаления');
   else if(!p.posted)reasons.push('Не проведено');
   if(p.kind!==(incoming?'ПоступлениеТоваровУслуг':'РеализацияТоваровУслуг'))reasons.push('Другое основание');
   if(links.get(org+'/'+p.id)>1)reasons.push('Общее основание');
   if(e.primary.length===1){
    if(!Number.isFinite(p.total)||!e.currency)reasons.push('Сумма не проверена');
    else if(cents(p.total)!==cents(e.total))reasons.push('Суммы различаются');
   }
  }
  if(!e.items.length||['total','vat'].some(k=>e.items.reduce((a,i)=>a+cents(i[k]),0)!==cents(e[k])))reasons.push('Проверить строки');
  if(!e.primary.length)compareUnlinked(r,reasons,links);
  r.reason=[...new Set(reasons)].join(' · ');
 }
 return rows;
}
function table(head,lines){return '<table><thead><tr>'+head.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+lines.join('')+'</tbody></table>'}
function options(el,pairs){
 const prev=el.value;el.replaceChildren(...pairs.map(([v,t])=>new Option(t,v)));
 if(pairs.some(([v])=>v===prev))el.value=prev;
}
function setup(){
 records=model();
 const names=new Map();
 for(const p of pack.values())names.set(p.organization_id,'');
 for(const r of records)if(r.company&&!names.get(r.org))names.set(r.org,r.company);
 const pairs=[...names].map(([id,n])=>[id,n&&[...names.values()].filter(x=>x===n).length===1?n:(n||'Организация')+' · '+id.slice(0,8)]);
 $('work').hidden=!pack.size;$('empty').hidden=!!pack.size;
 options($('org'),[['','Все организации'],...pairs]);
 if(pairs.length===1)$('org').value=pairs[0][0];
 $('overview').textContent='Сводка по организациям ('+pairs.length+') · Файлов '+pack.size;
 $('firms').innerHTML=table(['Организация','ЭСФ','Есть документ в 1С','На проверку'],pairs.map(([id,n],i)=>{
  const a=records.filter(r=>r.org===id);
  return '<tr><td><button data-org="'+i+'">'+esc(n)+'</button></td><td>'+a.length+'</td><td>'+a.filter(r=>r.e.primary.length).length+'</td><td>'+a.filter(r=>r.reason).length+'</td></tr>';
 }));
 $('firms').onclick=ev=>{const i=ev.target.dataset.org;if(i!==undefined){$('org').value=pairs[i][0];$('portfolio').open=false;$('dir').value='';$('period').value='';$('search').value='';issues=true;periods()}};
 periods();
}
const selected=r=>!$('org').value||r.org===$('org').value;
const month=r=>r.e[$('basis').value].slice(0,7)||'Без даты';
function periods(){
 const months=[...new Set(records.filter(selected).map(month))].sort().reverse();
 options($('period'),[['','Все месяцы'],...months.map(m=>[m,date(m)])]);
 render();
}
const docName=k=>k==='ПоступлениеТоваровУслуг'?'Поступление':k==='РеализацияТоваровУслуг'?'Реализация':esc(k);
const shortNo=n=>String(n??'').replace(/^0+(?=\d)/,'');
function render(){
 const rows=records.filter(r=>selected(r)&&(!$('dir').value||r.e.direction===$('dir').value)&&(!$('period').value||month(r)===$('period').value));
 const count=rows.filter(r=>r.reason).length;
 $('scope').textContent=($('basis').value==='date'?'Выписка ЭСФ':'Оборот только по загруженным ЭСФ за')+' — '+[...new Set([...pack.values()].filter(p=>selected({org:p.organization_id})).map(p=>p.month))].sort().map(date).join(', ');
 const card=(title,v,sub)=>'<article class="'+(title==='На проверку'&&v?'attention':'')+'"><small>'+title+'</small><b>'+v+'</b><span>'+sub+'</span></article>';
 function amounts(title,dir){
  const a=rows.filter(r=>r.e.direction===dir),codes=new Set(a.map(r=>r.e.currency));
  const sum=k=>codes.size===1?money(a.reduce((s,r)=>s+cents(r.e[k]),0)/100,a[0].e.currency):codes.size?'Разные валюты':'—';
  return card(title+' · '+a.length,sum('total'),'НДС по ЭСФ '+sum('vat'));
 }
 $('cards').innerHTML=card('Всего ЭСФ',rows.length,'С документом 1С — '+rows.filter(r=>r.e.primary.length).length)+amounts('Получено','Входящий')+amounts('Выписано','Исходящий')+card('На проверку',count,'Не найдено — '+rows.filter(r=>r.red).length+' · Уточнить — '+rows.filter(r=>r.reason&&!r.red).length);
 $('issues').classList.toggle('active',issues);$('all').classList.toggle('active',!issues);
 $('all').textContent='Все ЭСФ · '+rows.length;
 $('issues').textContent='На проверку · '+count;
 const q=$('search').value.toLowerCase().replace(/\s/g,'');
 visible=rows.filter(({e,reason,party,bins,company,candidates})=>(!issues||reason)&&[e.number,e.registration,party,bins,company,e.total,...e.primary.map(p=>p.number),...candidates.map(p=>p.number)].join('|').toLowerCase().replace(/\s/g,'').includes(q)).sort((a,b)=>Number(b.red)-Number(a.red)||Number(!!b.reason)-Number(!!a.reason)||b.e.date.localeCompare(a.e.date));
 $('list').innerHTML=table(['№ ЭСФ / дата','Дата оборота','Контрагент','Сумма / НДС','Документ в 1С','Результат сверки'],visible.map(({e,reason,party,company,red,candidates},i)=>'<tr data-i="'+i+'"><td><button>№ '+esc(shortNo(e.number))+'</button><br>'+esc(date(e.date))+'</td><td>'+esc(date(e.turnover_date))+'</td><td>'+esc(party)+'<br><small>'+(e.direction==='Входящий'?'Получена':'Выписана')+(!$('org').value?' · '+esc(company):'')+'</small></td><td class="num">'+money(e.total,e.currency)+'<br><small>'+fmt(e.vat)+'</small></td><td>'+(e.primary.map(p=>docName(p.kind)+' № '+esc(shortNo(p.number))+'<br><small>'+esc(date(p.date))+'</small>').join('<br>')||(candidates.length?esc(docName(candidates[0].kind))+' № '+esc(shortNo(candidates[0].number))+'<br><small>'+esc(date(candidates[0].date))+(candidates.length>1?' и ещё '+(candidates.length-1):'')+'</small>':'<span class="missing">—</span>'))+'</td><td><span class="tag '+(red?'bad':reason?'warn':'')+'">'+esc(reason||'Сумма совпала')+'</span></td></tr>'));
 const focus=visible.length===1&&visible[0].e;
 $('tip').hidden=!focus||!!focus.primary.length;
 $('tip').textContent=$('tip').hidden?'':'В 1С проверь '+(focus.direction==='Входящий'?'поступления':'реализации')+' за '+(date(focus.turnover_date)||'период оборота')+' на сумму '+fmt(focus.total)+' '+(focus.currency==='KZT'?'₸':focus.currency||'')+'. Документ мог быть внесён вручную.';
 if(focus&&visible[0].candidates.length){
  const a=visible[0].candidates;
  $('tip').textContent=a.length===1?'Проверь в 1С документ № '+shortNo(a[0].number)+' от '+date(a[0].date)+'. Совпадение требует подтверждения.':'Открой строку и сравни найденные документы. Автоматического выбора нет.';
 }
 $('found').textContent=visible.length?'Показано '+visible.length+' из '+rows.length+' · Нажми на строку для подробностей':!rows.length?'Нет ЭСФ за выбранный период':q?'Ничего не найдено':'По выбранным условиям расхождений нет';
}
$('list').onclick=ev=>{
 const row=ev.target.closest('tr[data-i]');if(!row)return;
 const {e,reason,party,bins,company,red}=visible[row.dataset.i];
 $('body').innerHTML='<h2>ЭСФ № '+esc(e.number)+'</h2><p>'+esc(e.registration)+'</p><p>'+esc(company)+' · '+esc(e.direction)+'</p><h3>'+esc(party)+' '+esc(bins)+'</h3><p>Выписка '+esc(date(e.date))+' · Оборот '+esc(date(e.turnover_date))+'</p><p>'+esc([e.kind,e.status,e.state,e.related_number].filter(Boolean).join(' · '))+'</p><h2>'+money(e.total,e.currency)+' · НДС '+money(e.vat,e.currency)+'</h2><span class="tag '+(red?'bad':reason?'warn':'')+'">'+esc(reason||'Сумма совпала')+'</span><h3>Основания в 1С</h3>'+
 (e.primary.map(p=>'<p>'+docName(p.kind)+' № '+esc(p.number)+' от '+esc(date(p.date))+' · '+fmt(p.total)+' · '+(p.deleted?'Пометка удаления':p.posted?'Проведено':'Не проведено')+'</p>').join('')||
 candidateDetails(visible[row.dataset.i])||'<p class="hint">В 1С открой '+(e.direction==='Входящий'?'поступления':'реализации')+' за '+esc(date(e.turnover_date)||'период оборота')+' на сумму '+money(e.total,e.currency)+'. Если документ уже есть, проверь его связь с ЭСФ.</p>')+
 '<h3>Позиции ЭСФ</h3><div class="panel">'+table(['Наименование','Кол-во','Цена','НДС','Итого'],e.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+esc(i.qty)+' '+esc(i.unit)+'</td><td>'+fmt(i.price)+'</td><td>'+fmt(i.vat)+'</td><td>'+fmt(i.total)+'</td></tr>'))+'</div>';
 $('detail').showModal();
};
$('close').onclick=()=>$('detail').close();
$('org').onchange=$('basis').onchange=periods;
$('dir').onchange=$('period').onchange=$('search').oninput=render;
$('issues').onclick=()=>{issues=true;render()};$('all').onclick=()=>{issues=false;render()};
let generation=0;
async function ingest(files){
 const ticket=++generation,errors=[],incoming=new Map();
 for(const f of Array.from(files)){
  try{
   const content=await f.text();
   const data=JSON.parse(content.replace(/^\uFEFF/,''));
   validate(data);
   const id=data.organization_id+'/'+data.month;
   if(incoming.has(id))throw Error('В партии уже есть этот месяц фирмы. Использован первый файл.');
   incoming.set(id,data);
  }catch(err){errors.push(f.name+' — '+(err instanceof SyntaxError?'Файл не является JSON':err.message))}
 }
 if(ticket!==generation)return;
 let replaced=0;
 for(const [id,data] of incoming){if(pack.has(id))replaced++;pack.set(id,data)}
 if(incoming.size){
  $('period').value='';$('org').value='';$('dir').value='';$('search').value='';issues=true;setup();
 }
 if([...pack.values()].some(d=>d.schema==='stoldom.esf.preview.1'))errors.push('Файл v1 содержит только связанные документы. Для поиска без привязки нужна выгрузка v2.');
 if([...pack.values()].some(d=>d.warnings?.length))errors.push('Часть первичных документов недоступна. Проверь сводку выгрузки 1С.');
 if(replaced)errors.push('Обновлено выгрузок за тот же месяц — '+replaced);
 $('msg').textContent=errors.join('\n');
}
$('files').onchange=ev=>{ingest(ev.target.files);ev.target.value=''};
$('clear').onclick=()=>{generation++;pack.clear();$('msg').textContent='';$('body').replaceChildren();$('search').value='';setup()};
document.ondragover=ev=>{ev.preventDefault();$('empty').classList.add('drop')};
document.ondragleave=()=> $('empty').classList.remove('drop');
document.ondrop=ev=>{ev.preventDefault();document.ondragleave();ingest(ev.dataTransfer.files)};
if(location.protocol==='file:')$('home').removeAttribute('href');
