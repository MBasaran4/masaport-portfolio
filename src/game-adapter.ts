import type {PawnModel} from './pawns.js';
import {createGame,dispatch,type Command,type PublicState,type State} from './engine.js';

export type Action=Omit<Command,'actor'>;
export type Move={state:PublicState;dice?:number[];card?:boolean};
export interface GameAdapter {
 snapshot():PublicState;

 send(action:Action,localSeat?:number):Move|Promise<Move>;
}

// Monotonic within a page, epoch-based across reloads.
export const localNow=()=>performance.timeOrigin+performance.now();
export function localGame(initial:State,observe?: (state:State)=>void,rng=()=>Math.random(),clock=localNow){
 let current=structuredClone(initial);
 function snapshot():PublicState{
  const {deck,discard,...visible}=current;
  return structuredClone(visible);
 }
 function send(action:Action,localSeat?:number):Move{
  const actor=localSeat??(current.phase==='auction'?current.auction!.next:current.active);

  // A turn change can clear state.dice before the animation starts.
  const dice:number[]=[];
  const next=dispatch(current,{...action,actor},()=>{
   const value=rng();
   if(action.type==='roll'&&dice.length<2)dice.push(1+Math.floor(value*6));
   return value;
  },clock());
  const card=action.type==='roll'&&JSON.stringify(current.discard)!==JSON.stringify(next.discard);
  current=next;
  observe?.(current);
  return {state:snapshot(),dice:dice.length?dice:undefined,card};
 }
 return {snapshot,send};
}

export function startLocal(names:string[],map:State['map'],market:boolean|NonNullable<State['settings']>,observe?: (state:State)=>void,roundLimit?:number,timeLimitMs?:number,pawns?:readonly PawnModel[]){
 const initial=createGame(names,map,market,Math.random,roundLimit,timeLimitMs,pawns);
 observe?.(initial);
 return localGame(initial,observe);
}
