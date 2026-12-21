"use client";

import { ArrowLeft, Check, Delete } from "lucide-react";
import { useRef, useState, type ComponentProps, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { FinancePanel } from "./FinancePanels";
import { decimalText, roundRatio } from "./money";

const keys = ["C", "÷", "×", "⌫", "7", "8", "9", "−", "4", "5", "6", "+", "1", "2", "3", "=", ".", "0", "000", "✓"];
const operators = /^[+−×÷]$/;
const keyNames: Record<string, string> = { C: "清除", "⌫": "退格", "✓": "確認" };
const zero = BigInt(0);
const one = BigInt(1);

type Fraction = { numerator: bigint; denominator: bigint };

function evaluate(expression: string, digits: number, maxWholeDigits: number) {
  const tokens = expression.match(/[+−×÷-]|(?:\d+(?:\.\d*)?|\.\d+)/g) ?? [];
  if (!tokens.length || tokens.join("") !== expression) throw Error("請完成算式");
  const literal = /^[-−]?(?:\d+(?:\.(\d*))?|\.(\d+))$/.exec(expression);
  if ((literal?.[1] ?? literal?.[2] ?? "").length > digits) throw Error(`最多可輸入 ${digits} 位小數`);
  let index = 0;
  function number(): Fraction {
    const negative = tokens[index] === "-" || tokens[index] === "−";
    if (negative) index++;
    const token = tokens[index++]?.replace(/^\./, "0.").replace(/\.$/, "");
    if (!token || !/^\d/.test(token)) throw Error("請完成算式");
    const [whole, fraction = ""] = token.split(".");
    if (whole.length > maxWholeDigits) throw Error("數值過大");
    return { numerator: BigInt(whole + fraction) * (negative ? -one : one),
      denominator: BigInt(10) ** BigInt(fraction.length) };
  }
  function product(): Fraction {
    let value = number();
    while (tokens[index] === "×" || tokens[index] === "÷") {
      const op = tokens[index++];
      const next = number();
      if (op === "÷" && next.numerator === zero) throw Error("除數不能為零");
      value = op === "×"
        ? { numerator: value.numerator * next.numerator, denominator: value.denominator * next.denominator }
        : { numerator: value.numerator * next.denominator, denominator: value.denominator * next.numerator };
    }
    return value;
  }
  let total = product();
  while (index < tokens.length) {
    const op = tokens[index++];
    if (op !== "+" && op !== "−") throw Error("請完成算式");
    const term = product();
    total = {
      numerator: total.numerator * term.denominator + (op === "−" ? -one : one) * term.numerator * total.denominator,
      denominator: total.denominator * term.denominator,
    };
  }
  const negative = total.denominator < zero;
  const result = roundRatio((negative ? -total.numerator : total.numerator) * BigInt(10) ** BigInt(digits),
    negative ? -total.denominator : total.denominator);
  const decimal = decimalText(result, digits);
  const value = digits ? decimal.replace(/0+$/, "").replace(/\.$/, "") : decimal;
  if (value.split(".")[0].replace(/^-/, "").length > maxWholeDigits) throw Error("數值過大");
  return value;
}

function grouped(expression: string) {
  return expression.replace(/\d+(?:\.\d*)?/g, value => {
    const [whole, fraction] = value.split(".");
    return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction === undefined ? "" : "." + fraction);
  });
}

export const financePrimary = "bg-[#42685a] text-white dark:bg-[#a4c8b5] dark:text-[#162b22]";

