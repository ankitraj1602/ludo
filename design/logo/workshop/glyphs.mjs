// Letter shapes -> clean polygons (union of the glyphs of a word), in em units.
import * as fontkit from 'fontkit'; import C from 'clipper-lib'; import fs from 'fs';
const F=(f,w,s)=>`node_modules/@fontsource/${f}/files/${f}-${s}-${w}-normal.woff2`;
const K=1e5;
function word(file,text,{track=0,join=true}={}){
  const font=fontkit.create(fs.readFileSync(file)); const run=font.layout(text); const u=font.unitsPerEm; let x=0; const all=[]; const each=[];
  run.glyphs.forEach((g,i)=>{const pos=run.positions[i]; const contours=[]; let cur=[],p=[0,0];
    const ox=x+pos.xOffset, oy=pos.yOffset; const push=(a,b)=>cur.push({X:Math.round((a+ox)/u*K),Y:Math.round((b+oy)/u*K)});
    const N=14;
    for(const {command:c,args:a} of g.path.commands){
      if(c==='moveTo'){cur=[];push(a[0],a[1]);p=[a[0],a[1]];}
      else if(c==='lineTo'){push(a[0],a[1]);p=[a[0],a[1]];}
      else if(c==='quadraticCurveTo'){for(let k=1;k<=N;k++){const t=k/N,s=1-t;push(s*s*p[0]+2*s*t*a[0]+t*t*a[2],s*s*p[1]+2*s*t*a[1]+t*t*a[3]);}p=[a[2],a[3]];}
      else if(c==='bezierCurveTo'){for(let k=1;k<=N;k++){const t=k/N,s=1-t;push(s**3*p[0]+3*s*s*t*a[0]+3*s*t*t*a[2]+t**3*a[4],s**3*p[1]+3*s*s*t*a[1]+3*s*t*t*a[3]+t**3*a[5]);}p=[a[4],a[5]];}
      else if(c==='closePath'){if(cur.length>2)contours.push(cur);cur=[];}
    }
    if(contours.length){all.push(...contours);each.push(contours);}
    x+=pos.xAdvance+track*u;
  });
  const uni=cs=>{const c=new C.Clipper();c.AddPaths(cs,C.PolyType.ptSubject,true);const t=new C.PolyTree();c.Execute(C.ClipType.ctUnion,t,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);
    return C.JS.PolyTreeToExPolygons(t).map(e=>({outer:clean(e.outer),holes:e.holes.map(clean)}));};
  const clean=p=>C.Clipper.CleanPolygon(p,K*0.00008).map(q=>[q.X/K,q.Y/K]);
  return {shapes:join?uni(all):each.map(uni),width:x/u,asc:font.ascent/u};
}
const out={
 balooLUDO:word(F('baloo-2',800,'latin'),'LUDO',{join:false,track:0.02}),
 balooLudo:word(F('baloo-2',800,'latin'),'Ludo',{join:false,track:0.02}),
 balooB:word(F('baloo-2',800,'devanagari'),'बैठक'),
 balooBai:word(F('baloo-2',800,'devanagari'),'बै'),
 rozhaLudo:word(F('rozha-one',400,'latin'),'Ludo',{join:false,track:0.015}),
 rozhaLUDO:word(F('rozha-one',400,'latin'),'LUDO',{join:false,track:0.03}),
 rozhaB:word(F('rozha-one',400,'devanagari'),'बैठक'),
 yatraLUDO:word(F('yatra-one',400,'latin'),'LUDO',{join:false,track:0.02}),
 yatraB:word(F('yatra-one',400,'devanagari'),'बैठक'),
};
const bb=s=>{let a=[9,9,-9,-9];s.flat(2).forEach(e=>e.outer.forEach(([x,y])=>{a=[Math.min(a[0],x),Math.min(a[1],y),Math.max(a[2],x),Math.max(a[3],y)]}));return a};
for(const k in out){out[k].box=bb([out[k].shapes]);console.log(k,out[k].box.map(v=>v.toFixed(3)).join(' '))}
// where is the headline of the Devanagari words, and how thick
for(const k of ['balooB','rozhaB','yatraB']){const ys=out[k].shapes.flatMap(e=>e.outer).map(p=>p[1].toFixed(2));const m={};ys.forEach(y=>m[y]=(m[y]||0)+1);console.log(k,Object.entries(m).filter(([y])=>y>.4).sort((a,b)=>b[0]-a[0]).map(e=>e.join(':')).join(' '))}
fs.writeFileSync('glyphs.json',JSON.stringify(out));
