# 完整遷移順序與稽核

比對 main `e76990f66c75c968402cee534bda94eefacc0a9a` 與功能分支 `d61442b66895218de7aa4444d7324966ef6c325d`，僅新增以下 9 份 SQL。原始 SQL 保留位元內容與交易邊界，SHA-256 見 migration-checksums.json。沒有推定正式套用狀態。

| 順序 | 完整檔名 | 用途 |
|---|---|---|
| 1 | [20261128000000_life_calendar_repeat_modes.sql](migrations/20261128000000_life_calendar_repeat_modes.sql) | 日曆重複模式 |
| 2 | [20261128010000_life_task_executions.sql](migrations/20261128010000_life_task_executions.sql) | 任務執行 |
| 3 | [20261128020000_life_finance_recurring.sql](migrations/20261128020000_life_finance_recurring.sql) | 財務週期交易 |
| 4 | [20261128030000_life_health_dose_slots.sql](migrations/20261128030000_life_health_dose_slots.sql) | 照護時段去重 |
| 5 | [20261128040000_life_task_action_slots.sql](migrations/20261128040000_life_task_action_slots.sql) | 任務跨模組動作去重 |
| 6 | [20261128050000_life_list_inventory.sql](migrations/20261128050000_life_list_inventory.sql) | 庫存與位置 |
| 7 | [20261128060000_life_list_stock_preferences.sql](migrations/20261128060000_life_list_stock_preferences.sql) | 消耗快捷設定 |
| 8 | [20261128070000_life_list_replenishment.sql](migrations/20261128070000_life_list_replenishment.sql) | 補貨與部分購入 |
| 9 | [20261128080000_life_list_transfers.sql](migrations/20261128080000_life_list_transfers.sql) | 跨清單搬移 |

## 1. 20261128000000_life_calendar_repeat_modes.sql

- 用途：日曆重複模式。
- 相依：life_habits、pages；main 的 20261126140000。
- 結構與權限：原地擴充 cadence 與 task_repeat CHECK；不改資料、不回填；無 RLS／RPC／索引變動。
- 重跑與風險：可重跑但會先刪再建 CHECK；缺少既有 constraint 即失敗；掃描與鎖表。
- 驗證：cadence 含 monthly；task_repeat 含 after_completion；執行 sql/03-after-20261128000000.sql。

## 2. 20261128010000_life_task_executions.sql

- 用途：任務執行。
- 相依：00000、pages、apply_workspace_operations、workspace_operation_receipts。
- 結構與權限：新增 pages.task_plan、life_task_executions、PK／期別唯一鍵／pull 索引、read_own RLS、只讀 grant、Realtime；替換同步 RPC 白名單及去重；無回填。
- 重跑與風險：設計可重跑；既有同名結構漂移不會由 IF NOT EXISTS 修正；函式字串不符即停止；pages CHECK 掃描。
- 驗證：task_plan CHECK、執行表、read_own、RPC 包含 Task execution requires a task in this workspace；執行 sql/04-after-20261128010000.sql。

## 3. 20261128020000_life_finance_recurring.sql

- 用途：財務週期交易。
- 相依：10000；main 20261126150000 的 finance 表及 validate_life_finance。
- 結構與權限：新增 recurring_type、repayment_interest CHECK；open_goal_balance_account 部分唯一索引；替換驗證函式的轉帳目標關聯；無回填／RLS 變動。
- 重跑與風險：不可重跑；舊 JSON 不合約束或開啟目標重複即失敗；普通 CREATE INDEX 會阻擋寫入。
- 驗證：兩 CHECK、目標唯一索引、validate_life_finance 含 subscription transfer target；執行 sql/05-after-20261128020000.sql。

## 4. 20261128030000_life_health_dose_slots.sql

- 用途：照護時段去重。
- 相依：20000；main 20261126160000／170000 health。
- 結構與權限：新增 managed_dose_slot 部分唯一索引，只處理 managedSlot=true；不回填、不轉換舊 dose；無函式／RLS 變動。
- 重跑與風險：不可重跑；已存在受管理重複時段即失敗；鎖表。
- 驗證：managed_dose_slot 唯一索引及 WHERE；執行 sql/06-after-20261128030000.sql。

## 5. 20261128040000_life_task_action_slots.sql

- 用途：任務跨模組動作去重。
- 相依：30000、health／finance。
- 結構與權限：新增 health／finance task_action_slot 部分唯一索引；只約束 taskRunOnce；不修改資料／RLS／函式。
- 重跑與風險：不可重跑；已存在同帳號同期重複資料即失敗。
- 驗證：兩個 task_action_slot 索引及 WHERE；執行 sql/07-after-20261128040000.sql。

## 6. 20261128050000_life_list_inventory.sql

