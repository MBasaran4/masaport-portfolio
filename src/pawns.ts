/** Original miniature meshes, projected through the same axonometric camera as the board. */
export const PAWN_MODELS=[
 {id:'pawn',label:'Klasik piyon'}, {id:'car',label:'Otomobil'}, {id:'boat',label:'Yelkenli'}, {id:'hat',label:'Silindir şapka'},
 {id:'rocket',label:'Roket'}, {id:'tower',label:'Kale'}, {id:'chest',label:'Hazine sandığı'}, {id:'diamond',label:'Elmas'}
] as const;
export type PawnModel=typeof PAWN_MODELS[number]['id'];
export const pawnColors=['#a78bfa','#5ee2ac','#f5c67d','#82b6ff','#ff939e','#e1a2d8'] as const;
export function validPawn(x:unknown):x is PawnModel{return typeof x==='string'&&PAWN_MODELS.some(m=>m.id===x);}
export function defaultPawn(id:number):PawnModel{return PAWN_MODELS[Math.max(0,id)%PAWN_MODELS.length].id;}
export function pawnFor(p:{id:number;pawn?:unknown}):PawnModel{return validPawn(p.pawn)?p.pawn:defaultPawn(p.id);}
export function pawnLabel(model:PawnModel){return PAWN_MODELS.find(m=>m.id===model)?.label||PAWN_MODELS[0].label;}

