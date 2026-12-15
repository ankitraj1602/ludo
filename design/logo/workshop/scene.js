import * as T from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import C from 'clipper-lib';
import G from './glyphs.json';
window.DONE=false;
const q=new URLSearchParams(location.search); const W=+q.get('w')||900,H=+q.get('h')||700,N=+q.get('s')||150,which=q.get('c'),clear=q.get('clear')==='1';
const scene=new T.Scene(); const K=1e5;
const col=h=>new T.Color(h);
const gold=(h='#f0b23e',r=.2)=>new T.MeshPhysicalMaterial({color:col(h),metalness:1,roughness:r});
const enamel=(h,r=.3)=>new T.MeshPhysicalMaterial({color:col(h),metalness:0,roughness:r,clearcoat:1,clearcoatRoughness:.04,ior:1.5});
const matte=(h,r=.6)=>new T.MeshPhysicalMaterial({color:col(h),roughness:r});
const RED='#c20410',GREEN='#04772c',YEL='#f0a800',BLUE='#0b32b4',IVORY='#efdfbd';
const toC=p=>p.map(([x,y])=>({X:Math.round(x*K),Y:Math.round(y*K)})), frC=p=>p.map(q=>[q.X/K,q.Y/K]);
const tree=t=>C.JS.PolyTreeToExPolygons(t).map(e=>({outer:frC(e.outer),holes:e.holes.map(frC)}));
function off(shapes,d){const o=new C.ClipperOffset(2,K*.0004);shapes.forEach(s=>{o.AddPath(toC(s.outer),C.JoinType.jtRound,C.EndType.etClosedPolygon);s.holes.forEach(h=>o.AddPath(toC(h),C.JoinType.jtRound,C.EndType.etClosedPolygon))});const t=new C.PolyTree();o.Execute(t,d*K);return tree(t);}
function union(...sets){const c=new C.Clipper();sets.flat().forEach(s=>{c.AddPath(toC(s.outer),C.PolyType.ptSubject,true);s.holes.forEach(h=>c.AddPath(toC(h),C.PolyType.ptSubject,true))});const t=new C.PolyTree();c.Execute(C.ClipType.ctUnion,t,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);return tree(t);}
const rect=(x0,y0,x1,y1,r=0)=>{const p=[];const c=[[x1-r,y0+r,-90],[x1-r,y1-r,0],[x0+r,y1-r,90],[x0+r,y0+r,180]];for(const[a,b,s]of c)for(let i=0;i<=16;i++){const t=(s+i*90/16)*Math.PI/180;p.push([a+r*Math.cos(t),b+r*Math.sin(t)]);}return {outer:p,holes:[]}};
const tf=(shapes,s,dx,dy)=>shapes.map(e=>({outer:e.outer.map(([x,y])=>[x*s+dx,y*s+dy]),holes:e.holes.map(h=>h.map(([x,y])=>[x*s+dx,y*s+dy]))}));
// A solid with a rounded edge. Every step of the rounding is a true inset of the outline (clipper), so that nothing folds over in tight curves,
// and the normals are worked out from the outline and not from the triangles.
function ext(shapes,depth,bevel,mat,z=0,seg=8){
  const P=[],Nn=[];const top=depth+2*bevel,low=depth+bevel;const key=q=>q.X+','+q.Y;const STEP=.012*K;
  const level=(d,h,t)=>{const o=new C.ClipperOffset(2,K*.0001);const base=[];shapes.forEach(s=>{for(const[pts,out]of[[s.outer,true],...s.holes.map(x=>[x,false])]){const a=toC(pts);if(C.Clipper.Orientation(a)!==out)a.reverse();base.push(a);}});
    let paths;if(d===0){paths=C.Clipper.SimplifyPolygons(base,C.PolyFillType.pftNonZero);}else{o.AddPaths(base,C.JoinType.jtRound,C.EndType.etClosedPolygon);paths=new C.Paths();o.Execute(paths,-d*K);}
    const at=new Map();paths=paths.map(a=>{const b=[];a.forEach((p,i)=>{const q=a[(i+1)%a.length];const n=Math.max(1,Math.ceil(Math.hypot(q.X-p.X,q.Y-p.Y)/STEP));for(let k=0;k<n;k++){const v={X:Math.round(p.X+(q.X-p.X)*k/n),Y:Math.round(p.Y+(q.Y-p.Y)*k/n)};const l=b[b.length-1];if(!l||l.X!==v.X||l.Y!==v.Y)b.push(v);}});return b;}).filter(b=>b.length>2);
    paths.forEach(b=>b.forEach((p,i)=>{const a=b[(i-1+b.length)%b.length],c=b[(i+1)%b.length];const u=[p.X-a.X,p.Y-a.Y],v=[c.X-p.X,c.Y-p.Y];const lu=Math.hypot(...u)||1,lv=Math.hypot(...v)||1;let nx=u[1]/lu+v[1]/lv,ny=-u[0]/lu-v[0]/lv;const l=Math.hypot(nx,ny)||1;at.set(key(p),[nx/l,ny/l]);}));
    return {paths,at,h,t};};
  const put=(p,L)=>{const n=L.at.get(key(p))||[0,0];P.push(p.X/K,p.Y/K,L.h);const c=Math.cos(L.t),s=Math.sin(L.t);const v=new T.Vector3(n[0]*c,n[1]*c,s||1e-6).normalize();Nn.push(v.x,v.y,v.z);};
  const fill=(polys,find)=>polys.forEach(e=>{const v=a=>a.map(q=>new T.Vector2(q.X,q.Y));const all=[e.outer,...e.holes].flat();T.ShapeUtils.triangulateShape(v(e.outer),e.holes.map(v)).forEach(([a,b,c])=>{let A=all[a],B=all[b],D=all[c];const x=(B.X-A.X)*(D.Y-A.Y)-(B.Y-A.Y)*(D.X-A.X);if(!x)return;if(x<0)[B,D]=[D,B];for(const q of[A,B,D])put(q,find(q));});});
  const diff=(a,b)=>{const c=new C.Clipper();c.PreserveCollinear=true;c.AddPaths(a,C.PolyType.ptSubject,true);if(b)c.AddPaths(b,C.PolyType.ptClip,true);const t=new C.PolyTree();c.Execute(b?C.ClipType.ctDifference:C.ClipType.ctUnion,t,C.PolyFillType.pftNonZero,C.PolyFillType.pftNonZero);return C.JS.PolyTreeToExPolygons(t);};
  const Ls=[];for(let i=0;i<=seg;i++){const t=i/seg*Math.PI/2;Ls.push(level(bevel*(1-Math.cos(t)),low+bevel*Math.sin(t),t));}
  const foot={...Ls[0],h:0};for(const b of Ls[0].paths)b.forEach((p,i)=>{const q=b[(i+1)%b.length];for(const[v,L]of[[p,foot],[q,foot],[q,Ls[0]],[p,foot],[q,Ls[0]],[p,Ls[0]]])put(v,L);});
  for(let i=0;i<seg;i++)fill(diff(Ls[i].paths,Ls[i+1].paths),q=>Ls[i+1].at.has(key(q))?Ls[i+1]:Ls[i]);
  fill(diff(Ls[seg].paths),()=>Ls[seg]);
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setAttribute('normal',new T.Float32BufferAttribute(Nn,3));
  const m=new T.Mesh(g,mat);m.position.z=z;const G2=new T.Group();G2.add(m);return G2;}
