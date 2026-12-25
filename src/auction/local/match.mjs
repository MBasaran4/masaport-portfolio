import Engine from './vendor/RealTimeEngine.mjs';
import Player from './vendor/Player.mjs';
import {Position} from './vendor/Position.mjs';
import {attributes} from './attributes.mjs';

function profile(players, formation, roles, geometry) {
  return Object.freeze({players, formation, roles:Object.freeze(roles.split(' ')), ...geometry});
}
export const five = profile(5, '1-2-1', 'GK CB LCM RCM ST', {
  quickSeconds:720, minimum:3, length:40, width:24, goalWidth:3, boxDepth:6, boxWidth:15, spot:6,
  keeper:2, goalKick:3, clearance:5, offside:false
});
export const eleven = profile(11, '4-3-3', 'GK LB CB RCB RB LCM CM RCM LW ST RW', {
  minimum:7, length:105, width:68, goalWidth:7.32, boxDepth:16.5, boxWidth:40.32, spot:11,
  keeper:7, goalKick:5.5, clearance:9.15, offside:true
});

// Indices identify the same tactical seats across shape changes.
function shape(rows,names){
 const roles=names.split(' '),order=rows.flat();
 return {rows,roles,order,at:order.map((_,i)=>roles[order.indexOf(i)])};
}
export const formations={
 '4-3-3':shape([[0],[1,2,3,4],[5,6,7],[8,9,10]],eleven.roles.join(' ')),
 '4-2-3-1':shape([[0],[1,2,3,4],[5,7],[8,6,10],[9]],'GK LB CB RCB RB LDM RDM LW COM RW ST'),
 '4-4-2':shape([[0],[1,2,3,4],[8,5,7,10],[6,9]],'GK LB CB RCB RB LM LCM RCM RM CF ST'),
 '4-1-4-1':shape([[0],[1,2,3,4],[5],[8,6,7,10],[9]],'GK LB CB RCB RB DM LM LCM RCM RM ST'),
 '3-5-2':shape([[0],[1,2,3],[8,5,4,7,10],[6,9]],'GK LCB CB RCB LM LCM CM RCM RM CF ST'),
 '5-3-2':shape([[0],[8,1,2,3,10],[5,4,7],[6,9]],'GK LWB LCB CB RCB RWB LCM CM RCM CF ST')
};
function rng(seed) {
  return ()=> {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return seed/4294967296;
  };
}

// Internal seam for focused law tests. Production Arena does not import this module.
export function simulation({rules,teams,seed,seconds=rules?.quickSeconds ?? 5400}) {
  if (rules!==five && rules!==eleven) throw Error('Unsupported profile');
  if (!Number.isSafeInteger(seed) || seed<0 || seed>0xffffffff) throw Error('Invalid seed');
  if (!Number.isInteger(seconds)||seconds<2||seconds>5400||seconds%2) throw Error('Invalid duration');
  if (!Array.isArray(teams)||teams.length!==2) throw Error('Two teams required');
  const ids=new Set();
  const [home,away]=teams.map(({name,players,formation=rules.formation})=>{
    if (rules===eleven?!Object.hasOwn(formations,formation):formation!==rules.formation) throw Error('Invalid formation');
    if (!Array.isArray(players)||players.length!==rules.players) throw Error('Invalid roster size');
    const numbers=new Set();
    const roster=(rules===eleven?formations[formation].roles:rules.roles).map(role=>{
      const p=players.find(p=>p?.role===role);
      if (!p || !Number.isSafeInteger(p.id)||ids.has(p.id)||!Number.isInteger(p.number)||
          numbers.has(p.number)||typeof p.name!=='string'||!p.name.trim()||
          !attributes.every(k=>Number.isFinite(p.skills?.[k])&&p.skills[k]>=1&&p.skills[k]<=20))
        throw Error('Invalid player or formation: '+role);
      ids.add(p.id);numbers.add(p.number);
      return new Player({name:p.name,number:p.number},{height:180,weight:76},{...p.skills},Position[p.role]);
    });
    return {name,players:roster};
  });
  const [h,a]=teams.map(t=>t.formation??rules.formation);
  if(rules===eleven)rules={...rules,shapes:formations};
  return new Engine(home,away,{rules,random:rng(seed),homeTactics:{formation:h},awayTactics:{formation:a},matchLengthSeconds:seconds});
}

export function createMatch(options) {
  const engine=simulation(options);
  let last=engine.start();
  const snapshot=()=>structuredClone(last);
  return {
    step(){
      if(last.period!=='ended'){
        last=engine.tick().snapshot;
        engine.snapshots.length=0;
      }
      return snapshot();
    },
    snapshot,
    applyTactics(side,patch){
      if(last.period==='ended'||!['home','away'].includes(side)||!patch||
        !Object.keys(patch).length||Object.entries(patch).some(([k,v])=>
          !['press','tempo','width','defensiveLine','compactness'].includes(k)||
          !Number.isFinite(v)||v<0||v>100)) throw Error('Invalid tactical command');
      engine.applyTacticalChange(side,patch);
    }
  };
}
