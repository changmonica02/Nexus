"use client";
import { OutlinedField } from "./OutlinedField";
import FeatureIcon from "./FeatureIcon";
import {useLanguage} from "../lib/LanguageContext";
import { useState } from "react";
import type { SyncState } from "../infrastructure/sync/syncEngine";
import PreferencesMenu from "./PreferencesMenu";
import DeleteAccount from "./DeleteAccount";
import { getSupabase, isSupabaseConfigured } from "../infrastructure/supabase/client";


export default function AccountSettingsRow({
  theme,
  onThemeChange,
  onExportBackup,
  onImportBackup,
  syncState,
  accountEmail,onSignOut,
}: {
  theme: "light" | "dark" | "dark-colorful" | "system";
  onThemeChange: (theme: "light" | "dark" | "dark-colorful" | "system") => void;
  onExportBackup: () => void;
  onImportBackup: () => void;
  syncState?: SyncState;
  accountEmail?: string | null;onSignOut?:()=>void;
}) {
  const {t}=useLanguage();
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  const [authMode, setAuthMode] = useState<"signIn" | "signUp">("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const syncLabel =
    syncState?.status === "syncing" ? t("ui.sync.syncing") :
    syncState?.status === "error" ? t("ui.sync.error") :
    syncState?.status === "connected" ? t("ui.sync.connected") :
    syncState?.status === "offline" ? t("ui.sync.offline") : t("ui.sync.local");

  const handleAuth = async () => {
    const supabase = getSupabase();
    if (!supabase) { setAuthMessage("尚未設定 Supabase，請先設定雲端服務環境變數。"); return; }
    setIsAuthenticating(true);
    setAuthMessage(null);
    const result = authMode === "signIn"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password });
    setIsAuthenticating(false);
    if (result.error) { setAuthMessage(result.error.message); return; }
    setAuthMessage(authMode === "signUp" && !result.data.session ? "註冊完成，請至信箱確認後再登入。" : "已登入，正在同步你的工作區。");
    if (authMode === "signIn" || result.data.session) setTimeout(() => setIsAccountOpen(false), 700);
  };

  const handleSignOut = async () => {
    if(onSignOut){onSignOut();setIsAccountOpen(false);return;}
    await getSupabase()?.auth.signOut();
    setIsAccountOpen(false);
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2 px-3 py-3 shrink-0 select-none" style={{ borderColor: "var(--color-border)" }}>
        {/* 左側帳號按鈕（登入／登出與同步狀態） */}
        <button
          type="button"
          aria-label={t("ui.account")}
          onClick={() => setIsAccountOpen(true)}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium hover:bg-zinc-500/10 transition-colors min-w-0 flex-1"
          style={{ color: "var(--color-text)" }}
          title={accountEmail ? `${t("ui.account")}: ${accountEmail}` : t("ui.account")}
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-500/15 text-sm font-semibold">{accountEmail ? accountEmail.charAt(0).toUpperCase() : <FeatureIcon feature="account"/>}</span>
          <div className="flex flex-col items-start min-w-0 text-left">
            <span className="truncate w-full font-semibold">{accountEmail ? accountEmail.split("@")[0] : t("auth.signIn")}</span>
            <span className="text-xs opacity-60 leading-normal">{syncLabel}</span>
          </div>
        </button>

        <PreferencesMenu onSignOut={accountEmail?handleSignOut:undefined} theme={theme} onThemeChange={onThemeChange} onExportBackup={onExportBackup} onImportBackup={onImportBackup} />
      </div>

      {/* 帳號登入/註冊/登出 Modal */}
      {isAccountOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4" onMouseDown={() => setIsAccountOpen(false)}>
          <div className="w-full max-w-sm rounded-2xl border p-5 shadow-2xl" style={{ backgroundColor: "var(--color-bg)", borderColor: "var(--color-border)", color: "var(--color-text)" }} onMouseDown={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-base">{t("ui.account")}</h2>
                <p className="mt-1 text-xs opacity-60">{t("auth.signInSubtitle")}</p>
              </div>
              <button onClick={() => setIsAccountOpen(false)} className="rounded-md px-2 py-1 text-lg opacity-60 hover:opacity-100">×</button>
            </div>
            {!isSupabaseConfigured() ? (
              <p className="rounded-lg border p-3 text-sm leading-6 opacity-75" style={{ borderColor: "var(--color-border)" }}>
                尚未連接雲端帳號服務。設定 <code>NEXT_PUBLIC_SUPABASE_URL</code> 與 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> 後即可啟用。
              </p>
            ) : accountEmail ? (
              <div>
                <div className="rounded-lg border p-3 text-sm" style={{ borderColor: "var(--color-border)" }}>
                  <div className="text-xs opacity-60 mb-1">{t("ui.account")}</div>
                  <div className="font-semibold truncate">{accountEmail}</div>
                </div>
                <button onClick={handleSignOut} className="mt-4 w-full rounded-lg border px-3 py-2 text-sm font-medium hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/30 transition-colors" style={{ borderColor: "var(--color-border)" }}>
                  {t("auth.signOut")}
                </button>
                <DeleteAccount email={accountEmail} />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex rounded-lg border p-1" style={{ borderColor: "var(--color-border)" }}>
                  <button onClick={() => setAuthMode("signIn")} className="flex-1 rounded-md py-1.5 text-sm" style={{ backgroundColor: authMode === "signIn" ? "var(--color-border)" : "transparent" }}>{t("auth.signIn")}</button>
                  <button onClick={() => setAuthMode("signUp")} className="flex-1 rounded-md py-1.5 text-sm" style={{ backgroundColor: authMode === "signUp" ? "var(--color-border)" : "transparent" }}>{t("auth.signUp")}</button>
                </div>
                <OutlinedField label={t("auth.emailPlaceholder")}><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t("auth.emailPlaceholder")} className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm outline-none" style={{ borderColor: "var(--color-border)" }} /></OutlinedField>
                <OutlinedField label={t("auth.passwordPlaceholder")}><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder={t("auth.passwordPlaceholder")} className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm outline-none" style={{ borderColor: "var(--color-border)" }} /></OutlinedField>
                <button disabled={isAuthenticating || !email || password.length < 6} onClick={handleAuth} className="w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white disabled:opacity-45 hover:bg-blue-700 transition-colors">
                  {isAuthenticating ? t("common.loading") : authMode === "signIn" ? t("auth.signIn") : t("auth.signUp")}
                </button>
                {authMessage && <p className="text-xs leading-5 opacity-70 text-amber-600 dark:text-amber-400">{authMessage}</p>}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
