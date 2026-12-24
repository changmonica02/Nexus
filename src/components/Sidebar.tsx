"use client";
import { useEffect, useState, type ComponentProps } from "react";
import { useLanguage } from "../lib/LanguageContext";
import {
  DEFAULT_FEATURE_ITEMS, getHiddenFeatures, getStoredFeatureOrderMode,
  getStoredCustomFeatureOrder, getStoredRecentFeatureIds, recordFeatureUsage,
} from "../lib/featurePreferences";
import FeatureIcon from "./FeatureIcon";
import AccountSettingsRow from "./AccountSettingsRow";

export type Destination = "home" | "trash" | "calendar" | "finance" | "health" | "study" | "quicknotes" | "credentials" | "screenshots" | "tools";

function readDestinations(): Destination[] {
  const mode = getStoredFeatureOrderMode();
  const order = mode === "custom" ? getStoredCustomFeatureOrder() : mode === "recent" ? getStoredRecentFeatureIds() : [];
  const hidden = getHiddenFeatures();
  const features = DEFAULT_FEATURE_ITEMS.map(item => item.id).filter(id => !hidden.includes(id));
  const rank = (id: typeof features[number]) => order.includes(id) ? order.indexOf(id) : order.length;
  features.sort((a,b) => rank(a) - rank(b));
  return ["home", "trash", "calendar", ...features];
}

export default function Sidebar({ active, onOpen, ...account }: ComponentProps<typeof AccountSettingsRow> & {
  active: Destination | null;
  onToggleCollapse: () => void;
  onOpen: (id: Destination) => void;
}) {
  const { t } = useLanguage();
  const [items, setItems] = useState(readDestinations);
  useEffect(() => {
    const refresh = () => setItems(readDestinations());
    window.addEventListener("nexus-feature-order-changed", refresh);
    return () => window.removeEventListener("nexus-feature-order-changed", refresh);
  }, []);
  function open(id: Destination) {
    if (id !== "home" && id !== "trash") {
      recordFeatureUsage(id);
      setItems(readDestinations());
    }
    onOpen(id);
  }
  return (
    <aside className="flex min-h-0 flex-1 flex-col select-none overflow-hidden w-full h-full" style={{ backgroundColor: "var(--color-sidebar-bg)", borderColor: "var(--color-border)" }}>
      <div data-sidebar-header className="flex shrink-0 items-center px-6 pb-5 pt-7">
        <button onClick={() => open("home")} className="rounded-lg text-left text-2xl font-semibold tracking-tight" title={t("sidebar.logoGoHome")}>Nexus</button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-3 py-1 space-y-1" aria-label="功能導覽">
        {items.map(id => (
          <button key={id} type="button" aria-current={active === id ? "page" : undefined}
            className="flex min-h-12 w-full items-center gap-3.5 rounded-xl px-3 text-left text-base font-normal hover:bg-zinc-500/10 aria-[current=page]:bg-zinc-500/10 aria-[current=page]:font-medium"
            onClick={() => open(id)}>
            <FeatureIcon feature={id} size={22}/>
            <span>{t(id === "home" || id === "trash" ? "sidebar.nav."+id : "ui.feature."+id)}</span>
          </button>
        ))}
      </nav>
      <a href="https://ordo-web-sigma.vercel.app/feedback.html?product=nexus" target="_blank" rel="noopener noreferrer" className="border-t px-4 py-2 text-xs opacity-75 hover:opacity-100" style={{borderColor:"var(--color-border)"}}>意見回饋 ↗</a>
      <AccountSettingsRow {...account} />
    </aside>
  );
}