// A letter: a gold body with coloured enamel laid in its face
function inlaid(shapes,face,o={}){const {rim=.028,depth=.16,g=gold(),pill=.03}=o;const grp=new T.Group();grp.add(ext(off(shapes,rim),depth,.022,g));grp.add(ext(off(shapes,-.004),.02,pill,face,depth+.02-.015));return grp;}
function pawn(mat,o={}){const g=new T.Group();const P=[[0,0],[.34,0],[.365,.02],[.365,.07],[.34,.1],[.3,.12],[.27,.16],[.225,.27],[.18,.42],[.145,.56],[.13,.64]];
  const c=new T.SplineCurve(P.slice(5).map(p=>new T.Vector2(...p)));const pts=[...P.slice(0,5).map(p=>new T.Vector2(...p)),...c.getPoints(40)];
  let lg=new T.LatheGeometry(pts,96);g.add(new T.Mesh(toCreasedNormals(lg.toNonIndexed?lg:lg,.5),mat));
  const ring=(r,t,y)=>{const m=new T.Mesh(new T.TorusGeometry(r,t,24,96),o.gold||gold());m.rotation.x=Math.PI/2;m.position.y=y;g.add(m)};
  ring(.15,.035,.66);ring(.345,.028,.06);
  const head=new T.Mesh(new T.SphereGeometry(.205,96,64),mat);head.position.y=.84;g.add(head);return g;}
