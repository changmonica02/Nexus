export type QuickPreferences={min:string;max:string;count:string;repeat:boolean;items:string;sides:string;groups:string;groupMode:string;remove:boolean;weighted:boolean};
const defaults:QuickPreferences={min:"1",max:"29",count:"1",repeat:false,items:"",sides:"6",groups:"2",groupMode:"groups",remove:false,weighted:false};
const key=(mode:string,owner:string|null)=>"nexus-quick-draw:"+JSON.stringify([owner,mode]);
export function readQuick(mode:string,owner:string|null):QuickPreferences{
 try{const raw=JSON.parse(localStorage.getItem(key(mode,owner))??"null");const result={...defaults};if(raw&&typeof raw==="object")for(const k of Object.keys(defaults) as (keyof QuickPreferences)[]){if(typeof raw[k]===typeof defaults[k])Object.assign(result,{[k]:raw[k]});}return result;}catch{return {...defaults};}
}
export function writeQuick(mode:string,owner:string|null,prefs:QuickPreferences){try{localStorage.setItem(key(mode,owner),JSON.stringify(prefs));}catch{/* local preferences optional */}}
