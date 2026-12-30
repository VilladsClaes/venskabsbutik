import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EventProgress } from "@/components/event-progress";
import { EventSignup } from "@/components/event-signup";
import { ExperienceHero } from "@/components/experience-bits";
import { Countdown } from "@/components/live-numbers";
import { MapView } from "@/components/map-view";
import { ShareBar } from "@/components/share";
import { eventUrl, googleAddLink, outlookAddLink } from "@/lib/calendar/ics";
import { formatMoment } from "@/lib/event-text";
import { checkDeadlinesSoon, effectiveDeadline, formatEventTime, getEventBySlug } from "@/lib/events";
import { formatKr } from "@/lib/money";
import { socialMetadata } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";
import { ATTACHMENT_LABELS } from "@/lib/upload";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/kalender/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const e = await getEventBySlug(slug);
  if (!e) return {};
  const when = formatEventTime(e.startsAt, e.endsAt);
  const description = e.summary || `Kom med til ${e.title} med Villads.`;
  return {
    title: `${e.title} – ${when}`,
    description,
    keywords: [e.title, "hvad skal jeg lave", "venskaber", "oplevelser", "venner", ...(e.location ? [e.location] : [])],
    alternates: { canonical: eventUrl(e.slug) },
    ...socialMetadata({
      title: `${e.emoji} ${e.title}`,
      description,
      path: eventUrl(e.slug),
      image: `${SITE_URL}/og/kalender/${e.slug}`,
      imageAlt: `${e.emoji} ${e.title} – ${when}`,
    }),
  };
}

