/** The hostel's Swiggy address id: HOSTEL_ADDRESS_ID, else the account's default (get_addresses). */
import { callTool } from "./mcp";

const g = globalThis as unknown as { __hdAddress?: string | null };

export async function hostelAddressId(): Promise<string> {
  if (process.env.HOSTEL_ADDRESS_ID) return process.env.HOSTEL_ADDRESS_ID;
  if (g.__hdAddress) return g.__hdAddress;
  const r = await callTool("get_addresses", {});
  const id = r.data?.resolution?.defaultAddressId || r.data?.addresses?.[0]?.id;
  if (!id) {
    throw new Error(r.error ?? "No saved address on the Swiggy account. Add the hostel address in the Swiggy app.");
  }
  g.__hdAddress = String(id);
  return g.__hdAddress;
}

export function forgetAddress() {
  g.__hdAddress = null;
}