function die(size,o={}){const g=new T.Group();g.add(new T.Mesh(new RoundedBoxGeometry(size,size,size,10,size*.17),enamel(o.body||'#f4ead6',.3)));const h=size/2,d=size*.25;const m=o.pip?enamel(o.pip,.3):matte('#1c0d08',.5);
  const pip=(p,n,c)=>{const s=new T.Mesh(new T.SphereGeometry(size*.1,40,24),c||m);s.scale.set(1,1,.22);s.position.copy(p);s.lookAt(p.clone().add(n));g.add(s)};
  const L={1:[[0,0]],2:[[-1,1],[1,-1]],3:[[-1,1],[0,0],[1,-1]],4:[[-1,-1],[-1,1],[1,-1],[1,1]],5:[[-1,-1],[-1,1],[1,-1],[1,1],[0,0]],6:[[-1,-1],[-1,0],[-1,1],[1,-1],[1,0],[1,1]]};
  const f=o.faces||[5,6,3];for(const[a,b]of L[f[0]])pip(new T.Vector3(a*d,b*d,h),new T.Vector3(0,0,1));for(const[a,b]of L[f[1]])pip(new T.Vector3(a*d,h,b*d),new T.Vector3(0,1,0));for(const[a,b]of L[f[2]])pip(new T.Vector3(h,a*d,b*d),new T.Vector3(1,0,0));for(const[a,b]of L[2])pip(new T.Vector3(-h,a*d,b*d),new T.Vector3(-1,0,0));return g;}
// Light: a dark studio with large soft boxes, which is what makes metal look like metal
function studio(k=1,warm='#fff6ea'){const w=1024,h=512,d=new Float32Array(w*h*4);const boxes=[[.75,.86,.17,.09,7],[.56,.66,.05,.20,5],[.93,.62,.045,.20,3.5],[.75,.30,.2,.05,.8],[.25,.8,.2,.1,3]];const c=col(warm);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=(x+.5)/w,v=(y+.5)/h;let a=.04+.10*v;{let dx=Math.abs(u-.75);const e=Math.max(dx/.17,0);const vv=T.MathUtils.smoothstep(v,.43,.66);a+=1.25*vv*T.MathUtils.smoothstep(1.2-e,0,.5)+.25*T.MathUtils.smoothstep(1.2-e,0,.5);}for(const[cx,cy,rx,ry,p]of boxes){let dx=Math.abs(u-cx);dx=Math.min(dx,1-dx);const e=Math.max(dx/rx,Math.abs(v-cy)/ry);a+=p*T.MathUtils.smoothstep(1.12-e,0,.24);}const i=(y*w+x)*4;d[i]=a*c.r*k;d[i+1]=a*c.g*k;d[i+2]=a*c.b*k;d[i+3]=1;}
  const t=new T.DataTexture(d,w,h,T.RGBAFormat,T.FloatType);t.mapping=T.EquirectangularReflectionMapping;t.minFilter=t.magFilter=T.LinearFilter;t.wrapS=T.RepeatWrapping;t.needsUpdate=true;return t;}
