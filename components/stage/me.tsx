"use client";

import { createContext, useContext } from "react";
import { usePoll } from "@/components/usePoll";
import type { Hostel, Push } from "@/lib/store";

export type Me = {
  epoch: string;
  demoMode: boolean;
  sim: boolean;
  clock: { minutes: number; label: string; speed: number };
  profile: { name: string; email: string; verified: boolean; hostelId: string };
  hostel: Hostel;
  campusHostels: { name: string; id: string | null; live: boolean }[];
  push: Push | null;
  activeOrder: { id: string; slotLabel: string; status: string; otp: string } | null;
};

const Ctx = createContext<{ me: Me | null; reload: () => Promise<void> }>({ me: null, reload: async () => {} });

/** One poll of /api/me for the whole phone: status-bar time, notifications, who the student is. */
export function MeProvider({ children }: { children: React.ReactNode }) {
  const { data, reload } = usePoll<Me>("/api/me", 1200);
  return <Ctx.Provider value={{ me: data, reload }}>{children}</Ctx.Provider>;
}

export const useMe = () => useContext(Ctx);
