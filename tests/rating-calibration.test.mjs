import test from 'node:test';
import assert from 'node:assert/strict';
import {marketDraft,playerProfile,draftContextFit,roleSuitability} from '../src/auction/local/beta.mjs';
test('fictional market players have one calibrated base rating and bounded role scores',()=>{const cards=marketDraft([{name:'A'},{name:'B'}],1200).pool;assert.equal(cards.length,364);for(const card of cards){const p=playerProfile(card);assert.equal(draftContextFit(p).score,card.rating);assert.equal(Object.keys(p.attributes).length,46);assert.ok(Object.values(p.attributes).every(v=>Number.isInteger(v)&&v>=1&&v<=20));for(const r of p.roles){assert.ok(r.score>=1&&r.score<=99);assert.equal(roleSuitability(card,r.position,r.key),r.score)}}});
