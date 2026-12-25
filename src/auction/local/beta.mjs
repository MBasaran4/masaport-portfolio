import {lab,evaluate} from './lab.mjs';
import {five,eleven,formations} from './match.mjs';
import {pool,playerMetadata} from './players.v1.mjs';
import {expandedPlayers,expandedMetadata,worldCupFacts,worldCupInfo} from './players.wc2026.mjs';
import {marketReview} from './market-review.mjs';
export const playerDatabaseInfo={...worldCupInfo,playableCount:pool.length+expandedPlayers.length};
import {attributes} from './attributes.mjs';
import {install} from './pass-plan.mjs';
import {Position} from './vendor/Position.mjs';
import Player from './vendor/Player.mjs';
export {formations};
export const gridColumns=7, gridRows=9;
export function gridFor(shape){
 const map=Array(11);
 formations[shape].rows.forEach((line,row,rows)=>line.forEach((seat,i)=>{
  const r=row===0?8:Math.round(6-(row-1)*5/Math.max(1,rows.length-2));
  const c=Math.round((i+1)*(gridColumns+1)/(line.length+1))-1;
  map[seat]=r*gridColumns+c;
 }));
 return map;
}
export function moveGrid(plan,seat,cell){
 if(plan.ready||!Number.isInteger(seat)||seat<0||seat>=11||
    !Number.isInteger(cell)||cell<0||cell>=gridColumns*gridRows)return false;
 const from=plan.cells[seat],other=plan.cells.indexOf(cell);
 if(from===cell||(seat===0&&cell<56)||(other===0&&from<56))return false;
 plan.cells[seat]=cell;
 if(other>=0)plan.cells[other]=from;
 plan.custom=true;
 for(const index of other<0?[seat]:[seat,other]){
  const id=plan.slots[index].id;
  if(!compatibleJob(plan,index,plan.jobs[id]))delete plan.jobs[id];
 }
 return true;
}
function gridTargets(engine,plans){
 const original=engine.formationTargetsForRoles.bind(engine),bySide=Object.create(null);
 plans.forEach((p,i)=>{
  if(!p.custom)return;
  bySide[i?'away':'home']=new Map(formations[p.shape].at.map((role,seat)=>[role,p.cells[seat]]));
 });
 if(!bySide.home&&!bySide.away)return;
 engine.formationTargetsForRoles=(roles,side,tactics,period)=>{
  const targets=original(roles,side,tactics,period),cells=bySide[side];
  if(engine.state.phase!=='open_play'||!cells)return targets;
  return roles.map((role,i)=>{
   const cell=cells.get(Position[role]);
   if(cell===undefined)return targets[i];
   const row=Math.floor(cell/gridColumns),col=cell%gridColumns;
   const x=(1-(row+.5)/gridRows)*engine.pitch.length+(tactics.defensiveLine-50)*.12;
   const width=1+(tactics.width-55)*.004;
   const y=(.5+((col+.5)/gridColumns-.5)*width)*engine.pitch.width;
   return engine.mirrorForSide(side,engine.clampPoint({x,y}),period);
  });
 };
}

