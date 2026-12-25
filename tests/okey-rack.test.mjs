import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
const path=new URL('../src/okey/rack.mjs',import.meta.url);
const get=async()=>{assert.ok(existsSync(path),'Missing rack position model');return import(path)};
test('rack preserves a gap and swaps occupied cells without changing the hand',async()=>{
 const {createRack,syncRack,shiftRack}=await get();const h=[{id:0},{id:3},{id:9}],r=createRack(h);
 assert.equal(r.length,30);assert.equal(shiftRack(r,0,20),true);assert.equal(r[0],null);assert.equal(r[20],0);
 assert.equal(shiftRack(r,0,1),true);assert.equal(r[1],0);assert.equal(r[20],3);
 assert.deepEqual(h,[{id:0},{id:3},{id:9}]);
 syncRack(r,[{id:0},{id:9},{id:11}]);assert.equal(r[1],0);assert.equal(r[2],9);
 assert.equal(r[20],null);assert.equal(r[3],11);
});
test('invalid or no-op rack movements do not change slots',async()=>{
 const {createRack,shiftRack}=await get();const r=createRack([{id:1}]);
 assert.equal(shiftRack(r,1,-1),false);assert.equal(shiftRack(r,1,30),false);
 assert.equal(shiftRack(r,1,0),false);assert.equal(shiftRack(r,99,14),false);assert.equal(r[0],1);
});
test('table seat geometry keeps the viewing player at the bottom',async()=>{
 const {tablePositions}=await get();
 assert.deepEqual(tablePositions(4,1),{south:1,east:2,north:3,west:0});
 assert.deepEqual(tablePositions(3,2),{south:2,east:0,west:1});
 assert.deepEqual(tablePositions(2,0),{south:0,north:1});
});