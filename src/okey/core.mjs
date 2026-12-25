function deck(jokers,rng){
 const a=[];for(let c=0;c<4;c++)for(let n=1;n<=13;n++)for(let k=0;k<2;k++)a.push({id:a.length,n,c,w:false});
 if(jokers)for(let k=0;k<2;k++)a.push({id:a.length,n:0,c:-1,w:false,f:true});
 for(let i=a.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[a[j],a[i]]=[a[i],a[j]]}return a;
}
const addLog=(s,line)=>{s.log.unshift(line);if(s.log.length>32)s.log.pop()};
export function make101(rng=Math.random){
 const stock=deck(true,rng),ix=stock.findIndex(t=>!t.f),indicator=stock.splice(ix,1)[0];
 const joker={c:indicator.c,n:indicator.n%13+1};
 for(const t of stock){
  if(t.f){t.c=joker.c;t.n=joker.n}
  else t.w=t.c===joker.c&&t.n===joker.n;
 }
 const seats=Array.from({length:4},(_,i)=>({hand:stock.splice(0,i?21:22),open:null}));
 return {seats,stock,indicator,joker,discards:seats.map(()=>[]),playable:null,table:[],side:null,turn:0,phase:'play',log:[],end:null};
}
// A table meld stores represented tiles, so an extension cannot silently reassign a joker.
export function meld101(tiles,kind='meld'){
 const natural=tiles.filter(t=>!t.w),wild=tiles.filter(t=>t.w);
 if(!natural.length||new Set(tiles.map(t=>t.id)).size!==tiles.length)return null;
 if(kind==='pairs'){
  if(tiles.length!==2||!natural.every(t=>t.c===natural[0].c&&t.n===natural[0].n))return null;
  return {type:'pair',tiles,slots:tiles.map(t=>({t,c:natural[0].c,n:natural[0].n})),value:2*natural[0].n};
 }
 if(tiles.length<3||tiles.length>13)return null;
 if(tiles.length<=4&&natural.every(t=>t.n===natural[0].n)&&new Set(natural.map(t=>t.c)).size===natural.length){
  const free=[0,1,2,3].filter(c=>!natural.some(t=>t.c===c));
  const slots=[...natural.map(t=>({t,n:t.n,c:t.c})),...wild.map((t,i)=>({t,n:natural[0].n,c:free[i]}))].sort((a,b)=>a.c-b.c);
  return {type:'set',tiles,slots,value:tiles.length*natural[0].n};
 }
 if(!natural.every(t=>t.c===natural[0].c)||new Set(natural.map(t=>t.n)).size!==natural.length)return null;
 for(let start=14-tiles.length;start>=1;start--){
  if(!natural.every(t=>t.n>=start&&t.n<start+tiles.length))continue;
  let j=0;const slots=Array.from({length:tiles.length},(_,i)=>{const n=start+i;return {n,c:natural[0].c,t:natural.find(t=>t.n===n)??wild[j++]}});
  return {type:'run',tiles,slots,value:slots.reduce((sum,t)=>sum+t.n,0)};
 }
 return null;
}
const hand101=s=>s.seats[s.turn].hand;
export function stock101(s){
 if(s.end||s.phase!=='draw')return 'Şu anda taş çekemezsin.';
 s.playable=null;
 if(!s.stock.length){finish101(s,null);return null}
 hand101(s).push(s.stock.pop());s.phase='play';addLog(s,'Oyuncu '+(s.turn+1)+' stoktan çekti.');return null;
}
export function take101(s){
 const pile=s.discards[(s.turn+3)%4];
 if(s.end||s.phase!=='draw'||s.playable===null||pile.at(-1)?.id!==s.playable)return 'Alınabilecek taş yok.';
 const t=pile.pop();s.playable=null;hand101(s).push(t);s.side=t.id;s.phase='play';addLog(s,'Oyuncu '+(s.turn+1)+' atılan taşı aldı.');return null;
}
export function return101(s){
 if(s.side===null||s.phase!=='play'||s.end)return 'Geri verilecek taş yok.';
 const h=hand101(s),i=h.findIndex(t=>t.id===s.side);
 if(i<0)return 'Taş masaya işlendi.';
 s.discards[(s.turn+3)%4].push(h.splice(i,1)[0]);s.playable=s.side;s.side=null;s.phase='draw';return null;
}
export function lay101(s,groups,kind){
 if(s.end||s.phase!=='play'||!groups.length)return 'Önce taş çek ve geçerli grupları hazırla.';
 const seat=s.seats[s.turn],flat=groups.flat(),set=new Set(flat);
 if(set.size!==flat.length||flat.length>=seat.hand.length)return 'Taşı iki kez kullanamazsın; atmak için bir taş kalmalı.';
 if(seat.open&&seat.open!==kind)return 'Bu el farklı bir açılış türüyle açıldı.';
 const melds=groups.map(ids=>meld101(ids.map(id=>seat.hand.find(t=>t.id===id)).filter(Boolean),kind));
 if(melds.some((m,i)=>!m||m.tiles.length!==groups[i].length))return 'Gruplardan biri geçerli değil.';
 if(s.side!==null&&!set.has(s.side))return 'Yandan aldığın taşı bu hamlede kullanmalısın.';
 const value=melds.reduce((a,m)=>a+m.value,0);
 if(!seat.open&&((kind==='pairs'&&melds.length<5)||(kind==='meld'&&value<101&&flat.length!==seat.hand.length-1)))
  return kind==='pairs'?'Açmak için en az 5 çift gerekiyor.':'Seriyle açmak için en az 101 puan gerekiyor.';
 seat.open=kind;seat.hand=seat.hand.filter(t=>!set.has(t.id));s.side=null;
 s.table.push(...melds.map(m=>({...m,seat:s.turn})));addLog(s,'Oyuncu '+(s.turn+1)+(kind==='pairs'?' çift açtı.':' masaya '+value+' puan koydu.'));return null;
}
export function extension101(m,t){
 if(!t||m.type==='pair')return [];
 const first=m.slots[0],last=m.slots.at(-1);
 if(m.type==='run'){
  return [first.n-1,last.n+1].filter(n=>n>=1&&n<=13&&(t.w||(t.c===first.c&&t.n===n))).map(n=>({t,c:first.c,n}));
 }
 if(m.slots.length>=4)return [];
 return [0,1,2,3].filter(c=>!m.slots.some(x=>x.c===c)&&(t.w||(t.c===c&&t.n===first.n))).map(c=>({t,c,n:first.n}));
}
export function extend101(s,ix,id,choice=0){
 if(s.end||s.phase!=='play'||!s.seats[s.turn].open)return 'Taş işlemeden önce elini açmalısın.';
 const h=hand101(s),t=h.find(a=>a.id===id),m=s.table[ix];
 if(!t||!m||h.length<=1)return 'İşlenebilecek taş yok; bitmek için son taşı at.';
 if(s.side!==null&&s.side!==id)return 'Önce yandan aldığın taşı kullan.';
 const slot=extension101(m,t)[choice];if(!slot)return 'Bu taş seçilen pere uymuyor.';
 m.slots.push(slot);m.slots.sort((a,b)=>m.type==='run'?a.n-b.n:a.c-b.c);m.tiles.push(t);m.value+=slot.n;
 h.splice(h.indexOf(t),1);s.side=null;addLog(s,'Oyuncu '+(s.turn+1)+' bir taş işledi.');return null;
}
function finish101(s,winner,last=null){
 const x=winner!==null&&last?.w?2:1;
 s.end={winner,scores:s.seats.map((seat,i)=>winner===i?-101*x:(seat.open?seat.hand.reduce((v,t)=>v+(t.w?101:t.n),0)*(seat.open==='pairs'?2:1):202)*x)};
}
export function discard101(s,id){
 if(s.end||s.phase!=='play')return 'Taş atmadan önce taş çekmelisin.';
 if(s.side!==null)return 'Yandan aldığın taşı kullan veya geri bırak.';
 const h=hand101(s),i=h.findIndex(t=>t.id===id);if(i<0)return 'Atmak için bir taş seç.';
 const t=h.splice(i,1)[0];s.discards[s.turn].push(t);s.playable=h.length?t.id:null;addLog(s,'Oyuncu '+(s.turn+1)+' '+(t.w?'okey':t.n)+' attı.');
 if(!h.length){finish101(s,s.turn,t);return null}
 s.turn=(s.turn+1)%4;s.phase='draw';return null;
}
function candidates101(hand){
 const wild=hand.filter(t=>t.w),ordinary=hand.filter(t=>!t.w),by=(c,n)=>ordinary.find(t=>t.c===c&&t.n===n),sets=[];
 const add=(a)=>{if(a.length<3)return;const m=meld101(a);if(m)sets.push(m)};
 for(let n=1;n<=13;n++){
  const a=[0,1,2,3].map(c=>by(c,n)).filter(Boolean);
  for(let mask=1;mask<1<<a.length;mask++){
   const xs=a.filter((_,i)=>mask>>i&1);
   if(xs.length>=3)add(xs);
   if(xs.length===2&&wild.length)add([...xs,wild[0]]);
  }
 }
 for(let c=0;c<4;c++)for(let a=1;a<=11;a++)for(let b=a+2;b<=13;b++){
  let ws=0;const ts=[];for(let n=a;n<=b;n++){const t=by(c,n)??wild[ws++];if(!t)break;ts.push(t)}
  if(ts.length===b-a+1)add(ts);
 }
 const pairs=[];const ids=new Set();
 for(const a of ordinary){
  if(ids.has(a.id))continue;
  const b=ordinary.find(t=>t.id!==a.id&&!ids.has(t.id)&&a.n===t.n&&a.c===t.c);
  if(b){pairs.push([a.id,b.id]);ids.add(a.id);ids.add(b.id)}
 }
 return {sets,pairs};
}
export function plan101(s){
 const seat=s.seats[s.turn],h=seat.hand,{sets,pairs}=candidates101(h);
 const batches=[];
 for(const sort of [(a,b)=>b.value-a.value,(a,b)=>b.tiles.length-a.tiles.length||b.value-a.value,(a,b)=>b.value/b.tiles.length-a.value/a.tiles.length]){
  const used=new Set(),rows=[];let value=0;
  for(const m of [...sets].sort(sort))if(!m.tiles.some(t=>used.has(t.id))&&used.size+m.tiles.length<h.length){
   for(const t of m.tiles)used.add(t.id);rows.push(m.tiles.map(t=>t.id));value+=m.value;
  }
  if(rows.length&&seat.open!=='pairs'&&(seat.open||value>=101||used.size===h.length-1))batches.push({groups:rows,kind:'meld',count:used.size,value});
 }
 const pairSet=pairs.slice(0,Math.floor((h.length-1)/2));
 if((seat.open==='pairs'&&pairSet.length)||(!seat.open&&pairSet.length>=5))batches.push({groups:pairSet,kind:'pairs',count:pairSet.length*2,value:0});
 return batches.sort((a,b)=>b.count-a.count||b.value-a.value)[0]??null;
}
export function bot101(s){
 if(s.phase==='draw')stock101(s);if(s.end)return;
 for(let i=0;i<12&&hand101(s).length>1;i++){
  const plan=plan101(s);if(plan&&!lay101(s,plan.groups,plan.kind))continue;
  const h=hand101(s);
  const ix=s.table.findIndex(m=>h.some(t=>!t.w&&extension101(m,t).length));
  if(ix>=0&&s.seats[s.turn].open){
   const t=h.find(t=>!t.w&&extension101(s.table[ix],t).length);if(t&&!extend101(s,ix,t.id))continue;
  }
  break;
 }
 const h=hand101(s),weight=t=>t.w?999:h.reduce((v,q)=>v+(t.id!==q.id&&((q.n===t.n)||(q.c===t.c&&Math.abs(q.n-t.n)<=2))?1:0),0)*8-t.n/16;
 discard101(s,[...h].sort((a,b)=>weight(a)-weight(b))[0].id);
}
export function makeColumn(n=2,rng=Math.random,rows=4){
 if(![2,3,4].includes(n)||![4,6,8].includes(rows))throw Error('Geçersiz masa');
 const stock=deck(false,rng),seats=Array.from({length:n},()=>Array.from({length:12/n},()=>({n:0,open:[],closed:stock.splice(0,rows)})));
 const current=stock.shift();
 return {seats,stock,current,turn:Math.min(n-1,Math.floor(rng()*n)),rows,passes:0,idle:0,rescues:0,moves:0,log:[],end:null};
}
export function placesColumn(s){
 if(s.end)return [];
 const row=s.seats[s.turn],n=s.current.n,matching=row.findIndex(c=>c.n===n);
 if(matching>=0)return row[matching].closed.length?[matching]:[];
 return row.flatMap((c,i)=>c.n?[]:[i]);
}
export function putColumn(s,i){
 if(!placesColumn(s).includes(i))return 'Bu taş o sütuna yerleşmez.';
 const c=s.seats[s.turn][i];
 c.n=s.current.n;c.open.unshift(s.current);s.current=c.closed.pop();s.passes=0;s.idle=0;s.moves++;
 addLog(s,'Oyuncu '+(s.turn+1)+' '+c.n+' yerleştirdi; alttan '+s.current.n+' çıktı.');
 if(s.seats[s.turn].every(x=>!x.closed.length))s.end={winner:s.turn};
 return null;
}
export function passColumn(s){
 if(s.end||placesColumn(s).length)return 'Önce uygun sütuna taşı yerleştir.';
 addLog(s,'Oyuncu '+(s.turn+1)+' '+s.current.n+' taşını ortaya bıraktı.');
 s.turn=(s.turn+1)%s.seats.length;
 if(++s.passes===s.seats.length){
  if(s.idle>=s.stock.length){s.end={winner:null};return null}
  s.passes=0;s.idle++;s.rescues++;s.stock.push(s.current);s.current=s.stock.shift();
  addLog(s,'Herkes pas geçti: stoktan '+s.current.n+' açıldı.');
 }
 return null;
}