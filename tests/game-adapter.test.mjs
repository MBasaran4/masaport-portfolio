import {readyGame} from './ready-game.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';

import {localGame,startLocal} from '../dist/game-adapter.js';
import {encodeSave,parseSave} from '../dist/storage.js';

const initial=()=>readyGame(['Ada','Efe'],'tr',true,()=>.999);

test('Ekran kopyası desteyi gizler, yerel kayıt tam durumu korur',()=>{
 const saves=[];
 const game=startLocal(['Ada','Efe'],'world',true,s=>saves.push(encodeSave(s)));
 const view=game.snapshot();
 assert.equal('deck' in view,false);
 assert.equal('discard' in view,false);
 view.players[0].cash=0;
 assert.notEqual(game.snapshot().players[0].cash,0);
 assert.throws(()=>game.send({type:'buy'}));
 assert.equal(saves.length,1);
 const restored=parseSave(saves[0]).state;
 assert.ok(restored.deck.length);
 assert.deepEqual(localGame(restored,()=>{}).snapshot(),game.snapshot());
});

test('Yerel müzayede ve ticarette doğru oyuncu adına hamle başına tek kayıt',()=>{
 const saves=[],q=[.01,.2];
 const game=localGame(initial(),s=>saves.push(s.version),()=>q.shift());
 const roll=game.send({type:'roll'});
 assert.deepEqual(roll.dice,[1,2]);
 assert.equal('deck' in roll.state,false);
 game.send({type:'auction'});
 game.send({type:'bid',amount:5});
 game.send({type:'pass'});
 game.send({type:'offer',trade:{to:1,give:[3],take:[],giveCash:0,takeCash:20}});
 assert.equal(game.send({type:'accept',offerId:game.snapshot().offers[0].id},1).state.assets[3].owner,1);
 assert.deepEqual(saves,[1,2,3,4,5,6]);
});

test('Sıra değişip zarlar temizlendiğinde görsel sonuç korunur',()=>{
 const s=initial();
 s.doubles=2;
 const move=localGame(s,()=>{},()=>0).send({type:'roll'});
 assert.deepEqual(move.state.dice,[]);
 assert.deepEqual(move.dice,[1,1]);
 assert.equal(move.state.players[0].jailed,true);
});
