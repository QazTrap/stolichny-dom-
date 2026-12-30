(function(root,factory){
  const api=factory();
  if(typeof module==="object"&&module.exports)module.exports=api;
  else root.StatementExport=api;
})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  const columns=["Дата","Направление","Контрагент / ИИН/БИН","Сумма","Дт","Кт","Статья ДДС","Тип документа 1С","Комментарий / назначение"];
  const widths=[90,100,185,110,52,52,130,145,220];
  const value=v=>v===null||v===undefined||v===""?"—":String(v);
  function prepare({rows,allRows,company={},balances=[],core,currency="KZT",hideLedger=false,markedOnly=false}){
    const period=core.statementPeriodLabel(company,allRows);
    const selectedPeriod=core.statementPeriodLabel({},rows);
    const t=core.totals(rows);
    const money=new Intl.NumberFormat("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:2});
    const fmt=n=>money.format(n)+(currency==="KZT"?" ₸":" "+currency);
    const balance=n=>Number.isFinite(n)?fmt(n):"— (не указан)";
    const dates=rows.map(x=>core.dateText(x.date)).filter(d=>/^\d{2}\.\d{2}\.\d{4}$/.test(d)).map(d=>d.slice(6,10)+"-"+d.slice(3,5)+"-"+d.slice(0,2)).sort();
    const indexes=columns.map((_,i)=>i).filter(i=>!hideLedger||(i!==4&&i!==5));
    return {widths:indexes.map(i=>widths[i]),filename:dates.length?"STOLDOM_Операции_"+dates[0]+"_"+dates[dates.length-1]+".pdf":"STOLDOM_Операции_без_дат.pdf",columns:indexes.map(i=>columns[i]),meta:[
      ["Организация / ИП",value(company.name)],["ИИН/БИН",value(company.bin)],["Банк",value(company.bank)],["Счёт",value(company.account)],
      ["Период исходной выписки",period.text],[markedOnly?"Даты отмеченных операций":"Даты операций по фильтру",selectedPeriod.text],
      ["Входящий остаток (вся выписка)",balance(balances[0])],["Исходящий остаток (вся выписка)",balance(balances[1])],
      [markedOnly?"Приход по отмеченным":"Приход по фильтру",fmt(t.incoming)],[markedOnly?"Расход по отмеченным":"Расход по фильтру",fmt(t.outgoing)],["Количество операций",t.count+" из "+allRows.length],
      ...(t.unknown?[["Направление не определено",String(t.unknown)]]:[])
    ],rows:rows.map(x=>[value(x.date),value(x.direction),[value(x.name||x.originalName),x.bin].filter(Boolean).join("\n"),fmt(Number(x.amount)||0),value(x.debit),value(x.credit),value(x.article),value(x.docType),value(x.comment||x.purpose)].filter((_,i)=>indexes.includes(i)))};
  }
  function chooseOrientation(hideLedger=false){
    return new Promise(resolve=>{
      const dlg=document.createElement("dialog");dlg.className="sp-orientation";
      dlg.setAttribute("aria-labelledby","spOrientationTitle");
      const title=document.createElement("h3");title.id="spOrientationTitle";title.textContent="Ориентация страницы";
      const note=document.createElement("p");note.textContent=hideLedger?"Дт и Кт скрыты — в документе их не будет.":"Документ включает колонки Дт и Кт.";
      const choices=document.createElement("div");choices.className="sp-orientation-choices";
      const cancel=document.createElement("button");cancel.type="button";cancel.className="btn outline";cancel.textContent="Отмена";
      let selected=null;
      for(const [orientation,label] of [["portrait","Книжная"],["landscape","Альбомная"]]){
        const btn=document.createElement("button");btn.type="button";btn.className="btn outline";
        const icon=document.createElement("span");icon.className="sp-sheet "+orientation;icon.setAttribute("aria-hidden","true");
        const name=document.createElement("strong");name.textContent=label;
        btn.append(icon,name);btn.addEventListener("click",()=>{selected=orientation;dlg.close();});choices.append(btn);
      }
      cancel.addEventListener("click",()=>dlg.close());
      dlg.append(title,note,choices,cancel);document.body.append(dlg);
      dlg.addEventListener("close",()=>{dlg.remove();resolve(selected);},{once:true});
      try{dlg.showModal();}catch(e){dlg.remove();resolve(null);}
    });
  }
  function print(report,orientation="landscape"){
    const section=document.getElementById("statementPrintDocument");
    const node=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
    const headBlock=node("header",undefined,"sp-heading");
    headBlock.append(node("h1","БАНКОВСКИЕ ОПЕРАЦИИ"),node("p",report.meta[0][1],"sp-company"));
    const info=node("dl",undefined,"sp-info");
    for(const [label,v] of report.meta.slice(1,8)){const item=node("div");item.append(node("dt",label),node("dd",v));info.append(item);}
    const totals=node("div",undefined,"sp-totals");
    for(const [label,v] of report.meta.slice(8)){const item=node("div");item.append(node("span",label),node("strong",v));totals.append(item);}
    const table=node("table"),colgroup=node("colgroup");
    const ws=report.widths||widths, totalWidth=ws.reduce((a,b)=>a+b,0);
    for(const w of ws){const col=node("col");col.style.width=(w/totalWidth*100)+"%";colgroup.append(col);}
    table.append(colgroup);
    const head=table.createTHead().insertRow();
    for(const label of report.columns)head.append(node("th",label));
    const body=table.createTBody();
    for(const row of report.rows){const tr=body.insertRow();row.forEach((cell,i)=>{const label=report.columns[i];tr.append(node("td",cell,label==="Сумма"?"sp-money":["Дата","Дт","Кт"].includes(label)?"sp-center":undefined));});}
    section.replaceChildren(headBlock,info,totals,table);
    section.classList.toggle("sp-portrait",orientation==="portrait");
    section.hidden=false;
    const title=document.title;document.title="";
    document.body.classList.add("statement-printing");
    const cleanup=()=>{document.title=title;document.body.classList.remove("statement-printing");section.hidden=true;section.classList.remove("sp-portrait");section.replaceChildren();};
    window.addEventListener("afterprint",cleanup,{once:true});
    try{window.print();}catch(e){window.removeEventListener("afterprint",cleanup);cleanup();throw e;}
  }
  async function pdf(report,imagePdf,orientation="landscape"){
    const portrait=orientation==="portrait",W=portrait?1240:1754,H=portrait?1754:1240,M=portrait?64:76,BOTTOM=H-70,LH=portrait?23:26,TW=W-2*M;
    const ws=report.widths||widths,totalWidth=ws.reduce((a,b)=>a+b,0),cw=ws.map(w=>w/totalWidth*TW),tableFont=portrait?18:21;
    const canvas=document.createElement("canvas");canvas.width=W;canvas.height=H;
    const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("Не удалось подготовить PDF");
    const pages=[];let y,page=0;
    function font(size,bold){ctx.font=(bold?"bold ":"")+size+"px Arial,sans-serif";}
    function draw(text,x,yy,size=22,bold=false,color="#17233a",align="left"){font(size,bold);ctx.fillStyle=color;ctx.textAlign=align;ctx.fillText(String(text),x,yy);ctx.textAlign="left";}
    function wrap(text,max,size=22,bold=false){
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
    function start(){page++;ctx.fillStyle="#fff";ctx.fillRect(0,0,W,H);draw("БАНКОВСКИЕ ОПЕРАЦИИ",W/2,65,32,true,"#193653","center");y=90;
      for(const line of wrap(report.meta[0][1],TW,25,true)){draw(line,W/2,y+22,25,true,"#193653","center");y+=30;}
      ctx.fillStyle="#294d70";ctx.fillRect(M,y+8,TW,2);y+=26;
    }
    async function finish(){
      draw("Страница "+page,W/2,H-30,20,false,"#526174","center");
      const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error("Не удалось создать PDF")),"image/jpeg",0.95));
      pages.push(new Uint8Array(await blob.arrayBuffer()));
    }
    function header(){
      const lines=report.columns.map((v,i)=>wrap(v,cw[i]-16,tableFont,true));
      const h=Math.max(...lines.map(a=>a.length))*LH+12;
      ctx.fillStyle="#e7edf5";ctx.fillRect(M,y,TW,h);
      let x=M;
      lines.forEach((a,i)=>{ctx.strokeStyle="#aebdcd";ctx.strokeRect(x,y,cw[i],h);a.forEach((v,j)=>draw(v,x+8,y+LH-2+j*LH,tableFont,true));x+=cw[i];});
      y+=h;
    }
    start();
    const meta=report.meta.slice(1,8),half=(TW-28)/2;
    for(let i=0;i<meta.length;i+=2){
      const groups=meta.slice(i,i+2).map(([label,v])=>({label,lines:wrap(v,half-12,22)}));
      const h=27+Math.max(...groups.map(g=>g.lines.length))*LH+8;
      if(y+h+120>BOTTOM){await finish();start();}
      groups.forEach((g,j)=>{const x=M+j*(half+28);draw(g.label,x,y+18,19,false,"#526174");g.lines.forEach((v,k)=>draw(v,x,y+43+k*LH,22,true));});y+=h;
    }
    const summary=report.meta.slice(8),sw=TW/summary.length;
    const cards=summary.map(([label,v])=>({labels:wrap(label,sw-24,19),values:wrap(v,sw-24,25,true)}));
    const sh=Math.max(...cards.map(c=>c.labels.length*23+c.values.length*29))+26;
    if(y+sh+100>BOTTOM){await finish();start();}
    cards.forEach((c,i)=>{const x=M+i*sw;ctx.fillStyle="#f0f4f8";ctx.fillRect(x+2,y,sw-4,sh);c.labels.forEach((v,j)=>draw(v,x+12,y+22+j*23,19,false,"#526174"));c.values.forEach((v,j)=>draw(v,x+12,y+22+c.labels.length*23+j*29,25,true));});y+=sh+20;
    if(y+100>BOTTOM){await finish();start();}header();
    for(const [index,row] of report.rows.entries()){
      const cells=row.map((v,i)=>wrap(v,cw[i]-16,tableFont));
      const n=Math.max(...cells.map(a=>a.length));let pos=0;
      if(n*LH+12<=BOTTOM-270&&y+n*LH+12>BOTTOM){await finish();start();header();}
      while(pos<n){
        let count=Math.floor((BOTTOM-y-12)/LH);
        if(count<1){await finish();start();header();count=Math.floor((BOTTOM-y-12)/LH);}
        const take=Math.min(count,n-pos),h=take*LH+12;
        if(index%2===0){ctx.fillStyle="#f5f7fa";ctx.fillRect(M,y,TW,h);}
        let x=M;
        cells.forEach((lines,i)=>{
          ctx.strokeStyle="#c7d1dc";ctx.strokeRect(x,y,cw[i],h);
          const label=report.columns[i],align=label==="Сумма"?"right":["Дата","Дт","Кт"].includes(label)?"center":"left";
          const tx=align==="right"?x+cw[i]-8:align==="center"?x+cw[i]/2:x+8;
          lines.slice(pos,pos+take).forEach((v,j)=>draw(v,tx,y+LH-2+j*LH,tableFont,label==="Сумма","#17233a",align));x+=cw[i];
        });
        y+=h;pos+=take;
      }
    }
    await finish();return imagePdf(pages,W,H);
  }
  async function download(report,orientation="landscape"){
    const bytes=await pdf(report,globalThis.KgdExport.imagePdf,orientation);
    const url=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    const link=document.createElement("a");link.href=url;link.download=report.filename;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  }
  return {prepare,print,pdf,download,chooseOrientation};
});
