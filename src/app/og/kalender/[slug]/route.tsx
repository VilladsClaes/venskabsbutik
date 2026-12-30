import { notFound } from "next/navigation";
import { getEventBySlug } from "@/lib/events";
import { eventOgCard, renderOgCard } from "@/lib/og";
import { getProductBySlug } from "@/lib/queries";

// Delingsbillede til et event: dato, titel, sted og pris – med eventets farve og emoji
// (eller et foto fra det tilknyttede produkt, hvis der findes et).

export async function GET(_req: Request, { params }: RouteContext<"/og/kalender/[slug]">) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event) notFound();
  const product = event.product ? await getProductBySlug(event.product.slug) : null;
  const photo = product?.media.find((m) => m.kind === "image" && !m.isExample)?.url;
  return renderOgCard(eventOgCard(event, photo));
}