export const quota={KL:2,SV:6,OS:6,FV:4};
export function draft(clubs,format='classic'){
 const source=format==='expanded'?[...pool,...expandedPlayers]:pool;
 return {pool:source.map(p=>({...p,cost:p.cost===18?16:8})),format,turn:0,n:0,clubs:clubs.map(({name})=>({name,cash:200,squad:[]}))};
}
// Virtual market value in whole millions of euros, independent of real transfer quotes.
// Both current and legend cards are priced from their existing game ability and position.
export function marketValue(p){
 if(marketReview[p.id])return marketReview[p.id][1];
 const raw=6*Math.pow(2,(p.rating-72)/5)*({KL:.65,SV:.8,OS:1,FV:1.12}[p.pos]||1);
 return Math.max(3,raw<20?Math.round(raw):Math.round(raw/5)*5);
}
export const marketBudgetPresets=[450,650,900,1200];
export function marketMoney(value){return value.toLocaleString('tr-TR')+' mn €'}
export const squadSize=18;
// A constructive completion witness: reserve one goalkeeper per team without
// one, then distribute the cheapest remaining cards within each team's cash.
function flexibleFill(g,omit=null){
 const cash=g.clubs.map(c=>c.cash),remaining=g.clubs.map(c=>squadSize-c.squad.length);
 const needsKeeper=g.clubs.map(c=>!c.squad.some(p=>p.pos==='KL'));
 const allocated=g.clubs.map(()=>[]);
 if(omit){const i=g.turn;remaining[i]--;cash[i]-=omit.cost;if(omit.pos==='KL')needsKeeper[i]=false}
 if(remaining.some((n,i)=>n<0||cash[i]<0||needsKeeper[i]&&n===0))return null;
 const cards=g.pool.filter(p=>p!==omit).sort((a,b)=>a.cost-b.cost||a.id-b.id),reserved=new Set();
 const need=needsKeeper.map((yes,i)=>yes?i:-1).filter(i=>i>=0).sort((a,b)=>cash[a]-cash[b]||a-b);
 const keepers=cards.filter(p=>p.pos==='KL').slice(0,need.length);
 if(keepers.length!==need.length)return null;
 for(let k=0;k<need.length;k++){
  const i=need[k],p=keepers[k];if(cash[i]<p.cost||remaining[i]<1)return null;
  cash[i]-=p.cost;remaining[i]--;allocated[i].push(p.id);reserved.add(p.id);
 }
 const count=remaining.reduce((a,b)=>a+b,0);
 const selected=cards.filter(p=>!reserved.has(p.id)).slice(0,count).reverse();
 if(selected.length!==count)return null;
 for(const p of selected){
  const candidates=remaining.map((n,i)=>i).filter(i=>remaining[i]>0&&cash[i]>=p.cost)
   .sort((a,b)=>cash[b]/remaining[b]-cash[a]/remaining[a]||remaining[b]-remaining[a]||a-b);
  if(!candidates.length)return null;
  const i=candidates[0];remaining[i]--;cash[i]-=p.cost;allocated[i].push(p.id);
 }
 return remaining.every(n=>n===0)?allocated:null;
}
function rawMarketPool(){return [...pool,...expandedPlayers].map(marketCard)}
const budgetMemo=new Map();
function safeMinimumBudget(count){
 if(budgetMemo.has(count))return budgetMemo.get(count);
 const cards=rawMarketPool().sort((a,b)=>a.cost-b.cost||a.id-b.id);
 const keepers=cards.filter(p=>p.pos==='KL').slice(0,count);
 if(keepers.length!==count||cards.length<count*squadSize)throw Error('Insufficient draft pool');
 const ids=new Set(keepers.map(p=>p.id));
 const chosen=keepers.concat(cards.filter(p=>!ids.has(p.id)).slice(0,count*(squadSize-1)));
 const total=chosen.reduce((sum,p)=>sum+p.cost,0);
 const g={pool:cards,clubs:Array.from({length:count},()=>({cash:0,squad:[]})),turn:0};
 for(let v=Math.ceil(total/count);v<=5000;v++){
  g.clubs.forEach(c=>c.cash=v);
  if(flexibleFill(g)){budgetMemo.set(count,v);return v}
 }
 throw Error('Insufficient draft budget');
}
export function marketMinimumBudget(){return safeMinimumBudget(2)}
// Market-only reviewed cards keep the classic game data unchanged.
function marketCard(p){
 const review=marketReview[p.id];if(!review)throw Error('Missing market review '+p.id);
 const [rating,cost,ratingEra,refs,values]=review;
 const attributeOverrides=Object.fromEntries(attributes.map((key,i)=>[key,values[i]]));
 const keys={KL:['reflexes','positioning'],SV:['tackling','pace'],OS:['passing','workRate'],FV:['pace','finishing']}[p.pos];
 const [a,b]=keys.map(k=>Math.min(99,attributeOverrides[k]*5));
 return {...p,rating,cost,a,b,attributeOverrides,marketReviewed:true,ratingEra,ratingReferences:refs.split(',')};
}
export function marketDraft(clubs,budget=650){
 if(!Number.isSafeInteger(budget)||budget<marketMinimumBudget()||budget>5000)throw Error('Invalid or insufficient market budget');
 const g=draft(clubs,'expanded');
 g.format='market';g.budget=budget;g.pool=g.pool.map(marketCard);
 for(const c of g.clubs){c.cash=budget;c.flexible=true}
 g.witness=flexibleFill(g);if(!g.witness)throw Error('No feasible completion');
 return g;
}
const flexibleMemo=new WeakMap();
function tournamentPool(){return marketDraft([{name:'A'},{name:'B'}],650).pool}
export function tournamentMinimumBudget(count){
 if(![4,6,8].includes(count))throw Error('Invalid tournament size');
 return safeMinimumBudget(count);
}
export function tournamentDraft(clubs,budget=650){
 const count=clubs.length,minimum=tournamentMinimumBudget(count);
 if(!Number.isSafeInteger(budget)||budget<minimum||budget>5000)throw Error('Invalid tournament budget');
 const g={format:'tournament',budget,pool:tournamentPool(),clubs:clubs.map(c=>({name:c.name,cash:budget,squad:[],flexible:true})),turn:0,n:0};
 g.witness=flexibleFill(g);if(!g.witness)throw Error('No feasible completion');return g;
}
function flexibleWitness(g,p){
 const c=g.clubs[g.turn];
 if(!c||!p||!g.pool.includes(p)||p.cost>c.cash||c.squad.length>=squadSize)return null;
 if(c.squad.length===squadSize-1&&!c.squad.some(x=>x.pos==='KL')&&p.pos!=='KL')return null;
 const witness=g.witness??(g.witness=flexibleFill(g));
 // A retained witness guarantees at least one legal continuation.
 if(witness?.[g.turn]?.includes(p.id))return witness.map((list,i)=>i===g.turn?list.filter(id=>id!==p.id):list.slice());
 let memo=flexibleMemo.get(g);
 if(!memo||memo.n!==g.n){memo={n:g.n,answers:new Map()};flexibleMemo.set(g,memo)}
 // Equal-cost cards in the same keeper/field category are interchangeable.
 const key=(p.pos==='KL'?'K':'F')+':'+p.cost;
 if(!memo.answers.has(key))memo.answers.set(key,{id:p.id,witness:flexibleFill(g,p)});
 const answer=memo.answers.get(key);
 if(!answer.witness)return null;
 if(answer.id===p.id)return answer.witness;
 return answer.witness.map(ids=>ids.map(id=>id===p.id?answer.id:id));
}
export function legal(g,p){
 if(g.format==='tournament'||g.format==='market')return !!flexibleWitness(g,p);
 const c=g.clubs[g.turn];
 return !!c && g.pool.includes(p) && c.squad.filter(q=>q.pos===p.pos).length<quota[p.pos]
  && Object.entries(quota).every(([pos,n])=>{
   const left=2*n-g.clubs.reduce((sum,t)=>sum+t.squad.filter(q=>q.pos===pos).length,0)-Number(pos===p.pos);
   return g.pool.filter(q=>q!==p&&q.pos===pos&&q.cost===8).length>=left;
  }) && c.cash-p.cost>=8*(17-c.squad.length);
}
export function pick(g,id){
 const p=g.pool.find(q=>q.id===id);
 if(g.format==='tournament'||g.format==='market'){
  if(!p)return false;const witness=flexibleWitness(g,p);if(!witness)return false;
  const c=g.clubs[g.turn];c.squad.push(p);c.cash-=p.cost;g.pool.splice(g.pool.indexOf(p),1);g.witness=witness;
  const n=++g.n,count=g.clubs.length;g.turn=n===count*squadSize?null:Math.floor(n/count)%2?count-1-n%count:n%count;return true;
 }
 if(!legal(g,p))return false;
 const c=g.clubs[g.turn];
 c.squad.push(p);c.cash-=p.cost;g.pool.splice(g.pool.indexOf(p),1);
 g.turn=++g.n===36?null:[0,1,1,0][g.n%4];return true;
}
function hash(s){
 let n=2166136261;
 for(const c of s)n=Math.imul(n^c.charCodeAt(0),16777619);
 return n>>>0;
}
// MasaPort v1: card specialties override the deterministic role baseline.
// Full-pitch role baselines on the 1–20 scale. Card specialties always win.
// Columns: keeper, defender, midfielder, forward.
const roleBands=[
 ['reflexes handling aerialReach commandOfArea oneOnOnes rushingOut throwing tendencyToPunch eccentricity',[16,3,3,3]],
 ['tackling marking positioning concentration',[13,16,12,7]],
 ['strength jumpingReach heading bravery',[14,16,11,12]],
 ['passing vision teamwork decisions',[11,12,16,12]],
 ['finishing penaltyTaking offTheBall',[4,7,11,15]],
 ['longShots freeKickTaking corners crossing',[4,8,12,11]],
 ['dribbling technique firstTouch flair',[7,10,15,13]],
 ['acceleration pace agility balance',[11,14,13,14]],
 ['stamina workRate naturalFitness',[10,15,15,12]]
];
const bands=new Map(roleBands.flatMap(([keys,values])=>keys.split(' ').map(k=>[k,values])));
function roleValue(p,k,role){
 const base=bands.get(k)?.[['KL','SV','OS','FV'].indexOf(p.pos)]??13;
 const wide=['LB','RB','LW','RW'].includes(role);
 const emphasis=wide&&['crossing','dribbling','agility'].includes(k)?2:
  role==='ST'&&['heading','strength','offTheBall'].includes(k)?2:0;
 return 5*(base+emphasis+(p.rating-85)/5+hash(p.name+k)%5-2);
}
export function skills(p,role){
 const keys={KL:['reflexes','positioning'],SV:['tackling','pace'],OS:['passing','workRate'],FV:['pace','finishing']}[p.pos];
 return Object.fromEntries(attributes.map(k=>{
  const value=p.marketReviewed&&Number.isFinite(p.attributeOverrides?.[k])?p.attributeOverrides[k]*5:[p.a,p.b][keys.indexOf(k)]??(Number.isFinite(p.attributeOverrides?.[k])?p.attributeOverrides[k]*5:(role?roleValue(p,k,role):p.rating-13+hash(p.name+k)%17));
  return [k,Math.max(1,Math.min(20,Math.round(value/5)))];
 }));
}
export function lineup(c){
 const group=pos=>c.squad.filter(p=>p.pos===pos);
 const original=['KL','SV','OS','FV'].flatMap((pos,i)=>group(pos).slice(0,c.squad.length===5?[1,1,2,1][i]:[1,4,3,3][i]));
 if(c.squad.length!==squadSize||!c.flexible&&original.length===11)return original;
 const remaining=c.squad.slice(),xi=[];
 for(const [i,role] of formations['4-3-3'].at.entries()){
  const preferred=i===0?'KL':i<=4?'SV':i<=7?'OS':'FV';
  const options=remaining.filter(p=>p.pos===preferred);
  const choices=options.length?options:remaining.filter(p=>p.pos!=='KL');
  const target=(choices.length?choices:remaining).slice().sort((a,b)=>(roleSuitability(b,role)||0)-(roleSuitability(a,role)||0)||b.rating-a.rating||a.id-b.id)[0];
  if(target){xi.push(target);remaining.splice(remaining.indexOf(target),1)}
 }
 return xi;
}
export function slotPosition(plan,i){
 const nominal=formations[plan.shape].at[i];
 if(!nominal||i===0||!plan.custom)return nominal;
 const cell=plan.cells[i];
 if(cell===gridFor(plan.shape)[i])return nominal;
 const row=Math.floor(cell/gridColumns),col=cell%gridColumns;
 const wide=col<=1||col>=5,left=col<3;
 if(row<=3)return wide?(left?'LW':'RW'):(row<=1?'ST':'COM');
 if(row<=5)return wide?(left?'LM':'RM'):(row===5?'DM':col<3?'LCM':col>3?'RCM':'CM');
 return wide?(left?'LB':'RB'):'CB';
}
export function slotJob(plan,i){
 const role=slotPosition(plan,i);
 if(!role||role==='GK')return null;
 if(['LB','RB','LWB','RWB'].includes(role))return 'overlap';
 if(role.endsWith('CB'))return 'playmakerCB';
 if(['LW','RW','LM','RM'].includes(role))return 'inside';
 return ['CF','ST'].includes(role)?'link':'creator';
}
const roleProfiles={
 GK:[['','Standart','Kaleye yakın kalarak güvenli pozisyon alır.'],['sweeper','Süpürücü kaleci','Takımı topa sahipken ileri çıkar, savunma arkasını destekler.'],['keeperDistributor','Pas istasyonu','Geriden oyun kurarken top tarafına pas açısı verir.']],
 FB:[['','Dengeli','Mevkinin varsayılan görevini sürdürür.'],['overlap','Bindiren bek','Çizgiden ileri çıkar, kanada destek olur.'],['invertedFB','İçe kat eden bek','Top takımındayken orta sahaya yaklaşır.'],['defensiveFB','Savunmacı bek','Hücumda geride kalarak geçiş savunmasını korur.']],
 CB:[['','Klasik','Savunma hattında konumlanır.'],['playmakerCB','Pasör stoper','Geriden çıkışta top tarafına pas açısı verir.'],['coverCB','Süpürücü stoper','Hattın arkasını kapatır ve derinliği korur.'],['stopper','Öne çıkan stoper','Yakındaki rakibe karşı hattından kontrollü biçimde öne çıkar.']],
 DM:[['','Dengeli','Savunma ve orta saha arasını bağlar.'],['anchor','Çapa','Topun gerisinde kalır ve merkezi korur.'],['creator','Derin oyun kurucu','Topa yaklaşarak geriden pas bağlantısı kurar.'],['ballWinner','Top kazanan','Yakındaki rakibe karşı pas kanalını daraltır.']],
 CM:[['','Dengeli','Orta sahanın varsayılan görevini sürdürür.'],['creator','Oyun kurucu','Merkezde topa ve pas bağlantılarına yaklaşır.'],['boxToBox','İki yönlü','Top kazanılınca ileriye, kaybedilince geriye destek koşusu yapar.'],['anchor','Tutucu orta saha','Topun arkasında ve merkeze yakın kalır.'],['ballWinner','Top kazanan','Yakındaki rakibe karşı pas kanalını daraltır.']],
 AM:[['','Dengeli','Forvet arkasında bağlantı kurar.'],['creator','Oyun kurucu','Topa yaklaşır ve merkezde pas bağlantısı oluşturur.'],['shadow','Gölge forvet','Top takımındayken savunma hattı arkasına yönelir.'],['freeRole','Serbest oyuncu','Topun bulunduğu kanada kayarak destek verir.']],
 W:[['','Çizgide','Genişliği koruyarak hücumu destekler.'],['inside','İçe kat eden','Kanattan merkeze ve ceza alanına yönelir.'],['wideCross','Geniş kanat','Çizgiye açılır ve orta için ileri pozisyon alır.'],['trackingWing','Çalışkan kanat','Top rakipteyken geriye dönerek bekini destekler.']],
 ST:[['','Bitirici','Hücumun en uç noktasında oyun kurar.'],['link','Bağlantı forvet','Topa yaklaşarak orta saha ile hücumu bağlar.'],['poacher','Fırsatçı golcü','Rakip savunma çizgisine yakın topsuz koşular yapar.'],['targetForward','Hedef forvet','Merkezde kalır, doğrudan toplara pas istasyonu oluşturur.'],['pressForward','Presçi forvet','Rakip yakınken pas açısını kapatmaya çalışır.']]
};
function roleGroup(role){
 if(!role)return null;
 return role==='GK'?'GK':['LB','RB','LWB','RWB'].includes(role)?'FB':role.endsWith('CB')?'CB':['DM','LDM','RDM'].includes(role)?'DM':role==='COM'?'AM':['LW','RW','LM','RM'].includes(role)?'W':['ST','CF'].includes(role)?'ST':['LCM','CM','RCM'].includes(role)?'CM':null;
}
export function roleOptions(plan,i){
 return (roleProfiles[roleGroup(slotPosition(plan,i))]||[]).map(([key,label,hint])=>({key,label,hint}));
}
// Suitability uses only the attributes the match engine actually receives.
// Repeating a skill gives it extra weight; no hidden performance modifiers.
const roleWeights={
 GK:'reflexes reflexes handling handling positioning oneOnOnes aerialReach concentration commandOfArea',
 FB:'tackling positioning pace stamina crossing decisions marking teamwork',
 CB:'marking marking tackling positioning positioning heading strength concentration decisions',
 DM:'positioning positioning tackling marking passing decisions teamwork anticipation',
 CM:'passing passing vision decisions firstTouch workRate stamina teamwork',
 AM:'vision vision passing technique firstTouch decisions flair offTheBall',
 W:'pace acceleration dribbling dribbling crossing technique offTheBall',
 ST:'finishing finishing finishing offTheBall composure pace firstTouch heading',
 sweeper:'rushingOut rushingOut decisions anticipation pace oneOnOnes positioning handling',
 keeperDistributor:'throwing throwing passing passing vision decisions firstTouch handling composure',
 overlap:'pace pace stamina workRate crossing crossing acceleration dribbling offTheBall',
 invertedFB:'passing passing decisions technique firstTouch positioning tackling teamwork',
 defensiveFB:'positioning positioning marking tackling tackling concentration stamina strength',
 playmakerCB:'passing passing vision decisions composure technique marking positioning',
 coverCB:'positioning positioning anticipation anticipation pace acceleration concentration marking decisions',
 stopper:'tackling tackling aggression bravery strength anticipation marking positioning',
 anchor:'positioning positioning marking tackling decisions concentration teamwork strength',
 creator:'passing passing vision vision technique firstTouch decisions composure',
 ballWinner:'tackling tackling workRate workRate stamina aggression anticipation positioning',
 boxToBox:'stamina stamina workRate workRate acceleration passing tackling offTheBall finishing',
 shadow:'offTheBall offTheBall finishing finishing acceleration composure anticipation dribbling',
 freeRole:'vision vision flair technique firstTouch passing decisions agility offTheBall',
 inside:'dribbling dribbling acceleration finishing technique agility offTheBall composure',
 wideCross:'crossing crossing pace pace acceleration dribbling stamina technique',
 trackingWing:'workRate workRate stamina stamina tackling positioning pace crossing teamwork',
 link:'passing passing firstTouch technique vision strength teamwork decisions',
 poacher:'finishing finishing finishing offTheBall offTheBall composure acceleration anticipation',
 targetForward:'strength strength jumpingReach heading heading firstTouch balance teamwork finishing',
 pressForward:'workRate workRate stamina stamina aggression acceleration anticipation tackling finishing'
};
function weightedFit(s,group,key){
 const weights=roleWeights[key||group].split(' ');
 return Math.max(1,Math.min(99,Math.round(5*weights.reduce((total,k)=>total+s[k],0)/weights.length)));
}
// Fixed full-pool calibration for each natural position and job. A removed draft
// card never changes another player's rating. Sparse roles fall back to the group.
let roleBenchmarks;
function roleBenchmark(position,key,groupOnly=false){
 if(!roleBenchmarks){
  roleBenchmarks=new Map();
  for(const p of [...pool,...expandedPlayers].map(marketCard))for(const pos of profilePositions(p)){
   const group=roleGroup(pos),s=skills(p,pos);
   for(const [job] of roleProfiles[group]||[]){
    const raw=weightedFit(s,group,job);
    for(const id of [pos+':'+job,'group:'+group+':'+job]){
     const data=roleBenchmarks.get(id)||{max:0,count:0};data.max=Math.max(data.max,raw);data.count++;roleBenchmarks.set(id,data);
    }
   }
  }
 }
 const exact=roleBenchmarks.get(position+':'+key),family=roleBenchmarks.get('group:'+roleGroup(position)+':'+key);
 return Math.max(70,groupOnly?family?.max??97:exact?.count>=3?exact.max:family?.max??97);
}
function normalizedRole(position,key,raw,groupOnly=false){
 const benchmark=roleBenchmark(position,key,groupOnly);
 return raw<=45?raw:45+(raw-45)*(97-45)/(benchmark-45);
}
const bestNaturalRole=new WeakMap();
function calibratedFit(p,position,key,raw){
 const scaled=normalizedRole(position,key,raw);
 if(p.marketReviewed){
  const positions=profilePositions(p);
  // Identical role/skill sets on opposite flanks share the same scale.
  // Natural primary position has a small familiarity preference.
  const comparable=(pos,job,value)=>normalizedRole(pos,job,value,true)-(pos===positions[0]?0:1.5);
  let best=bestNaturalRole.get(p);
  if(best===undefined){
   best=Math.max(...positions.flatMap(pos=>{const group=roleGroup(pos),s=skills(p,pos);return (roleProfiles[group]||[]).map(([job])=>comparable(pos,job,weightedFit(s,group,job)))}));
   bestNaturalRole.set(p,best);
  }
  const natural=positions.includes(position),sameGroup=positions.some(pos=>roleGroup(pos)===roleGroup(position));
  const penalty=natural?0:sameGroup?4:position==='GK'||p.pos==='KL'?35:12;
  return Math.max(1,Math.min(p.rating,Math.round(p.rating-Math.max(0,best-comparable(position,key,raw))*.70-penalty)));
 }
 const benchmark=roleBenchmark(position,key),elite=p.rating>=99&&raw>=94&&raw>=benchmark-1&&profilePositions(p)[0]===position?2:0;
 return Math.max(1,Math.min(elite?99:98,Math.round(scaled)+elite));
}
export function roleSuitability(p,position,key=''){
 const group=roleGroup(position);
 if(!roleProfiles[group]?.some(r=>r[0]===key))return null;
 return calibratedFit(p,position,key,weightedFit(skills(p,position),group,key));
}
const draftPositions={KL:['GK'],SV:['LB','CB'],OS:['DM','CM','COM','LM'],FV:['LW','ST']};
export const draftPositionLabels={GK:'Kaleci',LB:'Sol bek',RB:'Sağ bek',LWB:'Sol kanat bek',RWB:'Sağ kanat bek',CB:'Stoper',LCB:'Sol stoper',RCB:'Sağ stoper',DM:'Ön libero',LDM:'Sol ön libero',RDM:'Sağ ön libero',CM:'Merkez OS',LCM:'Sol iç',RCM:'Sağ iç',COM:'10 numara',LM:'Sol açık',RM:'Sağ açık',LW:'Sol kanat',RW:'Sağ kanat',CF:'Forvet arkası',ST:'Santrfor'};
function profilePositions(p){
 const data=playerMetadata[p.id]||expandedMetadata[p.id];
 return data?[data[2],...data[3]]:draftPositions[p.pos]||[];
}
export function draftRoleFits(p){
 const positions=profilePositions(p);
 return positions.flatMap(position=>{
  const group=roleGroup(position),s=skills(p,position);
  return (roleProfiles[group]||[]).map(([key,label])=>{const raw=weightedFit(s,group,key);return {position,key,label,raw,score:calibratedFit(p,position,key,raw)}});
 }).sort((a,b)=>b.score-a.score||positions.indexOf(a.position)-positions.indexOf(b.position)||b.raw-a.raw||a.key.localeCompare(b.key)).map(({raw,...fit})=>fit);
}
const attributeLabels=['Agresiflik','Önsezi','Cesaret','Soğukkanlılık','Konsantrasyon','Karar alma','Kararlılık','Yaratıcılık','Liderlik','Topsuz alan','Pozisyon alma','Takım oyunu','Oyun görüşü','Çalışkanlık','Hızlanma','Çeviklik','Denge','Sıçrama','Doğal kondisyon','Hız','Dayanıklılık','Güç','Korner','Orta','Dripling','Bitiricilik','İlk kontrol','Frikik','Kafa vuruşu','Uzaktan şut','Uzun taç','Markaj','Pas','Penaltı','Top kapma','Teknik','Hava hakimiyeti','Alan hakimiyeti','İletişim','Risk alma','Top tutma','Bire bir','Refleks','Kaleden çıkma','Yumruklama','Elle dağıtım'];
const attributeSections=[['Mental',0,14],['Fiziksel',14,22],['Teknik',22,36],['Kalecilik',36,46]];
const summarySkills={field:[['Hız',['pace','acceleration']],['Şut',['finishing','longShots','composure']],['Pas',['passing','vision','technique']],['Dripling',['dribbling','agility','firstTouch']],['Savunma',['marking','tackling','positioning']],['Fizik',['strength','stamina','jumpingReach']]],keeper:[['Refleks',['reflexes']],['Top tutma',['handling']],['Pozisyon',['positioning','anticipation']],['Dağıtım',['throwing','passing']],['Hava',['aerialReach','commandOfArea']],['Bire bir',['oneOnOnes']]]};
const legacyCountryCodes={AR:'ARG',BE:'BEL',BR:'BRA',CI:'CIV',CO:'COL',DE:'GER',DK:'DEN',EC:'ECU',EG:'EGY',ES:'ESP',FR:'FRA',IE:'IRL',IT:'ITA',MA:'MAR',NG:'NGA',NL:'NED',NO:'NOR',PT:'POR',SK:'SVK',UY:'URU'};
export function playerProfile(p){
 const data=playerMetadata[p.id]||expandedMetadata[p.id],facts=worldCupFacts[p.id],positions=profilePositions(p),primary=positions[0],values=skills(p,primary);
 const groups=attributeSections.map(([title,from,to])=>({title,rows:attributes.slice(from,to).map((key,i)=>({key,label:attributeLabels[from+i],value:values[key]}))}));
 const summary=summarySkills[p.pos==='KL'?'keeper':'field'].map(([label,keys])=>({label,value:Math.min(99,Math.round(5*keys.reduce((sum,key)=>sum+values[key],0)/keys.length))}));
 return {id:p.id,name:p.name,rating:p.rating,cost:p.cost,ratingEra:p.ratingEra??null,ratingReferences:p.ratingReferences??[],countryCode:legacyCountryCodes[data?.[0]]||data?.[0]||null,country:data?.[1]||'Belirtilmedi',primary,positions,foot:data?.[4]||'Belirtilmedi',dob:facts?.dob||null,heightCm:facts?.heightCm||null,clubAtRoster:facts?.club||null,sourceDate:facts?worldCupInfo.rosterDate:null,sourceKey:facts?.sourceKey||null,attributes:values,groups,summary,roles:draftRoleFits(p)};
}

