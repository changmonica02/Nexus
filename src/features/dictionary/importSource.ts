import type { SupabaseClient } from "@supabase/supabase-js";
import { parseExchangeV3 } from "./dictionaryExchange";
import type { ImportSession } from "./importReview";

/** Until the atomic V3 confirmation flow is connected, fail closed.
 * Never send a V3 operation to the legacy review writer. */
export async function previewImportSource(
  _client: SupabaseClient,
  _owner: string,
  raw: string,
  format: "csv" | "json" | "md",
  _progress?: (done: number, total: number) => void,
): Promise<ImportSession> {
  if (format !== "json") throw Error("僅接受 V3 JSON 交換檔");
  parseExchangeV3(raw);
  throw Error("V3 變更確認與交易功能尚未啟用，未寫入任何資料");
}
