import {validSemanticCategory} from './semanticDomains';

export const sourceLanguages = [
 ['la','拉丁語','Latin'],['grc','古希臘語','Ancient Greek'],['ang','古英語','Old English'],
 ['fro','古法語','Old French'],['non','古諾斯語','Old Norse'],['enm','中古英語','Middle English'],
 ['fr','法語','French'],['ine-pro','原始印歐語','Proto-Indo-European'],['gem-pro','原始日耳曼語','Proto-Germanic'],
 ['la-med','中古拉丁語','Medieval Latin'],['la-new','新拉丁語','New Latin'],['de','德語','German'],
 ['nl','荷蘭語','Dutch'],['it','義大利語','Italian'],['es','西班牙語','Spanish'],['pt','葡萄牙語','Portuguese'],
 ['ar','阿拉伯語','Arabic'],['he','希伯來語','Hebrew'],['sa','梵語','Sanskrit'],['fa','波斯語','Persian'],
 ['other','其他','Other'],['unknown','尚未確認','Unknown'],
] as const;
export type MorphemeProfile = {gloss_zh_tw:string;source_language:string;semantic_domain:string|null;semantic_subdomain:string|null};
export function validateMorphemeProfile(value:unknown,kind:string):boolean {
 if(value==null)return true;
 if(kind==='word'||typeof value!=='object'||Array.isArray(value))return false;
 const p=value as Record<string,unknown>;
 return Object.keys(p).length===4&&typeof p.gloss_zh_tw==='string'&&sourceLanguages.some(l=>l[0]===p.source_language)
  &&(p.semantic_domain===null||typeof p.semantic_domain==='string')&&(p.semantic_subdomain===null||typeof p.semantic_subdomain==='string')&&validSemanticCategory(p.semantic_domain,p.semantic_subdomain);
}
export function effectiveMorphemeProfile(profile:MorphemeProfile|null|undefined,senses:readonly Record<string,unknown>[]):MorphemeProfile {
 if(profile)return profile;
 const ordered=[...senses].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
 const first=ordered[0];
 const sameDomain=ordered.every(s=>(s.semantic_domain??null)===(first?.semantic_domain??null));
 const sameSub=ordered.every(s=>(s.semantic_subdomain??null)===(first?.semantic_subdomain??null));
 return {gloss_zh_tw:ordered.length===1?String(first?.gloss_zh_tw??''):'',source_language:'unknown',
  semantic_domain:sameDomain?String(first?.semantic_domain??'')||null:null,
  semantic_subdomain:sameDomain&&sameSub?String(first?.semantic_subdomain??'')||null:null};
}