// Contextual display only: the internal card rating and market value remain intact.
// The per-club squad order is already shared by every client. Interleave it
// using snake order, rather than sending a separate history or trusting UI state.
export function draftHistory(g){
 const count=g.clubs.length,offsets=g.clubs.map(()=>0),history=[];
 for(let i=0;i<g.n;i++){
  const seat=Math.floor(i/count)%2?count-1-i%count:i%count;
  const club=g.clubs[seat],player=club.squad[offsets[seat]++];
  if(player)history.push({pick:i+1,seat,team:club.name,player});
 }
 return history;
}
export function draftContextFit(profile,position='',role=null){
 return profile.roles.find(r=>(!position||r.position===position)&&(role===null||r.key===role))??null;
}
// Sorting uses the visible contextual rating and client-side button states only.
// No mutation of the authoritative pool, and secondary ties reverse as well.
export const draftSortDefault=key=>['rating','value','compare','select'].includes(key)?'desc':'asc';
export function nextDraftSort(current,key){
 return {key,direction:current.key===key?(current.direction==='asc'?'desc':'asc'):draftSortDefault(key)};
}
export function sortDraftRows(rows,key,direction=draftSortDefault(key)){
 const copy=[...rows];
 const text=(a,b)=>String(a||'-').localeCompare(String(b||'-'),'tr');
 const compare=(a,b)=>{
  const player=a.player,other=b.player;
  const primary=key==='country'?text(a.country,b.country):
   key==='rating'?a.score-b.score:
   key==='market'?player.cost-other.cost:
   key==='value'?a.score/Math.max(1,player.cost)-b.score/Math.max(1,other.cost):
   key==='compare'?Number(a.compared)-Number(b.compared):
   key==='select'?Number(a.available)-Number(b.available):0;
  return primary||text(player.name,other.name)||player.id-other.id;
 };
 if(key!=='pool')copy.sort(compare);
 return direction==='desc'?copy.reverse():copy;
}
export function draftPreview(club){
 const slots=formations['4-3-3'].at.map((position,i)=>({position,i,player:null}));
 const profiles=new Map(club.squad.map(p=>[p.id,playerProfile(p)])),unused=new Set(club.squad);
 for(const slot of slots){
  const candidates=[...unused].filter(p=>profilePositions(p).includes(slot.position))
   .sort((a,b)=>(draftContextFit(profiles.get(b.id),slot.position)?.score??0)-(draftContextFit(profiles.get(a.id),slot.position)?.score??0)||b.rating-a.rating);
  if(candidates.length){slot.player=candidates[0];unused.delete(slot.player)}
 }
 // Defensive/midfield/forward families can cover nearby empty slots, without
 // pretending the player has the precise listed natural position.
 for(const slot of slots.filter(x=>!x.player)){
  const family=slot.i===0?'KL':slot.i<=4?'SV':slot.i<=7?'OS':'FV';
  const candidates=[...unused].filter(p=>p.pos===family).sort((a,b)=>(roleSuitability(b,slot.position)||0)-(roleSuitability(a,slot.position)||0)||b.rating-a.rating);
  if(candidates.length){slot.player=candidates[0];unused.delete(slot.player)}
 }
 return {slots,bench:[...unused],missing:slots.filter(x=>!x.player).map(x=>x.position),needsKeeper:!club.squad.some(p=>p.pos==='KL')};
}
function compatibleJob(plan,i,key){return !key||roleOptions(plan,i).some(r=>r.key===key)}
export function reshape(plan,name){
 if(plan.ready||!Object.hasOwn(formations,name))return false;
 plan.shape=name;plan.cells=gridFor(name);plan.custom=false;
 plan.slots.slice(0,11).forEach((p,i)=>{if(!compatibleJob(plan,i,plan.jobs[p.id]))delete plan.jobs[p.id]});
 return true;
}
export function plan433(c){
 const xi=lineup(c);
 const slots=xi.concat(c.squad.filter(p=>!xi.includes(p)).sort((a,b)=>['SV','OS','FV','KL'].indexOf(a.pos)-['SV','OS','FV','KL'].indexOf(b.pos)));
 const numbers=Object.fromEntries(slots.map((p,i)=>[p.id,[1,2,3,4,5,6,10,8,7,9,11][i]??i+1]));
 return {slots,numbers,shape:'4-3-3',cells:gridFor('4-3-3'),custom:false,jobs:{},ready:false,counter:false,flexible:!!c.flexible};
}
export function setJob(plan,i,key){
 const player=plan.slots[i];
 if(plan.ready||!player||!roleOptions(plan,i).length||!compatibleJob(plan,i,key))return false;
 if(key)plan.jobs[player.id]=key;else delete plan.jobs[player.id];
 return true;
}
export function swap433(plan,i,j){
 const a=plan.slots[i],b=plan.slots[j];
 if(plan.ready||!a||!b||i===j)return false;
 if(plan.flexible){if(i===0&&b.pos!=='KL'||j===0&&a.pos!=='KL')return false;}
 else if(i<11&&j<11?!formations[plan.shape].rows.some(r=>r.includes(i)&&r.includes(j)):a.pos!==b.pos)return false;
 [plan.slots[i],plan.slots[j]]=[b,a];
 for(const n of [i,j]){
  const id=plan.slots[n].id;
  if(n>=11||!compatibleJob(plan,n,plan.jobs[id]))delete plan.jobs[id];
 }
 return true;
}

