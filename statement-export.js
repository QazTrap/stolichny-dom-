(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.StatementExport=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const columns=["Дата","Направление","Контрагент / ИИН/БИН","Сумма","Дт","Кт","Статья ДДС","Тип документа 1С","Комментарий / назначение"];
  const widths=[90,100,185,110,52,52,130,145,220];
  const value=v=>v===null||v===undefined||v===""?"—":String(v);
  function prepare({rows,allRows,company={},balances=[],core,currency="KZT"}){
    const period=core.statementPeriodLabel(company,allRows);
    const selectedPeriod=core.statementPeriodLabel({},rows);
    const t=core.totals(rows);
    const money=new Intl.NumberFormat("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2});
    const fmt=n=>money.format(n)+(currency==="KZT"?" ₸":" "+currency);
    const balance=n=>Number.isFinite(n)?fmt(n):"— (не указан)";
    const dates=rows.map(x=>core.dateText(x.date)).filter(d=>/^\d{2}\.\d{2}\.\d{4}$/.test(d)).map(d=>d.slice(6,10)+"-"+d.slice(3,5)+"-"+d.slice(0,2)).sort();
    return {filename:dates.length?"STOLDOM_Операции_"+dates[0]+"_"+dates[dates.length-1]+".pdf":"STOLDOM_Операции_без_дат.pdf",columns:[...columns],meta:[
      ["Организация / ИП",value(company.name)],["ИИН/БИН",value(company.bin)],["Банк",value(company.bank)],["Счёт",value(company.account)],
      ["Период исходной выписки",period.text],["Даты операций по фильтру",selectedPeriod.text],
      ["Входящий остаток (вся выписка)",balance(balances[0])],["Исходящий остаток (вся выписка)",balance(balances[1])],
      ["Приход по фильтру",fmt(t.incoming)],["Расход по фильтру",fmt(t.outgoing)],["Количество операций",t.count+" из "+allRows.length],
      ...(t.unknown?[["Направление не определено",String(t.unknown)]]:[])
    ],rows:rows.map(x=>[value(x.date),value(x.direction),[value(x.name||x.originalName),x.bin].filter(Boolean).join("\n"),fmt(Number(x.amount)||0),value(x.debit),value(x.credit),value(x.article),value(x.docType),value(x.comment||x.purpose)])};
  }
  function print(report){
    const section=document.getElementById("statementPrintDocument");
    const node=(tag,text)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;return el;};
    const info=node("dl");
    for(const [label,v] of report.meta)info.append(node("dt",label),node("dd",v));
    const table=node("table"),colgroup=node("colgroup");
    for(const w of widths){const col=node("col");col.style.width=(w/1084*100)+"%";colgroup.append(col);}
    table.append(colgroup);
    const head=table.createTHead().insertRow();
    for(const label of report.columns)head.append(node("th",label));
    const body=table.createTBody();
    for(const row of report.rows){const tr=body.insertRow();for(const cell of row)tr.append(node("td",cell));}
    section.replaceChildren(node("h1","STOLDOM.SITE — Банковские операции"),info,table);
    section.hidden=false;
    document.body.classList.add("statement-printing");
    const cleanup=()=>{document.body.classList.remove("statement-printing");section.hidden=true;section.replaceChildren();};
    window.addEventListener("afterprint",cleanup,{once:true});
    try{window.print();}catch(e){window.removeEventListener("afterprint",cleanup);cleanup();throw e;}
  }
  async function pdf(report,imagePdf){
    const W=1240,H=1754,M=78,BOTTOM=H-85,LH=24;
    const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Не удалось подготовить PDF");
    const pages=[];let y,page=0;
    function font(size,bold){ctx.font=(bold?"bold ":"")+size+"px Arial,sans-serif";}
    function draw(text,x,yy,size=20,bold=false){font(size,bold);ctx.fillStyle="#17233a";ctx.fillText(String(text),x,yy);}
    function wrap(text,max,size=20,bold=false){
      font(size,bold);const out=[];
      for(const part of String(text).split(/\r?\n/)){
        let line="";
        for(const word of part.split(/\s+/)){
          const candidate=line?line+" "+word:word;
          if(ctx.measureText(candidate).width<=max){line=candidate;continue;}
          if(line){out.push(line);line="";}
          for(const ch of word){if(line&&ctx.measureText(line+ch).width>max){out.push(line);line="";}line+=ch;}
        }
        out.push(line);
      }return out;
    }
    function start(){page++;ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);draw("STOLDOM.SITE — Банковские операции",M,105,35,true);y=145;}
    async function finish(){
      draw("STOLDOM.SITE  •  Страница "+page,M,H-35,19);
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось создать PDF")),"image/jpeg",0.95));
      pages.push(new Uint8Array(await blob.arrayBuffer()));
    }
    function header(){
      const lines=report.columns.map((v,i)=>wrap(v,widths[i]-12,18,true));
      const h=Math.max(...lines.map(a=>a.length))*LH+12;
      ctx.fillStyle="#e7edf5";ctx.fillRect(M,y,1084,h);
      let x=M;
      lines.forEach((a,i)=>{a.forEach((v,j)=>draw(v,x+6,y+23+j*LH,18,true));x+=widths[i];});
      y+=h;
    }
    start();
    for(const [label,v] of report.meta){
      const lines=wrap(label+": "+v,1084,21);
      for(const line of lines){if(y+LH>BOTTOM){await finish();start();}draw(line,M,y+22,21);y+=LH;}
      y+=6;
    }
    y+=14;
    if(y+130>BOTTOM){await finish();start();}
    header();
    for(const [index,row] of report.rows.entries()){
      const cells=row.map((v,i)=>wrap(v,widths[i]-12,18));
      const n=Math.max(...cells.map(a=>a.length));let pos=0;
      if(n*LH+12<=BOTTOM-250&&y+n*LH+12>BOTTOM){await finish();start();header();}
      while(pos<n){
        let count=Math.floor((BOTTOM-y-12)/LH);
        if(count<1){await finish();start();header();count=Math.floor((BOTTOM-y-12)/LH);}
        const take=Math.min(count,n-pos),h=take*LH+12;
        if(index%2===0){ctx.fillStyle="#f5f8fc";ctx.fillRect(M,y,1084,h);}
        let x=M;
        cells.forEach((lines,i)=>{
          ctx.strokeStyle="#d4dbe4";ctx.strokeRect(x,y,widths[i],h);
          lines.slice(pos,pos+take).forEach((v,j)=>draw(v,x+6,y+23+j*LH,18));x+=widths[i];
        });
        y+=h;pos+=take;
      }
    }
    await finish();return imagePdf(pages,W,H);
  }
  async function download(report){
    const bytes=await pdf(report,globalThis.KgdExport.imagePdf);
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    const link=document.createElement("a");link.href=url;link.download=report.filename;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return {prepare,print,pdf,download};
});