let cam=new T.PerspectiveCamera(24,W/H,.1,100);let back=null;
const wall=(h,z=0,r=.45)=>{if(clear)return;const m=new T.Mesh(new T.PlaneGeometry(40,40),matte(h,r));m.position.z=z;scene.add(m)};
const view=(cx,cy,w,h,tx=0,ty=0,d=9)=>{const vf=Math.max(h,w/(W/H));cam.fov=2*Math.atan(vf/2/d)*180/Math.PI;cam.position.set(cx+tx*d,cy+ty*d,Math.sqrt(1-tx*tx-ty*ty)*d);cam.lookAt(cx,cy,.1);cam.updateProjectionMatrix()};
const C4=[RED,GREEN,YEL,BLUE];
const S={};
S.A=()=>{ // LUDO sits on the line of बैठक
  const b=G.balooB.shapes; const line=rect(-.06,.50,2.46,.63,.03); const w=union(b,[line]); const k=.78,x=.585,y=.70;
  const ludo=G.balooLUDO.shapes.map(s=>tf(s,k,x-G.balooLUDO.box[0]*k,y));
  // everything stands on one dark plate with a gold edge, so it reads on any colour
  const plate=off(off(union(w,...ludo),.16),-.05);const solid=plate.map(e=>({outer:e.outer,holes:[]}));
  scene.add(ext(off(solid,.035),.10,.03,gold('#e2a036',.2)));scene.add(ext(solid,.04,.02,matte('#4a0611',.55),.10));
  scene.add(ext(off(w,.004),.10,.03,gold('#ffc247',.17),.17));
  ludo.forEach((s,i)=>scene.add(inlaid(s,enamel(C4[i],.22),{rim:.03,depth:.12}).translateZ(.17)));
  wall('#0b2a26',-.02);view(1.2,.60,3.05,1.75,-.07,-.07);};
S.B=()=>{ // a jeweller's plaque
  const W2=1.5,H2=.86;const arch=(m)=>{const p=[];const w=W2-m,h=H2-m;const n=64;const P=[[0,h+.13-m*.2],[.30,h+.02],[.62,h],[w-.30,h],[w-.24,h-.18],[w-.02,h-.26],[w,h-.34]];const c=new T.CatmullRomCurve3([]);const side=[];
      const top=new T.CubicBezierCurve(new T.Vector2(0,h+.16),new T.Vector2(.14,h+.02),new T.Vector2(.3,h),new T.Vector2(.5,h)).getPoints(24);top.forEach(v=>side.push([v.x,v.y]));side.push([w-.3,h]);
      const c1=new T.EllipseCurve(w,h,.3,.3,Math.PI,1.5*Math.PI).getPoints(28);c1.forEach(v=>side.push([v.x,v.y]));
      const right=side;const all=[...right,...right.slice().reverse().map(([x,y])=>[x,-y]),...right.slice(1).map(([x,y])=>[-x,-y]),...right.slice(1).reverse().map(([x,y])=>[-x,y])];return [{outer:all.reverse(),holes:[]}]};
  const a=union(arch(0));scene.add(ext(off(a,.07),.12,.04,gold('#e2a036',.2)));scene.add(ext(a,.03,.02,enamel('#063a33',.22),.15));
  const ring=off(a,-.07),ri=off(a,-.085);const fr=ring.map((s,i)=>({outer:s.outer,holes:ri.map(r=>r.outer.slice().reverse())}));scene.add(ext(fr,.01,.004,gold('#ffd27a',.2),.215));
  const k=.98;const L=G.rozhaLudo;const cx=(L.box[0]+L.box[2])/2*k;L.shapes.forEach((s,i)=>scene.add(inlaid(tf(s,k,-cx,.04),enamel(IVORY,.25),{rim:.02,depth:.1,pill:.012}).translateZ(.215)));
  const kb=.80,B=G.rozhaB,bx=(B.box[0]+B.box[2])/2*kb;scene.add(ext(off(tf(B.shapes,kb,-bx,-.66),.012),.09,.014,gold('#ffc04a',.17),.215));
  [-1,1].forEach(s=>{const d=new T.Mesh(new T.OctahedronGeometry(.07,0),enamel(RED,.1));d.position.set(s*1.06,-.40,.24);d.scale.z=.6;scene.add(d);const r=new T.Mesh(new T.OctahedronGeometry(.1,0),gold());r.position.set(s*1.06,-.40,.2);r.scale.z=.4;scene.add(r)});
  wall('#1b0f12',-.02);view(0,.03,3.75,2.35,-.06,.03);};
