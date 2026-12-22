import { ArrowLeft, Banknote, Building2, CircleDollarSign, Coins, CreditCard, Gem, Landmark, PiggyBank, Receipt, Shield, Smartphone, Wallet } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { FinancePanel } from "./FinancePanels";
import { walletIconLabels, type FinancePayloads } from "./model";

const icons = {
  cash: Banknote, wallet: Wallet, bank: Landmark, card: CreditCard, savings: PiggyBank,
  coins: Coins, payment: Smartphone, receipt: Receipt, building: Building2, gem: Gem,
  money: CircleDollarSign, shield: Shield,
};

type Account = FinancePayloads["account"];

export function walletIcon(type: Account["type"], id?: string) {
  if (id && Object.hasOwn(icons, id)) return icons[id as keyof typeof icons];
  return type === "card" ? CreditCard : type === "cash" || type === "wallet" ? Wallet : Landmark;
}

export function WalletIconPicker({ type, value, onDismiss, onConfirm }:
  { type: Account["type"]; value: string; onDismiss: () => void; onConfirm: (value: string) => void }) {
  const [selected, setSelected] = useState(value);
  return createPortal(
    <FinancePanel size="compact" aria-label="選擇圖示" onDismiss={onDismiss}>
      <header className="flex items-center gap-2 border-b border-[var(--color-border)] px-4 py-2">
        <button type="button" className="grid size-11 place-items-center" onClick={onDismiss} aria-label="返回"><ArrowLeft size={20}/></button>
        <h2 className="flex-1 text-lg font-semibold">選擇圖示</h2>
        <button type="button" className="min-h-11 px-2 font-medium" onClick={() => onConfirm(selected)}>完成</button>
      </header>
      <div className="grid min-h-0 grid-cols-4 gap-3 overflow-y-auto p-4">
        {["", ...Object.keys(walletIconLabels)].map(id => {
          const Icon = walletIcon(type, id);
          const label = id ? walletIconLabels[id as keyof typeof walletIconLabels] : "依帳戶類型";
          return <button key={id} title={label} aria-label={label} aria-pressed={id === selected} type="button"
            className="mx-auto grid size-12 place-items-center rounded-full bg-zinc-500/10 aria-pressed:bg-[#42685a] aria-pressed:text-white"
            onClick={() => setSelected(id)}><Icon size={22}/></button>;
        })}
      </div>
    </FinancePanel>, document.body);
}
