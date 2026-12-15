import { shareText } from './ranks.mjs';
// Client-side editorial card. All text, measurements and curves come from the visible sample.
export function drawCard(canvas, {book, pool, source, observed, balanceAt, name, reserve, balance}) {
  const ctx=canvas.getContext('2d');
  const white='#fbfbff', muted='#c3cbe3', violet='#b4a5ff', mint='#5bf2cd';
  const r=book.ranks.get(pool.address);
  const line=(x,y,x1,y1,color,width=2)=>{
    ctx.strokeStyle=color; ctx.lineWidth=width;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x1,y1); ctx.stroke();
  };
  function label(txt,x,y,h,weight,color,max=1440,align='left',family='"Segoe UI", sans-serif') {
    ctx.textAlign=align; ctx.fillStyle=color;
    do {ctx.font=weight+' '+h--+'px '+family;} while(ctx.measureText(txt).width>max && h>15);
    ctx.fillText(txt,x,y,max);
  }
  const fill=ctx.createLinearGradient(0,0,1600,900);
  fill.addColorStop(0,'#28224e'); fill.addColorStop(.51,'#10142c'); fill.addColorStop(1,'#0d3240');
  ctx.fillStyle=fill;ctx.fillRect(0,0,1600,900);
  for(let i=0;i<2;i++) {
    ctx.strokeStyle=i?mint:violet;ctx.lineWidth=4;
    ctx.beginPath();ctx.ellipse(90+14*i,83,15,26,.59,0,Math.PI*2);ctx.stroke();
  }
  label('Solana Pool Lens',142,95,34,700,white);
  label(observed,1524,93,28,500,muted,800,'right');
  line(76,145,1524,145,'#ffffff32');
  label(name,76,247,74,700,white,1320);
  label(pool.dex.toUpperCase()+'    /    '+pool.address,80,298,24,500,muted,1410,'left','Consolas, monospace');
  label('REPORTED USD',78,400,26,700,violet);
  label('NATIVE USDC',1524,400,26,700,mint,430,'right');
  label('#'+r.usd,72,529,120,700,white);
  label('#'+r.usdc,1524,529,120,700,mint,430,'right');
  label(reserve,78,603,41,600,white,400);
  label(balance+' USDC',1524,603,41,600,white,400,'right');
  const y=rank=>357+(rank-1)*246/Math.max(book.n-1,1);
  function curve(item,selected) {
    const a=y(item.usd), b=y(item.usdc);
    ctx.beginPath();ctx.moveTo(516,a);
    ctx.bezierCurveTo(776,a,824,b,1084,b);
    ctx.strokeStyle=selected?mint:'#ab9afe72';ctx.lineWidth=selected?8:2.7;ctx.stroke();
    ctx.fillStyle=selected?mint:'#998ceb';
    for(const [x,t] of [[516,a],[1084,b]]) {
      ctx.beginPath();ctx.arc(x,t,selected?12:3.7,0,Math.PI*2);ctx.fill();
    }
  }
  book.ranks.forEach((it)=>{if(it!==r)curve(it,false);});curve(r,true);
  const claim = r.usdShare!=null && r.usdcShare!=null
    ? shareText(r.usdShare)+' of reported USD  ·  '+shareText(r.usdcShare)+' of native USDC  ·  '+book.n+' matched pools'
    : 'Ranks among '+book.n+' matched pools at one point in time';
  label(claim,78,708,37,650,white);
  label('USD values both assets. USDC counts one token. Neither tells you what a sale would return.',78,759,28,400,muted);
  line(76,801,1524,801,'#ffffff32');
  label(source+(balanceAt?'  ·  USDC as of '+balanceAt:''),78,860,25,550,mint,884);
  label('bariscemsahin.github.io/solana-pool-lens/',1524,860,25,500,white,550,'right');
}