S.C=()=>{ // the round board
  const circ=(r,n=200)=>({outer:Array.from({length:n},(_,i)=>[r*Math.cos(i/n*2*Math.PI),r*Math.sin(i/n*2*Math.PI)]),holes:[]});
  scene.add(ext([circ(1.5)],.14,.05,gold('#e2a036',.2)));
  const q4=(a0,r0,r1)=>{const p=[];const g=.035;for(let i=0;i<=50;i++){const a=a0+i/50*Math.PI/2;p.push([r1*Math.cos(a),r1*Math.sin(a)]);}p.push([0,0]);return {outer:p,holes:[]}};
  [0,1,2,3].forEach(i=>{const s=off([q4(i*Math.PI/2,0,1.4)],-.022);scene.add(ext(s,.02,.02,enamel([GREEN,RED,BLUE,YEL][i]),.21))});
  const band=rect(-1.72,-.40,1.72,.44,.16);scene.add(ext([band],.16,.04,gold('#d8952c',.22),.2));scene.add(ext(off([band],-.05),.02,.015,enamel('#0a1733',.22),.42));
  const L=G.balooLUDO,k=1.02,cx=(L.box[0]+L.box[2])/2*k;L.shapes.forEach(s=>scene.add(inlaid(tf(s,k,-cx,-.29),enamel(IVORY,.25),{rim:.025,depth:.09}).translateZ(.43)));
  const B=G.balooB,kb=.72,bx=(B.box[0]+B.box[2])/2*kb;scene.add(ext(off(tf(B.shapes,kb,-bx,-1.0),.045),.12,.02,enamel('#0a1733',.25),.25));scene.add(ext(off(tf(B.shapes,kb,-bx,-1.0),.01),.1,.02,gold('#ffc04a',.16),.34));
  const p=pawn(enamel(RED,.2));p.scale.setScalar(.92);p.rotation.x=.12;p.position.set(0,.5,.5);scene.add(p);
  wall('#0d1830',-.02);view(0,.06,3.7,3.4,0,.05);};
S.D=()=>{ // the O is a die
  const L=G.balooLUDO,k=1;L.shapes.slice(0,3).forEach((s,i)=>{scene.add(inlaid(tf(s,k,0,0),enamel([RED,GREEN,BLUE][i]),{rim:.035,depth:.2}))});
  const d=die(.62,{faces:[5,6,3]});d.position.set(2.27,.35,.32);d.rotation.set(.42,-.5,.12);scene.add(d);
  const pl=rect(.30,-.72,2.36,-.10,.30);scene.add(ext([pl],.10,.035,gold('#e2a036',.2)));scene.add(ext(off([pl],-.045),.02,.015,enamel('#8d0f1c',.22),.15));
  const B=G.balooB,kb=.62,bx=(B.box[0]+B.box[2])/2*kb;scene.add(ext(tf(B.shapes,kb,1.33-bx,-.62),.07,.016,gold('#ffd06a',.16),.195));
  wall('#f1e3c6',-.02,.7);view(1.36,.0,3.1,1.75,-.05,-.04);};