// Adjust off-ball destinations only. Existing movement, offside and ball resolution still apply.
function instructions(e,plans){
 const decide=e.decidePlayerIntents.bind(e);
 let lastSide,until=0,lostSide=null,lostUntil=0;
 const adjusted=new WeakSet();
 const goalKick=e.executeGoalKick.bind(e),trapBonus=e.pressTrapBonus.bind(e);
 e.executeGoalKick=()=>{
  const restart=e.state.restart,mode=e.baseTactics[restart.teamSide].goalKick??'auto';
  if(mode==='auto')return goalKick();
  const owner=e.state.ball.owner||e.selectRestartTaker(restart),list=evaluate(e,owner,true);
  const safe=.04+.06*e.pressureAround(owner);
  const option=list.find(c=>c.kind===mode&&(mode==='long'||c.margin>safe));
  // A short build-up instruction must never force a pass into a closed lane.
  if(!option)return goalKick();
  return e.playRestartPass('goal_kick',owner,option.p,option.p,mode==='short'?24:34,mode==='short'?'short_build_up':'long_kick');
 };
 e.pressTrapBonus=(tactics,zones)=>trapBonus(tactics.pressTrap&&tactics.pressTrap!=='auto'?{...tactics,focus:tactics.pressTrap}:tactics,zones);
 e.decidePlayerIntents=()=>{
  const o=e.state.ball.owner;
  if(e.state.phase!=='open_play'){lastSide=null;until=0;lostSide=null;lostUntil=0;return decide()}
  if(!o)return decide();
  const plan=plans[o.side==='home'?0:1],dir=e.attackDirection(o.side);
  if(lastSide&&o.side!==lastSide){until=e.state.time+3;lostSide=lastSide;lostUntil=e.state.time+4}
  lastSide=o.side;
  if(lostSide&&lostSide!==o.side&&e.state.time<lostUntil){
   const mode=e.baseTactics[lostSide].lossReaction??'balanced';
   if(mode!=='balanced'){
    const t=e.state.tactics[lostSide],delta=mode==='counterpress'?20:-20,line=mode==='counterpress'?5:-8;
    // These are transient effective tactics; permanent manager settings stay untouched.
    e.state.tactics[lostSide]={...t,press:Math.max(0,Math.min(100,t.press+delta)),defensiveLine:Math.max(0,Math.min(100,t.defensiveLine+line))};
    e.updateTacticalTargetPositions();
   }
  }
  const result=decide();
  const counter=plan.counter&&e.state.time<until;
  const line=e.playersAgainst(o.side).map(q=>q.x*dir).sort((a,b)=>b-a)[1];
  const limit=Math.max(dir*o.x,dir*e.pitch.length/2,line)-.4;
  for(const p of e.state.players){
   if(p===o||p.sentOff)continue;
   const own=p.side===o.side,plan=plans[p.side==='home'?0:1],dir=e.attackDirection(p.side);
   const originalSeat=plan.slots.findIndex(q=>plan.numbers[q.id]===p.player.info.number),n=originalSeat>=11?formations[plan.shape].at.indexOf(Position[p.role]):originalSeat,intent=p.currentIntent;
   if(n<0||!intent?.target||adjusted.has(intent))continue;
   const job=plan.jobs[plan.slots[n].id];
   let {x,y}=intent.target;
   const support=['support_carrier','hold_shape','recover_shape','attack_box','make_forward_run','overlap','underlap','drop_between_lines','drift_wide','support','run','hold'].includes(intent.type);
   const defend=['hold_shape','recover_shape','cover_passing_lane','track_runner'].includes(intent.type);
   const middle=e.pitch.width/2,near=Math.hypot(p.x-o.x,p.y-o.y)<18;
   if(own&&support){
    if(job==='sweeper'&&dir*(o.x-p.x)>22)x+=dir*4;
    else if(job==='keeperDistributor'&&dir*(o.x-p.x)>8)y+=(o.y-y)*.18;
    else if(job==='overlap'){x+=dir*6;y+=(y<middle?3:e.pitch.width-3)-y}
    else if(job==='invertedFB'){x+=dir*3;y+=(middle-y)*.46}
    else if(job==='defensiveFB'){x-=dir*4;y+=(middle-y)*.12}
    else if(job==='playmakerCB'){x+=dir*3;y+=(o.y-y)*.24}
    else if(job==='coverCB'){x-=dir*4;y+=(middle-y)*.10}
    else if(job==='stopper'){x+=dir*2}
    else if(job==='anchor'){x-=dir*5;y+=(middle-y)*.36}
    else if(job==='creator'){x+=(o.x-x)*.32;y+=(middle-y)*.27}
    else if(job==='ballWinner'){x-=dir*2;y+=(o.y-y)*.15}
    else if(job==='boxToBox'){x+=dir*5;y+=(o.y-y)*.16}
    else if(job==='shadow'){x+=dir*6;y+=(middle-y)*.25}
    else if(job==='freeRole'){x+=(o.x-x)*.18;y+=(o.y-y)*.43}
    else if(job==='inside'){y+=(middle-y)*.45;x+=dir*2}
    else if(job==='wideCross'){y+=(p.y<middle?3:e.pitch.width-3)-y;x+=dir*3}
    else if(job==='trackingWing'){x-=dir*2}
    else if(job==='link'){x+=(o.x-x)*.4;y+=(o.y-y)*.25}
    else if(job==='poacher'){x+=dir*5;y+=(middle-y)*.28}
    else if(job==='targetForward'){x+=dir*2;y+=(middle-y)*.49}
    else if(job==='pressForward'){x+=dir*2}
    else if(!counter||n<8)continue;
    if(counter&&n>=8&&job!=='link')x+=dir*6;
   }else if(!own&&defend){
    if(job==='coverCB'||job==='defensiveFB'||job==='anchor'||job==='boxToBox'||job==='trackingWing'){
     x-=dir*(job==='trackingWing'?7:job==='boxToBox'?5:3);y+=(middle-y)*.12;
    }else if(near&&['stopper','ballWinner','pressForward'].includes(job)){
     // Close down a nearby option, never replace the actual tackle/press decision.
     x+=(o.x-x)*.24;y+=(o.y-y)*.24;
    }else continue;
   }else continue;
   const target=e.clampPoint({x:own?dir*Math.min(x*dir,limit):x,y});
   p.currentIntent={...intent,target};adjusted.add(p.currentIntent);
  }
  return result;
 };
}
function installQuickFinishing(e){
 e.pressureAround=p=>{
  const nearest=e.nearestOpponent(p.side,p);
  return nearest?e.clamp(1-e.distance(p,nearest)/5.3+e.defensiveSystemPressure(p),0,1):0;
 };
 const decide=e.decidePlayerIntents.bind(e);
 e.decidePlayerIntents=()=>{
  const result=decide(),o=e.state.ball.owner;
  if(!o||o.role===Position.GK||e.state.phase!=='open_play'||e.state.activeBallAction||o.actionCooldown>0||
   e.distance(o,e.state.ball)>.75||!['hold','dribble'].includes(o.currentIntent.type))return result;
  const goal=e.goalCenterAgainst(o.side),dx=goal.x-o.x,dy=goal.y-o.y,range=Math.hypot(dx,dy),w=e.pitch.goalWidth;
  const angle=Math.atan2(dy+w/2,Math.abs(dx))-Math.atan2(dy-w/2,Math.abs(dx));
  if(range<3||range>10.5||angle<.28)return result;
  const defenders=e.playersAgainst(o.side).filter(p=>p.role!==Position.GK);
  if(defenders.some(p=>e.distance(o,p)<1.7))return result;
  const open=[0,-.30,.30].some(f=>{
   const vy=dy+w*f,len=dx*dx+vy*vy;
   return defenders.every(p=>{
    const t=((p.x-o.x)*dx+(p.y-o.y)*vy)/len;
    return t<=0||t>=1||Math.hypot(p.x-o.x-t*dx,p.y-o.y-t*vy)>.88;
   });
  });
  if(open)o.currentIntent=e.intent('shoot',goal,{urgency:.9,duration:1});
  return result;
 };
}
// Full pitch: let a pressured receiver prepare the next action, except for an open finish.
// The shot's existing random execution error is widened by contact pressure and technique,
// rather than changing the resulting score or overriding the goalkeeper.
function installFullPitchFinishing(e){
 const touch=e.resolveFirstTouch.bind(e);
 e.resolveFirstTouch=a=>{
  const events=touch(a),o=e.state.ball.owner;
  if(o&&o===a.targetPlayer&&events.some(v=>v.type==='receive')&&!e.cleanFinish(o)){
   const pressure=e.pressureAround(o),heavy=events.some(v=>v.outcome==='heavy_touch_retained');
   const preparation=.45+pressure*.5+(heavy?.35:0)+(1-o.attributes.firstTouch/20)*.3;
   o.actionCooldown=Math.max(o.actionCooldown,preparation);
  }
  return events;
 };
 const start=e.startShot.bind(e);
 e.startShot=o=>{
  const goal=e.goalCenterAgainst(o.side),range=e.distance(o,goal);
  const nearest=Math.min(...e.playersAgainst(o.side).filter(p=>p.role!==Position.GK).map(p=>e.distance(p,o)));
  const event=start(o),a=e.state.activeBallAction;
  if(a?.plan&&range<=18&&nearest<2.8){
   const crowd=Math.max(0,1-nearest/2.8),tech=(o.attributes.technique+o.attributes.composure)/40;
   const factor=1+1.35*crowd*(1.1-tech*.5);
   a.target.y=a.plan.aim.y+(a.target.y-a.plan.aim.y)*factor;
   e.state.ball.velocity=e.velocityTowards(a.origin,a.target,a.shotSpeed);
  }
  return event;
 };
}
export function quickCoachTactics(key){
 const presets={press:{style:'high_press',press:85},direct:{style:'direct',tempo:80},control:{style:'possession',tempo:42},wing:{width:85},compact:{style:'low_block',width:32},counter:{style:'counter',tempo:78}};
 return {...(presets[key]||{})};
}
// Preserve the quick format's three penalties per team, then sudden death.
export function quickShootout(clubs,seed){
 const score=[0,0],kicks=[],skill=p=>p.pos==='FV'?p.b:p.rating-12;
 const shooters=clubs.map(c=>[...c.squad].sort((a,b)=>skill(b)-skill(a)));
 for(let n=0;n<3||score[0]===score[1];n++)for(let i=0;i<2;i++){
  seed=(Math.imul(seed,1664525)+1013904223)>>>0;
  const p=shooters[i][n%5],keeper=clubs[1-i].squad.find(p=>p.pos==='KL');
  const goal=seed/4294967296<Math.max(.42,Math.min(.90,.7+(skill(p)-keeper.a)*.01));
  if(goal)score[i]++;kicks.push({side:i?'away':'home',name:p.name,goal,round:n+1});
 }
 return {score,kicks,winner:score[0]>score[1]?0:1};
}
export function play(clubs,tactics=[{},{}],plans){
 const rules=clubs[0].squad.length===5?five:eleven;
 if(rules===eleven&&!plans)plans=clubs.map(plan433);
 const rosters=clubs.map((c,k)=>{
  const plan=rules===eleven?plans[k]:null,shape=plan&&formations[plan.shape];
  return {name:c.name,formation:plan?.shape,players:(plan?shape.order.map(n=>plan.slots[n]):lineup(c)).map((p,i)=>({
  id:hash(String(p.id)+p.name),name:p.name,role:(shape??rules).roles[i],number:plan?plan.numbers[p.id]:i+1,skills:skills(p,shape?.roles[i])
 }))}});
 const seed=hash(JSON.stringify(rosters.map(c=>c.players.map(p=>p.id))));
 let engine,manual;
 const game=lab({rosters,rules,seed,layout:true,scan:true,observe:e=>{
  engine=e;
  if(rules===eleven){
   plans.forEach((plan,i)=>{
    const side=i?'away':'home',team=i?e.awayTeam:e.homeTeam,shape=formations[plan.shape];
    const roles={KL:'GK',SV:'CB',OS:shape.roles.find(k=>['CM','LCM','LDM','DM'].includes(k)),FV:'ST'};
    const bench=plan.slots.slice(11).map(p=>new Player({name:p.name,number:plan.numbers[p.id]},{height:180,weight:76},skills(p,roles[p.pos]),Position[roles[p.pos]]));
    e.state.bench[side]=e.createPlayers(team,side,e.state.tactics[side],bench,'bench');
   });
   const family=role=>positionFamily(Position[role]);
   e.selectSubstituteFor=outgoing=>e.state.bench[outgoing.side]
    .filter(p=>family(p.role)===family(outgoing.role))
    .sort((a,b)=>Number(b.role===outgoing.role)-Number(a.role===outgoing.role)||b.stamina-a.stamina)[0]||null;
   const candidate=e.substitutionCandidate.bind(e);
   e.substitutionCandidate=(side,players)=>candidate(side,players.filter(p=>e.selectSubstituteFor(p)));
   manual=manualSubControl(e,family);
   // Use the existing automatic selection at a dead-ball restart, not mid-attack.
   const detect=e.detectSubstitutionEvents.bind(e),resolve=e.resolvePhaseAction.bind(e);
   let handledRestart=null,postGoalKickoff=false;
   // A scored goal creates a real dead-ball opportunity before play resumes.
   const commit=e.commitSnapshot.bind(e);
   e.commitSnapshot=events=>{
    const result=commit(events);
    if(result.snapshot.phase==='kickoff'&&events.some(v=>v.type==='goal')&&e.state.period!=='ended'){
     postGoalKickoff=true;e.state.phase='kickoff';
    }
    return result;
   };
   e.detectSubstitutionEvents=()=>[];
   e.resolvePhaseAction=()=>{
    const restart=e.state.restart,phase=e.state.phase;
    const goalStop=postGoalKickoff&&phase==='kickoff';
    if(goalStop||(restart&&handledRestart!==restart&&['throw_in','goal_kick','corner','free_kick','penalty'].includes(phase))){
     if(goalStop)postGoalKickoff=false;else handledRestart=restart;
     const nextPhase=goalStop?'open_play':e.nextPhaseAfterSnapshot,{events,used}=manual.execute();
     const autoCandidate=e.substitutionCandidate;
     e.substitutionCandidate=(side,players)=>used.has(side)?null:autoCandidate(side,players);
     try{events.push(...detect())}finally{e.substitutionCandidate=autoCandidate}
     e.state.phase=phase;e.nextPhaseAfterSnapshot=nextPhase;
     if(events.length){
      // Kickoff replacements inherit the outgoing player's position and ball ownership.
      if(!goalStop&&e.state.ball.owner)e.placePlayersForRestart(restart,e.state.ball.owner);
      return events;
     }
     if(goalStop)return [];
    }
    return resolve();
   };
   gridTargets(e,plans);
  }
  e.precision=e.timing=e.windowFlow=e.priority=e.jointDelivery=true;
  install(e);
  tactics.forEach((t,i)=>e.applyTacticalChange(i?'away':'home',t));
 }});
 // Distinguish the award from the following delivery without changing match rules.
 const prepare=engine.prepareRestart.bind(engine),restartPass=engine.playRestartPass.bind(engine),restartShot=engine.playRestartShot.bind(engine),penalty=engine.executePenalty.bind(engine);
 engine.prepareRestart=(...args)=>Object.assign(prepare(...args),{restartStage:'awarded'});
 engine.playRestartPass=(...args)=>{const event=restartPass(...args);return args[0]==='pass'?event:Object.assign(event,{restartStage:'taken'})};
 engine.playRestartShot=(...args)=>Object.assign(restartShot(...args),{restartStage:'taken'});
 engine.executePenalty=(...args)=>penalty(...args).map(event=>event.type==='penalty'?Object.assign(event,{restartStage:'taken'}):event);
 // The shared engine's pressure radius needs to match the compact pitch.
 // Only take a new shot when the ball is controlled and an outfield shooting lane is open.
 if(rules===five){installQuickFinishing(engine);installCoach(game,engine,[{counter:false},{counter:false}]);}
 if(rules===eleven){instructions(engine,plans);installCoach(game,engine,plans);installManualSnapshot(game,manual);installFullPitchFinishing(engine)}
 return Object.assign(game,{rules,seed,press:()=>engine.tactics('home').press});
}

