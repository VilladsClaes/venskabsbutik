"use server";

import type { InteractionSource } from "@/db/schema";
import type { StoredMessage } from "@/lib/archive-parse";
import { loadInsightConversation } from "@/lib/insight";

/** Henter og dekrypterer én kildes samtaler for et indsigtslink – først når personen trykker “Vis samtaler” */
export async function loadInsightConversationAction(token: string, source: InteractionSource): Promise<StoredMessage[]> {
  return loadInsightConversation(token, source);
}
