import { ArrowLeft, Banknote, Building2, CircleDollarSign, Coins, CreditCard, Gem, Landmark, PiggyBank, Receipt, Shield, Smartphone, Wallet, Utensils, ShoppingBag, Bus, House, HeartPulse, GraduationCap, Gamepad2, Gift, Briefcase, Plane, Coffee, Shirt } from "lucide-react";
import { createElement, useState } from "react";
import { createPortal } from "react-dom";
import { FinancePanel } from "./FinancePanels";
import { walletIconLabels, type FinancePayloads } from "./model";

const categoryIcons = { food: Utensils, shopping: ShoppingBag, transport: Bus, home: House, health: HeartPulse, education: GraduationCap, entertainment: Gamepad2, gift: Gift, work: Briefcase, travel: Plane, coffee: Coffee, clothing: Shirt };
const categoryLabels = { food:"餐飲", shopping:"購物", transport:"交通", home:"居家", health:"健康", education:"教育", entertainment:"娛樂", gift:"禮物", work:"工作", travel:"旅遊", coffee:"咖啡", clothing:"服飾" };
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

export function categoryIcon(id?: string) {
  if(id && Object.hasOwn(categoryIcons,id)) return categoryIcons[id as keyof typeof categoryIcons];
  return id && Object.hasOwn(icons,id) ? icons[id as keyof typeof icons] : Receipt;
}

// Build immutable preview elements from the shared icon registry outside render.
const categoryDraftIcons = new Map(
  Object.entries({ ...icons, ...categoryIcons }).map(([id, Icon]) => [id, createElement(Icon, { size: 23 })] as const),
);
const defaultCategoryDraftIcon = <Receipt size={23}/>;

export function CategoryDraftIcon({ icon }: { icon?: string }) {
  return categoryDraftIcons.get(icon ?? "") ?? defaultCategoryDraftIcon;
}

export function WalletIconPicker({ type, value, onDismiss, onConfirm, category=false }:
  { type: Account["type"]; category?: boolean; value: string; onDismiss: () => void; onConfirm: (value: string) => void }) {
  const [selected, setSelected] = useState(value);
  return createPortal(
    <FinancePanel size="compact" aria-label="選擇圖示" onDismiss={onDismiss}>
      <header className="flex items-center gap-2 border-b border-[var(--color-border)] px-4 py-2">
        <button type="button" className="grid size-11 place-items-center" onClick={onDismiss} aria-label="返回"><ArrowLeft size={20}/></button>
        <h2 className="flex-1 text-lg font-semibold">選擇圖示</h2>
        <button type="button" className="min-h-11 px-2 font-medium" onClick={() => onConfirm(selected)}>完成</button>
      </header>
      <div className="grid min-h-0 grid-cols-4 gap-3 overflow-y-auto p-4">
        {["", ...Object.keys(walletIconLabels), ...(category?Object.keys(categoryIcons):[])].map(id => {
          const Icon = category?categoryIcon(id):walletIcon(type, id);
          const label = id ? (categoryLabels[id as keyof typeof categoryLabels] ?? walletIconLabels[id as keyof typeof walletIconLabels]) : category?"預設圖示":"依帳戶類型";
          return <button key={id} title={label} aria-label={label} aria-pressed={id === selected} type="button"
            className="mx-auto grid size-12 place-items-center rounded-full bg-zinc-500/10 aria-pressed:bg-[#42685a] aria-pressed:text-white"
            onClick={() => setSelected(id)}><Icon size={22}/></button>;
        })}
      </div>
    </FinancePanel>, document.body);
}