// Read-ahead only affects presentation. The visible frame is the sole source
// of score, log and statistics. New commands drain the already simulated frames before taking effect.
export function watchPlayback(game,rules){
 const LEAD=16,TAIL=12; // .25s ticks; 4 seconds before, 3 seconds after
 const close=x=>Number.isFinite(x)&&Math.min(x,rules.length-x)<=rules.boxDepth+5;
 function critical(frame){
  return (frame.events||[]).some(event=>{
   if(['goal','save','foul','corner','penalty','yellow_card','red_card','substitution','manager_shout','manager_tactics'].includes(event.type))return true;
   if(event.type==='free_kick')return close(event.position?.x??frame.ball.x);
   return event.type==='shot'&&(event.chanceQuality==null||event.chanceQuality>=.20||close(event.position?.x??frame.ball.x));
  });
 }
 let current=game.frame,after=0;
 const future=[],queued=new Map(),subQueued=[],tacticsQueued=new Map();
 function tacticStatus(side){return {current:{...current.managerTactics?.[side]},pending:tacticsQueued.has(side)?{...tacticsQueued.get(side)}:null}}
 function coachStatus(side){return {...(current.coach?.[side]||{active:null,until:0,readyAt:0}),pending:queued.get(side)||null}}
 function subStatus(side){
  const s=current.subControl?.[side]||{remaining:0,windows:0,pending:[],bench:[]};
  return {...s,pending:[...s.pending,...subQueued.filter(x=>x.side===side)]};
 }
 function subOptions(side,outNumber){
  const status=subStatus(side),out=current.players?.find(p=>p.teamSide===side&&p.playerNumber===outNumber&&!p.redCard);
  if(!out||!status.windows||status.pending.length>=status.remaining||status.pending.some(p=>p.outNumber===outNumber))return [];
  return status.bench.filter(p=>positionFamily(p.role)===positionFamily(out.roleName)&&!status.pending.some(q=>q.inNumber===p.number));
 }
 const goalBoundary=f=>!!game.requestSub&&f.events?.some(e=>e.type==='goal');
 function fill(){
  if(queued.size||subQueued.length||tacticsQueued.size||goalBoundary(current))return;
  // Never simulate beyond a goal before the viewer can submit a substitution.
  while(future.length<LEAD&&(future.at(-1)||current).period!=='ended'&&!goalBoundary(future.at(-1)||current))future.push(game.step());
 }
 return {
  get frame(){return current},
  coachStatus,subStatus,subOptions,tacticStatus,
  changeTactics(side,patch){
   if(!game.requestTactics||!['home','away'].includes(side)||current.period==='ended'||!validTacticPatch(patch))return false;
   tacticsQueued.set(side,{...tacticsQueued.get(side),...patch});return true;
  },
  substitute(side,outNumber,inNumber){
   if(!game.requestSub||!['home','away'].includes(side)||current.period==='ended')return false;
   const incoming=subOptions(side,outNumber).find(p=>p.number===inNumber),out=current.players.find(p=>p.teamSide===side&&p.playerNumber===outNumber);
   if(!incoming||!out)return false;
   subQueued.push({side,outNumber,inNumber,outName:out.playerName,inName:incoming.name});return true;
  },
  shout(side,key){
   if(!game.requestShout||!['home','away'].includes(side)||!Object.hasOwn(coachCommands,key)||current.period==='ended')return false;
   const c=coachStatus(side);if(c.pending||c.active||current.time<c.readyAt)return false;
   queued.set(side,key);return true;
  },
  rate(mode='auto'){
   if(mode!=='auto')return Number(mode)||4;
   fill();
   return after>0||critical(current)||future.some(critical)?1.25:60;
  },
  step(){
   if(current.period==='ended')return current;
   if(future.length)current=future.shift();
   else{
    for(const [side,patch] of tacticsQueued)game.requestTactics(side,patch);
    tacticsQueued.clear();
    for(const [side,key] of queued)game.requestShout(side,key);
    for(const item of subQueued.splice(0))game.requestSub(item.side,item.outNumber,item.inNumber);
    queued.clear();current=game.step();
   }
   after=critical(current)?TAIL:Math.max(0,after-1);
   return current;
  }
 };
}

