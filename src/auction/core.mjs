// Theme-neutral open bid calculation. Editions own eligible cards, phases and budget reservations.
export function placeOpenBid(lot,increment,opening,max){
 if(!Number.isSafeInteger(opening)||opening<1||!Number.isSafeInteger(max)||max<opening)return null;
 if(lot.price>0&&(!Number.isInteger(increment)||increment<1||increment>5))return null;
 const price=lot.price>0?lot.price+increment:opening;
 return Number.isSafeInteger(price)&&price<=max?{price,leader:lot.turn}:null;
}
