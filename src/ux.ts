import {RULES} from './rules.js';

export const guideEntries=[
 ['Başlama ve zarlar','Başlangıç zarının toplamı sırayı belirler. Eşit kalanlar tekrar atar. Normal turda çift zar yeni zar hakkı verir.'],
 ['Mülk ve kira',`Herkes ${RULES.startingCash} krediyle başlar. Başlangıçtan geçince ${RULES.startIncome} kredi alırsın. Rakibin ipoteksiz mülkünde kira ödersin.`],
 ['Bina geliştirme','Standart kurallarda renk grubunun tamamına sahip ol ve seviyeleri dengeli tut. Özel Kurallarda grup ve denge koşulları değişebilir.'],
 ['İpotek','İpotek nakit sağlar. İpotekli mülk kira üretmez. Kaldırma maliyeti Finans sekmesinde görünür.'],
 ['Ticaret','Nakit, mülk ve hapis çıkış kartı teklif edilebilir. Karşı teklif önceki teklifi geçersiz kılar. Borçta anlaşma nakit açığını azaltmalı.'],
 ['Müzayede','Yerelde sırayla teklif verilir. Online pencere 20 saniye açılır. Son 5 saniyedeki geçerli teklif kalan süreyi en az 5 saniyeye çıkarır. Toplam en fazla 90 saniyedir.'],
 ['Hapis ve kartlar',`Çift zar, hapis çıkış kartı veya ${RULES.jailFee} krediyle çıkabilirsin. Üçüncü başarısız denemede ücret gerekir.`],
 ['Borç ve iflas','Bina satışı ve ipotekle nakit topla. Yeterli nakit oluştuğunda borç ödenir. Azami ödeme kapasitesi borcu karşılamıyorsa iflas ilan edebilirsin.'],
 ['Oyun modları','Classic standart ekonomidir. Classic+ geçici kira etkileri ve seçim kartları ekler. Hızlı Oyun 45 dakikalık Classic maçıdır. Özel Kurallar bitiş, gelişim, müzayede ve park seçimi sunar.'],
 ['Online bağlantı ve AFK','Yeniden bağlanmak için 180 saniyen var. Zorunlu hamlede 60 saniyede uyarı, 120 saniyede çıkarma oylaması açılır.']
] as const;

// Original two-voice synthesized themes composed for MasaPort. No samples or external files.
const scores={
 hub:[60,64,67,71,69,67,64,62,57,60,64,67,65,64,62,55],
 tr:[57,60,62,64,65,64,62,60,55,57,60,62,64,62,60,57],
 world:[62,66,69,73,71,69,66,64,59,62,67,69,66,64,62,57]
};
let context:AudioContext|undefined;
let bus:GainNode|undefined;
let musicLoop:number|undefined;
let theme: keyof typeof scores|undefined;
let noteIndex=0;
export function updateMusic(next:keyof typeof scores,enabled:boolean,loudness:number){
 if(!enabled){
  window.clearInterval(musicLoop);
  musicLoop=undefined;theme=undefined;
  if(bus&&context)bus.gain.setTargetAtTime(0,context.currentTime,.03);
  return;
 }
 try{
  context??=new AudioContext();
  const audio=context;
  if(!bus){bus=audio.createGain();bus.connect(audio.destination)}
  const output=bus;
  output.gain.setTargetAtTime(loudness*.32,audio.currentTime,.03);
  void audio.resume().catch(()=>{});
  if(theme===next&&musicLoop!==undefined)return;
  window.clearInterval(musicLoop);
  theme=next;noteIndex=0;
  function tone(note:number,strength:number,length:number){
   const osc=audio.createOscillator(),level=audio.createGain(),now=audio.currentTime;
   osc.type=next==='tr'?'triangle':'sine';
   osc.frequency.value=440*2**((note-69)/12);
   level.gain.setValueAtTime(.001,now);
   level.gain.exponentialRampToValueAtTime(strength,now+.034);
   level.gain.exponentialRampToValueAtTime(.001,now+length);
   osc.connect(level);level.connect(output);osc.start();osc.stop(now+length);
  }
  const tick=()=>{
   try{
    if(audio.state!=='running')return;
    const score=scores[next],note=score[noteIndex++%score.length];
    tone(note,.18,.64);
    if(noteIndex%4===1)tone(note-12,.11,1.5);
   }catch{/* Audio is optional. */}
  };
  musicLoop=window.setInterval(tick,510);tick();
 }catch{/* Audio is optional. */}
}