export function createWatchStats(){
 const blank=()=>({shot:0,save:0,foul:0,pass:0,corner:0,tackle:0,interception:0,offside:0,yellow_card:0,red_card:0});
 const data={home:blank(),away:blank()},seconds={home:0,away:0};
 return {
  record(previous,frame){
   const side=frame.possession?.teamSide;
   const elapsed=Math.min(.25,Math.max(0,frame.time-previous.time));
   if(frame.phase==='open_play'&&Object.hasOwn(seconds,side))seconds[side]+=elapsed;
   for(const event of frame.events||[]){
    const totals=data[event.teamSide];
    if(totals&&Object.hasOwn(totals,event.type)&&!(event.type==='corner'&&event.restartStage==='taken'))totals[event.type]++;
   }
  },
  view(){
   const total=seconds.home+seconds.away,home=total?Math.round(100*seconds.home/total):null;
   return {home:{...data.home,possession:home},away:{...data.away,possession:home===null?null:100-home}};
  }
 };
}

// Score presentation is sourced solely from the visible match events.
// Credit only a confirmed receive followed by that player's shot, with no intervening loss/restart.
export function createGoalTracker(){
 let received=null,attempt=null;
 const clear=()=>{received=null;attempt=null};
 function name(frame,id,player){return frame.players?.find(p=>p.id===id)?.playerName||player?.info?.name||null}
 function side(id){return typeof id==='string'?id.split('-')[0]:null}
 return {
  record(frame){
   const goals=[];
   for(const e of frame.events||[]){
    const time=e.time??frame.time;
    if(e.type==='receive'){
     clear();
     if(e.playerId&&e.secondaryPlayerId&&e.playerId!==e.secondaryPlayerId&&side(e.playerId)===e.teamSide&&side(e.secondaryPlayerId)===e.teamSide){
      received={receiver:e.playerId,passer:e.secondaryPlayerId,side:e.teamSide,time,name:name(frame,e.secondaryPlayerId,e.secondaryPlayer)};
     }
    }else if(e.type==='shot'){
     attempt=received&&received.receiver===e.playerId&&received.side===e.teamSide&&time-received.time<=12?{...received}:null;
     received=null;
    }else if(e.type==='goal'){
     const validAssist=e.outcome!=='penalty_goal'&&attempt?.receiver===e.playerId&&attempt.side===e.teamSide;
     goals.push({scorerId:e.playerId,assistId:validAssist?attempt.passer:null,scorer:name(frame,e.playerId,e.player),assist:validAssist?attempt.name:null,teamSide:e.teamSide,time,score:{...(e.score||frame.score)}});
     clear();
    }else if(['pass','interception','tackle','recovery','second_ball','blocked_shot','save','miss','aerial_duel','goalkeeper_claim','goalkeeper_punch','foul','offside','kickoff','corner','free_kick','penalty','throw_in','goal_kick','half_time','full_time'].includes(e.type))clear();
   }
   const owner=frame.ball?.ownerId;
   if(owner&&((received&&owner!==received.receiver)||(attempt&&owner!==attempt.receiver)))clear();
   return goals;
  }
 };
}