S.E=()=>{ // one pen for both scripts
  const L=G.yatraLUDO,k=.86,cx=(L.box[0]+L.box[2])/2*k;L.shapes.forEach((s,i)=>scene.add(ext(off(tf(s,k,-cx,.06),.02),.2,.03,gold('#ffbf4d',.17))));
  const B=G.yatraB,kb=.9,bx=(B.box[0]+B.box[2])/2*kb,dy=-.86;const w=union(tf(B.shapes,kb,-bx,dy));scene.add(inlaid(w,enamel('#c2101c',.25),{rim:.025,depth:.16,pill:.02}));
  wall('#120d22',-.02);view(0,-.02,3.3,1.95,.08,.05);};
const floor=(h,r=.4)=>{const m=new T.Mesh(new T.PlaneGeometry(60,60),matte(h,r));m.rotation.x=-Math.PI/2;m.position.y=-.22;scene.add(m)};
function boardTile(sz,y=0){const g=new T.Group();const base=new T.Mesh(new RoundedBoxGeometry(sz,.16,sz,8,.07),gold('#d8952c',.22));base.position.y=y-.08;g.add(base);const s=sz*.455;[[-1,-1,RED],[1,-1,GREEN],[1,1,YEL],[-1,1,BLUE]].forEach(([a,b,c])=>{const m=new T.Mesh(new RoundedBoxGeometry(s,.07,s,8,.034),enamel(c));m.position.set(a*sz*.236,y+.01,b*sz*.236);g.add(m)});return g;}
const ringOf=(cols,r0,r1,y)=>{cols.forEach((c,i)=>{const g=.03;const p=[];const a0=i*Math.PI/2;for(let k=0;k<=40;k++){const a=a0+k/40*Math.PI/2;p.push([r1*Math.cos(a),r1*Math.sin(a)])}for(let k=40;k>=0;k--){const a=a0+k/40*Math.PI/2;p.push([r0*Math.cos(a),r0*Math.sin(a)])}const m=ext(off([{outer:p,holes:[]}],-g),.03,.025,enamel(c));m.rotation.x=-Math.PI/2;m.position.y=y;scene.add(m)})};
const puck=(r,h,mat,y)=>{const m=ext([{outer:Array.from({length:180},(_,i)=>[r*Math.cos(i/90*Math.PI),r*Math.sin(i/90*Math.PI)]),holes:[]}],h,.03,mat);m.rotation.x=-Math.PI/2;m.position.y=y;scene.add(m)};
S.I1=()=>{ // a gathering: four pawns round a die
  puck(2.3,.1,gold('#e2a036',.2),-.2);ringOf([GREEN,RED,YEL,BLUE],.01,2.2,-.1);
  [[1,-1,GREEN],[-1,-1,RED],[-1,1,YEL],[1,1,BLUE]].forEach(([a,b,c])=>{const g=new T.Group();g.position.set(a*.93,0,b*.93);const d=ext([{outer:Array.from({length:120},(_,i)=>[.62*Math.cos(i/60*Math.PI),.62*Math.sin(i/60*Math.PI)]),holes:[]}],.02,.02,enamel(IVORY));d.rotation.x=-Math.PI/2;d.position.y=-.03;g.add(d);const p=pawn(enamel(c,.18));p.scale.setScalar(1.42);p.position.y=.02;g.add(p);scene.add(g)});
  const d=die(.72,{faces:[5,6,3]});d.position.set(0,.36,.1);d.rotation.y=.5;scene.add(d);
  floor('#052420');cam.fov=23;cam.position.set(0,7.9,7.0);cam.lookAt(0,.32,-.02);cam.updateProjectionMatrix();};
