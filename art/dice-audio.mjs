// Re-edit the project's existing PCM dice recording. No synthesized sources or
// external recordings: select its eight recorded/transient clips, change playback
// rate, level and stereo placement, and align them to the animated contacts.
import {diceAudioTiming,DICE_ROLL_MS} from '../dist/presentation.js';
export function editDiceAudio(source,mode){
 if(source.toString('ascii',0,4)!=='RIFF'||source.readUInt16LE(22)!==1||
    source.readUInt16LE(34)!==16||source.toString('ascii',36,40)!=='data')
  throw Error('Unexpected dice WAV format');
 const rate=source.readUInt32LE(24),length=source.readUInt32LE(40)/2;
 const raw=Float64Array.from({length},(_,i)=>source.readInt16LE(44+2*i)/32768);
 const schedule=diceAudioTiming(mode),seconds=(mode==='reduced'?145:DICE_ROLL_MS[mode])/1000;
 const frames=Math.ceil(seconds*rate),left=new Float64Array(frames),right=new Float64Array(frames);
 const offsets=[0,.052,.105,.158,.211,.264,.317,.370];
 const weights=[2.25,1.60,1.08,.65];
 for(const hit of schedule){
  const index=(hit.impact*2+hit.die)%offsets.length,begin=Math.round(offsets[index]*rate);
  const end=Math.min(raw.length,begin+Math.round(.050*rate)),speed=(hit.die===0?.86:1.02)+hit.impact*.045;
  const gain=weights[hit.impact],start=Math.round(hit.ms*rate/1000);
  const pan=hit.die===0?[1,.69]:[.69,1];
  let low=0;
  for(let i=0;start+i<frames;i++){
   const pos=begin+i*speed,j=Math.floor(pos);if(j+1>=end)break;
   const f=pos-j,original=raw[j]*(1-f)+raw[j+1]*f;
   // Gentle attenuation of brittle highs; keep the original impact transient.
   low+=(original-low)*.26;
   const fade=Math.min(1,i/(rate*.001),(end-pos)/(rate*.009)),value=(original*.68+low*.43)*gain*Math.max(0,fade);
   left[start+i]+=value*pan[0];right[start+i]+=value*pan[1];
  }
 }
 const out=Buffer.alloc(44+frames*4);out.write('RIFF',0);out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(2,22);out.writeUInt32LE(rate,24);out.writeUInt32LE(rate*4,28);out.writeUInt16LE(4,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(frames*4,40);
 const sample=x=>Math.round(Math.max(-.96,Math.min(.96,x))*32767);
 for(let i=0;i<frames;i++){out.writeInt16LE(sample(left[i]),44+i*4);out.writeInt16LE(sample(right[i]),46+i*4);}
 return out;
}