type PawnVec=[number,number,number];
type PawnMat='body'|'dark'|'rim'|'rubber'|'glass'|'ivory'|'gold'|'wood'|'gem'|'metal';
type PawnMeshFace={vertices:PawnVec[];material:PawnMat;normals?:PawnVec[]};
type PawnView='iso'|'flat';
const pawnDot=(a:PawnVec,b:PawnVec)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const pawnNorm=(v:PawnVec):PawnVec=>{const l=Math.hypot(...v)||1;return [v[0]/l,v[1]/l,v[2]/l]};
const pawnMinus=(a:PawnVec,b:PawnVec):PawnVec=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const pawnCross=(a:PawnVec,b:PawnVec):PawnVec=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function pawnNormal(vs:PawnVec[]):PawnVec{return pawnNorm(pawnCross(pawnMinus(vs[1],vs[0]),pawnMinus(vs[2],vs[0])))}
function pawnMakeFace(vertices:PawnVec[],material:PawnMat):PawnMeshFace{return {vertices,material}}
function pawnRings(rings:PawnVec[][],material:PawnMat,caps=true,normals?:PawnVec[][]){
 const out:PawnMeshFace[]=[];const n=rings[0].length;
 for(let k=0;k<rings.length-1;k++)for(let i=0;i<n;i++){const j=(i+1)%n;out.push({...pawnMakeFace([rings[k][i],rings[k][j],rings[k+1][j],rings[k+1][i]],material),...(normals?{normals:[normals[k][i],normals[k][j],normals[k+1][j],normals[k+1][i]]}:{})})}
 if(caps){out.push(pawnMakeFace([...rings[0]].reverse(),material));out.push(pawnMakeFace(rings.at(-1)!,material))}return out;
}
function pawnLathe(profile:[number,number][],material:PawnMat,cx=0,cy=0,segments=32){
 const rings=profile.map(([z,rad])=>Array.from({length:segments},(_,i)=>{const a=i*Math.PI*2/segments;return [cx+Math.cos(a)*rad,cy+Math.sin(a)*rad,z] as PawnVec}));
 const normals=profile.map((_,k)=>{const a=profile[Math.max(0,k-1)],b=profile[Math.min(profile.length-1,k+1)],dz=b[0]-a[0],dr=b[1]-a[1];return Array.from({length:segments},(_,i)=>{const angle=i*Math.PI*2/segments;return pawnNorm([dz*Math.cos(angle),dz*Math.sin(angle),-dr])})});
 return pawnRings(rings,material,true,normals);
}
function pawnOval(profile:[number,number,number][],material:PawnMat,segments=28){
 const rings=profile.map(([z,rx,ry])=>Array.from({length:segments},(_,i)=>{const a=i*Math.PI*2/segments;return [Math.cos(a)*rx,Math.sin(a)*ry,z] as PawnVec}));
 const normals=profile.map(([_,rx,ry],k)=>{const a=profile[Math.max(0,k-1)],b=profile[Math.min(profile.length-1,k+1)];return Array.from({length:segments},(_,i)=>{const v=i*Math.PI*2/segments,x=Math.cos(v),y=Math.sin(v);return pawnNorm(pawnCross([-rx*y,ry*x,0],[(b[1]-a[1])*x,(b[2]-a[2])*y,b[0]-a[0]]))})});return pawnRings(rings,material,true,normals);
}
function pawnRectRing(cx:number,cy:number,z:number,w:number,d:number,corner:number):PawnVec[]{
 const x=w/2,y=d/2,b=Math.min(corner,x*.7,y*.7);
 return [[-x+b,-y],[x-b,-y],[x,-y+b],[x,y-b],[x-b,y],[-x+b,y],[-x,y-b],[-x,-y+b]].map(([u,v])=>[u+cx,v+cy,z]);
}
function pawnBox(cx:number,cy:number,z:number,w:number,d:number,h:number,material:PawnMat,bevel=.65){
 const b=Math.min(bevel,h*.33,w*.16,d*.16);
 return pawnRings([pawnRectRing(cx,cy,z,w-b,d-b,b),pawnRectRing(cx,cy,z+b,w,d,b),pawnRectRing(cx,cy,z+h-b,w,d,b),pawnRectRing(cx,cy,z+h,w-b,d-b,b)],material);
}
function pawnTransform(mesh:PawnMeshFace[],fn:(v:PawnVec)=>PawnVec){const origin=fn([0,0,0]);return mesh.map(f=>({...f,vertices:f.vertices.map(fn),...(f.normals?{normals:f.normals.map(n=>pawnNorm(pawnMinus(fn(n),origin)))}:{})}))}
function pawnSpin(mesh:PawnMeshFace[],angle:number,cx=0,cy=0){const c=Math.cos(angle),s=Math.sin(angle);return pawnTransform(mesh,([x,y,z])=>[x*c-y*s+cx,x*s+y*c+cy,z])}
function pawnPlate(vertices:PawnVec[],material:PawnMat){return [pawnMakeFace(vertices,material),pawnMakeFace([...vertices].reverse(),material)]}
function pawnPrism(points:PawnVec[],dy:number,material:PawnMat){
 const low=points.map(([x,y,z])=>[x,y-dy/2,z] as PawnVec),high=points.map(([x,y,z])=>[x,y+dy/2,z] as PawnVec);
 const out=[pawnMakeFace(low,material),pawnMakeFace([...high].reverse(),material)];
 for(let i=0;i<low.length;i++){const j=(i+1)%low.length;out.push(pawnMakeFace([low[j],low[i],high[i],high[j]],material))}return out;
}
const pawnMeshCache=new Map<PawnModel,PawnMeshFace[]>();
export function pawnMesh(model:PawnModel):PawnMeshFace[]{
 const cached=pawnMeshCache.get(model);if(cached)return cached;
 const faces:PawnMeshFace[]=[];const add=(...lists:PawnMeshFace[][])=>lists.forEach(list=>faces.push(...list));
 // Bevelled coloured collector-token plinth, with a narrow metallic rim.
 add(pawnLathe([[0,12.6],[.55,14],[1.6,14],[2.15,13.55]],'dark'),pawnLathe([[2.15,13.55],[2.65,13.6],[3.02,12.8]],'rim'),pawnLathe([[3.02,12.8],[3.4,12.3]],'body'));
 switch(model){
  case 'pawn':{
   add(pawnLathe([[3.35,9.2],[4.2,10],[5.4,10],[6.5,9],[8,7.7],[10,6.4],[13,5.4],[17,4],[20,4],[20.7,6.5],[22.2,6.7],[23.4,5.5],[24,4]],'body'));
   const head:[number,number][]=Array.from({length:15},(_,i)=>{const a=-Math.PI/2+i*Math.PI/14;return [29+Math.sin(a)*6.5,Math.max(.04,Math.cos(a)*6.5)]});add(pawnLathe(head,'body',0,0,32));break;
  }
  case 'hat':{
   add(pawnLathe([[3.4,12.3],[4.3,12.6],[5.15,12.2],[5.6,10.9],[5.7,8.1]],'body'),pawnLathe([[5.6,7.7],[6.2,7.9],[22.2,8.6],[23.1,8.15],[23.4,7.7]],'body'),pawnLathe([[6.5,8],[7,8.1],[9.7,8.2],[10,8.05]],'dark'),pawnLathe([[9.65,8.23],[10.2,8.24]],'rim'));
   add(pawnBox(7.3,3,7.4,1,3.1,2.1,'gold',.2));break;
  }
  case 'car':{
   add(pawnBox(0,0,5.3,21.5,10.8,2,'dark',.5),pawnBox(0,0,7,23,12.2,4,'body',1.1),pawnBox(7.1,0,10.1,7.8,11.2,1.55,'body',.55),pawnBox(-8,0,10,5.7,11,1.35,'body',.5));
   add(pawnRings([pawnRectRing(-1.4,0,10.4,13.8,10.4,.9),pawnRectRing(-2,0,12,12.5,9.7,.7),pawnRectRing(-3,0,16.7,7.6,8,.65)],'glass'),pawnBox(-3,0,16.4,8.6,8.8,1.35,'body',.5));
   // Four rubber tyres with metallic hubs; orient the cylinders along the axles.
   for(const x of [-7.2,7.2])for(const side of [-1,1]){
    const y=side*6.2,cz=6.7,orient=([u,v,w]:PawnVec):PawnVec=>[x+u,y+w,cz-v];
    add(pawnTransform(pawnLathe([[-1.15,2.7],[-.65,3.3],[.65,3.3],[1.15,2.7]],'rubber',0,0,24),orient));
    add(pawnTransform(pawnLathe([[side*1.16,1.55],[side*1.23,1.55]].sort((a,b)=>a[0]-b[0]) as [number,number][],'metal',0,0,16),orient));
   }
   for(const y of [-3.65,3.65]){add(pawnBox(11.3,y,8.1,.7,2.3,1.4,'ivory',.2),pawnBox(-11.1,y,8.1,.7,1.9,1.1,'dark',.2));}
   add(pawnBox(11.75,0,6.7,.8,10.6,.8,'metal',.2),pawnBox(-11.3,0,6.7,.8,10.2,.8,'metal',.2));break;
  }
  case 'boat':{
   add(pawnOval([[3.5,8.2,2.7],[5,10.8,3.9],[7.5,12,5.4],[9.2,11.6,5.2]],'dark'),pawnOval([[8.4,11.85,5.35],[9.3,11.7,5.2],[9.65,10.7,4.6]],'rim'),pawnOval([[9.62,10.8,4.4],[9.85,10.8,4.4]],'wood'));
   add(pawnLathe([[9.8,.55],[30,.40]],'metal',-.9,0,14));
   // Curved sails, constructed as a shallow series of cloth panels.
   for(const side of [-1,1]){
    const h=side===1?18:15,w=side===1?10:8.3,start=10.6,steps=9;
    const p=(v:number,outer:boolean):PawnVec=>[-.9+side*(outer?w*(1-v):.45),(.2+.94*Math.sin(Math.PI*v))*(outer?1:.10),start+h*v];
    for(let k=0;k<steps;k++){const v=k/steps,u=(k+1)/steps;add(pawnPlate([p(v,false),p(v,true),p(u,true),p(u,false)],side===1?'ivory':'body'))}
   }
   add(pawnPlate([[-.9,0,30],[3,0,28.7],[-.9,0,27.3]],'gold'));break;
  }
  case 'rocket':{
   // Decorative space rocket toy: smooth turned body, coloured nose, solid fins and porthole.
   add(pawnLathe([[4.1,3.2],[5.25,4.5],[8,5.15],[14,5.7],[22,5.45],[27,4.5]],'body'),pawnLathe([[27,4.5],[29,3.7],[31,2.7],[34,.08]],'rim'),pawnLathe([[3.5,2.5],[4.2,3.2],[5,3.45]],'dark'));
   for(let i=0;i<3;i++)add(pawnSpin(pawnPrism([[3.5,0,5],[10.1,0,3.9],[8.4,0,9],[4.7,0,18]],1.15,'dark'),Math.PI*2*i/3));
   const orient=([x,y,z]:PawnVec):PawnVec=>[5.05+z,y,18-x];
   add(pawnTransform(pawnLathe([[0,2.65],[.4,2.66],[.68,2.1]],'metal',0,0,24),orient),pawnTransform(pawnLathe([[.65,1.88],[.85,1.88]],'glass',0,0,24),orient));break;
  }
  case 'tower':{
   add(pawnLathe([[3.4,9],[4.3,9.2],[6.2,8.9],[7.2,7.6],[20,6.5],[22.4,7.6],[23.4,9.1],[25.2,9.1]],'body'),pawnLathe([[25.2,9],[25.6,8.8]],'dark'));
   for(let i=0;i<6;i++){const a=Math.PI*2*i/6;add(pawnSpin(pawnBox(7.2,0,25,3.2,4.1,5.2,'body',.45),a));}
   // A recessed door and arrow slit, on the visible tangent planes.
   add(pawnPlate([[7.77,-1.7,7.2],[7.77,1.7,7.2],[7.2,1.7,12.7],[7.05,0,14],[7.2,-1.7,12.7]],'dark'),pawnPlate([[-.9,6.9,16.5],[.9,6.9,16.5],[.9,6.7,19.6],[-.9,6.7,19.6]],'dark'));
   add(pawnLathe([[7.2,7.62],[7.7,7.54]],'rim'));break;
  }
  case 'chest':{
   add(pawnBox(0,0,3.4,20.8,13,8,'wood',.9),pawnBox(0,0,10.6,21.2,13.2,.9,'gold',.3));
   const lid=(x:number,a:number,offset=0):PawnVec=>[x,6.35*Math.sin(a),11.3+(5+offset)*Math.cos(a)];
   const steps=20,arc=Array.from({length:steps+1},(_,i)=>-Math.PI/2+i*Math.PI/steps);
   function band(lo:number,hi:number,material:PawnMat,offset=0){for(let k=0;k<steps;k++){const a=arc[k],b=arc[k+1];faces.push(pawnMakeFace([lid(lo,a,offset),lid(hi,a,offset),lid(hi,b,offset),lid(lo,b,offset)],material))}}
   band(-10.3,10.3,'wood');for(const x of [-7.8,7.8])band(x-1.05,x+1.05,'gold',.12);
   const end=arc.map(a=>lid(10.3,a));faces.push(pawnMakeFace([...end].reverse(),'wood'),pawnMakeFace(arc.map(a=>lid(-10.3,a)),'wood'));
   for(const x of [-7.8,7.8])add(pawnBox(x,6.45,4,2.1,.9,7,'gold',.2));
   add(pawnBox(0,6.85,8.2,3.5,.8,3.1,'gold',.35),pawnBox(0,7.3,9,1,.3,1,'dark',.05));break;
  }
  case 'diamond':{
   add(pawnLathe([[3.3,3.8],[3.8,4.2],[4.6,2.6],[5.5,1.8]],'metal'));
   const ring=(z:number,rad:number,phase=0)=>Array.from({length:8},(_,i)=>{const a=i*Math.PI/4+phase;return [Math.cos(a)*rad,Math.sin(a)*rad,z] as PawnVec});
   const low=ring(4,.2),belt=ring(16,9.9),upper=ring(22,6.5,Math.PI/8);
   for(let i=0;i<8;i++){const j=(i+1)%8;faces.push(pawnMakeFace([low[i],belt[j],belt[i]],'gem'),pawnMakeFace([belt[i],belt[j],upper[i]],'gem'),pawnMakeFace([belt[j],upper[j],upper[i]],'gem'))}
   faces.push(pawnMakeFace(upper,'gem'));break;
  }
 }
 pawnMeshCache.set(model,faces);return faces;
}
const pawnLight=pawnNorm([-.45,.35,.86]);
const pawnFill=pawnNorm([.66,-.35,.45]);
const pawnCamera=pawnNorm([.901,.901,.88]);
const pawnImageCache=new Map<string,string>();
function pawnMaterial(material:PawnMat,color:string):{rgb:number[];metal:number;gloss:number}{
 const body=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
 switch(material){
  case 'body':return {rgb:body,metal:.22,gloss:24};case 'rim':return {rgb:body.map(c=>Math.min(255,c*.72+64)),metal:.55,gloss:28};
  case 'dark':return {rgb:body.map(c=>c*.44+16),metal:.28,gloss:20};case 'rubber':return {rgb:[40,45,42],metal:0,gloss:14};
  case 'glass':return {rgb:[78,113,124],metal:.6,gloss:32};case 'ivory':return {rgb:[233,222,195],metal:.04,gloss:14};
  case 'gold':return {rgb:[208,164,89],metal:.65,gloss:30};case 'wood':return {rgb:[137,87,54],metal:.04,gloss:13};
  case 'gem':return {rgb:body.map(c=>Math.min(255,.90*c+25)),metal:.72,gloss:38};default:return {rgb:[168,180,175],metal:.63,gloss:31};
 }
}
function pawnLightRgb(normal:PawnVec,mat:{rgb:number[];metal:number;gloss:number},half:PawnVec){
 const {rgb,metal,gloss}=mat,diff=Math.max(0,pawnDot(normal,pawnLight)),fill=Math.max(0,pawnDot(normal,pawnFill)),spec=Math.max(0,pawnDot(normal,half))**gloss;
 const reflect=.53+.46*diff+.20*fill,shine=spec*(.16+metal*.45);
 return rgb.map((c,i)=>Math.max(0,Math.min(255,Math.round(c*reflect+(i===2?238:255)*shine))));
}
function pawnShade(normal:PawnVec,material:PawnMat,base:string,view:PawnVec){const half=pawnNorm([pawnLight[0]+view[0],pawnLight[1]+view[1],pawnLight[2]+view[2]]);return 'rgb('+pawnLightRgb(normal,pawnMaterial(material,base),half).join(',')+')'}
// Software-render a small transparent sprite using actual geometry, a depth buffer,
// interpolated surface normals and a fixed key/fill light. No runtime WebGL engine.
function pawnRaster(mesh:PawnMeshFace[],color:string,view:PawnView,camera:PawnVec,project:(v:PawnVec)=>number[],withShadow:boolean){
 if(typeof document==='undefined')return null;
 try{
  const scale=3,width=48*scale,height=58*scale,canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)return null;
  const sx=(x:number)=>(x+24)*scale,sy=(y:number)=>(y+44)*scale;
  const shadow=(x:number,y:number,rx:number,ry:number,opacity:number)=>{ctx.save();ctx.translate(sx(x),sy(y));ctx.scale(rx*scale,ry*scale);const gradient=ctx.createRadialGradient(0,0,.2,0,0,1);gradient.addColorStop(0,'rgba(7,20,14,'+opacity+')');gradient.addColorStop(1,'rgba(7,20,14,0)');ctx.fillStyle=gradient;ctx.beginPath();ctx.ellipse(0,0,1,1,0,0,Math.PI*2);ctx.fill();ctx.restore()};
  if(withShadow){if(view==='iso'){shadow(3.5,4.8,20,9,.38);shadow(.5,1.8,17,7,.42)}else shadow(1.5,-13,16,16,.38);}
  const pixels=ctx.getImageData(0,0,width,height),data=pixels.data,depths=new Float32Array(width*height);depths.fill(-Infinity);
  const half=pawnNorm([pawnLight[0]+camera[0],pawnLight[1]+camera[1],pawnLight[2]+camera[2]]);
  for(const face of mesh){
   const normal=pawnNormal(face.vertices);if(pawnDot(normal,camera)<=.000001)continue;
   const mat=pawnMaterial(face.material,color),flat=pawnLightRgb(normal,mat,half),p=face.vertices.map(v=>{const [x,y]=project(v);return [sx(x),sy(y),pawnDot(v,camera)] as PawnVec});
   for(let k=1;k<p.length-1;k++){
    const a=p[0],b=p[k],c=p[k+1],den=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);if(Math.abs(den)<1e-8)continue;
    const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0]))),x1=Math.min(width-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1]))),y1=Math.min(height-1,Math.ceil(Math.max(a[1],b[1],c[1])));
    const ns=face.normals,na=ns?.[0],nb=ns?.[k],nc=ns?.[k+1];
    for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
     const px=x+.5,py=y+.5,wa=((b[1]-c[1])*(px-c[0])+(c[0]-b[0])*(py-c[1]))/den,wb=((c[1]-a[1])*(px-c[0])+(a[0]-c[0])*(py-c[1]))/den,wc=1-wa-wb;
     if(wa<-.00001||wb<-.00001||wc<-.00001)continue;
     const index=y*width+x,depth=wa*a[2]+wb*b[2]+wc*c[2];if(depth<=depths[index])continue;depths[index]=depth;
     const rgb=na&&nb&&nc?pawnLightRgb(pawnNorm([na[0]*wa+nb[0]*wb+nc[0]*wc,na[1]*wa+nb[1]*wb+nc[1]*wc,na[2]*wa+nb[2]*wb+nc[2]*wc]),mat,half):flat;
     const off=index*4;data[off]=rgb[0];data[off+1]=rgb[1];data[off+2]=rgb[2];data[off+3]=255;
    }
   }
  }
  ctx.putImageData(pixels,0,0);return canvas.toDataURL('image/webp',.95);
 }catch{return null}
}
export function pawnMeshImage(model:PawnModel,id:number,view:PawnView='iso',withShadow=true){
 const color=pawnColors[id%pawnColors.length]||pawnColors[0],key=model+':'+color+':'+view+':'+withShadow,cached=pawnImageCache.get(key);if(cached)return cached;
 const camera:PawnVec=view==='iso'?pawnCamera:[0,0,1];
 const project=([x,y,z]:PawnVec)=>view==='iso'?[.88*(x-y),.5*(x+y)-1.024*z-1]:[x*1.05+0,y*1.05-15];
 const mesh=pawnMesh(model),raster=pawnRaster(mesh,color,view,camera,project,withShadow);if(raster){pawnImageCache.set(key,raster);return raster;}
 const visible=mesh.map(f=>{const normal=pawnNormal(f.vertices),facing=pawnDot(normal,camera),depth=f.vertices.reduce((sum,v)=>sum+pawnDot(v,camera),0)/f.vertices.length;return {...f,normal,facing,depth}}).filter(f=>f.facing>.00001).sort((a,b)=>a.depth-b.depth);
 const polygons=visible.map(f=>{const fill=pawnShade(f.normal,f.material,color,camera),points=f.vertices.map(v=>project(v).map(x=>x.toFixed(2)).join(',')).join(' ');return '<polygon points="'+points+'" fill="'+fill+'" stroke="'+fill+'" stroke-width=".13" stroke-linejoin="round"/>'}).join('');
 const shadow=view==='iso'?'<ellipse cx="3" cy="4.8" rx="18" ry="8" fill="#071b15" opacity=".23"/><ellipse cx=".8" cy="2" rx="17" ry="7" fill="#071b15" opacity=".24"/>':'<ellipse cx="2" cy="-13" rx="15.5" ry="15" fill="#071b15" opacity=".25"/>';
 const markup='<svg xmlns="http://www.w3.org/2000/svg" viewBox="-24 -44 48 58">'+(withShadow?shadow:'')+polygons+'</svg>';
 const result='data:image/svg+xml,'+encodeURIComponent(markup);pawnImageCache.set(key,result);return result;
}
export function pawnArt(model:PawnModel,id:number,active=false,view:PawnView='iso'){
 const activeRim=active?(view==='iso'?'<ellipse cy="2" rx="17.7" ry="8" fill="none" stroke="#fff0b5" stroke-width="1.5"/>':'<circle cy="-15" r="15.8" fill="none" stroke="#fff0b5" stroke-width="1.5"/>'):'';
 return `<g class="pawn-model-art"><image class="pawn-render" href="${pawnMeshImage(model,id,view)}" x="-24" y="-44" width="48" height="58"/>${activeRim}</g>`;
}
export function pawnPreview(model:PawnModel,id:number,active=false,view:PawnView='iso'){return `<svg class="pawn-preview" viewBox="-24 -44 48 58" aria-hidden="true" focusable="false">${pawnArt(model,id,active,view)}</svg>`;}
