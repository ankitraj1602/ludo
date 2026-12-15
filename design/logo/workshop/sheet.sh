npx esbuild scene.js --bundle --outfile=b.js --loader:.json=json 2>&1 | grep -i -A6 error
S=$(pwd -W)
r(){ node shot.mjs "file:///$S/i.html?c=$1&w=$2&h=$3&fast=1&e=0.85" f_$1.png $2 $3 2>&1 | grep -i "err " ; }
r A 900 520; r B 900 560; r C 800 740; r D 900 520; for i in I1 I2 I3 I4; do r $i 512 512; done
node -e "
const s=require('../../../node_modules/sharp');(async()=>{const c=[];const L=[['A',0,0],['B',900,0],['D',0,520],['C',950,560]];for(const[n,x,y]of L)c.push({input:'f_'+n+'.png',left:x,top:y});['I1','I2','I3','I4'].forEach((n,i)=>c.push({input:'f_'+n+'.png',left:i*460,top:1310}));
await s({create:{width:1890,height:1830,channels:3,background:'#888'}}).composite(c).png().toFile('sheet0.png');await s('sheet0.png').resize(1400).toFile('sheet.png')})()"
