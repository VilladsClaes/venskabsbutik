import { relations, sql } from "drizzle-orm";
import { customType, index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { GeoJsonObject } from "geojson";
import { decryptField, encryptField } from "../lib/field-crypto";

// Alle beløb gemmes som heltal i øre (540 = 5,40 kr) for at undgå afrundingsfejl.

/** Tekst, der krypteres med ARCHIVE_ENCRYPTION_KEY på vej ind i databasen og dekrypteres på vej ud */
const encryptedText = (table: string, column: string) =>
  customType<{ data: string; driverData: string }>({
    dataType: () => "text",
    toDriver: (value) => encryptField(value, `${table}.${column}`),
    fromDriver: (value) => decryptField(value, `${table}.${column}`),
  })(column);

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`)
    .$onUpdate(() => new Date()),
};

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  emoji: text("emoji").notNull().default("😊"),
  description: text("description").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const PRICE_KINDS = ["fixed", "per_unit", "custom"] as const;
export type PriceKind = (typeof PRICE_KINDS)[number];

export const products = sqliteTable(
  "products",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    /** Den korte "Jeg ..."-sætning fra forsiden, fx "Jeg tænker på dig" */
    tagline: text("tagline").notNull(),
    /** Overskrift på produktsiden, fx "Jeg vil tænke på dig i et minut" */
    headline: text("headline").notNull(),
    summary: text("summary").notNull().default(""),
    description: text("description").notNull().default(""),
    /** JSON-liste: "Dette produkt er godt til ..." */
    goodFor: text("good_for", { mode: "json" }).$type<string[]>().notNull().default([]),
    finePrint: text("fine_print").notNull().default(""),
    delivery: text("delivery").notNull().default(""),
    emoji: text("emoji").notNull().default("😊"),
    color: text("color").notNull().default("#ffd23f"),
    categoryId: integer("category_id").references(() => categories.id, { onDelete: "set null" }),
    /**
     * fixed: fast pris (kan overstyres af varianter)
     * per_unit: pris pr. enhed (fx pr. m²) – kunden vælger antal
     * custom: kunden vælger selv beløbet, men det skal ende på `priceEndsWith` øre
     */
    priceKind: text("price_kind", { enum: PRICE_KINDS }).notNull().default("fixed"),
    price: integer("price").notNull(),
    unitLabel: text("unit_label"),
    priceEndsWith: integer("price_ends_with"),
    minPrice: integer("min_price"),
    /** Gentagende ydelse, fx "pr. måned" */
    recurringLabel: text("recurring_label"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    featured: integer("featured", { mode: "boolean" }).notNull().default(false),
    /** Aktivitet (bow combat, saunatur …): man lægger den ikke i kurven, men tilmelder sig en af dens datoer */
    isActivity: integer("is_activity", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    legacyUrl: text("legacy_url"),
    ...timestamps,
  },
  (t) => [index("products_category_idx").on(t.categoryId)],
);

export const productVariants = sqliteTable("product_variants", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  /** null = samme pris som produktet */
  price: integer("price"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const MEDIA_KINDS = ["image", "youtube", "video", "audio"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

export const productMedia = sqliteTable("product_media", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: MEDIA_KINDS }).notNull().default("image"),
  /** Billede/video-sti (/images/...) eller YouTube-id */
  url: text("url").notNull(),
  alt: text("alt").notNull().default(""),
  caption: text("caption").notNull().default(""),
  /** Eksempel fra en tidligere køber */
  isExample: integer("is_example", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const QUESTION_KINDS = ["text", "textarea", "date", "datetime"] as const;
export type QuestionKind = (typeof QUESTION_KINDS)[number];

/** Spørgsmål kunden skal besvare ved bestilling (erstatter de gamle Google Forms) */
export const productQuestions = sqliteTable("product_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id")
    .notNull()
    .references(() => products.id, { onDelete: "cascade" }),
  label: text("label").notNull(),
  kind: text("kind", { enum: QUESTION_KINDS }).notNull().default("text"),
  required: integer("required", { mode: "boolean" }).notNull().default(false),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const CUSTOMER_ORIGINS = ["butik", "arkiv"] as const;
export type CustomerOrigin = (typeof CUSTOMER_ORIGINS)[number];

export const RELATION_KINDS = [
  "familie",
  "barndom",
  "skole",
  "gymnasium",
  "studie",
  "kaerlighed",
  "arbejde",
  "nabo",
  "fritid",
  "rejse",
  "tilfaeldig",
  "andet",
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number];

export const customers = sqliteTable(
  "customers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    /** Fornavn eller dæknavn hvis Villads skriver om købet */
    nickname: text("nickname"),
    allowMention: integer("allow_mention", { mode: "boolean" }).notNull().default(true),
    notes: encryptedText("customers", "notes").notNull().default(""),
    /** "butik" = kom ind via et køb, "arkiv" = oprettet i venne-arkivet */
    origin: text("origin", { enum: CUSTOMER_ORIGINS }).notNull().default("butik"),
    relation: text("relation", { enum: RELATION_KINDS }),
    birthYear: integer("birth_year"),
    howWeMet: encryptedText("customers", "how_we_met").notNull().default(""),
    /** Hvad Villads ved om personen */
    aboutThem: encryptedText("customers", "about_them").notNull().default(""),
    /** Hvad vi har sammen: steder, jokes, fælles venner */
    together: encryptedText("customers", "together").notNull().default(""),
    /** Opdigtet testperson – kan fjernes samlet */
    isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
    /** Hemmelig nøgle til personens indsigtsside (GDPR art. 15). Tom = intet aktivt link */
    insightToken: text("insight_token"),
    insightCreatedAt: integer("insight_created_at", { mode: "timestamp" }),
    insightViewedAt: integer("insight_viewed_at", { mode: "timestamp" }),
    /** Hash af vennens egen pinkode eller kodeord (scrypt:v1:<salt>:<hash>) – sættes ved første besøg */
    friendPasscodeHash: text("friend_passcode_hash"),
    friendPasscodeSetAt: integer("friend_passcode_set_at", { mode: "timestamp" }),
    /** Tælles op ved nulstilling, kodeskift eller nyt/lukket link, så gamle sessioner udløber */
    friendPasscodeVersion: integer("friend_passcode_version").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("customers_email_idx").on(t.email),
    index("customers_phone_idx").on(t.phone),
    index("customers_origin_idx").on(t.origin),
    uniqueIndex("customers_insight_token_idx").on(t.insightToken),
  ],
);

export const CONTACT_PROVIDERS = ["google"] as const;
export type ContactProvider = (typeof CONTACT_PROVIDERS)[number];

/** Tilsluttede kontaktkilder (Google Contacts/Gmail). Nøglerne gemmes krypteret som kalendernes. */
export const contactConnections = sqliteTable("contact_connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider", { enum: CONTACT_PROVIDERS }).notNull().unique(),
  accountEmail: text("account_email").notNull().default(""),
  refreshToken: text("refresh_token").notNull(),
  accessToken: text("access_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  lastError: text("last_error"),
  ...timestamps,
});

/** Perioder i Villads' liv hvor personen var "aktiv" – angivet i Villads' alder */
export const friendPeriods = sqliteTable(
  "friend_periods",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    fromAge: real("from_age").notNull(),
    /** Tom = stadig aktiv */
    toAge: real("to_age"),
    /** 1 (sporadisk) til 5 (hver dag) */
    intensity: integer("intensity").notNull().default(3),
    label: text("label").notNull().default(""),
    ...timestamps,
  },
  (t) => [index("friend_periods_customer_idx").on(t.customerId)],
);

export const INTERACTION_KINDS = [
  "samtale",
  "opkald",
  "beskeder",
  "brev",
  "maaltid",
  "fest",
  "rejse",
  "oplevelse",
  "hjaelp",
  "svaer_tid",
  "kaerlighed",
  "konflikt",
  "gensyn",
  "milepael",
  "andet",
] as const;
export type InteractionKind = (typeof INTERACTION_KINDS)[number];

/** Hvilke arkiver der kan uploades til interaktions-arkivet */
export const ARCHIVE_KINDS = ["sms", "calls", "email", "facebook"] as const;
export type ArchiveKind = (typeof ARCHIVE_KINDS)[number];

export const INTERACTION_SOURCES = [
  "hukommelse",
  "dagbog",
  "sms",
  "opkald",
  "email",
  "kalender",
  "sociale_medier",
  "foto",
  "venskab",
] as const;
export type InteractionSource = (typeof INTERACTION_SOURCES)[number];

export const interactions = sqliteTable(
  "interactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    /** "2004", "2004-06" eller "2004-06-21" – erindringer er ofte upræcise */
    date: text("date").notNull(),
    kind: text("kind", { enum: INTERACTION_KINDS }).notNull().default("samtale"),
    title: encryptedText("interactions", "title").notNull(),
    body: encryptedText("interactions", "body").notNull().default(""),
    source: text("source", { enum: INTERACTION_SOURCES }).notNull().default("hukommelse"),
    /** Minder fra vennen selv skal godkendes i Livets væv, før de tæller som bevis */
    approved: integer("approved", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index("interactions_customer_idx").on(t.customerId, t.date)],
);

/** Én række pr. uploadet arkiv – kun en log; selve tallene ligger i interaction_stats */
export const archiveImports = sqliteTable("archive_imports", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  kind: text("kind", { enum: ARCHIVE_KINDS }).notNull(),
  fileName: text("file_name").notNull(),
  personCount: integer("person_count").notNull().default(0),
  messageCount: integer("message_count").notNull().default(0),
  ...timestamps,
});

/**
 * Hvor mange beskeder Villads og en person har udvekslet pr. år – udledt af et arkiv.
 * Nøglen er person + kilde + håndtag (telefon, e-mail eller navn), og hvert år gemmes som
 * det højeste antal, vi har set. Så kan den samme eksport uploades igen uden at tælle dobbelt.
 */
export const interactionStats = sqliteTable(
  "interaction_stats",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    source: text("source", { enum: INTERACTION_SOURCES }).notNull(),
    handle: text("handle").notNull(),
    firstAt: text("first_at").notNull(),
    lastAt: text("last_at").notNull(),
    /** "2009": 42 – antal beskeder i året */
    years: text("years", { mode: "json" }).$type<Record<string, number>>().notNull().default({}),
    ...timestamps,
  },
  (t) => [uniqueIndex("interaction_stats_person_idx").on(t.customerId, t.source, t.handle)],
);

/**
 * Samtalerne bag tallene: beskederne med én person fra ét arkiv (SMS, e-mail eller Facebook).
 * Én række pr. person og kilde. En nyere eksport med flere beskeder erstatter rækken.
 * Teksten ligger krypteret som resten af arkivet.
 */
export const archiveConversations = sqliteTable(
  "archive_conversations",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    source: text("source", { enum: INTERACTION_SOURCES }).notNull(),
    handle: text("handle").notNull(),
    messageCount: integer("message_count").notNull().default(0),
    /** JSON: [{ at: tidspunkt i ms, out: skrevet af Villads, text: beskeden }] */
    messages: encryptedText("archive_conversations", "messages").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("archive_conversations_person_idx").on(t.customerId, t.source, t.handle)],
);

/** "Årets gang" – Villads' fælles brev for et år, som alle årets venner får med i deres venskab-wrapped */
export const yearLetters = sqliteTable("year_letters", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  year: integer("year").notNull().unique(),
  title: text("title").notNull().default(""),
  body: text("body").notNull().default(""),
  /** Først når året er "udgivet", kan vennerne se det */
  published: integer("published", { mode: "boolean" }).notNull().default(false),
  ...timestamps,
});

/** En personlig hilsen til én person i årets brev */
export const yearNotes = sqliteTable(
  "year_notes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    body: encryptedText("year_notes", "body").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("year_notes_customer_year_idx").on(t.customerId, t.year)],
);

/** Valgte citater fra samtalernes arkiv, som vises på vennens årsside og i indsigten */
export const yearQuotes = sqliteTable(
  "year_quotes",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    year: integer("year").notNull(),
    text: encryptedText("year_quotes", "text").notNull(),
    ...timestamps,
  },
  (t) => [index("year_quotes_person_year_idx").on(t.customerId, t.year)],
);

export const ORDER_STATUSES = [
  "afventer_betaling",
  "betalt",
  "i_gang",
  "leveret",
  "annulleret",
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_METHODS = ["mobilepay", "bank", "paypal", "stripe", "crypto", "venskab"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export type PaymentDetails = {
  barterOffer?: string;
  crypto?: { coin: string; network: string; address: string; amount: string; rateDkk: number; quotedAt: string };
};

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** Vises for kunden og skrives i MobilePay-beskeden, fx "VC-1042" */
    orderNumber: text("order_number").notNull().unique(),
    /** Hemmelig nøgle så kun kunden kan se sin ordreside */
    accessToken: text("access_token").notNull(),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id),
    status: text("status", { enum: ORDER_STATUSES }).notNull().default("afventer_betaling"),
    paymentMethod: text("payment_method", { enum: PAYMENT_METHODS }).notNull().default("mobilepay"),
    /** Fx byttetilbud ved "Betal med venskab" eller kryptokurs på bestillingstidspunktet */
    paymentDetails: text("payment_details", { mode: "json" }).$type<PaymentDetails>(),
    stripeSessionId: text("stripe_session_id"),
    total: integer("total").notNull(),
    customerNote: text("customer_note").notNull().default(""),
    /** Gavetilstand: købt til en anden */
    isGift: integer("is_gift", { mode: "boolean" }).notNull().default(false),
    giftRecipient: text("gift_recipient"),
    giftMessage: text("gift_message"),
    /** Hemmelig nøgle til modtagerens gaveside (uden priser) */
    giftToken: text("gift_token"),
    adminNote: text("admin_note").notNull().default(""),
    paidAt: integer("paid_at", { mode: "timestamp" }),
    deliveredAt: integer("delivered_at", { mode: "timestamp" }),
    ...timestamps,
  },
  (t) => [index("orders_status_idx").on(t.status), index("orders_customer_idx").on(t.customerId)],
);

export const orderItems = sqliteTable(
  "order_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    variantId: integer("variant_id").references(() => productVariants.id, { onDelete: "set null" }),
    // Snapshot af navn og pris på købstidspunktet, så historikken holder selv om produktet ændres
    productName: text("product_name").notNull(),
    variantName: text("variant_name"),
    unitPrice: integer("unit_price").notNull(),
    quantity: integer("quantity").notNull().default(1),
    lineTotal: integer("line_total").notNull(),
    /** Gratis bonus, fx fra "Dagens venskab" */
    isBonus: integer("is_bonus", { mode: "boolean" }).notNull().default(false),
    /** Billet til et event i kalenderen */
    eventId: integer("event_id").references(() => events.id, { onDelete: "set null" }),
    answers: text("answers", { mode: "json" })
      .$type<{ question: string; answer: string }[]>()
      .notNull()
      .default([]),
  },
  (t) => [index("order_items_order_idx").on(t.orderId), index("order_items_product_idx").on(t.productId)],
);

/** Registrerede indbetalinger. Gør det muligt senere at tilføje flere betalingsmetoder. */
export const payments = sqliteTable("payments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  orderId: integer("order_id")
    .notNull()
    .references(() => orders.id, { onDelete: "cascade" }),
  method: text("method", { enum: PAYMENT_METHODS }).notNull().default("mobilepay"),
  amount: integer("amount").notNull(),
  reference: text("reference").notNull().default(""),
  note: text("note").notNull().default(""),
  receivedAt: integer("received_at", { mode: "timestamp" })
    .notNull()
    .default(sql`(unixepoch())`),
});

/** Villads' egen tjekliste til en ordre – hvad er gjort, og hvad mangler */
export const orderTasks = sqliteTable(
  "order_tasks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    done: integer("done", { mode: "boolean" }).notNull().default(false),
    doneAt: integer("done_at", { mode: "timestamp" }),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [index("order_tasks_order_idx").on(t.orderId)],
);

/** Forarbejde til en ordre: udkast (fx jokes), datoer, steder og billeder – kun for admin */
export const orderDrafts = sqliteTable(
  "order_drafts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    body: text("body").notNull().default(""),
    imageUrl: text("image_url"),
    ...timestamps,
  },
  (t) => [index("order_drafts_order_idx").on(t.orderId)],
);

/**
 * Leveringsdagbogen: hvad Villads faktisk har leveret, og hvor.
 * Driver bænkekortet, himmelglobussen, tankemåleren, lussing-hitlisten, væggen m.fl.
 */
export const deliveries = sqliteTable(
  "deliveries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    note: text("note").notNull().default(""),
    /** Hvem det var til – vises kun hvis køberen har sagt ja til at blive nævnt */
    dedicatedTo: text("dedicated_to"),
    placeName: text("place_name"),
    lat: real("lat"),
    lng: real("lng"),
    photoUrl: text("photo_url"),
    /** Fx minutter tænkt, rødme 1-10, beløb i øre – afhænger af produktet */
    amount: real("amount"),
    deliveredAt: integer("delivered_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(true),
    ...timestamps,
  },
  (t) => [index("deliveries_product_idx").on(t.productId)],
);

export const TESTIMONIAL_STATUSES = ["pending", "published", "hidden"] as const;
export type TestimonialStatus = (typeof TESTIMONIAL_STATUSES)[number];

export const testimonials = sqliteTable(
  "testimonials",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id").references(() => products.id, { onDelete: "cascade" }),
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    authorName: text("author_name").notNull(),
    rating: integer("rating").notNull().default(5),
    text: text("text").notNull(),
    emoji: text("emoji").notNull().default("😊"),
    status: text("status", { enum: TESTIMONIAL_STATUSES }).notNull().default("pending"),
    /** Eksempeltekst fra opsætningen – skal erstattes af rigtige anmeldelser */
    isSample: integer("is_sample", { mode: "boolean" }).notNull().default(false),
    ...timestamps,
  },
  (t) => [index("testimonials_product_idx").on(t.productId)],
);

export const CALENDAR_PROVIDERS = ["google", "outlook"] as const;
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

/** Villads' tilsluttede kalendere. Nøglerne gemmes krypteret (se lib/calendar/crypto.ts). */
export const calendarConnections = sqliteTable("calendar_connections", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  provider: text("provider", { enum: CALENDAR_PROVIDERS }).notNull().unique(),
  accountEmail: text("account_email").notNull().default(""),
  refreshToken: text("refresh_token").notNull(),
  accessToken: text("access_token"),
  accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp" }),
  /** Google: "primary" eller et kalender-id. Outlook: tom = standardkalenderen */
  calendarId: text("calendar_id").notNull().default("primary"),
  lastError: text("last_error"),
  ...timestamps,
});

/**
 * samler: tilmeldingen er åben, og Villads' kalender har en "måske"-post
 * gennemfoeres: minimum er nået – deltagerne er inviteret og bedt om at betale
 * aflyst: for få tilmeldte ved fristen (eller aflyst af Villads)
 */
/** Hvad der sidst er sendt som invitation: så vi kun sender opdateringer, når noget har ændret sig */
export type InviteState = { status: "tentative" | "confirmed" | "cancelled"; attendees: string[]; hash: string };

/** En fil vedhæftet et event (fx en PDF-folder). Filerne ligger i Vercel Blob. */
export type EventAttachment = { name: string; url: string; type: string; size: number };

export const EVENT_STATUSES = ["samler", "gennemfoeres", "aflyst"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

/** Events i kalenderen, som man kan tilmelde sig (bow combat, gyserfilm, cykeltur …) */
export const events = sqliteTable(
  "events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),
    emoji: text("emoji").notNull().default("🎉"),
    color: text("color").notNull().default("#ffd23f"),
    summary: text("summary").notNull().default(""),
    description: text("description").notNull().default(""),
    location: text("location").notNull().default(""),
    startsAt: integer("starts_at", { mode: "timestamp" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp" }).notNull(),
    /** Pris pr. plads i øre. 0 = gratis */
    price: integer("price").notNull().default(0),
    /** Antal pladser. null = ubegrænset */
    capacity: integer("capacity"),
    /** Så mange skal med, før eventet bliver til noget */
    minParticipants: integer("min_participants").notNull().default(1),
    /** Er minimum ikke nået her, aflyses eventet automatisk. null = ved start */
    signupDeadline: integer("signup_deadline", { mode: "timestamp" }),
    /** Mødested, hvad man skal have med, transport … – kommer med i kalenderposten */
    practicalInfo: text("practical_info").notNull().default(""),
    status: text("status", { enum: EVENT_STATUSES }).notNull().default("samler"),
    confirmedAt: integer("confirmed_at", { mode: "timestamp" }),
    cancelledAt: integer("cancelled_at", { mode: "timestamp" }),
    cancelReason: text("cancel_reason"),
    /**
     * Invitationer over e-mail (iCalendar) til Villads' Outlook og deltagerne – bruges fordi en privat
     * Outlook-konto ikke kan skrives til via API. SEQUENCE skal stige ved hver opdatering.
     */
    inviteSequence: integer("invite_sequence").notNull().default(0),
    inviteState: text("invite_state", { mode: "json" }).$type<InviteState>(),
    /** Fx "foedselsdag" – eventet hører til et eksisterende produkt */
    productId: integer("product_id").references(() => products.id, { onDelete: "set null" }),
    /** Rute til rutekortet (GeoJSON), fx en cykeltur gennem Danmark */
    routeGeojson: text("route_geojson", { mode: "json" }).$type<GeoJsonObject>(),
    /** Filer til download på eventsiden (fx PDF-foldere) */
    attachments: text("attachments", { mode: "json" }).$type<EventAttachment[]>().notNull().default([]),
    published: integer("published", { mode: "boolean" }).notNull().default(true),
    /** Id på kalenderposten hos hver udbyder */
    externalIds: text("external_ids", { mode: "json" })
      .$type<Partial<Record<CalendarProvider, string>>>()
      .notNull()
      .default({}),
    syncError: text("sync_error"),
    ...timestamps,
  },
  (t) => [index("events_starts_idx").on(t.startsAt)],
);

/**
 * tilmeldt: med på listen, mens eventet samler tilmeldte (ingen betaling endnu)
 * bekraeftet: eventet gennemføres – på kalenderposten og har en ordre at betale
 */
export const SIGNUP_STATUSES = ["tilmeldt", "bekraeftet", "annulleret"] as const;
export type SignupStatus = (typeof SIGNUP_STATUSES)[number];

/**
 * Én række pr. person. Den der tilmelder (isBooker) og vennerne deler groupToken, som
 * også er nøglen i afmeldingslinket. Ordren laves først, når eventet gennemføres.
 */
export const eventSignups = sqliteTable(
  "event_signups",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    eventId: integer("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    orderId: integer("order_id").references(() => orders.id, { onDelete: "set null" }),
    groupToken: text("group_token").notNull(),
    isBooker: integer("is_booker", { mode: "boolean" }).notNull().default(true),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    note: text("note").notNull().default(""),
    /** Vis ikke fornavnet på eventsiden */
    hideName: integer("hide_name", { mode: "boolean" }).notNull().default(false),
    seats: integer("seats").notNull().default(1),
    status: text("status", { enum: SIGNUP_STATUSES }).notNull().default("tilmeldt"),
    paymentRemindedAt: integer("payment_reminded_at", { mode: "timestamp" }),
    /** Hvornår deltageren sidst blev skrevet på kalenderposten */
    calendarSyncedAt: integer("calendar_synced_at", { mode: "timestamp" }),
    syncError: text("sync_error"),
    ...timestamps,
  },
  (t) => [
    index("event_signups_event_idx").on(t.eventId),
    index("event_signups_order_idx").on(t.orderId),
    index("event_signups_group_idx").on(t.groupToken),
  ],
);

export const SUBSCRIPTION_STATUSES = ["aktiv", "opsagt"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export const FRIEND_TYPES = ["naer_ven", "gammel_skolekammerat", "fest_ven", "familie"] as const;
export type FriendType = (typeof FRIEND_TYPES)[number];

/** Venskabsabonnementer – trinnet kræver både år som ven og godkendte minder (se lib/subscription.ts) */
export const friendshipSubscriptions = sqliteTable(
  "friendship_subscriptions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone"),
    /** Hvornår venskabet begyndte – sætter loftet for, hvor langt ned ad stigen man kan komme */
    friendsSince: integer("friends_since", { mode: "timestamp" }).notNull(),
    /** Hvilken slags ven abonnementet tilhører */
    friendType: text("friend_type", { enum: FRIEND_TYPES }).notNull().default("naer_ven"),
    /** Vennen bag abonnementet – giver adgang til vennens egen side */
    customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
    /** bank | mobilepay | paypal | buymeacoffee */
    method: text("method").notNull(),
    note: text("note").notNull().default(""),
    status: text("status", { enum: SUBSCRIPTION_STATUSES }).notNull().default("aktiv"),
    ...timestamps,
  },
  (t) => [index("friendship_subscriptions_status_idx").on(t.status), index("friendship_subscriptions_customer_idx").on(t.customerId)],
);

/** "Sig at du er interesseret" på en aktivitet – de får besked, når der kommer en ny dato */
export const activityInterests = sqliteTable(
  "activity_interests",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    note: text("note").notNull().default(""),
    ...timestamps,
  },
  (t) => [uniqueIndex("activity_interests_product_email").on(t.productId, t.email)],
);

export const settings = sqliteTable(
  "settings",
  {
    key: text("key").notNull(),
    value: text("value").notNull(),
  },
  (t) => [uniqueIndex("settings_key_idx").on(t.key)],
);

/** Mislykkede admin-login – til rate limiting, der virker på tværs af serverless-instanser */
export const loginAttempts = sqliteTable(
  "login_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    /** SHA-256 af IP-adressen, så selve adressen ikke gemmes */
    ipHash: text("ip_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("login_attempts_ip_idx").on(t.ipHash, t.createdAt), index("login_attempts_created_idx").on(t.createdAt)],
);

/** Mislykkede forsøg på at låse en vens personlige side op – til rate limiting */
export const friendPasscodeAttempts = sqliteTable(
  "friend_passcode_attempts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    customerId: integer("customer_id")
      .notNull()
      .references(() => customers.id, { onDelete: "cascade" }),
    ipHash: text("ip_hash").notNull(),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("friend_passcode_attempts_customer_idx").on(t.customerId, t.createdAt),
    index("friend_passcode_attempts_ip_idx").on(t.customerId, t.ipHash, t.createdAt),
  ],
);

export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, { fields: [products.categoryId], references: [categories.id] }),
  variants: many(productVariants),
  media: many(productMedia),
  questions: many(productQuestions),
  testimonials: many(testimonials),
  deliveries: many(deliveries),
  events: many(events),
  interests: many(activityInterests),
}));

export const productVariantsRelations = relations(productVariants, ({ one }) => ({
  product: one(products, { fields: [productVariants.productId], references: [products.id] }),
}));

export const productMediaRelations = relations(productMedia, ({ one }) => ({
  product: one(products, { fields: [productMedia.productId], references: [products.id] }),
}));

export const productQuestionsRelations = relations(productQuestions, ({ one }) => ({
  product: one(products, { fields: [productQuestions.productId], references: [products.id] }),
}));

export const customersRelations = relations(customers, ({ many }) => ({
  orders: many(orders),
  periods: many(friendPeriods),
  interactions: many(interactions),
  interactionStats: many(interactionStats),
  archiveConversations: many(archiveConversations),
  yearNotes: many(yearNotes),
  yearQuotes: many(yearQuotes),
}));

export const interactionStatsRelations = relations(interactionStats, ({ one }) => ({
  customer: one(customers, { fields: [interactionStats.customerId], references: [customers.id] }),
}));

export const archiveConversationsRelations = relations(archiveConversations, ({ one }) => ({
  customer: one(customers, { fields: [archiveConversations.customerId], references: [customers.id] }),
}));

export const yearNotesRelations = relations(yearNotes, ({ one }) => ({
  customer: one(customers, { fields: [yearNotes.customerId], references: [customers.id] }),
}));

export const yearQuotesRelations = relations(yearQuotes, ({ one }) => ({
  customer: one(customers, { fields: [yearQuotes.customerId], references: [customers.id] }),
}));

export const friendPeriodsRelations = relations(friendPeriods, ({ one }) => ({
  customer: one(customers, { fields: [friendPeriods.customerId], references: [customers.id] }),
}));

export const interactionsRelations = relations(interactions, ({ one }) => ({
  customer: one(customers, { fields: [interactions.customerId], references: [customers.id] }),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  items: many(orderItems),
  payments: many(payments),
  tasks: many(orderTasks),
  drafts: many(orderDrafts),
  signups: many(eventSignups),
}));

export const activityInterestsRelations = relations(activityInterests, ({ one }) => ({
  product: one(products, { fields: [activityInterests.productId], references: [products.id] }),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  product: one(products, { fields: [events.productId], references: [products.id] }),
  signups: many(eventSignups),
}));

export const eventSignupsRelations = relations(eventSignups, ({ one }) => ({
  event: one(events, { fields: [eventSignups.eventId], references: [events.id] }),
  order: one(orders, { fields: [eventSignups.orderId], references: [orders.id] }),
}));

export const orderTasksRelations = relations(orderTasks, ({ one }) => ({
  order: one(orders, { fields: [orderTasks.orderId], references: [orders.id] }),
}));

export const orderDraftsRelations = relations(orderDrafts, ({ one }) => ({
  order: one(orders, { fields: [orderDrafts.orderId], references: [orders.id] }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
  product: one(products, { fields: [orderItems.productId], references: [products.id] }),
  event: one(events, { fields: [orderItems.eventId], references: [events.id] }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  order: one(orders, { fields: [payments.orderId], references: [orders.id] }),
}));

export const testimonialsRelations = relations(testimonials, ({ one }) => ({
  product: one(products, { fields: [testimonials.productId], references: [products.id] }),
  customer: one(customers, { fields: [testimonials.customerId], references: [customers.id] }),
}));

export const deliveriesRelations = relations(deliveries, ({ one }) => ({
  product: one(products, { fields: [deliveries.productId], references: [products.id] }),
  order: one(orders, { fields: [deliveries.orderId], references: [orders.id] }),
}));
