
import {mkdirSync,readFileSync,writeFileSync,renameSync,unlinkSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes,createHash} from 'node:crypto';
import {Pool} from 'pg';
import {checkpointTournament,restoreTournament} from './tournament.mjs';
const codeOk=code=>typeof code==='string'&&/^[A-F0-9]{8}$/.test(code);
export const tokenHash=token=>createHash('sha256').update(token).digest('hex');
export function roomRecord(r){
 return {version:1,code:r.code,rev:r.rev,touched:Date.now(),members:r.members.map(m=>m?{tokenHash:m.tokenHash||tokenHash(m.token)}:null),tournament:checkpointTournament(r.tournament,r.suspendedAt||Date.now())};
}
export function roomFromRecord(record,rng){
 if(record?.version!==1||!codeOk(record.code)||!Number.isSafeInteger(record.rev)||!Array.isArray(record.members)||record.members.length!==record.tournament?.count||
  record.members.some(m=>m&&(!/^[a-f0-9]{64}$/.test(m.tokenHash))))throw Error('Invalid saved room');
 const tournament=restoreTournament(record.tournament,rng);
 return {code:record.code,phase:tournament.phase,tournament,tactical:null,g:null,rev:record.rev,mode:null,
  members:record.members.map(m=>m?{token:null,tokenHash:m.tokenHash,ws:null,away:Date.now(),wire:{}}:null),
  touched:Date.now(),suspendedAt:Date.now(),timer:null,storageState:'durable',lastSave:Date.now()};
}
export function createFileTournamentStore(directory){
 const root=resolve(directory);mkdirSync(root,{recursive:true,mode:0o700});
 const file=code=>{if(!codeOk(code))throw Error('Invalid room code');return join(root,code+'.json')};
 return {kind:'file',async load(code){try{return JSON.parse(readFileSync(file(code),'utf8'))}catch(e){if(e.code==='ENOENT')return null;throw e}},
  async save(record){const path=file(record.code),tmp=path+'.'+randomBytes(4).toString('hex')+'.tmp';try{writeFileSync(tmp,JSON.stringify(record),{encoding:'utf8',mode:0o600,flush:true});renameSync(tmp,path)}catch(e){try{unlinkSync(tmp)}catch{}throw e}},
  async delete(code){try{unlinkSync(file(code))}catch(e){if(e.code!=='ENOENT')throw e}},async close(){}};
}
export function createPostgresTournamentStore(connectionString){
 const pool=new Pool({connectionString,max:2,connectionTimeoutMillis:5000,idleTimeoutMillis:10000,query_timeout:8000});
 pool.on('error',()=>console.error('Tournament database connection interrupted'));
 let ready=null;
 function init(){
  if(!ready)ready=pool.query('CREATE TABLE IF NOT EXISTS masaport_tournament_rooms (code VARCHAR(8) PRIMARY KEY, revision BIGINT NOT NULL, state JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())').catch(e=>{ready=null;throw e});
  return ready;
 }
 return {kind:'postgres',async load(code){if(!codeOk(code))throw Error('Invalid room code');await init();const {rows}=await pool.query('SELECT state FROM masaport_tournament_rooms WHERE code=$1',[code]);return rows[0]?.state??null},
  async save(record){if(!codeOk(record.code))throw Error('Invalid room code');await init();await pool.query('INSERT INTO masaport_tournament_rooms(code,revision,state) VALUES($1,$2,$3::jsonb) ON CONFLICT(code) DO UPDATE SET revision=EXCLUDED.revision,state=EXCLUDED.state,updated_at=NOW() WHERE masaport_tournament_rooms.revision<=EXCLUDED.revision',[record.code,record.rev,JSON.stringify(record)])},
  async delete(code){await init();await pool.query('DELETE FROM masaport_tournament_rooms WHERE code=$1',[code])},async close(){await pool.end()}};
}
export function tournamentStoreFromEnv(env=process.env){
 if(env.MASAPORT_DATABASE_URL)return createPostgresTournamentStore(env.MASAPORT_DATABASE_URL);
 if(env.MASAPORT_TOURNAMENT_DIR)return createFileTournamentStore(env.MASAPORT_TOURNAMENT_DIR);
 // Session-only by default. Long-term storage is explicitly opt-in.
 return null;
}