S.I2=()=>{ // one pawn on the board
  puck(1.75,.1,gold('#e2a036',.2),-.2);ringOf([GREEN,YEL,BLUE,RED],.01,1.66,-.1);puck(.92,.03,enamel(IVORY),-.04);const p=pawn(enamel(RED,.15));p.scale.setScalar(2.05);p.position.set(0,.05,0);scene.add(p);
  floor('#07123a');cam.fov=23;cam.position.set(0,4.6,7.6);cam.lookAt(0,.72,0);cam.updateProjectionMatrix();};
S.I3=()=>{ // the Hindi letter on four colours
  [[-1,1,RED],[1,1,GREEN],[1,-1,YEL],[-1,-1,BLUE]].forEach(([a,b,c])=>{const s=rect(a<0?-3:.03,b<0?-3:.03,a<0?-.03:3,b<0?-.03:3,.02);scene.add(ext([s],.05,.03,enamel(c)))});wall('#e2a036',0.0);
  const disc=[{outer:Array.from({length:260},(_,i)=>[.96*Math.cos(i/130*Math.PI),.96*Math.sin(i/130*Math.PI)]),holes:[]}];scene.add(ext(disc,.12,.05,gold('#e2a036',.2),.08));scene.add(ext(off(disc,-.09),.02,.02,matte('#4a0611',.55),.27));
  const B=G.balooBai,k=1.4;const cx=(B.box[0]+B.box[2])/2*k,cy=(B.box[1]+B.box[3])/2*k;scene.add(ext(off(tf(B.shapes,k,-cx,-cy),.02),.12,.035,gold('#ffc247',.16),.32));
  view(0,0,2.36,2.36,0,-.04);};
S.I4=()=>{ // a pawn sitting on a die
  const d=die(1.9,{faces:[5,6,3]});d.position.y=.95;d.rotation.y=-.62;scene.add(d);const p=pawn(enamel(RED,.15));p.scale.setScalar(1.62);p.position.set(0,1.88,0);scene.add(p);
  floor('#053d35');cam.fov=23;cam.position.set(0,5.4,9.6);cam.lookAt(0,1.72,0);cam.updateProjectionMatrix();};
S[which]();
scene.environment=studio(+q.get('k')||1);scene.background=clear?null:scene.environment;
const r=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});r.setPixelRatio(1);r.setSize(W,H);r.toneMapping=T.LinearToneMapping;r.toneMappingExposure=+q.get('e')||1;document.body.append(r.domElement);
(async()=>{const gl=r.getContext();const dbg=gl.getExtension('WEBGL_debug_renderer_info');console.log(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL));
 if(q.get('fast')){r.shadowMap.enabled=true;r.shadowMap.type=T.VSMShadowMap;const L=new T.DirectionalLight('#fff',.5);L.position.set(-2,6,8);L.castShadow=true;L.shadow.mapSize.set(4096,4096);Object.assign(L.shadow.camera,{left:-4,right:4,top:4,bottom:-4});L.shadow.radius=9;L.shadow.blurSamples=24;L.shadow.bias=-.0005;scene.add(L);scene.traverse(o=>{if(o.isMesh)o.castShadow=o.receiveShadow=true});r.render(scene,cam);window.DONE=true;return;}
 const pt=new WebGLPathTracer(r);pt.tiles.set(2,2);pt.bounces=6;pt.filterGlossyFactor=.4;pt.renderScale=1;pt.renderToCanvas=true;pt.rasterizeScene=false;pt.setScene(scene,cam);const t0=performance.now();
 while(pt.samples<N){pt.renderSample();if(performance.now()-t0>(+q.get('t')||270)*1000)break;await new Promise(f=>setTimeout(f,0));}
 console.log(which,'samples',pt.samples|0,Math.round((performance.now()-t0)/1000)+'s');window.DONE=true;})().catch(e=>{console.log('ERR',e.stack);window.DONE=true});
