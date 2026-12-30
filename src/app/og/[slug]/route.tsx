import { getEventBySlug } from "@/lib/events";
import { PAGE_CARDS, eventOgCard, productOgCard, renderOgCard } from "@/lib/og";
import { getProductBySlug } from "@/lib/queries";

// Delingsbillede der vises, når et produkt, event eller en fast side deles på Facebook, Messenger, Ønskeskyen m.fl.
// Fast adresse (/og/<slug>), så billedet også kan bruges i strukturerede data og på Pinterest.
// Events har deres egen adresse: /og/kalender/<slug>.

export async function GET(_req: Request, { params }: RouteContext<"/og/[slug]">) {
  const { slug } = await params;

  // 1) Produkt
  const product = await getProductBySlug(slug);
  if (product) return renderOgCard(productOgCard(product));

  // 2) Event (så gamle /og/<event-slug>-links også virker)
  const event = await getEventBySlug(slug);
  if (event) {
    const productForPhoto = event.product ? await getProductBySlug(event.product.slug) : null;
    const photo = productForPhoto?.media.find((m) => m.kind === "image" && !m.isExample)?.url;
    return renderOgCard(eventOgCard(event, photo));
  }

  // 3) Fast side, fx /og/forside og /og/gaveideer
  const page = PAGE_CARDS[slug];
  if (page) return renderOgCard(page);

  // 4) Ukendt adresse: butikkens generelle kort
  return renderOgCard(PAGE_CARDS.forside);
}
