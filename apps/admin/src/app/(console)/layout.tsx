"use client";

import type { ReactNode } from "react";
import { ConsoleGate } from "@/components/shell";

export default function ConsoleLayout({ children }: { children: ReactNode }) {
  return <ConsoleGate>{children}</ConsoleGate>;
}