export function FinanceKeypad({ title = "輸入金額", initial, replaceInitial = true, digits, maxWholeDigits = 18, required, min, max, onDismiss, onConfirm }:
  { title?: string; initial: string; replaceInitial?: boolean; digits: number; maxWholeDigits?: number; required?: boolean; min?: number; max?: number;
    onDismiss: () => void; onConfirm: (value: string) => void | Promise<void> }) {
  const [expression, setExpression] = useState(initial.replace(/,/g, ""));
  const [replace, setReplace] = useState(replaceInitial && !!initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);

  async function press(key: string) {
    if (submitting.current) return;
    setError("");
    if (key === "✓" || key === "=") {
      try {
        const value = expression ? evaluate(expression, digits, maxWholeDigits) : "";
        if (!value && (required || key === "=")) throw Error("請輸入數值");
        if (key === "=") {
          setExpression(value);
          setReplace(true);
          return;
        }
        if (value && min !== undefined && Number(value) < min) throw Error(`數值須至少為 ${min}`);
        if (value && max !== undefined && Number(value) > max) throw Error(`數值不得超過 ${max}`);
        submitting.current = true;
        setBusy(true);
        await onConfirm(value);
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        submitting.current = false;
        setBusy(false);
      }
      return;
    }
    setReplace(false);
    if (key === "C") return setExpression("");
    if (key === "⌫") return setExpression(expression.slice(0, -1));
    const next = replace && !operators.test(key) ? "" : expression;
    if (next.length + key.length > 256) return setError("算式過長");
    if (operators.test(key)) {
      if (!next || next === "-") {
        if (key === "−") setExpression("-");
        return;
      }
      const last = next.slice(-1);
      setExpression((operators.test(last) ? next.slice(0, -1) : next) + key);
      return;
    }
    const operand = next.split(/[+−×÷-]/).at(-1) ?? "";
    if (key === "." && operand.includes(".")) return;
    if (key === "." && !operand) return setExpression(next + "0.");
    if (operand === "0" && key !== ".") return setExpression(next.slice(0, -1) + (key === "000" ? "0" : key));
    if (!operand && key === "000") return setExpression(next + "0");
    setExpression(next + key);
  }

  function handleKey(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const aliases: Record<string, string> = { "*": "×", "/": "÷", "-": "−", Enter: "✓", Backspace: "⌫", Delete: "C", c: "C" };
    const key = aliases[event.key] ?? event.key;
    if (!keys.includes(key)) return;
    if (event.key === "Enter" && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    void press(key);
  }

  return createPortal(
    <FinancePanel size="compact" aria-label={title} className="finance-keypad" busy={busy} onDismiss={onDismiss} onKeyDown={handleKey}>
      <header className="flex shrink-0 items-center gap-3 border-b border-[var(--color-border)] px-4 py-2">
        <button type="button" className="grid size-11 place-items-center" aria-label="返回" disabled={busy} onClick={onDismiss}><ArrowLeft size={21}/></button>
        <h2 className="text-lg font-semibold">{title}</h2>
      </header>
      <div className="flex min-h-24 flex-1 flex-col justify-end px-4 py-4 text-right">
        {error && <p className="text-sm text-red-600 dark:text-red-400" role="alert">{error}</p>}
        <output aria-label="數值" className="break-all text-3xl font-semibold tabular-nums">{grouped(expression) || "0"}</output>
      </div>
      <div className="finance-keypad-grid grid shrink-0 grid-cols-4">
        {keys.map((key, index) => <button key={key} type="button" autoFocus={key === "✓"} aria-label={keyNames[key] ?? key} disabled={busy}
          className={"grid place-items-center text-xl font-medium focus-visible:z-10 active:brightness-90 disabled:opacity-50 " +
            (key === "✓" ? financePrimary : index < 4 || index % 4 === 3 ? "bg-zinc-500/10 text-[#42685a] dark:text-[#a4c8b5]" : "")}
          onClick={() => void press(key)}>
          {key === "✓" ? <Check size={25}/> : key === "⌫" ? <Delete size={22}/> : key}
        </button>)}
      </div>
    </FinancePanel>, document.body);
}

type NumericFieldProps = Omit<ComponentProps<"input">, "onChange" | "value" | "min" | "max" | "type" | "inputMode"> & {
  value: string; onValueChange: (value: string) => void; digits: number; maxWholeDigits?: number; hidden?: boolean; min?: number; max?: number; keypadTitle?: string;
};

export function FinanceNumericField({ value, onValueChange, digits, maxWholeDigits, hidden, min, max, keypadTitle, readOnly, disabled, required, ...props }: NumericFieldProps) {
  const [entry, setEntry] = useState<{ initial: string; replace: boolean } | null>(null);
  const show = () => { if (!disabled && !readOnly) setEntry({ initial: hidden ? "" : value, replace: true }); };
  return <>
    <input {...props} type={hidden ? "password" : "text"} inputMode="none" value={value}
      disabled={disabled} readOnly={readOnly} required={required} autoComplete="off"
      onChange={() => {}} aria-haspopup={readOnly ? undefined : "dialog"} onClick={show}
      onKeyDown={event => {
        if (disabled || readOnly || event.altKey || event.ctrlKey || event.metaKey) return;
        const key = event.key;
        if (key === "Enter" || key === " ") {
          event.preventDefault();
          show();
        } else if (/^[0-9.-]$/.test(key)) {
          event.preventDefault();
          setEntry({ initial: key === "." ? "0." : key, replace: false });
        }
      }}/>
    {entry && <FinanceKeypad title={keypadTitle ?? (digits === 0 && min !== undefined ? "輸入數值" : undefined)}
      initial={entry.initial} replaceInitial={entry.replace} digits={digits} maxWholeDigits={maxWholeDigits} required={required} min={min} max={max} onDismiss={() => setEntry(null)}
      onConfirm={next => { onValueChange(next); setEntry(null); }}/>}
  </>;
}
