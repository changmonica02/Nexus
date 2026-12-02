export type SplitMethod = "equal" | "ratio" | "fixed" | "custom";

export function sharedAmounts(total: bigint, method: SplitMethod, values: readonly bigint[]) {
  if (total <= BigInt(0) || !values.length || values.some(value => value < BigInt(0))) throw Error("請確認總額及各人負擔");
  const weights = method === "equal" ? values.map(() => BigInt(1)) : values;
  const sum = weights.reduce((sum, value) => sum + value, BigInt(0));
  if (method === "fixed" || method === "custom") {
    if (sum !== total) throw Error("各人負擔合計須等於共同總額");
    return [...values];
  }
  if (!sum) throw Error("分攤比例總和須大於零");
  const amounts = weights.map(weight => total * weight / sum);
  const remainder = total - amounts.reduce((sum, value) => sum + value, BigInt(0));
  const order = weights.map((weight, index) => ({index, fraction: total * weight % sum}))
    .sort((a,b) => a.fraction === b.fraction ? a.index-b.index : a.fraction > b.fraction ? -1 : 1);
  for (const {index} of order.slice(0,Number(remainder))) amounts[index] += BigInt(1);
  return amounts;
}
