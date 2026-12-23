export function v3ErrorText(error:unknown):string{
 const message=error instanceof Error?error.message:String(error);
 if(/version conflict|identity conflict/i.test(message))return '詞條版本已變更或識別資料不符，請重新匯出最新交換檔，再預覽變更。';
 if(/protected entry reference/i.test(message))return '詞條仍被私人字卡、官方學習包或來源資料引用，無法刪除。請保留該詞條。';
 if(/remaining composition reference|foreign key|still referenced/i.test(message))return '仍有其他詞條或義項引用此資料，請先調整相關引用，再重新預覽。';
 if(/preview expired|consumed|invalid; preview again|token required|confirmed changes differ/i.test(message))return '預覽憑證已失效或確認內容不一致，請關閉視窗並重新預覽。';
 if(/admin required|permission denied/i.test(message))return '目前帳號沒有執行字典變更的權限。';
 if(/unsupported dictionary exchange schema version/i.test(message))return '僅支援 V3 JSON 字典交換檔，請使用最新版匯出格式。';
 return message;
}
