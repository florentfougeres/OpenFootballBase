import { app, t, type Row } from "./app.svelte";

const SYMBOL: Record<string, string> = { EUR: "€", GBP: "£", USD: "$" };

/** Montant compact : « 30 M€ » / « €30m ». */
function amount(a: number, sym: string): string {
  const n = (x: number, d: number) => x.toLocaleString(app.lang, { maximumFractionDigits: d });
  const unit = a >= 1e6 ? [n(a / 1e6, a >= 1e7 ? 0 : 2), "M"] : [n(Math.round(a / 1e3), 0), "k"];
  return app.lang === "fr" ? `${unit[0]} ${unit[1]}${sym}` : `${sym}${unit[0]}${unit[1].toLowerCase()}`;
}

const inEuro = (r: Row) => r.fee_currency !== "EUR" && r.fee_eur != null;

/** Prix affiché en euros : converti au taux moyen de l'année quand la liste le donne dans une autre monnaie (sinon tel quel). Les autres natures disent leur nom (libre, prêt, échange) ; un montant non communiqué n'affiche rien. */
export function feeLabel(r: Row): string | null {
  if (r.fee_kind === "free") return t("trFree");
  if (r.fee_kind === "loan") return t("trLoan");
  if (r.fee_kind === "swap") return t("trSwap");
  if (r.fee_kind !== "fee" || r.fee_amount == null) return null;
  if (inEuro(r)) return amount(Number(r.fee_eur), "€");
  return amount(Number(r.fee_amount), SYMBOL[r.fee_currency as string] ?? (r.fee_currency as string) ?? "");
}

/** Infobulle : le montant publié dans sa monnaie d'origine, quand le prix affiché en est la conversion. */
export function feeTip(r: Row): string | undefined {
  if (r.fee_kind !== "fee" || r.fee_amount == null || !inEuro(r)) return undefined;
  return `${t("trApprox")} ${amount(Number(r.fee_amount), SYMBOL[r.fee_currency as string] ?? (r.fee_currency as string) ?? "")}`;
}

/** Quand une même arrivée est lue dans deux listes : la ligne qui porte un prix, puis la plus datée. */
export const better = (a: Row | undefined, b: Row): Row => {
  if (!a) return b;
  const score = (r: Row) => (r.fee_kind === "fee" ? 2 : r.fee_kind && r.fee_kind !== "undisclosed" ? 1 : 0) * 2 + (r.moved_on ? 1 : 0);
  return score(b) > score(a) ? b : a;
};

export const shortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso + "T00:00:00").toLocaleDateString(app.lang, { day: "numeric", month: "short" }) : "";
