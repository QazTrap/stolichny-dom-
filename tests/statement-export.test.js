const test=require("node:test");
const assert=require("node:assert/strict");
const E=require("../statement-export");
const C=require("../workspace-core");
test("statement export includes all filtered rows and preserves original balances",()=>{
 const all=Array.from({length:501},(_,i)=>({date:"01.12.2026",name:"ТОО Пример",bin:"000000000000",direction:i===500?"Исходящее":"Входящее",amount:10,comment:"Оплата"}));
 const rows=all.slice(0,500);
 const r=E.prepare({rows,allRows:all,company:{name:"ИП Тест",period:"01.12.2026 - 31.12.2026"},balances:[100,5090],core:C});
 assert.equal(r.rows.length,500);
 assert.equal(r.meta.find(x=>x[0]==="Количество операций")[1],"500 из 501");
 assert.match(r.meta.find(x=>x[0]==="Приход по фильтру")[1],/5\s?000,00/);
 assert.match(r.meta.find(x=>x[0]==="Исходящий остаток (вся выписка)")[1],/5\s?090,00/);
 assert.equal(r.filename,"STOLDOM_Операции_2026-12-01_2026-12-01.pdf");
 assert.equal(r.rows[0][8],"Оплата");
});
test("empty filter and unknown balances",()=>{
 const r=E.prepare({rows:[],allRows:[],core:C});
 assert.equal(r.rows.length,0);
 assert.match(r.meta.find(x=>x[0]==="Входящий остаток (вся выписка)")[1],/не указан/);
});