export default async function EventPage({ params }: PageProps<"/kalender/[slug]">) {
  const { slug } = await params;
  const event = await getEventBySlug(slug);
  if (!event) notFound();
  checkDeadlinesSoon();
  const now = new Date();
  const started = event.startsAt < now;
  const deadline = effectiveDeadline(event);
  const closed = event.status === "samler" && deadline <= now;
  const when = formatEventTime(event.startsAt, event.endsAt);
  const cal = {
    title: `${event.emoji} ${event.title}`,
    description: event.summary,
    location: event.location,
    start: event.startsAt,
    end: event.endsAt,
    url: eventUrl(event.slug),
  };

  // Strukturerede data, så Google kan vise eventet i søgeresultaterne
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Event",
    name: event.title,
    description: event.summary,
    url: eventUrl(event.slug),
    image: [`${SITE_URL}/og/kalender/${event.slug}`],
    inLanguage: "da-DK",
    keywords: [event.title, "venskaber", "fælles oplevelser", "hvad skal jeg lave"].join(", "),
    startDate: event.startsAt.toISOString(),
    endDate: event.endsAt.toISOString(),
    eventStatus: event.status === "aflyst" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    ...(event.location ? { location: { "@type": "Place", name: event.location, address: event.location } } : {}),
    organizer: { "@type": "Person", name: "Villads Claes", url: `${SITE_URL}/om-villads` },
    offers: {
      "@type": "Offer",
      price: (event.price / 100).toFixed(2),
      priceCurrency: "DKK",
      url: eventUrl(event.slug),
      availability: event.seatsLeft === 0 ? "https://schema.org/SoldOut" : "https://schema.org/InStock",
    },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <ExperienceHero emoji={event.emoji} title={event.title} color={event.color} back={{ href: "/kalender", label: "← Hele kalenderen" }}>
        <span className="first-letter:uppercase">{when}</span>
        {event.location && <span className="block">📍 {event.location}</span>}
      </ExperienceHero>
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="card p-4 text-center">
              <p className="font-display text-2xl font-bold">{event.price ? formatKr(event.price) : "Gratis"}</p>
              <p className="text-sm font-semibold text-ink-soft">pr. person</p>
            </div>
            <div className="card p-4 text-center">
              <p className="font-display text-2xl font-bold">{event.minParticipants}</p>
              <p className="text-sm font-semibold text-ink-soft">skal med, før vi kører</p>
            </div>
            {event.product && (
              <Link href={`/tjenester/${event.product.slug}`} className="card col-span-2 p-4 text-center hover:bg-cream sm:col-span-1">
                <p className="font-display text-2xl" aria-hidden="true">{event.product.emoji}</p>
                <p className="text-sm font-semibold underline">{event.product.name}</p>
              </Link>
            )}
          </div>
          <div className={`card p-5 ${event.status === "gennemfoeres" ? "bg-mint/40" : event.status === "aflyst" ? "bg-coral/20" : "bg-white"}`}>
            <EventProgress
              status={event.status}
              seatsTaken={event.seatsTaken}
              minParticipants={event.minParticipants}
              capacity={event.capacity}
              participants={event.participants}
            />
            {event.status === "samler" && (
              <p className="mt-2 text-sm text-ink-soft">
                Tilmeldingsfrist: <span className="font-semibold">{formatMoment(deadline)}</span>. Bliver vi ikke nok, aflyses det – og ingen
                har betalt noget.
              </p>
            )}
            {event.status === "aflyst" && event.cancelReason && <p className="mt-2">{event.cancelReason}</p>}
          </div>
          {!started && event.status !== "aflyst" && (
            <div className="card bg-sun p-5 text-center">
              <p className="font-display font-semibold">Der er</p>
              <Countdown to={event.startsAt.toISOString()} />
            </div>
          )}
          {event.summary && <p className="text-xl font-semibold">{event.summary}</p>}
          {event.description && <div className="whitespace-pre-line text-lg leading-relaxed">{event.description}</div>}
          {event.practicalInfo && (
            <section className="card -rotate-1 bg-[#e0f0ff] p-5">
              <h2 className="text-2xl font-bold">Praktisk 🎒</h2>
              <p className="mt-2 whitespace-pre-line">{event.practicalInfo}</p>
            </section>
          )}
          {event.attachments.length > 0 && (
            <section className="card bg-white p-5">
              <h2 className="text-2xl font-bold">Vedhæftede filer 📎</h2>
              <ul className="mt-3 space-y-2">
                {event.attachments.map((a) => (
                  <li key={a.url}>
                    <a
                      href={a.url}
                      target="_blank"
                      rel="noopener"
                      download
                      className="btn btn-white flex w-full items-center justify-between gap-3 text-left"
                    >
                      <span>
                        ⬇️ Download {a.name} ({ATTACHMENT_LABELS[a.type] ?? "fil"})
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {event.routeGeojson && (
            <section>
              <h2 className="mb-3 text-2xl font-bold">Ruten 🗺️</h2>
              <MapView routes={[{ id: event.slug, name: event.title, color: event.color, geojson: event.routeGeojson }]} className="h-[420px]" />
              <p className="mt-2 text-sm">
                Ruten ligger også på{" "}
                <Link href="/oplevelser/ruterne" className="font-bold underline">
                  rutekortet
                </Link>
                .
              </p>
            </section>
          )}
          <div className="flex flex-wrap gap-2 text-sm font-bold">
            <span className="self-center">Gem datoen:</span>
            <a className="btn btn-white !py-1.5 text-sm" href={googleAddLink(cal)} target="_blank" rel="noopener">
              Google
            </a>
            <a className="btn btn-white !py-1.5 text-sm" href={outlookAddLink(cal)} target="_blank" rel="noopener">
              Outlook
            </a>
            <a className="btn btn-white !py-1.5 text-sm" href={`/kalender/${event.slug}/ics`}>
              Apple / .ics
            </a>
          </div>
          <ShareBar
            url={eventUrl(event.slug)}
            title={`${event.emoji} ${event.title}`}
            text={event.summary || `Kom med til ${event.title}!`}
            image={`${SITE_URL}/og/kalender/${event.slug}`}
          />
        </div>
        <div className="lg:sticky lg:top-24 lg:self-start">
          {event.status === "aflyst" ? (
            <div className="card bg-cream p-6 text-center">
              <p className="text-5xl" aria-hidden="true">😢</p>
              <p className="mt-2 font-display text-xl font-bold">Eventet er aflyst</p>
              {event.product && (
                <Link href={`/tjenester/${event.product.slug}`} className="btn btn-white mt-4">
                  Se andre datoer
                </Link>
              )}
            </div>
          ) : started ? (
            <div className="card bg-cream p-6 text-center font-display text-xl font-bold">Eventet er gået i gang 🎉</div>
          ) : closed ? (
            <div className="card bg-cream p-6 text-center font-display text-xl font-bold">Tilmeldingen er lukket ⏳</div>
          ) : (
            <EventSignup
              event={{
                id: event.id,
                price: event.price,
                seatsLeft: event.seatsLeft,
                status: event.status,
                minParticipants: event.minParticipants,
                deadlineText: formatMoment(deadline),
              }}
            />
          )}
        </div>
      </div>
    </>
  );
}
