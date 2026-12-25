import {placeOpenBid} from './core.mjs';
const SALE_MS=1500;
const NEED={KL:1,SV:1,OS:2,FV:1}, LABEL={KL:"Kaleci",SV:"Savunmacı",OS:"Orta saha",FV:"Forvet"};
const ATTR={KL:["Refleks","Pozisyon"],SV:["Top kapma","Hız"],OS:["Pas","Pres"],FV:["Hız","Bitiricilik"]};
const FLOOR=10,BUDGET=200;

const STYLE={
 press:{name:"Ön alan presi",family:0,tempo:1,trade:"Önde top kazanır; pres kırılırsa arkada boşluk verir."},
 direct:{name:"Dikey oyun",family:0,tempo:1.23,trade:"Topu hızlıca kaleye taşır; zor paslarda kayıp riski daha yüksek."},
 control:{name:"Pas kontrolü",family:1,tempo:.91,trade:"Pasla pozisyon hazırlar; orta saha zayıfsa tempo düşer."},
 wing:{name:"Kanat oyunu",family:1,tempo:1.13,trade:"Hızlı hücumculara alan açar; top kaybında kanatlar boş kalabilir."},
 compact:{name:"Kompakt savunma",family:2,tempo:.84,trade:"Az alan verir; daha az hücum fırsatı bulur."},
 counter:{name:"Hızlı kontra",family:2,tempo:1.04,trade:"Boşluğu hızlı forvetle kullanır; rakibe daha fazla top bırakır."}
};
const COACH_SETS={"legend":[["Demo Coach legend 1","press"],["Demo Coach legend 2","direct"],["Demo Coach legend 3","control"],["Demo Coach legend 4","wing"],["Demo Coach legend 5","compact"],["Demo Coach legend 6","counter"],["Demo Coach legend 7","press"],["Demo Coach legend 8","direct"],["Demo Coach legend 9","control"],["Demo Coach legend 10","wing"],["Demo Coach legend 11","compact"],["Demo Coach legend 12","counter"]],"turkey":[["Demo Coach turkey 1","press"],["Demo Coach turkey 2","direct"],["Demo Coach turkey 3","control"],["Demo Coach turkey 4","wing"],["Demo Coach turkey 5","compact"],["Demo Coach turkey 6","counter"],["Demo Coach turkey 7","press"],["Demo Coach turkey 8","direct"],["Demo Coach turkey 9","control"],["Demo Coach turkey 10","wing"],["Demo Coach turkey 11","compact"],["Demo Coach turkey 12","counter"]],"europe":[["Demo Coach europe 1","press"],["Demo Coach europe 2","direct"],["Demo Coach europe 3","control"],["Demo Coach europe 4","wing"],["Demo Coach europe 5","compact"],["Demo Coach europe 6","counter"],["Demo Coach europe 7","press"],["Demo Coach europe 8","direct"],["Demo Coach europe 9","control"],["Demo Coach europe 10","wing"],["Demo Coach europe 11","compact"],["Demo Coach europe 12","counter"]],"active":[["Demo Coach active 1","press"],["Demo Coach active 2","direct"],["Demo Coach active 3","control"],["Demo Coach active 4","wing"],["Demo Coach active 5","compact"],["Demo Coach active 6","counter"],["Demo Coach active 7","press"],["Demo Coach active 8","direct"],["Demo Coach active 9","control"],["Demo Coach active 10","wing"],["Demo Coach active 11","compact"],["Demo Coach active 12","counter"]]};
const COACH=[...new Map(Object.values(COACH_SETS).flat().map(([name,style])=>[name,{name,key:style,style:STYLE[style].name,detail:STYLE[style].trade,family:STYLE[style].family,tempo:STYLE[style].tempo}])).values()];
function coachPool(theme){
 if(theme==="mixed")return COACH.map((_,id)=>id);
 const set=COACH_SETS[theme]??COACH_SETS.europe;
 const names=new Set(set.map(r=>r[0]));return COACH.flatMap((c,id)=>names.has(c.name)?[id]:[]);
}
function newCoachPhase(g){
 if(g.clubs.some(c=>c.squad.length!==5))throw Error("Kadro tamamlanmadı.");
 return {pool:coachPool(g.theme),picks:[null,null],turn:0,mode:"choose",price:0,leader:null,loser:null,paid:0,ready:[false,false],started:false};
}
function chooseCoach(g,h,i,rng=Math.random){
 if(!Number.isInteger(i)||!h.pool.includes(i))return false;
 if(h.mode==="replace"){
  if(h.loser===null||g.clubs[1-h.loser].coach===i)return false;
  g.clubs[h.loser].coach=i;h.mode="ready";return true;
 }
 if(h.mode!=="choose"||h.picks[h.turn]!==null)return false;
 h.picks[h.turn]=i;
 if(h.turn===0){h.turn=1;h.mode="handoff";return true;}
 if(h.picks[0]===h.picks[1]){h.mode="auction";h.turn=Math.floor(rng()*2);return true;}
 g.clubs.forEach((c,index)=>{c.coach=h.picks[index];});h.mode="ready";return true;
}
function bidCoach(g,h,inc){
 if(h.mode!=="auction"||!Number.isInteger(inc)||inc<1||inc>5)return false;
 const next=placeOpenBid(h,inc,1,g.clubs[h.turn].cash);
 if(!next)return false;
 Object.assign(h,next);h.turn=1-h.turn;return true;
}
function withdrawCoach(g,h){
 if(h.mode!=="auction")return false;
 const winner=h.leader??(1-h.turn);
 g.clubs[winner].coach=h.picks[0];g.clubs[winner].cash-=h.price;
 h.paid=h.price;h.loser=1-winner;h.mode="replace";return true;
}
function readyCoach(g,h,i,value=!h.ready[i]){
 if(h.mode!=="ready"||h.started||![0,1].includes(i)||g.clubs.some(c=>c.coach===null))return false;
 h.ready[i]=value;
 if(h.ready.every(Boolean)){h.started=true;return true;}
 return false;
}
const THEMES={"legend":{"label":"Klasik","desc":"Kurgusal klasik kadro"},"turkey":{"label":"Yerel","desc":"Kurgusal yerel kadro"},"active":{"label":"Yıldızlar","desc":"Kurgusal yıldız oyuncular"},"europe":{"label":"Avrupa","desc":"Kurgusal Avrupa kadrosu"},"mixed":{"label":"Karışık","desc":"Kurgusal karma oyuncular"}};
const CARD_DB={"legend":{"KL":[["Demo legend KL 1",90,92,94],["Demo legend KL 2",78,80,82],["Demo legend KL 3",85,87,89],["Demo legend KL 4",92,94,96],["Demo legend KL 5",80,82,84],["Demo legend KL 6",87,89,91],["Demo legend KL 7",94,96,98],["Demo legend KL 8",82,84,86],["Demo legend KL 9",89,91,93]],"SV":[["Demo legend SV 1",90,92,94],["Demo legend SV 2",78,80,82],["Demo legend SV 3",85,87,89],["Demo legend SV 4",92,94,96],["Demo legend SV 5",80,82,84],["Demo legend SV 6",87,89,91],["Demo legend SV 7",94,96,98],["Demo legend SV 8",82,84,86],["Demo legend SV 9",89,91,93]],"OS":[["Demo legend OS 1",90,92,94],["Demo legend OS 2",78,80,82],["Demo legend OS 3",85,87,89],["Demo legend OS 4",92,94,96],["Demo legend OS 5",80,82,84],["Demo legend OS 6",87,89,91],["Demo legend OS 7",94,96,98],["Demo legend OS 8",82,84,86],["Demo legend OS 9",89,91,93],["Demo legend OS 10",96,98,99],["Demo legend OS 11",84,86,88],["Demo legend OS 12",91,93,95]],"FV":[["Demo legend FV 1",90,92,94],["Demo legend FV 2",78,80,82],["Demo legend FV 3",85,87,89],["Demo legend FV 4",92,94,96],["Demo legend FV 5",80,82,84],["Demo legend FV 6",87,89,91],["Demo legend FV 7",94,96,98],["Demo legend FV 8",82,84,86],["Demo legend FV 9",89,91,93]]},"turkey":{"KL":[["Demo turkey KL 1",90,92,94],["Demo turkey KL 2",78,80,82],["Demo turkey KL 3",85,87,89],["Demo turkey KL 4",92,94,96],["Demo turkey KL 5",80,82,84],["Demo turkey KL 6",87,89,91],["Demo turkey KL 7",94,96,98],["Demo turkey KL 8",82,84,86],["Demo turkey KL 9",89,91,93]],"SV":[["Demo turkey SV 1",90,92,94],["Demo turkey SV 2",78,80,82],["Demo turkey SV 3",85,87,89],["Demo turkey SV 4",92,94,96],["Demo turkey SV 5",80,82,84],["Demo turkey SV 6",87,89,91],["Demo turkey SV 7",94,96,98],["Demo turkey SV 8",82,84,86],["Demo turkey SV 9",89,91,93]],"OS":[["Demo turkey OS 1",90,92,94],["Demo turkey OS 2",78,80,82],["Demo turkey OS 3",85,87,89],["Demo turkey OS 4",92,94,96],["Demo turkey OS 5",80,82,84],["Demo turkey OS 6",87,89,91],["Demo turkey OS 7",94,96,98],["Demo turkey OS 8",82,84,86],["Demo turkey OS 9",89,91,93],["Demo turkey OS 10",96,98,99],["Demo turkey OS 11",84,86,88],["Demo turkey OS 12",91,93,95]],"FV":[["Demo turkey FV 1",90,92,94],["Demo turkey FV 2",78,80,82],["Demo turkey FV 3",85,87,89],["Demo turkey FV 4",92,94,96],["Demo turkey FV 5",80,82,84],["Demo turkey FV 6",87,89,91],["Demo turkey FV 7",94,96,98],["Demo turkey FV 8",82,84,86],["Demo turkey FV 9",89,91,93]]},"europe":{"KL":[["Demo europe KL 1",90,92,94],["Demo europe KL 2",78,80,82],["Demo europe KL 3",85,87,89],["Demo europe KL 4",92,94,96],["Demo europe KL 5",80,82,84],["Demo europe KL 6",87,89,91],["Demo europe KL 7",94,96,98],["Demo europe KL 8",82,84,86],["Demo europe KL 9",89,91,93]],"SV":[["Demo europe SV 1",90,92,94],["Demo europe SV 2",78,80,82],["Demo europe SV 3",85,87,89],["Demo europe SV 4",92,94,96],["Demo europe SV 5",80,82,84],["Demo europe SV 6",87,89,91],["Demo europe SV 7",94,96,98],["Demo europe SV 8",82,84,86],["Demo europe SV 9",89,91,93]],"OS":[["Demo europe OS 1",90,92,94],["Demo europe OS 2",78,80,82],["Demo europe OS 3",85,87,89],["Demo europe OS 4",92,94,96],["Demo europe OS 5",80,82,84],["Demo europe OS 6",87,89,91],["Demo europe OS 7",94,96,98],["Demo europe OS 8",82,84,86],["Demo europe OS 9",89,91,93],["Demo europe OS 10",96,98,99],["Demo europe OS 11",84,86,88],["Demo europe OS 12",91,93,95]],"FV":[["Demo europe FV 1",90,92,94],["Demo europe FV 2",78,80,82],["Demo europe FV 3",85,87,89],["Demo europe FV 4",92,94,96],["Demo europe FV 5",80,82,84],["Demo europe FV 6",87,89,91],["Demo europe FV 7",94,96,98],["Demo europe FV 8",82,84,86],["Demo europe FV 9",89,91,93]]},"global":{"KL":[["Demo global KL 1",90,92,94],["Demo global KL 2",78,80,82],["Demo global KL 3",85,87,89],["Demo global KL 4",92,94,96],["Demo global KL 5",80,82,84],["Demo global KL 6",87,89,91],["Demo global KL 7",94,96,98],["Demo global KL 8",82,84,86],["Demo global KL 9",89,91,93]],"SV":[["Demo global SV 1",90,92,94],["Demo global SV 2",78,80,82],["Demo global SV 3",85,87,89],["Demo global SV 4",92,94,96],["Demo global SV 5",80,82,84],["Demo global SV 6",87,89,91],["Demo global SV 7",94,96,98],["Demo global SV 8",82,84,86],["Demo global SV 9",89,91,93]],"OS":[["Demo global OS 1",90,92,94],["Demo global OS 2",78,80,82],["Demo global OS 3",85,87,89],["Demo global OS 4",92,94,96],["Demo global OS 5",80,82,84],["Demo global OS 6",87,89,91],["Demo global OS 7",94,96,98],["Demo global OS 8",82,84,86],["Demo global OS 9",89,91,93],["Demo global OS 10",96,98,99],["Demo global OS 11",84,86,88],["Demo global OS 12",91,93,95]],"FV":[["Demo global FV 1",90,92,94],["Demo global FV 2",78,80,82],["Demo global FV 3",85,87,89],["Demo global FV 4",92,94,96],["Demo global FV 5",80,82,84],["Demo global FV 6",87,89,91],["Demo global FV 7",94,96,98],["Demo global FV 8",82,84,86],["Demo global FV 9",89,91,93]]}};
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const shuffle=(arr,rng)=>{const list=[...arr];for(let i=list.length-1;i>0;i--){const j=Math.floor(rng()*(i+1));[list[i],list[j]]=[list[j],list[i]];}return list;};
const CATALOG=Object.fromEntries(Object.entries(CARD_DB).map(([pool,roles])=>[pool,Object.entries(roles).flatMap(([pos,people])=>people.map(([name,rating,a,b])=>({id:name,pos,name,rating,a,b,pool})))]));
const distinct=cards=>[...new Map(cards.map(c=>[c.id,c])).values()];
const poolFor=key=>{
 if(key==="mixed")return distinct(Object.values(CATALOG).flat());
 if(key==="active")return distinct([...CATALOG.europe,...CATALOG.turkey,...CATALOG.global]).filter(p=>p.rating>={KL:83,SV:85,OS:84,FV:85}[p.pos]);
 return CATALOG[key]??CATALOG.europe;
};
const COUNT={KL:3,SV:3,OS:7,FV:3};
function draw(rng,key="mixed"){
 const source=poolFor(key);
 return shuffle(Object.entries(COUNT).flatMap(([pos,count])=>{
  const available=source.filter(c=>c.pos===pos);
  if(available.length<count)throw Error("Havuzda yeterli oyuncu yok.");
  if(key==="mixed"){
   const picked=["legend","turkey","europe"].map(pool=>shuffle(available.filter(c=>c.pool===pool),rng)[0]);
   return [...picked,...shuffle(available.filter(c=>!picked.includes(c)),rng).slice(0,count-picked.length)];
  }
  const sorted=available.sort((a,b)=>a.rating-b.rating);
  const boundaries=[0,Math.floor(sorted.length/3),Math.floor(sorted.length*2/3),sorted.length];
  const spread=count===7?[2,2,2]:[1,1,1];
  const picked=spread.flatMap((amount,i)=>shuffle(sorted.slice(boundaries[i],boundaries[i+1]),rng).slice(0,amount));
  return [...picked,...shuffle(sorted.filter(c=>!picked.includes(c)),rng).slice(0,count-picked.length)];
 }),rng);
}
const ARENA_TEAM_DEFAULTS=Object.freeze(["Gece SK","Altın FK"]);
const ARENA_TEAM_LIMIT=24;
function normalizeArenaTeamName(value,seat=0){
 const raw=typeof value==="string"?value.slice(0,256).normalize("NFC").replace(/[\p{Cc}\p{Cf}]/gu,"").replace(/\s+/gu," ").trim():"";
 return [...raw].slice(0,ARENA_TEAM_LIMIT).join("").trim()||ARENA_TEAM_DEFAULTS[seat===1?1:0];
}
function create(rng=Math.random,theme="mixed",names=[]){
 return {list:draw(rng,theme),theme,clubs:ARENA_TEAM_DEFAULTS.map((_,seat)=>({name:normalizeArenaTeamName(names[seat],seat),cash:BUDGET,squad:[],coach:null})),i:0,lot:null,log:[]};
}
const missing=(c,pos)=>NEED[pos]-c.squad.filter(x=>x.pos===pos).length;
const room=c=>5-c.squad.length;
const cap=c=>c.cash-FLOOR*(room(c)-1);
function open(g){
 if(g.lot||g.i>=g.list.length||g.clubs.every(c=>!room(c)))return null;
 const card=g.list[g.i];
 const available=g.clubs.flatMap((c,k)=>missing(c,card.pos)>0?[k]:[]);
 g.lot={card,available,turn:available.includes(g.i%2)?g.i%2:available[0],leader:null,price:0,passed:[]};
 return g.lot;
}
function resolve(g,winner,reason){
 const l=g.lot;if(!l)throw Error("İhale kapalı.");
 if(winner!==null){const c=g.clubs[winner];if(l.price<FLOOR||l.price>cap(c)||!missing(c,l.card.pos))throw Error("Geçersiz transfer.");c.cash-=l.price;c.squad.push({...l.card,paid:l.price});}
 const e={card:l.card,winner,price:winner===null?0:l.price,reason};g.log.push(e);g.i++;g.lot=null;return e;
}
function bid(g,step){
 const l=g.lot;if(!l||!l.available.includes(l.turn)||l.passed.includes(l.turn))throw Error("Sıra dışı teklif.");
 const next=placeOpenBid(l,step,FLOOR,cap(g.clubs[l.turn]));
 if(!next)throw Error("Geçersiz artış veya bütçe sınırı.");
 Object.assign(l,next);
 if(l.available.length===1||l.passed.length)return resolve(g,l.leader,"Tek teklif");
 l.turn=1-l.turn;return null;
}
function pass(g){
 const l=g.lot;if(!l)throw Error("İhale kapalı.");
 if(l.leader!==null)return resolve(g,l.leader,"Rakibi çekildi");
 if(!l.available.length)return resolve(g,null,"Pozisyonlar dolu");
 l.passed.push(l.turn);
 if(l.available.length===l.passed.length)return resolve(g,null,"Satılmadı");
 l.turn=1-l.turn;return null;
}
function fill(g){
 if(g.lot||(g.i<g.list.length&&!g.clubs.every(c=>!room(c))))throw Error("İhale henüz bitmedi.");
 const added=[];
 g.clubs.forEach((c,k)=>Object.keys(NEED).forEach(pos=>{
  while(missing(c,pos)>0){
   if(c.cash<FLOOR)throw Error("Yedek bütçesi eksik.");
   const name="Yedek "+LABEL[pos].toLocaleLowerCase("tr")+" "+(1+NEED[pos]-missing(c,pos));
   const p={id:"reserve-"+k+"-"+pos+"-"+c.squad.length,pos,name,a:58,b:58,rating:58,paid:FLOOR,reserve:true};
   c.squad.push(p);c.cash-=FLOOR;added.push({club:k,card:p});
  }
 }));
 return added;
}
function team(c){
 const os=c.squad.filter(p=>p.pos==="OS"), mean=(key)=>os.reduce((s,p)=>s+p[key],0)/2;
 return {kl:c.squad.find(p=>p.pos==="KL"),sv:c.squad.find(p=>p.pos==="SV"),fv:c.squad.find(p=>p.pos==="FV"),os,pass:mean("a"),press:mean("b"),coach:COACH[c.coach].family,profile:COACH[c.coach]};
}
function simulate(clubs,rng=Math.random){
 if(clubs.some(c=>room(c)||!COACH[c.coach]))throw Error("Kadro veya hoca eksik.");
 const t=clubs.map(team),score=[0,0], events=[];
 for(let n=0;n<8;n++){
  const weight=t.map((x,i)=>x.pass+(x.profile.tempo-1)*7+(x.coach===1?9:x.coach===0?(x.press-64)*.27:-5)-(t[1-i].coach===0?(t[1-i].press-64)*.15:0));
  const a=rng()<clamp(.5+(weight[0]-weight[1])*.007,.26,.74)?0:1,d=1-a,x=t[a],y=t[d];
  const setPiece=rng()<.17,read=rng();
  const tactic=setPiece?"Duran top":x.coach===0?"Önde pres":x.coach===1?"Pasla çıkış":"Kontra atak";
  const holding=[...x.os].sort((p,q)=>(q.a*.52+q.rating*.48)-(p.a*.52+p.rating*.48));
  // Set pieces often use the defender; possession creates more midfield attempts.
  const shooter=setPiece?(read<.64?x.sv:read<.82?x.fv:holding[0]):
    read<(x.coach===1?.43:x.coach===0?.56:.70)?x.fv:
    rng()<.62?holding[0]:holding[1];
  const specialist=x.coach===0?[...x.os].sort((p,q)=>q.b-p.b):x.coach===2?[x.sv,...holding]:holding;
  const source=(setPiece?holding:specialist).find(p=>p.id!==shooter.id)??x.fv;
  const finish=shooter.pos==="FV"?shooter.b:shooter.pos==="OS"?shooter.rating*.68+shooter.a*.32-5:shooter.rating-5;
  const movement=shooter.pos==="OS"?shooter.b*.42+shooter.rating*.58:shooter.b;
  const pace=shooter.pos==="FV"?shooter.a:movement;
  const fit=setPiece?(source.a-77)*.14:x.coach===0?(x.press-74)*.26:x.coach===1?(x.pass-76)*.27:(x.fv.a-76)*.30;
  const space=y.coach===0?(pace+x.pass-150)*.16:y.coach===2?-3:1;
  const attack=(x.pass*.38+pace*.17+finish*.45)+fit+space+(x.profile.tempo-1)*8+(x.profile.key==="wing"?(pace-75)*.22:0);
  const defence=y.sv.a*.38+y.sv.b*.14+y.kl.a*.31+y.kl.b*.17-(y.profile.tempo-1)*9;
  const chance=clamp(.34+(attack-defence)*.010,.12,.61),roll=rng();
  const kind=roll<chance?"goal":roll<.73?"save":roll<.89?"block":"wide";
  if(kind==="goal")score[a]++;
  events.push({phase:"match",minute:7+n*11+Math.floor(rng()*4),a,kind,tactic,actor:source.name,finisher:shooter.name,shooterPos:shooter.pos,keeper:y.kl.name,defender:y.sv.name,score:[...score]});
 }
 const pk=[0,0];
 if(score[0]!==score[1])return {events,score,pk,winner:score[0]>score[1]?0:1,shootout:false};
 const shooters=clubs.map(c=>[...c.squad].sort((a,b)=>((b.pos==="FV"?b.b:b.rating-12)-(a.pos==="FV"?a.b:a.rating-12))));
 for(let round=0;round<3||pk[0]===pk[1];round++){
  for(let a=0;a<2;a++){
   const player=shooters[a][round%5], keeper=t[1-a].kl,skill=player.pos==="FV"?player.b:player.rating-12;
   const goal=rng()<clamp(.70+(skill-keeper.a)*.010,.42,.90);
   if(goal)pk[a]++;
   events.push({phase:"pk",round:round+1,a,kind:goal?"goal":"save",finisher:player.name,keeper:keeper.name,score:[...score],pk:[...pk]});
  }
 }
 return {events,score,pk,winner:pk[0]>pk[1]?0:1,shootout:true};
}

export {SALE_MS,THEMES,COACH,ARENA_TEAM_DEFAULTS,ARENA_TEAM_LIMIT,normalizeArenaTeamName,create,open,pass,bid,fill,newCoachPhase,chooseCoach,bidCoach,withdrawCoach,readyCoach,simulate};
