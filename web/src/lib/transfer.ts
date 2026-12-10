import { app, t, type Row } from "./app.svelte";
import { money } from "./format";

const SYMBOL: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };

/** Montant publié, dans sa monnaie d'origine : « 30 M€ » / « €30m », « £12m ». Les autres natures disent leur nom (libre, prêt, échange) ; un montant non communiqué n'affiche rien. */
export function feeLabel(r: Row): string | null {
  if (r.fee_kind === "free") return t("trFree");
  if (r.fee_kind === "loan") return t("trLoan");
  if (r.fee_kind === "swap") return t("trSwap");
  if (r.fee_kind !== "fee" || r.fee_amount == null) return null;
  const a = Number(r.fee_amount), sym = SYMBOL[r.fee_currency as string] ?? (r.fee_currency as string) ?? "";
  const n = (x: number, d: number) => x.toLocaleString(app.lang, { maximumFractionDigits: d });
  const unit = a >= 1e6 ? [n(a / 1e6, a >= 1e7 ? 0 : 2), "M"] : [n(Math.round(a / 1e3), 0), "k"];
  return app.lang === "fr" ? `${unit[0]} ${unit[1]}${sym}` : `${sym}${unit[0]}${unit[1].toLowerCase()}`;
}

/** Infobulle : le montant converti en euros au taux moyen de l'année (approximatif), quand la monnaie d'origine n'est pas l'euro. */
export function feeTip(r: Row): string | undefined {
  if (r.fee_kind !== "fee" || r.fee_eur == null || r.fee_currency === "EUR") return undefined;
  return `${t("trApprox")} ${money(Number(r.fee_eur), app.lang)}`;
}

/** Quand une même arrivée est lue dans deux listes : la ligne qui porte un prix, puis la plus datée. */
export const better = (a: Row | undefined, b: Row): Row => {
  if (!a) return b;
  const score = (r: Row) => (r.fee_kind === "fee" ? 2 : r.fee_kind && r.fee_kind !== "undisclosed" ? 1 : 0) * 2 + (r.moved_on ? 1 : 0);
  return score(b) > score(a) ? b : a;
};

export const shortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso + "T00:00:00").toLocaleDateString(app.lang, { day: "numeric", month: "short" }) : "";