// The match ledger consumes visible frames only, including actual engine substitutions.
export function createMatchLedger(plans,initial,quickClubs=null){
 const starterCount=quickClubs?5:11;
 if(quickClubs)plans=quickClubs.map(c=>{const slots=lineup(c);return {slots,numbers:Object.fromEntries(slots.map((p,i)=>[p.id,i+1]))}});
 const keys=new Map(),rows={home:[],away:[]},changes=[];
 const idMap=new Map();
 const states=['home','away'];
 plans.forEach((plan,i)=>{
  const side=states[i];
  rows[side]=plan.slots.map((p,n)=>{
   const number=plan.numbers[p.id],row={side,number,name:p.name,pos:p.pos,role:n<starterCount?(quickClubs?five.roles[n]:slotPosition(plan,n)):p.pos,started:n<starterCount,entered:n<starterCount?0:null,left:null,seconds:0,stamina:null,active:n<starterCount,goals:0,assists:0,pass:0,shot:0,miss:0,tackle:0,interception:0,save:0,foul:0,yellow_card:0,red_card:0};
   keys.set(side+':'+number,row);return row;
  });
 });
 const rowFor=p=>keys.get(p.teamSide+':'+p.playerNumber);
 function register(frame){for(const p of frame.players||[]){const row=rowFor(p);if(row)idMap.set(p.id,row)}}
 function update(frame){
  for(const s of states)for(const p of rows[s])p.active=false;
  for(const p of frame.players||[]){
   const row=rowFor(p);if(!row)continue;
   row.active=!p.redCard;row.stamina=p.stamina??row.stamina;
   if(!row.started)row.role=p.roleName;
  }
 }
 register(initial);update(initial);
 const rating=p=>{
  if(!p.seconds&&!p.goals&&!p.assists&&!p.red_card)return null;
  const work=p.pass*(p.pos==='OS'?.025:.016)+p.tackle*.13+p.interception*.11+p.save*.22+p.shot*.035-p.miss*.06-p.foul*.12;
  const raw=6.3+1.55*Math.tanh(work/(1+p.seconds/1800))+.85*p.goals+.55*p.assists-.20*p.yellow_card-1.35*p.red_card;
  return Math.round(Math.max(1,Math.min(10,raw))*10)/10;
 };
 return {
  record(prev,frame,goals=[]){
   register(prev);register(frame);
   const dt=Math.max(0,frame.time-prev.time);
   for(const p of prev.players||[]){const row=rowFor(p);if(row&&!p.redCard)row.seconds+=dt}
   for(const e of frame.events||[]){
    const actor=idMap.get(e.playerId),other=idMap.get(e.secondaryPlayerId),time=e.time??frame.time;
    if(e.type==='receive'&&actor&&other&&actor.side===other.side&&actor!==other)other.pass++;
    if(actor&&['goal','shot','miss','tackle','interception','save','foul','yellow_card','red_card'].includes(e.type))actor[e.type==='goal'?'goals':e.type]++;
    if(e.type==='substitution'&&actor&&other){
     actor.entered=time;other.left=time;changes.push({side:actor.side,time,incoming:actor.name,outgoing:other.name,reason:e.outcome});
    }
   }
   for(const goal of goals){const row=idMap.get(goal.assistId);if(row)row.assists++}
   update(frame);
  },
  view(){
   const result={changes:changes.map(c=>({...c}))};
   for(const s of states){const copy=rows[s].map(p=>({...p,rating:rating(p)}));result[s]={starters:copy.slice(0,starterCount),bench:copy.slice(starterCount)}}
   return result;
  }
 };
}

