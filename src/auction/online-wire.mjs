
// Compact mode is negotiated per connection. A new connection always gets a
// full snapshot, so WebSocket ordered deltas cannot strand a resuming manager.
export function compactArenaState(state,wire){
 if(state.format!=='tactical')return state;
 const s={...state};
 if(s.phase==='waiting'||s.phase==='draft'||s.match)s.teams=s.teams.map(c=>({name:c.name,...(s.quick?{coachName:c.coachName}:{} )}));
 if(s.phase==='draft'&&s.draft?.pool){
  const d=s.draft;
  if(wire.poolKnown)s.draft={...d,pool:undefined,poolIds:d.pool.map(p=>p.id),clubs:d.clubs.map(c=>({name:c.name,cash:c.cash,flexible:!!c.flexible,squadIds:c.squad.map(p=>p.id)}))};
  else wire.poolKnown=true;
 }
 if(s.match){
  const m=s.match,key=s.fixtureId??0,fresh=wire.fixture!==key,after=fresh?-1:wire.seq;
  if(fresh){wire.matchFields={};wire.lastRoster=0;wire.matchCount=0;}
  wire.fixture=key;wire.seq=m.seq;wire.matchCount=(wire.matchCount||0)+1;
  const side=s.seat?'away':'home',other=side==='home'?'away':'home';
  const log=m.log.filter(e=>e.seq>after),out={...m,log,controls:{...m.controls,[other]:{...m.controls[other],options:{}}}};
  // Immutable and unchanged control fields are sent on attach/change, not every animation frame.
  for(const field of ['rules','controls','lastGoal','goalHistory']){const sig=JSON.stringify(out[field]);if(!fresh&&wire.matchFields[field]===sig)delete out[field];else wire.matchFields[field]=sig;}
  // Score and player coordinates stay at the original cadence. Tables are batched to ~3 Hz.
  const urgent=log.some(e=>['goal','substitution','yellow_card','red_card','manager_tactics','manager_shout'].includes(e.type));
  if(!fresh&&wire.matchCount%3!==1&&!urgent&&m.frame.period!=='ended'&&m.paused===wire.paused){delete out.ledger;delete out.stats;}
  wire.paused=m.paused;s.match=out;
  if(!fresh)s.matchDelta=true;
 }
 if(s.tournament){const sig=JSON.stringify(s.tournament);if(wire.tournament===sig){delete s.tournament;s.tournamentSame=true}else wire.tournament=sig;}
 return s;
}