- 用途：庫存與位置。
- 相依：40000；main 20261103155520、20261126180000；life_items、lists、RPC。
- 結構與權限：新增 life_items(owner_id,id) 唯一索引；stock_positions／events、同帳號 FK、PK／sequence 唯一鍵／pull 索引；兩 read_own RLS；兩完整性函式及觸發器；同步 RPC／Realtime；無庫存回填。
- 重跑與風險：不可重跑；表／索引已存在即失敗；位置 FK 與歷史不可變；不建立財務交易。
- 驗證：兩表／FK／RLS／trigger／RPC Invalid inventory operation；執行 sql/08-after-20261128050000.sql。

## 7. 20261128060000_life_list_stock_preferences.sql

- 用途：消耗快捷設定。
- 相依：50000。
- 結構與權限：新增 items.stock_preferences、events.used_at；valid_life_stock_preferences 及 CHECK；同步 RPC 白名單；無回填／RLS 變動。
- 重跑與風險：不可重跑；新 nullable 欄位保留舊資料；純 validator 預設 EXECUTE 不是資料讀取權限。
- 驗證：兩欄位、validator、valid_stock_preferences、RPC used_at；執行 sql/09-after-20261128060000.sql。

## 8. 20261128070000_life_list_replenishment.sql

- 用途：補貨與部分購入。
- 相依：60000、life_items、events。
- 結構與權限：新增 replenishment、shopping_id 及同帳號 FK；shopping_lot 索引及 active_restock 部分唯一索引；purchased_count、兩完整性函式及延後 constraint triggers；RPC 白名單；不回填。
- 重跑與風險：不可重跑；延後觸發器在 COMMIT 才可能失敗，必須整份執行；不可拆開 RPC／trigger；純函式及 trigger 預設 EXECUTE 不賦予表寫入權限。
- 驗證：兩欄位、FK、索引、兩 DEFERRABLE INITIALLY DEFERRED triggers、RPC shopping_id；執行 sql/10-after-20261128070000.sql。

## 9. 20261128080000_life_list_transfers.sql

- 用途：跨清單搬移。
- 相依：70000、RPC、stock_events、lists。
- 結構與權限：替換 apply_workspace_operations 跨清單規則；要求 move_from_list 與舊清單一致、庫存目的清單能力；沿用 actor／CAS／權限；無表／索引／RLS／資料回填。
- 重跑與風險：不可視為可重跑：替換片段仍嵌在新函式中，重跑可能巢狀重複改寫；必須執行一次。
- 驗證：RPC 包含 move_from_list、Inventory capability required at destination；執行 sql/11-after-20261128080000.sql。

## main 內的前置基礎（不是本輪新增，不得逕自重跑）

20261103155520_life_custom_lists.sql → 20261126140000_life_time_foundation.sql → 20261126150000_life_finance_periods.sql → 20261126160000_life_health_core.sql → 20261126170000_life_sensitive_health.sql → 20261126171000_life_list_field_types.sql → 20261126180000_life_list_configuration.sql → 20261127000000_life_automation_schedule.sql → 20261127020000_life_automation_task.sql → 20261127030000_life_automation_runs.sql → 20261127040000_life_automation_actions.sql。

上述基礎沿用更早的帳號隔離及工作區同步／刪除保護 RPC；檢查實際結構及函式，不可只看檔名或日期。本輪不將 main 內非 Life 的字典 migration 混入待執行清單。

## 安全性結論與限制

9 份 SQL 都沒有資料 DELETE／TRUNCATE、DROP TABLE／DROP COLUMN、批次 UPDATE、重建 ID 或回填健康／財務／庫存資料。00000 的 DROP 是 CHECK constraint，並在同一 ALTER 加回較寬限制。10000、50000 有 CREATE／ALTER 及 RPC 更新。既有 FK 不移除，新庫存關聯以 owner_id 限制。沒有關閉 RLS、放寬原政策或授予新表直接寫入權限。RPC 延續 auth.uid actor、版本衝突、操作 receipt 與鎖定規則，搬移驗證來源，複製不複製庫存。新增 validator／觸發函式非 SECURITY DEFINER，不能藉直接呼叫取得跨帳號資料；新觸發器 search_path 均明訂。

這是原始 SQL 靜態稽核及合成資料驗證結果，不等於正式資料庫已通過。唯一索引與 CHECK 會掃描、取得鎖定；現有資料衝突應停止，不可刪除衝突列求通過。RPC 文字替換對正式函式版本敏感，同名物件不代表定義一致。

舊版 main 的一般既有資料 RPC 寫入已在隔離升級測試驗證；尚未完成「舊版完整網站對升級後資料庫」瀏覽器測試，亦未證明舊離線客戶端可安全編輯所有新版週期、補貨及新欄位資料。故相容性驗證仍是部署阻擋，不能依本資料包直接批准正式套用。