export const coachCommands={
 calm:{label:'Sakin olun',hint:'Tempoyu düşür, daha kontrollü oyna.',delta:{tempo:-20}},
 brave:{label:'Daha cesur oynayın',hint:'Tempo ve savunma çizgisini yükselt.',delta:{tempo:15,defensiveLine:8}},
 focus:{label:'Konsantre olun',hint:'Hatları sıklaştır, savunmada daha derli toplu kal.',delta:{compactness:18,defensiveLine:-6}},
 press:{label:'Baskı yapın',hint:'Rakibe baskıyı ve öne çıkmayı artır.',delta:{press:20,defensiveLine:5}}
};
export const defaultMatchTactics={style:'balanced',tempo:55,width:55,focus:'balanced',counter:false,press:55,defensiveLine:55,compactness:50,mentality:'balanced',goalKick:'auto',lossReaction:'balanced',pressTrap:'auto'};
export const matchTacticGroups=[
 {title:'Topa sahipken',fields:[
  {key:'mentality',label:'Oyun anlayışı',options:[['defensive','Temkinli'],['balanced','Dengeli'],['attacking','Hücumcu']]},
  {key:'style',label:'Pas',options:[['possession','Kısa'],['balanced','Dengeli'],['direct','Dikey']]},
  {key:'tempo',label:'Tempo',options:[[30,'Düşük'],[55,'Orta'],[80,'Yüksek']]},
  {key:'width',label:'Genişlik',options:[[30,'Dar'],[55,'Dengeli'],[80,'Geniş']]},
  {key:'focus',label:'Hücum yönü',options:[['central','Merkez'],['balanced','Dengeli'],['wide','Kanatlar']]}
 ]},
 {title:'Geçiş',fields:[{key:'counter',label:'Top kazanılınca',options:[[false,'Denge'],[true,'Kontra']]},
  {key:'lossReaction',label:'Top kaybedilince',options:[['regroup','Geri çekil'],['balanced','Denge'],['counterpress','Karşı pres']]},
  {key:'goalKick',label:'Kale vuruşu',options:[['short','Kısa kur'],['auto','Otomatik'],['long','Uzun vur']]}]},
 {title:'Topsuz',fields:[
  {key:'press',label:'Pres',options:[[30,'Düşük'],[55,'Orta'],[80,'Yüksek']]},
  {key:'defensiveLine',label:'Savunma çizgisi',options:[[30,'Geride'],[55,'Orta'],[80,'İleride']]},
  {key:'compactness',label:'Hat sıkılığı',options:[[50,'Normal'],[65,'Sıkı'],[80,'Çok sıkı']]},
  {key:'pressTrap',label:'Pres yönü',options:[['central','Merkez'],['auto','Otomatik'],['wide','Kanatlar']]}
 ]}
];
const tacticFields=matchTacticGroups.flatMap(g=>g.fields);
// These are descriptions of existing tactical tendencies, not hidden bonuses.
const tacticTradeoffs={
 mentality:{
  defensive:['Geride daha güvenli yerleşim.','Hücum desteği azalabilir.'],
  balanced:['Hücum ve savunma dengesi.','İki uçta da daha az baskın.'],
  attacking:['Daha çok ileri koşu ve destek.','Savunma arkası boşluk riski.']
 },
 style:{
  possession:['Yakın paslarla topu koruma.','Kapalı savunmayı açmak zorlaşabilir.'],
  balanced:['Kısa ve ileri pasları dengelemek.','Belirli bir pas tarzında uzmanlaşmaz.'],
  direct:['Rakip hatlarını hızlı aşma.','Riskli paslarda top kaybı artabilir.']
 },
 tempo:{
  30:['Daha kontrollü paslaşma.','Rakip savunmanın yerleşmesine zaman tanır.'],
  55:['Kontrol ve hız arasında denge.','Ani hücum fırsatlarını kaçırabilir.'],
  80:['Daha hızlı paslaşma ve hücum.','Top kaybı ve yorgunluk riski artar.']
 },
 width:{
  30:['Merkezde yakın pas bağlantıları.','Kanatlarda hücum alanı azalır.'],
  55:['Merkez ve kanatları dengeler.','Rakibi enine açmak zorlaşabilir.'],
  80:['Rakip savunmayı enine açma.','Oyuncular arası pas mesafesi artar.']
 },
 focus:{
  central:['Merkezden doğrudan kaleye ilerleme.','Kalabalık savunmada pas yolları daralabilir.'],
  balanced:['Her iki hücum koridorunu kullanma.','Tek bir koridorda baskı yoğunluğu azalır.'],
  wide:['Kanatlarda alan ve orta fırsatı.','Hücumu merkeze taşımak zaman alabilir.']
 },
 counter:{
  false:['Top kazanılınca kontrollü yerleşim.','Savunma yerleşmeden hücum fırsatı kaçabilir.'],
  true:['Rakip yerleşmeden hızlı ileri koşular.','Erken riskli pas ve top kaybı.']
 },
 lossReaction:{
  regroup:['Top kaybında düzeni hızlı toparlama.','Rakibe oyun kurma zamanı verir.'],
  balanced:['Geri çekilme ve baskıyı dengeler.','Topu hemen kazanma ihtimali sınırlı.'],
  counterpress:['Kayıptan sonra hızlı geri kazanma.','Baskı kırılırsa geride boşluk kalabilir.']
 },
 goalKick:{
  short:['Yakın bağlantıyla kontrollü çıkış.','Öndeki pres kısa yolları kapatabilir.'],
  auto:['Güvenli pas seçeneğine göre karar.','Kurulum biçimi her seferinde değişebilir.'],
  long:['Pres hattını hızla aşma.','İkinci top rakibe kalabilir.']
 },
 press:{
  30:['Daha az enerji harcayıp düzeni koruma.','Rakip daha rahat paslaşabilir.'],
  55:['Baskı ve savunma düzeni dengesi.','Yüksek pres kadar hızlı top kazanmaz.'],
  80:['Rakibi çabuk hataya zorlama.','Yorgunluk ve boşluk riski artar.']
 },
 defensiveLine:{
  30:['Savunma arkasındaki alanı azaltma.','Rakibe ceza sahası önünde alan verir.'],
  55:['Derinlik ve önde baskı dengesi.','İki uçtaki uzmanlaşma azalır.'],
  80:['Rakibi önde sıkıştırma.','Savunma arkası koşulara açık kalabilir.']
 },
 compactness:{
  50:['Kanatları daha rahat karşılama.','Merkezde oyuncular arası boşluk artar.'],
  65:['Merkezde pas yollarını daraltma.','Kanatları kapatmak daha zorlaşabilir.'],
  80:['Merkezden gelen hücumları sıkıştırma.','Uzak kanat değişimlerine açık kalabilir.']
 },
 pressTrap:{
  central:['Merkezdeki rakibe daha etkili baskı.','Kanatlarda baskı daha zayıf kalabilir.'],
  auto:['Hücum yönüyle uyumlu pres tercihi.','Belirli bir bölgeye baskı sabitlenmez.'],
  wide:['Kanatlarda rakibi baskı altına alma.','Merkezde rakip daha rahat kalabilir.']
 }
};
export function tacticTradeoff(key,value){
 const field=tacticFields.find(f=>f.key===key);if(!field)return null;
 const option=typeof field.options[0][0]==='number'&&Number.isFinite(value)?
  field.options.reduce((best,op)=>Math.abs(op[0]-value)<Math.abs(best[0]-value)?op:best):
  field.options.find(op=>op[0]===value);
 if(!option)return null;
 const pair=tacticTradeoffs[key]?.[String(option[0])];
 return pair?{advantage:pair[0],disadvantage:pair[1]}:null;
}
function validTacticPatch(patch){
 return patch&&typeof patch==='object'&&!Array.isArray(patch)&&Object.keys(patch).length>0&&Object.entries(patch).every(([k,v])=>{
  const field=tacticFields.find(f=>f.key===k);
  return field&&(typeof field.options[0][0]==='number'?Number.isFinite(v)&&v>=0&&v<=100:field.options.some(([value])=>value===v));
 });
}
function installCoach(game,engine,plans){
 const sides=['home','away'],state={home:{active:null,until:0,readyAt:0},away:{active:null,until:0,readyAt:0}};
 const queued=[],nativeStep=game.step.bind(game);
 const snapshot=()=>Object.fromEntries(sides.map(side=>{const {active,until,readyAt}=state[side];return [side,{active,until,readyAt}]}));
 const tacticSnapshot=()=>Object.fromEntries(sides.map((side,i)=>[side,Object.fromEntries(tacticFields.map(({key})=>[key,key==='counter'?!!plans[i].counter:(state[side].restore?.[key]??engine.baseTactics[side][key]??defaultMatchTactics[key])]))]));
 game.frame.coach=snapshot();game.frame.managerTactics=tacticSnapshot();
 game.requestTactics=(side,patch)=>{
  if(!sides.includes(side)||game.frame.period==='ended'||!validTacticPatch(patch))return false;
  const c=state[side],effective={};
  for(const [field,value] of Object.entries(patch)){
   if(field==='counter'){plans[side==='home'?0:1].counter=value;continue}
   const delta=c.active?coachCommands[c.active].delta[field]:undefined;
   if(delta!==undefined){c.restore[field]=value;effective[field]=Math.max(0,Math.min(100,value+delta))}
   else effective[field]=value;
  }
  if(Object.keys(effective).length)engine.applyTacticalChange(side,effective,'manager_tactical_change');
  queued.push({type:'manager_tactics',teamSide:side,settings:{...patch}});return true;
 };
 game.requestShout=(side,key)=>{
  if(!sides.includes(side)||!Object.hasOwn(coachCommands,key)||game.frame.period==='ended')return false;
  const c=state[side],time=engine.state.time;
  if(c.active||time<c.readyAt)return false;
  const base=engine.baseTactics[side],patch={},restore={};
  for(const [field,delta] of Object.entries(coachCommands[key].delta)){
   restore[field]=base[field];patch[field]=Math.max(0,Math.min(100,base[field]+delta));
  }
  engine.applyTacticalChange(side,patch,'manager_shout');
  Object.assign(c,{active:key,until:time+90,readyAt:time+180,restore});
  queued.push({type:'manager_shout',teamSide:side,outcome:key});
  return true;
 };
 game.step=()=>{
  if(game.frame.period==='ended')return game.frame;
  for(const side of sides){
   const c=state[side];
   if(c.active&&engine.state.time>=c.until){
    engine.applyTacticalChange(side,c.restore,'manager_shout_expired');
    queued.push({type:'manager_end',teamSide:side,outcome:c.active});
    c.active=null;delete c.restore;
   }
  }
  const f=nativeStep();
  if(queued.length){f.events=[...queued.splice(0).map(e=>({...e,time:f.time})),...f.events]}
  f.coach=snapshot();f.managerTactics=tacticSnapshot();
  return f;
 };
}

export function positionFamily(role){
 return role==='GK'?'KL':['LB','LCB','CB','RCB','RB','LWB','RWB'].includes(role)?'SV':['LW','RW','LF','CF','RF','ST'].includes(role)?'FV':'OS';
}
function manualSubControl(engine,family){
 const sides=['home','away'],pending={home:[],away:[]},rejected=[];
 const count=side=>Math.max(0,5-engine.state.substitutionsUsed[side]);
 const windows=side=>Math.max(0,3-engine.state.substitutionOpportunitiesUsed[side]);
 const number=p=>p.player.info.number;
 function pair(side,outNumber,inNumber){
  const outgoing=engine.playersForSide(side).find(p=>number(p)===outNumber&&!p.redCard);
  const incoming=engine.state.bench[side].find(p=>number(p)===inNumber);
  return outgoing&&incoming&&family(outgoing.role)===family(incoming.role)?{outgoing,incoming}:null;
 }
 function reject(side,item,outcome='unavailable'){
  rejected.push({type:'sub_rejected',teamSide:side,outcome,outNumber:item.outNumber,inNumber:item.inNumber});
 }
 return {
  request(side,outNumber,inNumber){
   if(!sides.includes(side))return false;
   const item={outNumber,inNumber},p=pair(side,outNumber,inNumber),list=pending[side];
   if(!p||!windows(side)||list.length>=count(side)||list.some(x=>x.outNumber===outNumber||x.inNumber===inNumber)){
    reject(side,item);return false;
   }
   list.push({...item,outName:p.outgoing.player.info.name,inName:p.incoming.player.info.name});return true;
  },
  execute(){
   const events=[],used=new Set();
   for(const side of sides){
    const list=pending[side].splice(0);
    if(!list.length)continue;
    if(!engine.canStartSubstitutionOpportunity(side)){list.forEach(item=>reject(side,item));continue}
    for(const item of list){
     const p=pair(side,item.outNumber,item.inNumber);
     if(!p||!count(side)){reject(side,item);continue}
     const original=engine.selectSubstituteFor;
     engine.selectSubstituteFor=outgoing=>outgoing===p.outgoing?p.incoming:original(outgoing);
     let event;
     try{event=engine.performSubstitution(p.outgoing,'manual_manager_request')}finally{engine.selectSubstituteFor=original}
     if(event){events.push(event);used.add(side)}else reject(side,item);
    }
    if(used.has(side))engine.state.substitutionOpportunitiesUsed[side]++;
   }
   return {events,used};
  },
  snapshot(){
   return Object.fromEntries(sides.map(side=>[side,{remaining:count(side),windows:windows(side),pending:pending[side].map(p=>({...p})),bench:engine.state.bench[side].map(p=>({number:number(p),role:Position[p.role],name:p.player.info.name}))}]));
  },
  takeRejected(ended){
   if(ended)for(const side of sides)pending[side].splice(0).forEach(item=>reject(side,item,'match_ended'));
   return rejected.splice(0);
  }
 };
}
function installManualSnapshot(game,manual){
 const native=game.step.bind(game);
 game.frame.subControl=manual.snapshot();
 game.requestSub=(side,outNumber,inNumber)=>manual.request(side,outNumber,inNumber);
 game.step=()=>{
  if(game.frame.period==='ended')return game.frame;
  const f=native(),rejected=manual.takeRejected(f.period==='ended');
  if(rejected.length)f.events=[...f.events,...rejected.map(e=>({...e,time:f.time}))];
  f.subControl=manual.snapshot();
  return f;
 };
}
