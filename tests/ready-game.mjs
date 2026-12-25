import {createGame,dispatch} from '../dist/engine.js';

// Existing scenarios start from a fresh normal-turn fixture in seat order.
export function readyGame(...args){
 let state=createGame(...args);
 for(const player of state.players){
  state=dispatch(state,{type:'startRoll',actor:player.id},()=>.99-player.id/6);
 }
 state.version=0;
 return state;
}
