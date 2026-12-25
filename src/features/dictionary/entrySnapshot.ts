import type {SupabaseClient} from '@supabase/supabase-js';
import type {DictionaryDetail} from './dictionary';
interface AIMeta {entry_id:string;published_entry_id:string|null;origin_ids:Record<string,string>;component_order:string[]}
export interface EntrySnapshot {detail:DictionaryDetail;metadata:AIMeta|null}
type Client=Pick<SupabaseClient,'rpc'>;
export async function readEntrySnapshot(client:Client,id:string):Promise<EntrySnapshot>{const {data,error}=await client.rpc('get_dictionary_ai_snapshot',{entry_uuid:id});if(error)throw Error(error.message);if(!data)throw Error('找不到詞條');return data as EntrySnapshot;}
