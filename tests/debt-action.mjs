import {debtOptions,liquidationCapacity} from '../dist/engine.js';

// Synthetic games submit one ordinary action per version.
export function debtAction(state){
 if(liquidationCapacity(state).canBankrupt)return {type:'bankrupt'};
 const {type,tile}=debtOptions(state).find(option=>!option.reason);
 return {type,tile};
}
