import type { Metadata } from "next";

import { AiChecksPage } from "@/features/ai-check/ai-checks-page";

export const metadata: Metadata = { title: "AI photo checks" };

export default function Page() {
  return <AiChecksPage />;
}
