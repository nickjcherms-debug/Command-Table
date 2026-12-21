import type { SwuAction } from "./types";

const str = (value: unknown, max = 64): value is string => typeof value === "string" && value.length <= max;
const optStr = (value: unknown) => value === undefined || str(value);

/** Trust boundary for actions from another device: only well-formed commands reach the engine, which checks the rest. */
export function parseSwuAction(value: unknown): SwuAction | null {
  if (value === null || typeof value !== "object") return null;
  const a = value as Record<string, unknown>;
  switch (a.type) {
    case "card":
      return str(a.uuid) ? { type: "card", uuid: a.uuid } : null;
    case "button":
      return str(a.arg, 200) && optStr(a.uuid) && optStr(a.method) ? { type: "button", arg: a.arg, uuid: a.uuid as string | undefined, method: a.method as string | undefined } : null;
    case "value":
      return str(a.value, 200) || (typeof a.value === "number" && Number.isInteger(a.value)) ? { type: "value", value: a.value as string | number } : null;
    case "perCard":
      return str(a.arg, 200) && str(a.cardUuid) && optStr(a.method) ? { type: "perCard", arg: a.arg, cardUuid: a.cardUuid, method: a.method as string | undefined } : null;
    case "distribute": {
      if (!Array.isArray(a.values) || a.values.length > 40) return null;
      const values = a.values.filter((v): v is { uuid: string; amount: number } => v !== null && typeof v === "object" && str(v.uuid) && Number.isInteger(v.amount) && v.amount >= 0 && v.amount <= 99);
      return values.length === a.values.length ? { type: "distribute", values: values.map(({ uuid, amount }) => ({ uuid, amount })) } : null;
    }
    default:
      return null;
  }
}
