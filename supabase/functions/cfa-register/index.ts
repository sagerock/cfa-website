import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "@supabase/supabase-js";
import { buildWelcomeEmailText, type WelcomePlan, type WelcomeSession } from "./email.ts";
import { hasRequiredBillingAddressFields } from "../_shared/billingCountries.js";
import { isInstitutionCode, sendInstitutionRosterConfirmation } from "../_shared/institutionRosterEmail.ts";
import { buildResidencyEmailText } from "../_shared/residencyEmail.js";
import { MENTOR_TRAINING_2027_WELCOME_LETTER } from "./attachments/mentorTraining2027WelcomeLetter.ts";
import { metaCookieIds, sendMetaPurchase } from "../_shared/metaCapi.ts";
import {
  discountableAmountCents,
  offerBaseAmountCents,
  recordedSeatCount,
  resolveSeatCount,
  seatRange,
} from "../_shared/seatPricing.js";

const CFA_CLIENT_ID = "22500cd6-052a-42ff-a0cb-4f3ba9125dfd";

// One checkout, several programs. The caller names the program in the query
// string (`?program=`); anything unrecognised, including nothing at all, is
// Starlight, which is the only program this function served before 2026-09-12.
//
// `portal` is the real fork: a Starlight registration buys access to the
// learning portal, so it provisions a magic link and sends someone to sign in.
// An in-person residency buys a seat in a room in Keene — there is nothing to
// sign into, so it confirms by email and sends the reader nowhere. A live Zoom
// course with no recordings is the same shape: the reader gets a room and dates.
//
// `locale` is the language the program is sold and taught in, and it decides
// the language of the confirmation email. It is not the buyer's browser
// language: someone who reads English can register for the Spanish course, and
// the receipt should still match the course they will actually sit in.
type ProgramDefinition = {
  key: string;
  platform: string;
  platformId: string;
  title: string;
  chargeDescription: string;
  emailSubject: string;
  portal: boolean;
  locale: string;
  testOfferCodes: Set<string>;
  signedInRedirect: string | null;
  details: string[];
  // Files sent with the in-person confirmation (a director's welcome letter).
  attachments?: Array<{ filename: string; type: string; contentBase64: string }>;
  // A free event (a $0 open house): the confirmation is a plain "you're
  // registered" note with the details, never a receipt. No Meta Purchase and
  // no per-registration staff notice; staff get the scheduled roster updates.
  freeEvent?: boolean;
  // A free event that keeps taking sign-ups after it has happened: from
  // `endsAt` on, the confirmation uses this subject and these details (the
  // recording, no Zoom link) in place of the live-event ones.
  afterEvent?: { endsAt: string; emailSubject: string; details: string[] };
  // Receipt details for particular offers (by code) in place of `details`,
  // e.g. a link-only "online sessions only" place that has no residency.
  offerDetails?: Record<string, string[]>;
};

const PROGRAM_DEFINITIONS: Record<string, ProgramDefinition> = {
  "starlight-rays-2026-2027": {
    key: "starlight-rays-2026-2027",
    platform: "thinkific",
    platformId: "3357450",
    title: "Starlight Rays 2026-2027",
    chargeDescription: "Starlight Rays 2026-2027",
    emailSubject: "Your Starlight Rays registration",
    portal: true,
    locale: "en",
    testOfferCodes: new Set(["individual", "individual-plan"]),
    signedInRedirect: "/learn/sign-in?registered=1",
    details: [],
  },
  "wlcd-october-2026": {
    key: "wlcd-october-2026",
    platform: "native",
    platformId: "wlcd-october-2026",
    title: "the October residency in Keene",
    chargeDescription: "WLCD October Residency 2026",
    emailSubject: "Your October residency registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["residency"]),
    signedInRedirect: null,
    details: [
      "Friday, October 9 through Tuesday, October 13, 2026",
      "Gathering Waters Charter School, Keene, New Hampshire",
      "",
      "The residency runs Friday evening through Tuesday midday. Karen Atkinson will write",
      "with the schedule, lodging and travel details closer to the date.",
    ],
  },
  "biografia-y-arte-social-2026": {
    key: "biografia-y-arte-social-2026",
    platform: "native",
    platformId: "biografia-y-arte-social-2026",
    title: "Biografía y Arte Social 2026",
    // Authorize.Net prints this on the cardholder's statement. Plain ASCII,
    // because accented characters are not reliably rendered there.
    chargeDescription: "Biografia y Arte Social 2026",
    emailSubject: "Tu inscripción a Biografía y Arte Social",
    portal: false,
    locale: "es",
    testOfferCodes: new Set(["curso-completo"]),
    signedInRedirect: null,
    details: [
      "Ocho miércoles, del 7 de octubre al 25 de noviembre de 2026.",
      "De 7:00 a 8:30 pm, hora del Este de EE. UU.",
      "",
      "Nos reunimos por Zoom en esta sala: https://centerforanthroposophy.org/zoomroom2",
      "Guarda este enlace: es el mismo para las ocho sesiones.",
      "",
      "Por el carácter personal del trabajo biográfico, los encuentros no se graban.",
      "Magnolia Ríos escribirá antes de la primera sesión con los materiales que",
      "conviene tener a mano.",
    ],
  },
  // Second Spanish Explorations course, taught by Eduardo Yi (winter 2027).
  // Same shape as Biografía: live Zoom series, Spanish receipt, no sign-in.
  // Offers: $300 at once, or $150 now + $150 a month later on the same card
  // (Milan Daler, 2026-12-02). Room Two (the Biografía room) and recorded
  // sessions per Caitlin Rooney, 2026-12-02.
  "filosofia-de-la-libertad-2027": {
    key: "filosofia-de-la-libertad-2027",
    platform: "native",
    platformId: "filosofia-de-la-libertad-2027",
    title: "La filosofía de la libertad 2027",
    // Statement descriptor: plain ASCII, as above.
    chargeDescription: "Filosofia de la Libertad 2027",
    emailSubject: "Tu inscripción a La filosofía de la libertad",
    portal: false,
    locale: "es",
    testOfferCodes: new Set(["curso-completo", "curso-completo-2-pagos"]),
    signedInRedirect: null,
    details: [
      "Ocho martes, del 19 de enero al 9 de marzo de 2027.",
      "De 7:00 a 8:30 pm, hora del Este de EE. UU.",
      "",
      "Nos reunimos por Zoom en esta sala: https://centerforanthroposophy.org/zoomroom2",
      "Guarda este enlace: es el mismo para las ocho sesiones.",
      "Las sesiones se graban.",
      "",
      "Usaremos el libro La filosofía de la libertad, versión castellana de José Llinás",
      "(ISBN 978-987-9066-12-6), disponible en Amazon. Por favor, lee los capítulos",
      "asignados antes de cada sesión.",
    ],
  },
  // Kairos Institute public course. Same shape as the Spanish course: a live
  // Zoom series, one payment, a confirmation email, no sign-in link. The Zoom
  // link is not known yet, so the receipt says it will come before the first
  // session and promises nothing else.
  "kairos-gloeckler-bridge-2027": {
    key: "kairos-gloeckler-bridge-2027",
    platform: "native",
    platformId: "kairos-gloeckler-bridge-2027",
    title: "The Bridge Lectures with Dr. Michaela Glöckler",
    // Statement descriptor: plain ASCII, as above.
    chargeDescription: "Kairos Bridge Lectures 2027",
    emailSubject: "Your Bridge Lectures registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["series"]),
    signedInRedirect: null,
    details: [
      "Three Sunday seminars, each in two parts:",
      "  Sunday, January 24, 2027",
      "  Sunday, February 14, 2027",
      "  Sunday, February 21, 2027",
      "Morning part 11:00 AM - 12:30 PM EST; afternoon part 1:30 - 3:00 PM EST.",
      "",
      "The seminars are online. The Zoom details will be sent to this email address",
      "before the first session on January 24.",
    ],
  },
  // Kairos supervision of fieldwork: an add-on for students already
  // registered for Kairos 2026-27, $300 per term (moved off Gravity Form 143,
  // 2026-10-16). No sessions or Zoom; the receipt confirms the term.
  "kairos-fieldwork-supervision-2026-27": {
    key: "kairos-fieldwork-supervision-2026-27",
    platform: "native",
    platformId: "kairos-fieldwork-supervision-2026-27",
    title: "Kairos supervision of fieldwork 2026-27",
    chargeDescription: "Kairos Fieldwork Supervision",
    emailSubject: "Your fieldwork supervision registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["fw-fall"]),
    signedInRedirect: null,
    details: [
      "Supervision of fieldwork, Kairos Institute 2026-27.",
      "Fall term: September - January. Spring term: February - July.",
      "",
      "This is an addition to your existing Kairos 2026-27 registration, which is unchanged.",
    ],
  },
  // Kairos seminar series with Dr. James Dyson, four Saturdays from September
  // 26 to November 7, 2026. Moved here mid-series (2026-10-16); the whole
  // series is sold, as on WordPress. Lisl and Karine send the Zoom link.
  "kairos-dyson-mental-health-2026": {
    key: "kairos-dyson-mental-health-2026",
    platform: "native",
    platformId: "kairos-dyson-mental-health-2026",
    title: "The Organic and Psychospiritual Basis of Mental Health with Dr. James Dyson",
    chargeDescription: "Kairos Dyson Seminars 2026",
    emailSubject: "Your Dyson seminars registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["dyson-series"]),
    signedInRedirect: null,
    details: [
      "Four Saturday seminars with Dr. James Dyson, 3:00 - 5:00 PM Eastern:",
      "  Saturday, September 26, 2026",
      "  Saturday, October 24, 2026",
      "  Saturday, October 31, 2026",
      "  Saturday, November 7, 2026",
      "",
      "The seminars are online. The Zoom details will be sent to this email address",
      "before your next session.",
    ],
  },
  // Kairos Emergency Pedagogy Module 2 (Bernd Ruf), in person, Wilton NH,
  // July 2-4, 2027 (Caitlin 2026-11-14). One public program; the optional $45
  // EPWB certificate is its own offer and no discount reduces it
  // (program_offers.discount_exempt_cents). Group code EP2GROUP20 goes by link.
  "kairos-ep-module-2-2027": {
    key: "kairos-ep-module-2-2027",
    platform: "native",
    platformId: "kairos-ep-module-2-2027",
    title: "Emergency Pedagogy Module 2 with Bernd Ruf",
    chargeDescription: "Kairos EP Module 2 2027",
    emailSubject: "Your Module 2 registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["ep2-tuition"]),
    signedInRedirect: null,
    details: [
      "Emergency Pedagogy Module 2 with Bernd Ruf, in person in Wilton, New Hampshire.",
      "  Friday, July 2 - Sunday, July 4, 2027",
      "",
      "The daily schedule and logistics will be sent to this email address before the module.",
      "If you added the EPWB certificate, the Kairos team will ask for your date of birth",
      "separately and arrange the certificate through EPWB after the module.",
    ],
  },
  // Kairos Emergency Pedagogy Module 7 (Bernd Ruf), January 15-16, 2027.
  // Two program keys over the same module: the public price, and the
  // registered Kairos student price ($100 less) on its own unlisted page.
  // Kept apart because a student offer on the public page would be open to
  // anyone; the WordPress forms 137 and 142 were split the same way. Each
  // offer comes with or without the optional $45 EPWB certificate, which no
  // discount reduces (program_offers.discount_exempt_cents).
  "kairos-ep-module-7-2027": {
    key: "kairos-ep-module-7-2027",
    platform: "native",
    platformId: "kairos-ep-module-7-2027",
    title: "Emergency Pedagogy Module 7 with Bernd Ruf",
    chargeDescription: "Kairos EP Module 7 2027",
    emailSubject: "Your Module 7 registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["ep7-tuition"]),
    signedInRedirect: null,
    details: [
      "Emergency Pedagogy Module 7 with Bernd Ruf, online.",
      "  Friday, January 15, 2027, 3:00 - 4:30 PM EST",
      "  Saturday, January 16, 2027, 9:00 AM - 4:00 PM EST",
      "",
      "The Zoom details will be sent to this email address before the module begins.",
      "If you added the EPWB certificate, the Kairos team will ask for your date of birth",
      "separately and order the certificate from EPWB after the module.",
    ],
  },
  "kairos-ep-module-7-2027-students": {
    key: "kairos-ep-module-7-2027-students",
    platform: "native",
    platformId: "kairos-ep-module-7-2027-students",
    title: "Emergency Pedagogy Module 7 with Bernd Ruf (Kairos student rate)",
    chargeDescription: "Kairos EP Module 7 2027",
    emailSubject: "Your Module 7 registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["ep7-student"]),
    signedInRedirect: null,
    details: [
      "Emergency Pedagogy Module 7 with Bernd Ruf, online.",
      "  Friday, January 15, 2027, 3:00 - 4:30 PM EST",
      "  Saturday, January 16, 2027, 9:00 AM - 4:00 PM EST",
      "",
      "The Zoom details will be sent to this email address before the module begins.",
      "If you added the EPWB certificate, the Kairos team will ask for your date of birth",
      "separately and order the certificate from EPWB after the module.",
    ],
  },
  // Ten-month, low-residency certificate program (Karen Atkinson). Online
  // Saturdays plus a summer residency in Wilton, NH; no portal. The session
  // times are not set yet, so the receipt gives dates only and says Karen will
  // write with the rest. Two offers: one payment, or ten monthly payments.
  "mentor-training-2027": {
    key: "mentor-training-2027",
    platform: "native",
    platformId: "mentor-training-2027",
    title: "Mentor Training 2027",
    chargeDescription: "Mentor Training 2027",
    emailSubject: "Your Mentor Training 2027 registration",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["tuition"]),
    signedInRedirect: null,
    details: [
      "Mentor Training Program, January 23 - November 13, 2027.",
      "",
      "Online Saturdays: January 23, February 20, March 13, April 17, May 8,",
      "September 25, October 23 and November 13, 2027.",
      "",
      "In-person residency: Sunday, June 27 - Friday, July 2, 2027, in Wilton, NH.",
      "Travel and lodging for the residency are not included in tuition.",
      "",
      "Karen Atkinson's welcome letter is attached. She will write with the link to the",
      "virtual classroom, the residency details and what to prepare.",
    ],
    attachments: [MENTOR_TRAINING_2027_WELCOME_LETTER],
    // Link-only, arranged one to one by Karen (2026-11-12): no residency.
    offerDetails: {
      "online-only": [
      "Mentor Training Program, online sessions only, January 23 - November 13, 2027.",
      "",
      "Online Saturdays: January 23, February 20, March 13, April 17, May 8,",
      "September 25, October 23 and November 13, 2027.",
      "",
      "This place covers the online sessions and comes with a Letter of Participation.",
      "A summer residency can be added in a later year to complete the Certification.",
      "",
      "Karen Atkinson's welcome letter is attached. She will write with the link to the",
      "virtual classroom and what to prepare.",
    ],
      "online-only-plan": [
      "Mentor Training Program, online sessions only, January 23 - November 13, 2027.",
      "",
      "Online Saturdays: January 23, February 20, March 13, April 17, May 8,",
      "September 25, October 23 and November 13, 2027.",
      "",
      "This place covers the online sessions and comes with a Letter of Participation.",
      "A summer residency can be added in a later year to complete the Certification.",
      "",
      "Karen Atkinson's welcome letter is attached. She will write with the link to the",
      "virtual classroom and what to prepare.",
    ],
    },
  },
  // Free Mentor Training workshop on Zoom, December 9 (Karen Atkinson; Elsy's wording, Karen OK 2026-11-04). The
  // first $0 event on learn.*: one free offer, a confirmation with the joining
  // link, and the marketing opt-in stored on the registration.
  "mentor-training-open-house-2026-12-09": {
    key: "mentor-training-open-house-2026-12-09",
    platform: "native",
    platformId: "mentor-training-open-house-2026-12-09",
    title: "The Art of the Mentoring Conversation, a free Mentor Training workshop",
    chargeDescription: "Mentor Training Workshop",
    emailSubject: "You're registered: The Art of the Mentoring Conversation, Wednesday, December 9",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["open-house"]),
    signedInRedirect: null,
    freeEvent: true,
    details: [
      "The Art of the Mentoring Conversation",
      "Wednesday, December 9, 2026, 7:00 PM Eastern (60 minutes)",
      "Online on Zoom, with Karen Atkinson, Director of Mentor Training",
      "",
      "Join here (the same link works on the night):",
      "https://centerforanthroposophy.org/zoomroom3",
      "",
      "We'll send a reminder the day before and an hour before we begin.",
    ],
  },
  // Free WHiSTEP open house on Zoom room 4 (David Barham, 2026-11-04), right
  // after that day's Starlight Rays talk in the same session. Cedar Oliver
  // presents the talk and stays for the open house (David, 2026-11-09).
  "whistep-open-house-2026-12-12": {
    key: "whistep-open-house-2026-12-12",
    platform: "native",
    platformId: "whistep-open-house-2026-12-12",
    title: "the WHiSTEP Open House",
    chargeDescription: "WHiSTEP Open House",
    emailSubject: "You're registered: WHiSTEP Open House, Saturday, December 12",
    portal: false,
    locale: "en",
    testOfferCodes: new Set(["open-house"]),
    signedInRedirect: null,
    freeEvent: true,
    details: [
      "WHiSTEP Open House",
      "Saturday, December 12, 2026, 4:35 to 5:00 PM Eastern",
      "Online on Zoom, hosted by David Barham, Director of the Waldorf High School Teacher Education Program (WHiSTEP)",
      "",
      "Join here at 4:35 PM Eastern:",
      "https://centerforanthroposophy.org/zoomroom4",
      "",
      "You're welcome to come early: at 3:00 PM Eastern, in the same Zoom room, WHiSTEP faculty member Cedar Oliver presents \"True Equality\": How and Why We Sort Our Students. Cedar is staying for the open house.",
      "",
      "We'll send a reminder the day before and an hour before we begin, and the recording afterward.",
    ],
    // Sign-ups stay open after the event (Caitlin 11/12: social post 62 on Dec 16
    // sends people here for the recording). Late registrants get no Zoom link.
    afterEvent: {
      endsAt: "2026-12-12T17:00:00-05:00",
      emailSubject: "You're registered: WHiSTEP Open House recording",
      details: [
        "WHiSTEP Open House",
        "Held Saturday, December 12, 2026, on Zoom, hosted by David Barham, Director of the Waldorf High School Teacher Education Program (WHiSTEP)",
        "",
        "The open house has already taken place, so there's nothing to join. We'll email you the recording.",
      ],
    },
  },
};
const DEFAULT_PROGRAM_KEY = "starlight-rays-2026-2027";

function resolveProgramDefinition(request: Request): ProgramDefinition {
  let requested = "";
  try {
    requested = new URL(request.url).searchParams.get("program") || "";
  } catch {
    requested = "";
  }
  return PROGRAM_DEFINITIONS[requested] || PROGRAM_DEFINITIONS[DEFAULT_PROGRAM_KEY];
}
// A production test run is armed by a row in payment_test_authorizations, not
// by env secrets. Edge Function secrets only reach a running deployment on
// redeploy, which meant every armed run needed a production deploy of this
// payment function — too high a price for a test, and it left test mode on
// until someone remembered to turn it off. A row instead takes effect at once
// and expires on its own, even if whatever armed it dies.
//
// The row carries its own amount: default $1, raised for a run when the
// merchant fraud filter holds small charges for review. The ceiling is a hard
// stop so an armed row can never authorize a meaningful charge.
const TEST_AMOUNT_FLOOR_CENTS = 100;
const TEST_AMOUNT_CEILING_CENTS = 10000;
const testAmountLabel = (cents: number) => (cents / 100).toFixed(2);
const productionOrigin = "https://learn.centerforanthroposophy.org";
const productionHostname = new URL(productionOrigin).hostname;
const allowedOrigins = new Set([
  productionOrigin,
  "https://cfa-website-bqx.pages.dev",
  "http://localhost:4321",
]);

type JsonRecord = Record<string, unknown>;
// This project does not check generated database types into the public repo.
// deno-lint-ignore no-explicit-any
type AdminClient = any;

function isAllowedOrigin(origin: string | null) {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  try {
    const url = new URL(origin);
    return url.protocol === "https:"
      && url.hostname.endsWith(".cfa-website-bqx.pages.dev");
  } catch {
    return false;
  }
}

function corsHeaders(origin: string | null) {
  return {
    "Access-Control-Allow-Origin": isAllowedOrigin(origin) ? origin! : productionOrigin,
    "Access-Control-Allow-Headers": "apikey, content-type, x-client-info, x-registration-test",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function text(value: unknown, maxLength: number) {
  return value == null ? "" : String(value).trim().slice(0, maxLength);
}

const attributionFields = {
  captured_at: 40,
  landing_path: 500,
  referrer: 500,
  utm_source: 200,
  utm_medium: 200,
  utm_campaign: 300,
  utm_content: 300,
  utm_term: 300,
  fbclid: 500,
  gclid: 500,
  msclkid: 500,
} as const;

function registrationAttribution(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const source = value as JsonRecord;
  const attribution: Record<string, string> = {};
  for (const [key, maxLength] of Object.entries(attributionFields)) {
    const cleaned = text(source[key], maxLength);
    if (cleaned) attribution[key] = cleaned;
  }

  if (attribution.captured_at) {
    const parsed = new Date(attribution.captured_at);
    if (Number.isNaN(parsed.getTime())) delete attribution.captured_at;
    else attribution.captured_at = parsed.toISOString();
  }
  if (attribution.landing_path && !attribution.landing_path.startsWith("/")) {
    delete attribution.landing_path;
  }
  if (attribution.referrer) {
    try {
      const referrer = new URL(attribution.referrer);
      if (!['http:', 'https:'].includes(referrer.protocol)) throw new Error('invalid protocol');
      attribution.referrer = `${referrer.origin}${referrer.pathname}`.slice(0, attributionFields.referrer);
    } catch {
      delete attribution.referrer;
    }
  }
  return attribution;
}

function validEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// Who a group registration is for. The payer is one row like any other, so a
// school can register three colleagues and none of them has to be the buyer.
// Names only — this is a roster, not an account, and nothing here grants access.
function registrationParticipants(value: unknown, seats: number) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, Math.max(1, seats))
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const person = entry as JsonRecord;
      const firstName = text(person.first_name, 100);
      const lastName = text(person.last_name, 100);
      const personEmail = text(person.email, 254).toLowerCase();
      if (!firstName && !lastName) return null;
      return {
        first_name: firstName,
        last_name: lastName,
        email: validEmail(personEmail) ? personEmail : "",
      };
    })
    .filter((person): person is { first_name: string; last_name: string; email: string } =>
      person !== null
    );
}

function validUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function reissueInstitutionRosterLink(
  admin: AdminClient,
  registrationId: string,
  firstName: string,
  email: string,
) {
  const { data: roster, error: rosterError } = await admin
    .from("institution_rosters")
    .select("id, organization, seat_limit")
    .eq("registration_id", registrationId)
    .maybeSingle();
  if (rosterError || !roster) return null;

  const rawToken = crypto.randomUUID().replaceAll("-", "")
    + crypto.randomUUID().replaceAll("-", "");
  const tokenHash = await sha256(rawToken);
  const { error: tokenError } = await admin.from("institution_rosters").update({
    token_hash: tokenHash,
    token_expires_at: "2027-03-31T23:59:59Z",
  }).eq("id", roster.id);
  if (tokenError) return null;

  const url = `${productionOrigin}/register/starlight-rays-2026-2027/roster#${rawToken}`;
  const confirmation = await sendInstitutionRosterConfirmation({
    email,
    firstName,
    organization: roster.organization,
    rosterUrl: url,
    seatLimit: roster.seat_limit,
  });
  await admin.from("institution_rosters").update({
    confirmation_sent_at: confirmation.ok ? new Date().toISOString() : null,
    confirmation_error: confirmation.ok ? null : confirmation.error,
  }).eq("id", roster.id);
  if (confirmation.ok) {
    await admin.from("registrations").update({
      welcome_sent_at: new Date().toISOString(),
    }).eq("id", registrationId);
  }
  return { url, emailSent: confirmation.ok };
}

function authorizeEnvironment() {
  return Deno.env.get("AUTHORIZE_NET_ENVIRONMENT")?.toLowerCase() === "production"
    ? "production"
    : "sandbox";
}

function registrationConfig() {
  const environment = authorizeEnvironment();
  const liveEnabled = Deno.env.get("REGISTRATION_LIVE")?.toLowerCase() === "true";
  const apiLoginId = Deno.env.get("AUTHORIZE_NET_API_LOGIN_ID") || "";
  const transactionKey = Deno.env.get("AUTHORIZE_NET_TRANSACTION_KEY") || "";
  const publicClientKey = Deno.env.get("AUTHORIZE_NET_PUBLIC_CLIENT_KEY") || "";
  const rateLimitSalt = Deno.env.get("REGISTRATION_RATE_LIMIT_SALT") || "";
  const turnstileSiteKey = Deno.env.get("TURNSTILE_SITE_KEY") || "";
  const turnstileConfigured = Boolean(turnstileSiteKey && Deno.env.get("TURNSTILE_SECRET_KEY"));
  const configured = Boolean(apiLoginId && transactionKey && publicClientKey && rateLimitSalt);
  const enabled = configured && turnstileConfigured && environment === "production" && liveEnabled;
  return {
    environment,
    liveEnabled,
    apiLoginId,
    transactionKey,
    publicClientKey,
    rateLimitSalt,
    turnstileSiteKey,
    turnstileConfigured,
    enabled,
  };
}

// Arming lives in the database, service-role only: the caller proves it by
// presenting the token whose SHA-256 digest matches an unused, unexpired row.
// Production only — there is no test path off the production gateway.
async function authorizeProductionTest(
  admin: ReturnType<typeof createClient>,
  token: string,
  environment: string,
): Promise<{ authorized: boolean; amountCents: number }> {
  const denied = { authorized: false, amountCents: TEST_AMOUNT_FLOOR_CENTS };
  if (environment !== "production" || !token) return denied;
  // Deliberately not filtered on `used_at`. The charge consumes the row through
  // cfa_claim_payment_test, which is what actually enforces one use — so
  // requiring an unused row here would make the token stop working the instant
  // it succeeded, and `action: "void_test"` is the fallback for a charge whose
  // automatic void did not land. That fallback has to stay reachable for the
  // few minutes after the charge, which is what the expiry window is for.
  const { data, error } = await admin
    .from("payment_test_authorizations")
    .select("amount_cents")
    .eq("token_hash", await sha256(token))
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error || !data) return denied;
  const requested = Number(data.amount_cents) || TEST_AMOUNT_FLOOR_CENTS;
  return {
    authorized: true,
    amountCents: Math.min(
      TEST_AMOUNT_CEILING_CENTS,
      Math.max(TEST_AMOUNT_FLOOR_CENTS, requested),
    ),
  };
}

function authorizeEndpoint(environment: string) {
  return environment === "production"
    ? "https://api.authorize.net/xml/v1/request.api"
    : "https://apitest.authorize.net/xml/v1/request.api";
}

function acceptScript(environment: string) {
  return environment === "production"
    ? "https://js.authorize.net/v3/AcceptUI.js"
    : "https://jstest.authorize.net/v3/AcceptUI.js";
}

async function discoverPublicClientKey(config: ReturnType<typeof registrationConfig>) {
  if (!config.apiLoginId || !config.transactionKey) return { valid: false, publicClientKey: "" };
  try {
    const response = await fetch(authorizeEndpoint(config.environment), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        getMerchantDetailsRequest: {
          merchantAuthentication: {
            name: config.apiLoginId,
            transactionKey: config.transactionKey,
          },
        },
      }),
    });
    const responseText = (await response.text()).replace(/^\uFEFF/, "");
    const payload = JSON.parse(responseText) as JsonRecord;
    const messages = payload.messages as JsonRecord | undefined;
    return {
      valid: response.ok && messages?.resultCode === "Ok",
      publicClientKey: text(payload.publicClientKey, 200),
    };
  } catch {
    return { valid: false, publicClientKey: "" };
  }
}

function authorizeSummary(payload: JsonRecord) {
  const transaction = payload.transactionResponse as JsonRecord | undefined;
  const message = Array.isArray(transaction?.messages)
    ? transaction.messages[0] as JsonRecord | undefined
    : undefined;
  const error = Array.isArray(transaction?.errors)
    ? transaction.errors[0] as JsonRecord | undefined
    : undefined;
  const messages = payload.messages as JsonRecord | undefined;
  const topMessage = Array.isArray(messages?.message)
    ? messages.message[0] as JsonRecord | undefined
    : undefined;
  return {
    response_code: text(transaction?.responseCode, 10),
    auth_code: text(transaction?.authCode, 30),
    avs_result_code: text(transaction?.avsResultCode, 10),
    cvv_result_code: text(transaction?.cvvResultCode, 10),
    account_number: text(transaction?.accountNumber, 30),
    account_type: text(transaction?.accountType, 30),
    code: text(message?.code || error?.errorCode || topMessage?.code, 40),
    description: text(message?.description || error?.errorText || topMessage?.text, 300),
  };
}

async function voidAuthorizeTransaction(
  config: ReturnType<typeof registrationConfig>,
  transactionId: string,
) {
  try {
    const response = await fetch(authorizeEndpoint(config.environment), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        createTransactionRequest: {
          merchantAuthentication: {
            name: config.apiLoginId,
            transactionKey: config.transactionKey,
          },
          transactionRequest: {
            transactionType: "voidTransaction",
            refTransId: transactionId,
          },
        },
      }),
    });
    const responseText = (await response.text()).replace(/^\uFEFF/, "");
    const payload = JSON.parse(responseText) as JsonRecord;
    const transaction = payload.transactionResponse as JsonRecord | undefined;
    const messages = payload.messages as JsonRecord | undefined;
    return {
      approved: response.ok
        && messages?.resultCode === "Ok"
        && transaction?.responseCode === "1",
      summary: authorizeSummary(payload),
    };
  } catch {
    return {
      approved: false,
      summary: { code: "void_response_unknown", description: "The void response could not be confirmed." },
    };
  }
}

async function getAuthorizeTransactionStatus(
  config: ReturnType<typeof registrationConfig>,
  transactionId: string,
) {
  try {
    const response = await fetch(authorizeEndpoint(config.environment), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        getTransactionDetailsRequest: {
          merchantAuthentication: {
            name: config.apiLoginId,
            transactionKey: config.transactionKey,
          },
          transId: transactionId,
        },
      }),
    });
    const responseText = (await response.text()).replace(/^\uFEFF/, "");
    const payload = JSON.parse(responseText) as JsonRecord;
    const transaction = payload.transaction as JsonRecord | undefined;
    return text(transaction?.transactionStatus, 80);
  } catch {
    return "";
  }
}

async function voidIsConfirmed(
  config: ReturnType<typeof registrationConfig>,
  transactionId: string,
) {
  const voidResult = await voidAuthorizeTransaction(config, transactionId);
  if (voidResult.approved) return { confirmed: true, summary: voidResult.summary };
  const transactionStatus = await getAuthorizeTransactionStatus(config, transactionId);
  return {
    confirmed: transactionStatus === "voided",
    summary: {
      ...voidResult.summary,
      transaction_status: transactionStatus || "unknown",
    },
  };
}

// ---- Payment plans (CIM profile + ARB schedule) ------------------------------
//
// A plan offer charges installment 1 with the Accept.js nonce exactly like a
// one-time purchase, builds a customer payment profile from that transaction,
// then schedules the remaining installments as an ARB subscription on it.
// Authorize.Net's JSON API is XML underneath: object key order is significant
// and must follow the schema, which is why these builders spell out fields in
// order rather than spreading.

type PlanContext = {
  id: string;
  customerProfileId: string;
  paymentProfileId: string;
  subscriptionId: string;
};

type GatewayMessage = { code: string; description: string };

function formatMoney(cents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10);
}

// Same calendar day N months out, clamped to the last day of shorter months
// (a January 31 purchase bills February 28, then March 31 as ARB does).
function addMonthsClamped(date: Date, months: number) {
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return target;
}

async function authorizeApiRequest(
  config: ReturnType<typeof registrationConfig>,
  body: JsonRecord,
): Promise<JsonRecord | null> {
  try {
    const response = await fetch(authorizeEndpoint(config.environment), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const responseText = (await response.text()).replace(/^\uFEFF/, "");
    return JSON.parse(responseText) as JsonRecord;
  } catch {
    return null;
  }
}

function gatewayMessage(payload: JsonRecord | null): GatewayMessage & { ok: boolean } {
  const messages = payload?.messages as JsonRecord | undefined;
  const first = Array.isArray(messages?.message) ? messages.message[0] as JsonRecord | undefined : undefined;
  return {
    ok: messages?.resultCode === "Ok",
    code: text(first?.code, 40) || (payload ? "" : "gateway_unreachable"),
    description: text(first?.text, 300) || (payload ? "" : "The gateway could not be reached."),
  };
}

async function createCustomerProfileFromTransaction(
  config: ReturnType<typeof registrationConfig>,
  input: { refId: string; transactionId: string; email: string },
) {
  const payload = await authorizeApiRequest(config, {
    createCustomerProfileFromTransactionRequest: {
      merchantAuthentication: {
        name: config.apiLoginId,
        transactionKey: config.transactionKey,
      },
      transId: input.transactionId,
      customer: {
        merchantCustomerId: input.refId,
        description: "Starlight Rays 2026-2027 payment plan",
        email: input.email,
      },
    },
  });
  const message = gatewayMessage(payload);
  const customerProfileId = text(payload?.customerProfileId, 40);
  const idList = payload?.customerPaymentProfileIdList;
  const paymentProfileId = Array.isArray(idList) ? text(idList[0], 40) : "";
  return {
    ok: message.ok && Boolean(customerProfileId && paymentProfileId),
    customerProfileId,
    paymentProfileId,
    message: { code: message.code, description: message.description },
  };
}

// 18 s of waits on top of the extra ARB calls; each call is as unbounded as
// every other gateway call here (no per-call timeout, so a slow success is
// still recorded as a success).
const ARB_PROFILE_RETRY_WAITS_MS = [3000, 6000, 9000];
const ARB_MAYBE_CREATED = "The gateway stopped answering; a subscription may already exist for this "
  + "customer profile. Check Authorize.Net before creating one.";

async function createInstallmentSubscription(
  config: ReturnType<typeof registrationConfig>,
  input: {
    refId: string;
    customerProfileId: string;
    paymentProfileId: string;
    amountCents: number;
    occurrences: number;
    startDate: string;
    invoiceNumber: string;
    description: string;
    name: string;
  },
) {
  // A customer profile built from a transaction can take a few seconds to be
  // visible to ARB; until then ARBCreateSubscription answers E00040 "The
  // record cannot be found". Every plan sold from 2026-10-29 to 2026-12-03 hit
  // this and Milan built the subscriptions by hand. E00040 means nothing was
  // created, so retrying on that code alone can never make a duplicate.
  const request = {
    ARBCreateSubscriptionRequest: {
      merchantAuthentication: {
        name: config.apiLoginId,
        transactionKey: config.transactionKey,
      },
      refId: input.refId,
      subscription: {
        // Authorize.Net caps a subscription name at 50 characters.
        name: input.name.slice(0, 50),
        paymentSchedule: {
          interval: { length: "1", unit: "months" },
          startDate: input.startDate,
          totalOccurrences: String(input.occurrences),
        },
        amount: (input.amountCents / 100).toFixed(2),
        // Schema order: order precedes profile (E00003 otherwise).
        order: { invoiceNumber: input.invoiceNumber, description: input.description },
        profile: {
          customerProfileId: input.customerProfileId,
          customerPaymentProfileId: input.paymentProfileId,
        },
      },
    },
  };
  let payload = await authorizeApiRequest(config, request);
  let message = gatewayMessage(payload);
  if (message.code === "gateway_unreachable") message = { ...message, description: ARB_MAYBE_CREATED };
  for (const waitMs of ARB_PROFILE_RETRY_WAITS_MS) {
    if (message.ok || message.code !== "E00040") break;
    console.warn("arb_profile_not_ready_retrying", JSON.stringify({ ref_id: input.refId, wait_ms: waitMs }));
    await new Promise((resolve) => setTimeout(resolve, waitMs));
    payload = await authorizeApiRequest(config, request);
    message = gatewayMessage(payload);
    if (message.code === "gateway_unreachable") {
      // The call may have reached Authorize.Net and created the subscription
      // before the response was lost. Say so, so the office looks before
      // building one by hand (two subscriptions would bill twice).
      message = { ...message, description: ARB_MAYBE_CREATED };
      break;
    }
  }
  const subscriptionId = text(payload?.subscriptionId, 40);
  return {
    ok: message.ok && Boolean(subscriptionId),
    subscriptionId,
    message: { code: message.code, description: message.description },
  };
}

async function cancelInstallmentSubscription(
  config: ReturnType<typeof registrationConfig>,
  subscriptionId: string,
) {
  const payload = await authorizeApiRequest(config, {
    ARBCancelSubscriptionRequest: {
      merchantAuthentication: {
        name: config.apiLoginId,
        transactionKey: config.transactionKey,
      },
      subscriptionId,
    },
  });
  return gatewayMessage(payload).ok;
}

async function deleteCustomerProfile(
  config: ReturnType<typeof registrationConfig>,
  customerProfileId: string,
) {
  const payload = await authorizeApiRequest(config, {
    deleteCustomerProfileRequest: {
      merchantAuthentication: {
        name: config.apiLoginId,
        transactionKey: config.transactionKey,
      },
      customerProfileId,
    },
  });
  return gatewayMessage(payload).ok;
}

async function verifyTurnstile(token: string, remoteIp: string) {
  const secret = Deno.env.get("TURNSTILE_SECRET_KEY") || "";
  if (!secret) return false;
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({ secret, response: token, remoteip: remoteIp }),
    });
    if (!response.ok) return false;
    const result = await response.json() as {
      success?: boolean;
      hostname?: string;
      action?: string;
      "error-codes"?: string[];
    };
    const verified = result.success === true
      && result.hostname === productionHostname
      && result.action === "registration";
    if (!verified) {
      console.error("turnstile_verification_failed", JSON.stringify({
        success: result.success,
        hostname: result.hostname,
        action: result.action,
        error_codes: result["error-codes"],
      }));
    }
    return verified;
  } catch {
    return false;
  }
}

function parseFrom(value: string) {
  const match = value.match(/^(.*)<(.+)>$/);
  return match
    ? { name: match[1].trim(), email: match[2].trim() }
    : { email: value.trim() };
}

async function sendWelcomeEmail(input: {
  email: string;
  firstName: string;
  offerName: string;
  amountCents: number;
  transactionId: string;
  signInLink: string;
  sessions: WelcomeSession[];
  plan?: WelcomePlan | null;
}) {
  const key = Deno.env.get("SENDGRID_API_KEY") || "";
  if (!key) return false;
  const from = Deno.env.get("REGISTRATION_FROM")
    || "Center for Anthroposophy <no-reply@centerforanthroposophy.org>";
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(input.amountCents / 100);
  const emailText = buildWelcomeEmailText({
    firstName: input.firstName,
    offerName: input.offerName,
    amount,
    transactionId: input.transactionId,
    signInLink: input.signInLink,
    sessions: input.sessions,
    plan: input.plan ?? null,
  });
  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: input.email }] }],
      from: parseFrom(from),
      reply_to: { email: "office@centerforanthroposophy.org", name: "Center for Anthroposophy" },
      subject: "Your Starlight Rays registration",
      content: [{ type: "text/plain", value: emailText }],
      tracking_settings: { click_tracking: { enable: false, enable_text: false } },
    }),
  });
  return response.ok;
}

// Confirmation for a free event: no amount, transaction or refund policy.
async function sendFreeEventEmail(input: {
  email: string;
  firstName: string;
  program: ProgramDefinition;
}) {
  const key = Deno.env.get("SENDGRID_API_KEY") || "";
  if (!key) return false;
  const from = Deno.env.get("REGISTRATION_FROM")
    || "Center for Anthroposophy <no-reply@centerforanthroposophy.org>";
  const after = input.program.afterEvent;
  const isAfter = Boolean(after && Date.now() >= Date.parse(after.endsAt));
  const details = isAfter ? after!.details : input.program.details;
  const subject = isAfter ? after!.emailSubject : input.program.emailSubject;
  const emailText = [
    `Dear ${input.firstName},`,
    "",
    `You're registered for ${input.program.title}. It's free; there is nothing to pay.`,
    "",
    ...details,
    "",
    "Questions? Reply to this email or write to office@centerforanthroposophy.org.",
    "",
    "Warmly,",
    "Center for Anthroposophy",
  ].join("\n");
  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: input.email }] }],
      from: parseFrom(from),
      reply_to: { email: "office@centerforanthroposophy.org", name: "Center for Anthroposophy" },
      subject,
      content: [{ type: "text/plain", value: emailText }],
      tracking_settings: { click_tracking: { enable: false, enable_text: false } },
    }),
  });
  return response.ok;
}

// Confirmation for a program someone attends in person. Same shape as the
// welcome email, minus the portal: dates and place instead of a sign-in link.
async function sendResidencyEmail(input: {
  email: string;
  firstName: string;
  program: ProgramDefinition;
  offerName: string;
  amountCents: number;
  transactionId: string;
  seats: number;
  participants: Array<{ first_name: string; last_name: string; email: string }>;
  plan: WelcomePlan | null;
}) {
  const key = Deno.env.get("SENDGRID_API_KEY") || "";
  if (!key) return false;
  const from = Deno.env.get("REGISTRATION_FROM")
    || "Center for Anthroposophy <no-reply@centerforanthroposophy.org>";
  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(input.amountCents / 100);
  const emailText = buildResidencyEmailText({
    firstName: input.firstName,
    programTitle: input.program.title,
    offerName: input.offerName,
    amount,
    transactionId: input.transactionId,
    seats: input.seats,
    participants: input.participants,
    details: input.program.details,
    plan: input.plan,
    locale: input.program.locale,
    cancellationUrl: "https://learn.centerforanthroposophy.org/policies/cancellation/",
    contactEmail: "office@centerforanthroposophy.org",
  });
  const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      personalizations: [{ to: [{ email: input.email }] }],
      from: parseFrom(from),
      reply_to: { email: "office@centerforanthroposophy.org", name: "Center for Anthroposophy" },
      subject: input.program.emailSubject,
      content: [{ type: "text/plain", value: emailText }],
      ...(input.program.attachments?.length
        ? {
          attachments: input.program.attachments.map((file) => ({
            content: file.contentBase64,
            filename: file.filename,
            type: file.type,
            disposition: "attachment",
          })),
        }
        : {}),
      tracking_settings: { click_tracking: { enable: false, enable_text: false } },
    }),
  });
  return response.ok;
}

// Money problems must reach a person. Plan scheduling failures go to the CfA
// office (override with PLAN_ALERT_EMAIL); delivery failure is logged, never
// surfaced to the registrant, who has already paid and been granted access.
async function sendOpsAlert(subject: string, body: string) {
  const key = Deno.env.get("SENDGRID_API_KEY") || "";
  if (!key) return false;
  const from = Deno.env.get("REGISTRATION_FROM")
    || "Center for Anthroposophy <no-reply@centerforanthroposophy.org>";
  const to = Deno.env.get("PLAN_ALERT_EMAIL") || "office@centerforanthroposophy.org";
  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: to }] }],
        from: parseFrom(from),
        subject: `[Starlight registration] ${subject}`,
        content: [{ type: "text/plain", value: body }],
        tracking_settings: { click_tracking: { enable: false, enable_text: false } },
      }),
    });
    if (!response.ok) console.error("ops_alert_failed", response.status);
    return response.ok;
  } catch {
    console.error("ops_alert_failed", "network");
    return false;
  }
}

// Staff notice: one plain email to the people who run a program, every time
// somebody registers for it. Milan asked for this on 2026-09-17 — until now a
// registration was visible only to the registrant and in the database.
//
// Recipients live in the environment, never in this public repo.
// REGISTRATION_NOTIFY_EMAILS is the default list;
// REGISTRATION_NOTIFY_EMAILS_<PROGRAM_KEY> (upper case, non-alphanumerics to
// underscores) overrides it for one program, so the Spanish course can reach
// Deborah without sending her every Starlight registration.
function notifyRecipients(program: ProgramDefinition): string[] {
  const suffix = program.key.toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  const raw = Deno.env.get(`REGISTRATION_NOTIFY_EMAILS_${suffix}`)
    ?? Deno.env.get("REGISTRATION_NOTIFY_EMAILS")
    ?? "";
  const seen = new Set<string>();
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => validEmail(value))
    .filter((value) => {
      const key = value.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

// Tuition and discount are stated separately on purpose: CfA tracks tuition
// income apart from scholarship and exchange-rate discounts.
async function sendRegistrationNotice(input: {
  program: ProgramDefinition;
  offerName: string;
  firstName: string;
  lastName: string;
  email: string;
  organization: string;
  seats?: number;
  listAmountCents: number;
  discountCents: number;
  chargeAmountCents: number;
  couponCode: string | null;
  automaticDiscountCode: string | null;
  automaticDiscountLabel: string | null;
  plan: WelcomePlan | null;
  transactionId: string;
  registrationId: string;
}) {
  const recipients = notifyRecipients(input.program);
  if (!recipients.length) return false;
  const key = Deno.env.get("SENDGRID_API_KEY") || "";
  if (!key) return false;
  const from = Deno.env.get("REGISTRATION_FROM")
    || "Center for Anthroposophy <no-reply@centerforanthroposophy.org>";
  const discountLine = input.couponCode
    ? `Discount: ${formatMoney(input.discountCents)} (coupon ${input.couponCode})`
    : input.automaticDiscountCode
    ? `Discount: ${formatMoney(input.discountCents)} (${
      input.automaticDiscountLabel || input.automaticDiscountCode
    }, applied automatically)`
    : "Discount: none";
  const paymentLine = input.plan && input.plan.installmentCount > 1
    ? `Payment: ${input.plan.installmentCount} payments — ${input.plan.firstAmount} now, then ${input.plan.installmentAmount} on ${input.plan.nextChargeOn}${
      input.plan.scheduled ? "" : " (the scheduled payments need a look — an alert went to the office)"
    }`
    : "Payment: paid in full";
  const lines = [
    `${input.firstName} ${input.lastName} registered for ${input.program.title}.`,
    "",
    `Email: ${input.email}`,
    input.organization ? `Organization: ${input.organization}` : "",
    (input.seats ?? 1) > 1 ? `Seats: ${input.seats}` : "",
    `Option: ${input.offerName}`,
    "",
    `Tuition: ${formatMoney(input.listAmountCents)}`,
    discountLine,
    `Charged: ${formatMoney(input.chargeAmountCents)}`,
    paymentLine,
    "",
    `Registered: ${new Date().toISOString()}`,
    `Transaction: ${input.transactionId}`,
    `Registration: ${input.registrationId}`,
    "",
    "Nothing is needed from you. This is a notice, not a task.",
    "",
    "Jax, Sage's assistant",
  ].filter((line) => line !== "");
  try {
    const response = await fetch("https://api.sendgrid.com/v3/mail/send", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        personalizations: [{ to: recipients.map((email) => ({ email })) }],
        from: parseFrom(from),
        reply_to: { email: "office@centerforanthroposophy.org", name: "Center for Anthroposophy" },
        subject: `New registration — ${input.program.title} — ${input.firstName} ${input.lastName}`,
        content: [{ type: "text/plain", value: lines.join("\n") }],
        tracking_settings: { click_tracking: { enable: false, enable_text: false } },
      }),
    });
    if (!response.ok) console.error("registration_notice_failed", response.status);
    return response.ok;
  } catch {
    console.error("registration_notice_failed", "network");
    return false;
  }
}

Deno.serve(async (request: Request) => {
  const origin = request.headers.get("Origin");
  const programDefinition = resolveProgramDefinition(request);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (!isAllowedOrigin(origin)) return json({ error: "origin_not_allowed" }, 403, origin);
  if (!['GET', 'POST'].includes(request.method)) {
    return json({ error: "method_not_allowed" }, 405, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) return json({ error: "server_configuration" }, 500, origin);
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: program, error: programError } = await admin
    .from("programs")
    .select("id, name, client_id")
    .eq("client_id", CFA_CLIENT_ID)
    .eq("platform", programDefinition.platform)
    .eq("platform_id", programDefinition.platformId)
    .maybeSingle();
  if (programError || !program) return json({ error: "program_unavailable" }, 503, origin);

  const now = new Date().toISOString();
  const { data: offers, error: offerError } = await admin
    .from("program_offers")
    .select("id, code, name, description, amount_cents, discount_exempt_cents, currency, seat_count, access_scope, installment_count, per_seat, min_seats, max_seats")
    .eq("client_id", CFA_CLIENT_ID)
    .eq("program_id", program.id)
    .eq("active", true)
    .or(`starts_at.is.null,starts_at.lte.${now}`)
    .or(`ends_at.is.null,ends_at.gt.${now}`)
    .order("amount_cents");
  if (offerError) return json({ error: "offers_unavailable" }, 503, origin);

  const offerIds = (offers || []).map((offer) => offer.id);
  const { data: offerSessionRows, error: offerSessionError } = offerIds.length
    ? await admin
      .from("program_offer_sessions")
      .select("offer_id, session_id")
      .in("offer_id", offerIds)
    : { data: [], error: null };
  const sessionIds = [...new Set((offerSessionRows || []).map((row) => row.session_id))];
  const { data: includedSessions, error: includedSessionError } = sessionIds.length
    ? await admin
      .from("cfa_learn_sessions")
      .select("id, slug, presenter, title, starts_at, ends_at, zoom_url")
      .in("id", sessionIds)
    : { data: [], error: null };
  if (offerSessionError || includedSessionError) {
    return json({ error: "offer_sessions_unavailable" }, 503, origin);
  }
  const sessionById = new Map((includedSessions || []).map((session) => [session.id, session]));
  // Signature series offers (access_scope 'all') come first so the full series is the default
  // selection; single sessions and the bundle follow. Price order is kept within each group.
  // Requested by Elsy Ayoub 2026-08-26.
  const groupRank = (offer: { access_scope?: string | null }) => (offer.access_scope === "all" ? 0 : 1);
  // A payment plan sorts directly after the one-time offer it splits.
  const orderedOffers = [...(offers || [])].sort((a, b) =>
    groupRank(a) - groupRank(b)
    || a.amount_cents - b.amount_cents
    || (a.installment_count ?? 1) - (b.installment_count ?? 1)
  );
  const offersWithSessions = orderedOffers.map((offer) => ({
    ...offer,
    included_sessions: (offerSessionRows || [])
      .filter((row) => row.offer_id === offer.id)
      .map((row) => sessionById.get(row.session_id))
      .filter(Boolean)
      .sort((a, b) => String(a!.starts_at).localeCompare(String(b!.starts_at)))
      .map((session) => ({
        id: session!.id,
        slug: session!.slug,
        presenter: session!.presenter,
        title: session!.title,
        starts_at: session!.starts_at,
        ends_at: session!.ends_at,
      })),
  }));

  const { data: automaticDiscountRows, error: automaticDiscountError } = await admin
    .from("automatic_discounts")
    .select("id, code, label, country_code, percent_off, starts_at, ends_at")
    .eq("client_id", CFA_CLIENT_ID)
    .eq("active", true);
  if (automaticDiscountError) return json({ error: "pricing_unavailable" }, 503, origin);
  const pricingNowMs = Date.now();
  const automaticDiscounts = (automaticDiscountRows || []).filter((rule) =>
    (!rule.starts_at || new Date(rule.starts_at).getTime() <= pricingNowMs)
    && (!rule.ends_at || new Date(rule.ends_at).getTime() > pricingNowMs)
  );

  const config = registrationConfig();
  const headerTestToken = request.headers.get("X-Registration-Test") || "";
  const headerTest = await authorizeProductionTest(
    admin,
    headerTestToken,
    config.environment,
  );
  const headerTestAuthorized = headerTest.authorized;
  if (request.method === "GET") {
    const discovered = !config.publicClientKey
      ? await discoverPublicClientKey(config)
      : { valid: true, publicClientKey: config.publicClientKey };
    const paymentAvailable = (config.enabled && origin === productionOrigin) || headerTestAuthorized;
    const responseOffers = headerTestAuthorized
      ? offersWithSessions
        .filter((offer) => programDefinition.testOfferCodes.has(offer.code))
        .map((offer) => ({
          ...offer,
          name: (offer.installment_count ?? 1) > 1
            ? "Authorized production integration test (payment plan)"
            : "Authorized production integration test",
          description: (offer.installment_count ?? 1) > 1
            ? `$${testAmountLabel(headerTest.amountCents)} split ${offer.installment_count} ways: first installment charged and voided, schedule created and cancelled, stored card deleted.`
            : `$${testAmountLabel(headerTest.amountCents)} charge followed by an immediate automatic void.`,
          amount_cents: headerTest.amountCents,
        }))
      : offersWithSessions;
    const couponParam = text(new URL(request.url).searchParams.get("coupon") || "", 40).trim().toUpperCase();
    let couponInfo: JsonRecord | null = null;
    if (couponParam) {
      const { data: couponRow } = await admin
        .from("program_coupons")
        .select("code, percent_off, offer_codes, active, starts_at, ends_at, max_uses, use_count")
        .eq("client_id", CFA_CLIENT_ID)
        .eq("program_id", program.id)
        .eq("code", couponParam)
        .maybeSingle();
      const nowMs = Date.now();
      const couponUsable = couponRow
        && couponRow.active
        && (!couponRow.starts_at || new Date(couponRow.starts_at).getTime() <= nowMs)
        && (!couponRow.ends_at || new Date(couponRow.ends_at).getTime() > nowMs)
        && (couponRow.max_uses === null || couponRow.use_count < couponRow.max_uses);
      couponInfo = couponUsable
        ? {
          code: couponRow.code,
          percent_off: couponRow.percent_off,
          // Empty means every option; otherwise only these offer codes.
          offer_codes: couponRow.offer_codes ?? [],
          valid: true,
        }
        : { code: couponParam, valid: false };
    }
    return json({
      program: { name: program.name },
      offers: responseOffers,
      automatic_discounts: headerTestAuthorized
        ? []
        : automaticDiscounts.map((rule) => ({
          code: rule.code,
          label: rule.label,
          country_code: rule.country_code,
          percent_off: rule.percent_off,
        })),
      coupon: couponInfo,
      payment: {
        available: paymentAvailable,
        environment: config.environment,
        credentials_valid: discovered.valid,
        test_mode: headerTestAuthorized,
        api_login_id: paymentAvailable ? config.apiLoginId : null,
        public_client_key: paymentAvailable ? discovered.publicClientKey || null : null,
        accept_script: acceptScript(config.environment),
      },
      turnstile_site_key: config.liveEnabled ? config.turnstileSiteKey || null : null,
      turnstile_configured: config.turnstileConfigured,
    }, 200, origin);
  }

  let body: JsonRecord;
  try {
    body = await request.json() as JsonRecord;
  } catch {
    return json({ error: "invalid_request" }, 400, origin);
  }
  const bodyTestToken = text(body.test_token, 200);
  const bodyTest = await authorizeProductionTest(
    admin,
    bodyTestToken,
    config.environment,
  );
  const testAuthorized = bodyTest.authorized;
  if (!testAuthorized && origin !== productionOrigin) {
    return json({ error: "payment_origin_not_allowed" }, 403, origin);
  }
  if (!config.enabled && !testAuthorized) {
    return json({ error: "registration_not_configured" }, 503, origin);
  }

  if (body.action === "void_test") {
    if (!testAuthorized) return json({ error: "test_authorization_required" }, 403, origin);
    const registrationId = text(body.registration_id, 36);
    if (!validUuid(registrationId)) return json({ error: "invalid_registration" }, 400, origin);
    const { data: testRegistration, error: testRegistrationError } = await admin
      .from("registrations")
      .select("id, is_test, status, gateway_transaction_id")
      .eq("id", registrationId)
      .maybeSingle();
    if (testRegistrationError || !testRegistration?.is_test) {
      return json({ error: "test_registration_not_found" }, 404, origin);
    }
    if (testRegistration.status === "voided") {
      return json({ ok: true, test_mode: true, voided: true, registration_id: registrationId }, 200, origin);
    }
    if (!testRegistration.gateway_transaction_id) {
      return json({ error: "test_transaction_not_recorded" }, 409, origin);
    }
    const voidResult = await voidIsConfirmed(config, testRegistration.gateway_transaction_id);
    if (!voidResult.confirmed) {
      return json({ error: "void_pending", registration_id: registrationId }, 202, origin);
    }
    const { error: cleanupError } = await admin.rpc("cfa_void_test_registration", {
      requested_registration_id: registrationId,
      requested_void_response: voidResult.summary,
    });
    if (cleanupError) return json({ error: "void_cleanup_pending", registration_id: registrationId }, 202, origin);
    return json({ ok: true, test_mode: true, voided: true, registration_id: registrationId }, 200, origin);
  }

  if (text(body.company, 100)) return json({ ok: true }, 200, origin);

  const idempotencyKey = text(body.idempotency_key, 36);
  const offerCode = text(body.offer_code, 60);
  const firstName = text(body.first_name, 100);
  const lastName = text(body.last_name, 100);
  const email = text(body.email, 254).toLowerCase();
  const phone = text(body.phone, 50);
  const organization = text(body.organization, 200);
  const marketingOptIn = body.marketing_opt_in === true;
  const termsAccepted = body.terms_accepted === true;
  const attribution = registrationAttribution(body.attribution);
  const billing = body.billing_address && typeof body.billing_address === "object"
    ? body.billing_address as JsonRecord
    : {};
  const billingAddress = {
    address: text(billing.address, 200),
    city: text(billing.city, 100),
    state: text(billing.state, 100),
    zip: text(billing.zip, 30),
    country: text(billing.country, 2).toUpperCase(),
  };
  const opaqueData = body.opaque_data && typeof body.opaque_data === "object"
    ? body.opaque_data as JsonRecord
    : {};
  const dataDescriptor = text(opaqueData.dataDescriptor, 100);
  const dataValue = text(opaqueData.dataValue, 4096);

  if (!validUuid(idempotencyKey) || !offerCode || !firstName || !lastName || !validEmail(email) || !termsAccepted) {
    return json({ error: "invalid_registration_details" }, 400, origin);
  }
  if (isInstitutionCode(offerCode) && !organization) {
    return json({ error: "organization_required" }, 400, origin);
  }

  const remoteIp = text(request.headers.get("CF-Connecting-IP") || "unknown", 100);
  const meta = body.meta && typeof body.meta === "object" && !Array.isArray(body.meta)
    ? body.meta as JsonRecord
    : {};
  const metaIds = metaCookieIds(meta, attribution.fbclid, attribution.captured_at);
  const metaSourceUrl = (() => {
    try {
      const url = new URL(text(meta.source_url, 500));
      return url.protocol === "https:" ? `${url.origin}${url.pathname}` : "";
    } catch {
      return "";
    }
  })() || origin || "https://learn.centerforanthroposophy.org/";
  // Server-side twin of the browser Purchase; same event id so Meta dedupes.
  const reportMetaPurchase = (registrationId: string, amountCents: number, offerName: string) =>
    testAuthorized ? Promise.resolve() : sendMetaPurchase({
      eventId: `purchase-${registrationId}`,
      sourceUrl: metaSourceUrl,
      email,
      phone,
      firstName,
      lastName,
      city: billingAddress.city,
      state: billingAddress.state,
      zip: billingAddress.zip,
      country: billingAddress.country,
      clientIp: remoteIp,
      userAgent: text(request.headers.get("User-Agent"), 500),
      fbp: metaIds.fbp,
      fbc: metaIds.fbc,
      valueCents: amountCents,
      contentName: `${programDefinition.title}: ${offerName}`,
      contentId: offerCode,
    });
  if (config.liveEnabled && !testAuthorized) {
    const turnstileToken = text(body.turnstile_token, 2048);
    if (!turnstileToken || !(await verifyTurnstile(turnstileToken, remoteIp))) {
      return json({ error: "verification_failed" }, 400, origin);
    }
  }

  const ipHash = await sha256(`${config.rateLimitSalt}:${remoteIp}`);
  const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const [emailRate, ipRate] = await Promise.all([
    admin.from("registrations").select("id", { count: "exact", head: true })
      .eq("client_id", CFA_CLIENT_ID).eq("email", email).gte("created_at", cutoff),
    admin.from("registrations").select("id", { count: "exact", head: true })
      .eq("client_id", CFA_CLIENT_ID).eq("ip_hash", ipHash).gte("created_at", cutoff),
  ]);
  if ((emailRate.count || 0) >= 5 || (ipRate.count || 0) >= 10) {
    return json({ error: "too_many_attempts" }, 429, origin);
  }

  const requestOffers = testAuthorized
    ? offersWithSessions
      .filter((offer) => programDefinition.testOfferCodes.has(offer.code))
      // The production test is a single charge, so it never multiplies by seats.
      .map((offer) => ({
        ...offer,
        amount_cents: bodyTest.amountCents,
        per_seat: false,
      }))
    : offersWithSessions;
  const selectedOffer = requestOffers.find((offer) => offer.code === offerCode);
  if (!selectedOffer) return json({ error: "offer_unavailable" }, 400, origin);

  // Seats, then price. The browser sends a count, never an amount.
  const seatResult = resolveSeatCount(selectedOffer, body.seats);
  if (!seatResult.ok) return json({ error: seatResult.error }, 400, origin);
  const purchasedSeats = seatResult.seats;
  const listAmountCents = offerBaseAmountCents(selectedOffer, purchasedSeats);
  const participants = registrationParticipants(body.participants, purchasedSeats);
  if (selectedOffer.per_seat && !organization) {
    return json({ error: "organization_required" }, 400, origin);
  }

  const couponCode = text(body.coupon_code, 40).trim().toUpperCase();
  let coupon: { id: string; code: string; percent_off: number } | null = null;
  if (couponCode && !testAuthorized) {
    const { data: couponRow, error: couponError } = await admin
      .from("program_coupons")
      .select("id, code, percent_off, offer_codes, active, starts_at, ends_at, max_uses, use_count")
      .eq("client_id", CFA_CLIENT_ID)
      .eq("program_id", program.id)
      .eq("code", couponCode)
      .maybeSingle();
    if (couponError) return json({ error: "coupon_lookup_failed" }, 500, origin);
    const nowMs = Date.now();
    const couponUsable = couponRow
      && couponRow.active
      && (!couponRow.starts_at || new Date(couponRow.starts_at).getTime() <= nowMs)
      && (!couponRow.ends_at || new Date(couponRow.ends_at).getTime() > nowMs)
      && (couponRow.max_uses === null || couponRow.use_count < couponRow.max_uses);
    if (!couponUsable) return json({ error: "coupon_invalid" }, 400, origin);
    // A coupon limited to certain options (offer_codes) never discounts any
    // other option, e.g. a free code for one $19 session must not make the
    // full series free.
    const couponOffers: string[] = couponRow.offer_codes ?? [];
    if (couponOffers.length && !couponOffers.includes(selectedOffer.code)) {
      return json({
        error: "coupon_not_for_offer",
        message: "That coupon code does not apply to the option you selected.",
      }, 400, origin);
    }
    coupon = { id: couponRow.id, code: couponRow.code, percent_off: couponRow.percent_off };
  }
  const automaticDiscount = testAuthorized
    ? null
    : automaticDiscounts.find((rule) => rule.country_code === billingAddress.country) ?? null;
  // Percentages apply to the discountable part only (the whole list price
  // unless the offer has a fixed, undiscounted component).
  const discountableCents = discountableAmountCents(selectedOffer, listAmountCents);
  const couponDiscountCents = coupon
    ? Math.min(discountableCents, Math.round(discountableCents * coupon.percent_off / 100))
    : 0;
  const automaticDiscountCents = automaticDiscount
    ? Math.min(
      discountableCents,
      Math.round(discountableCents * automaticDiscount.percent_off / 100),
    )
    : 0;
  // Discounts never stack. A manual coupon wins only when it is strictly
  // better; ties remain automatic and do not consume a limited-use coupon.
  const selectedCoupon = coupon && couponDiscountCents > automaticDiscountCents ? coupon : null;
  const selectedAutomaticDiscount = selectedCoupon ? null : automaticDiscount;
  const discountCents = Math.max(couponDiscountCents, automaticDiscountCents);
  const chargeAmountCents = listAmountCents - discountCents;
  // Installments split the (possibly discounted) total evenly, remainder on
  // the first charge. A split that would produce a sub-cent installment falls
  // back to a single charge rather than failing at the gateway.
  const requestedInstallments = Number(selectedOffer.installment_count ?? 1);
  const installmentCount = requestedInstallments > 1
      && chargeAmountCents > 0
      && Math.floor(chargeAmountCents / requestedInstallments) >= 1
    ? requestedInstallments
    : 1;
  const installmentCents = installmentCount > 1
    ? Math.floor(chargeAmountCents / installmentCount)
    : chargeAmountCents;
  const firstInstallmentCents = installmentCount > 1
    ? chargeAmountCents - installmentCents * (installmentCount - 1)
    : chargeAmountCents;
  if (chargeAmountCents > 0 && (dataDescriptor !== "COMMON.ACCEPT.INAPP.PAYMENT" || !dataValue)) {
    return json({ error: "invalid_payment_token" }, 400, origin);
  }
  if (chargeAmountCents > 0) {
    if (!hasRequiredBillingAddressFields(billingAddress)) {
      return json({ error: "invalid_billing_address" }, 400, origin);
    }
  }

  if (!isInstitutionCode(selectedOffer.code)) {
    const { data: alreadyEnrolled, error: enrollmentAccessError } = await admin.rpc(
      "cfa_registration_has_offer_access",
      {
        requested_client_id: CFA_CLIENT_ID,
        requested_program_id: program.id,
        requested_offer_id: selectedOffer.id,
        requested_email: email,
      },
    );
    if (enrollmentAccessError) return json({ error: "enrollment_lookup_failed" }, 500, origin);
    if (alreadyEnrolled === true) {
      return json({
        error: "already_enrolled",
        redirect: programDefinition.signedInRedirect,
      }, 409, origin);
    }
  }

  const { data: existing, error: existingError } = await admin
    .from("registrations")
    .select("id, status, email, offer_id, amount_cents, welcome_sent_at")
    .eq("client_id", CFA_CLIENT_ID)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();
  if (existingError) return json({ error: "registration_lookup_failed" }, 500, origin);
  if (existing && (
    existing.email !== email
    || existing.offer_id !== selectedOffer.id
    || existing.amount_cents !== chargeAmountCents
  )) {
    return json({ error: "idempotency_conflict" }, 409, origin);
  }
  if (existing?.status === "paid") {
    if (isInstitutionCode(selectedOffer.code)) {
      const rosterLink = await reissueInstitutionRosterLink(admin, existing.id, firstName, email);
      if (!rosterLink) {
        return json({ error: "access_pending", registration_id: existing.id }, 202, origin);
      }
      return json({
        ok: true,
        replayed: true,
        institution: true,
        registration_id: existing.id,
        email_sent: rosterLink.emailSent,
        amount_cents: existing.amount_cents,
        roster_url: rosterLink.url,
        redirect: null,
      }, 200, origin);
    }
    return json({
      ok: true,
      replayed: true,
      registration_id: existing.id,
      email_sent: Boolean(existing.welcome_sent_at),
      institution: isInstitutionCode(selectedOffer.code),
      redirect: isInstitutionCode(selectedOffer.code) ? null : programDefinition.signedInRedirect,
    }, 200, origin);
  }
  if (existing && ["processing", "enrollment_pending"].includes(existing.status)) {
    return json({ error: "registration_pending", registration_id: existing.id }, 409, origin);
  }
  if (existing && existing.status !== "failed") {
    return json({ error: "idempotency_conflict" }, 409, origin);
  }

  const [pendingRegistrationResult, paidOfferResult] = await Promise.all([
    admin
      .from("registrations")
      .select("id, status")
      .eq("client_id", CFA_CLIENT_ID)
      .eq("program_id", program.id)
      .eq("email", email)
      .in("status", ["processing", "enrollment_pending"])
      .neq("idempotency_key", idempotencyKey)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("registrations")
      .select("id, status")
      .eq("client_id", CFA_CLIENT_ID)
      .eq("program_id", program.id)
      .eq("offer_id", selectedOffer.id)
      .eq("email", email)
      .eq("status", "paid")
      .neq("idempotency_key", idempotencyKey)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (pendingRegistrationResult.error || paidOfferResult.error) {
    return json({ error: "registration_lookup_failed" }, 500, origin);
  }
  if (paidOfferResult.data) {
    if (isInstitutionCode(selectedOffer.code)) {
      const rosterLink = await reissueInstitutionRosterLink(
        admin,
        paidOfferResult.data.id,
        firstName,
        email,
      );
      if (!rosterLink) {
        return json({ error: "access_pending", registration_id: paidOfferResult.data.id }, 202, origin);
      }
      return json({
        ok: true,
        replayed: true,
        institution: true,
        registration_id: paidOfferResult.data.id,
        email_sent: rosterLink.emailSent,
        roster_url: rosterLink.url,
        redirect: null,
      }, 200, origin);
    }
    return json({
      error: "already_registered",
      redirect: programDefinition.signedInRedirect,
    }, 409, origin);
  }
  if (pendingRegistrationResult.data) {
    return json({ error: "registration_pending", registration_id: pendingRegistrationResult.data.id }, 409, origin);
  }

  const registrationValues = {
    client_id: CFA_CLIENT_ID,
    program_id: program.id,
    offer_id: selectedOffer.id,
    idempotency_key: idempotencyKey,
    status: "processing",
    email,
    first_name: firstName,
    last_name: lastName,
    phone: phone || null,
    organization: organization || null,
    billing_address: billingAddress,
    amount_cents: chargeAmountCents,
    currency: selectedOffer.currency,
    seat_count: recordedSeatCount(selectedOffer, purchasedSeats),
    participants,
    coupon_code: selectedCoupon?.code ?? null,
    automatic_discount_code: selectedAutomaticDiscount?.code ?? null,
    discount_cents: discountCents,
    marketing_opt_in: marketingOptIn,
    terms_accepted_at: new Date().toISOString(),
    gateway_environment: config.environment,
    is_test: testAuthorized,
    gateway_response: {},
    failure_code: null,
    failure_message: null,
    ip_hash: ipHash,
    attribution,
  };
  const registrationResult = existing
    ? await admin.from("registrations").update(registrationValues)
      .eq("id", existing.id).eq("status", "failed").select("id").single()
    : await admin.from("registrations").insert(registrationValues).select("id").single();
  if (registrationResult.error || !registrationResult.data) {
    if (existing && registrationResult.error?.code === "PGRST116") {
      return json({ error: "registration_pending", registration_id: existing.id }, 409, origin);
    }
    if (registrationResult.error?.code === "23505") {
      return json({ error: "registration_unavailable" }, 409, origin);
    }
    return json({ error: "registration_save_failed" }, 500, origin);
  }
  const registrationId = registrationResult.data.id as string;

  if (testAuthorized) {
    const tokenHash = await sha256(bodyTestToken);
    const { data: claimed, error: claimError } = await admin.rpc("cfa_claim_payment_test", {
      requested_token_hash: tokenHash,
      requested_registration_id: registrationId,
    });
    if (claimError || claimed !== true) {
      await admin.from("registrations").update({
        status: "cancelled",
        failure_code: "test_authorization_used",
        failure_message: "The one-time production test authorization is no longer available.",
      }).eq("id", registrationId);
      return json({ error: "test_authorization_used" }, 409, origin);
    }
  }

  if (selectedCoupon) {
    const { data: couponClaimed, error: couponClaimError } = await admin.rpc("cfa_claim_coupon", {
      requested_coupon_id: selectedCoupon.id,
      requested_registration_id: registrationId,
    });
    if (couponClaimError || couponClaimed !== true) {
      await admin.from("registrations").update({
        status: "cancelled",
        failure_code: "coupon_unavailable",
        failure_message: "The coupon code is no longer available.",
      }).eq("id", registrationId);
      return json({ error: "coupon_invalid" }, 409, origin);
    }
  }

  // A fully discounted registration never touches the gateway; the synthetic
  // transaction reference keeps completion and audit records consistent.
  let transactionId = `comp-${registrationId.replaceAll("-", "").slice(0, 16)}`;
  let summary: JsonRecord = {
    code: "discount_comp",
    description: chargeAmountCents === 0 && discountCents === 0
      ? "Free registration (no payment)"
      : selectedCoupon
      ? `Registered with ${selectedCoupon.percent_off}% coupon ${selectedCoupon.code}`
      : `Registered with ${selectedAutomaticDiscount?.percent_off ?? 100}% automatic discount ${selectedAutomaticDiscount?.code ?? ""}`.trim(),
  };
  // Payment-plan context outlives the charge block: schedule creation, the
  // welcome email, and test cleanup all need the profile and subscription ids.
  let plan: PlanContext | null = null;
  const refId = registrationId.replaceAll("-", "").slice(0, 20);
  const invoiceNumber = `SR-${registrationId.replaceAll("-", "").slice(0, 15)}`;

  // Controlled production tests leave nothing behind at the gateway either:
  // the schedule is cancelled and the stored card deleted.
  async function cleanupPlanTest() {
    if (!plan) return null;
    const subscriptionCancelled = plan.subscriptionId
      ? await cancelInstallmentSubscription(config, plan.subscriptionId)
      : null;
    const profileDeleted = plan.customerProfileId
      ? await deleteCustomerProfile(config, plan.customerProfileId)
      : null;
    const { data: current } = await admin
      .from("registration_payment_plans").select("notes").eq("id", plan.id).maybeSingle();
    await admin.from("registration_payment_plans").update({
      status: "cancelled",
      notes: [
        current?.notes,
        `Production integration test. subscription_created=${Boolean(plan.subscriptionId)} `
          + `subscription_cancelled=${subscriptionCancelled} profile_deleted=${profileDeleted}`,
      ].filter(Boolean).join(" || "),
    }).eq("id", plan.id);
    await admin.from("registration_installments").update({ status: "voided" }).eq("plan_id", plan.id);
    return {
      subscription_created: Boolean(plan.subscriptionId),
      subscription_cancelled: subscriptionCancelled,
      profile_deleted: profileDeleted,
    };
  }

  if (chargeAmountCents > 0) {
  const chargeRequest = {
    createTransactionRequest: {
      merchantAuthentication: {
        name: config.apiLoginId,
        transactionKey: config.transactionKey,
      },
      refId,
      transactionRequest: {
        transactionType: "authCaptureTransaction",
        amount: (firstInstallmentCents / 100).toFixed(2),
        payment: { opaqueData: { dataDescriptor, dataValue } },
        order: {
          invoiceNumber,
          description: testAuthorized
            ? `${programDefinition.chargeDescription} production integration test`
            : plan
            ? `${programDefinition.chargeDescription} · payment 1 of ${installmentCount}`
            : purchasedSeats > 1
            ? `${programDefinition.chargeDescription} · ${purchasedSeats} participants`
            : programDefinition.chargeDescription,
        },
        customer: { email },
        billTo: {
          firstName,
          lastName,
          company: organization,
          address: billingAddress.address,
          city: billingAddress.city,
          state: billingAddress.state,
          zip: billingAddress.zip,
          country: billingAddress.country,
        },
        transactionSettings: {
          setting: [{ settingName: "duplicateWindow", settingValue: "300" }],
        },
      },
    },
  };

  let chargePayload: JsonRecord;
  try {
    const chargeResponse = await fetch(authorizeEndpoint(config.environment), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(chargeRequest),
    });
    const responseText = (await chargeResponse.text()).replace(/^\uFEFF/, "");
    chargePayload = JSON.parse(responseText) as JsonRecord;
  } catch {
    await admin.from("registrations").update({
      status: "enrollment_pending",
      failure_code: "gateway_response_unknown",
      failure_message: "The gateway response could not be confirmed; manual review is required.",
    }).eq("id", registrationId);
    return json({ error: "payment_status_unknown", registration_id: registrationId }, 202, origin);
  }

  const transaction = chargePayload.transactionResponse as JsonRecord | undefined;
  const messages = chargePayload.messages as JsonRecord | undefined;
  transactionId = text(transaction?.transId, 40);
  // The merchant account's fraud filter parks the $1 production test as
  // "held for review" (responseCode 4, reason 252), which a real purchase
  // does not trigger. A held transaction can still be voided, so in test mode
  // it counts as approved: otherwise the harness would void and stop before
  // exercising anything past the charge (schedule creation, cleanup).
  const heldForReview = transaction?.responseCode === "4"
    && Boolean(transactionId)
    && transactionId !== "0";
  const approved = (messages?.resultCode === "Ok"
    && transaction?.responseCode === "1"
    && Boolean(transactionId)
    && transactionId !== "0")
    || (testAuthorized && heldForReview);
  summary = authorizeSummary(chargePayload);
  if (!approved) {
    if (testAuthorized && transactionId && transactionId !== "0") {
      await admin.from("registrations").update({
        status: "enrollment_pending",
        gateway_transaction_id: transactionId,
        gateway_response: summary,
        failure_code: summary.code || "payment_review",
        failure_message: summary.description || "The payment result requires manual review.",
      }).eq("id", registrationId);
      const voidResult = await voidIsConfirmed(config, transactionId);
      if (!voidResult.confirmed) {
        await admin.from("registrations").update({
          failure_code: "void_pending",
          failure_message: "The production test transaction requires a void retry.",
        }).eq("id", registrationId);
        return json({ error: "void_pending", registration_id: registrationId }, 202, origin);
      }
      const { error: cleanupError } = await admin.rpc("cfa_void_test_registration", {
        requested_registration_id: registrationId,
        requested_void_response: voidResult.summary,
      });
      if (cleanupError) {
        return json({ error: "void_cleanup_pending", registration_id: registrationId }, 202, origin);
      }
      return json({
        ok: true,
        test_mode: true,
        voided: true,
        registration_id: registrationId,
        transaction_id: transactionId,
        email_sent: false,
        plan_test: await cleanupPlanTest(),
      }, 200, origin);
    }
    // Authorize.Net responseCode 2 is a final decline. It nearly always carries a
    // real transId (the issuer saw the attempt), so requiring "no transId" sent
    // every ordinary decline to manual review as 'enrollment_pending' - and that
    // status blocks any new registration from the same email (registration_pending,
    // plus the one-active unique index). Frances Vig's CVV decline on 2026-09-04
    // locked her out of three retries over 13 days this way. Only results that
    // are genuinely ambiguous (held for review = 4, errors = 3) need a person.
    const definitelyDeclined = transaction?.responseCode === "2";
    const needsReview = !definitelyDeclined;
    await admin.from("registrations").update({
      status: needsReview ? "enrollment_pending" : "failed",
      gateway_transaction_id: transactionId && transactionId !== "0" ? transactionId : null,
      gateway_response: summary,
      failure_code: summary.code || (needsReview ? "payment_review" : "payment_declined"),
      failure_message: summary.description || (needsReview
        ? "The payment result requires manual review."
        : "The payment was declined."),
    }).eq("id", registrationId);
    if (needsReview) {
      return json({
        error: "payment_review",
        registration_id: registrationId,
      }, 202, origin);
    }
    return json({
      error: "payment_declined",
      message: summary.description || "The payment was declined.",
    }, 402, origin);
  }
  }

  const { error: paymentRecordError } = await admin.from("registrations").update({
    status: "enrollment_pending",
    gateway_transaction_id: transactionId,
    gateway_response: summary,
    paid_at: new Date().toISOString(),
    failure_code: null,
    failure_message: null,
  }).eq("id", registrationId);
  if (paymentRecordError) {
    if (testAuthorized) {
      const voidResult = await voidIsConfirmed(config, transactionId);
      if (!voidResult.confirmed) {
        return json({ error: "void_pending", registration_id: registrationId }, 202, origin);
      }
      const { error: recoveryRecordError } = await admin.from("registrations").update({
        status: "enrollment_pending",
        gateway_transaction_id: transactionId,
        gateway_response: summary,
        paid_at: new Date().toISOString(),
      }).eq("id", registrationId);
      if (recoveryRecordError) {
        return json({ error: "void_record_pending", registration_id: registrationId }, 202, origin);
      }
      const { error: cleanupError } = await admin.rpc("cfa_void_test_registration", {
        requested_registration_id: registrationId,
        requested_void_response: voidResult.summary,
      });
      if (cleanupError) {
        return json({ error: "void_cleanup_pending", registration_id: registrationId }, 202, origin);
      }
      return json({
        ok: true,
        test_mode: true,
        voided: true,
        registration_id: registrationId,
        transaction_id: transactionId,
        email_sent: false,
        plan_test: await cleanupPlanTest(),
      }, 200, origin);
    }
    return json({ error: "payment_status_unknown", registration_id: registrationId }, 202, origin);
  }

  // Installment 1 has settled through the same nonce charge as a one-time
  // purchase (CVV present, proven path). Now keep the card: Authorize.Net
  // builds the customer payment profile from that transaction, and the
  // remaining installments become an ARB subscription on it. This runs before
  // portal access is provisioned — the participant is on the plan regardless
  // of whether the access step succeeds — and any failure here is flagged for
  // the office, never charged again.
  let welcomePlan: WelcomePlan | null = null;
  if (installmentCount > 1) {
    const purchasedOn = new Date();
    const nextChargeOn = isoDate(addMonthsClamped(purchasedOn, 1));
    const finalChargeOn = isoDate(addMonthsClamped(purchasedOn, installmentCount - 1));
    const profile = await createCustomerProfileFromTransaction(config, { refId, transactionId, email });
    const { data: planRow, error: planError } = await admin
      .from("registration_payment_plans")
      .insert({
        registration_id: registrationId,
        client_id: CFA_CLIENT_ID,
        gateway_environment: config.environment,
        customer_profile_id: profile.ok ? profile.customerProfileId : null,
        payment_profile_id: profile.ok ? profile.paymentProfileId : null,
        total_cents: chargeAmountCents,
        installment_count: installmentCount,
        installment_cents: installmentCents,
        first_installment_cents: firstInstallmentCents,
        paid_installments: 1,
        paid_cents: firstInstallmentCents,
        next_charge_on: nextChargeOn,
        final_charge_on: finalChargeOn,
        status: "pending",
      })
      .select("id")
      .single();
    let subscription = { ok: false, subscriptionId: "", message: profile.message };
    if (planError || !planRow) {
      console.error("payment_plan_record_failed", JSON.stringify({ registration_id: registrationId }));
    } else {
      plan = {
        id: planRow.id as string,
        customerProfileId: profile.ok ? profile.customerProfileId : "",
        paymentProfileId: profile.ok ? profile.paymentProfileId : "",
        subscriptionId: "",
      };
      if (profile.ok) {
        subscription = await createInstallmentSubscription(config, {
          refId,
          customerProfileId: profile.customerProfileId,
          paymentProfileId: profile.paymentProfileId,
          amountCents: installmentCents,
          occurrences: installmentCount - 1,
          startDate: nextChargeOn,
          invoiceNumber,
          // Until 2026-10-15 these two strings were hard-coded to Starlight,
          // the only program with a plan. Starlight keeps its exact wording.
          name: programDefinition.key === DEFAULT_PROGRAM_KEY
            ? "Starlight Rays 2026-27 plan"
            : `${programDefinition.chargeDescription} plan`,
          description: testAuthorized
            ? `${programDefinition.key === DEFAULT_PROGRAM_KEY ? "Starlight" : programDefinition.chargeDescription} production integration test (plan)`
            : (installmentCount === 2
              ? `${programDefinition.chargeDescription} · payment 2 of 2`
              : `${programDefinition.chargeDescription} · payments 2-${installmentCount} of ${installmentCount}`),
        });
        plan.subscriptionId = subscription.subscriptionId;
      }
      const settledAt = new Date().toISOString();
      const installmentRows = Array.from({ length: installmentCount }, (_, index) => ({
        plan_id: plan!.id,
        sequence: index + 1,
        amount_cents: index === 0 ? firstInstallmentCents : installmentCents,
        due_on: isoDate(addMonthsClamped(purchasedOn, index)),
        status: index === 0 ? "paid" : "scheduled",
        gateway_transaction_id: index === 0 ? transactionId : null,
        gateway_response: index === 0 ? summary : {},
        attempted_at: index === 0 ? settledAt : null,
        paid_at: index === 0 ? settledAt : null,
      }));
      const { error: installmentError } = await admin.from("registration_installments").insert(installmentRows);
      const scheduleNote = subscription.ok
        ? null
        : `${profile.ok ? "ARB creation" : "Profile creation"} failed: ${subscription.message.code} ${subscription.message.description}`.trim();
      await admin.from("registration_payment_plans").update({
        status: subscription.ok ? "active" : "schedule_pending",
        subscription_id: subscription.ok ? subscription.subscriptionId : null,
        gateway_status: subscription.ok ? "active" : null,
        notes: [scheduleNote, installmentError ? "Installment rows could not be written." : null]
          .filter(Boolean).join(" ") || null,
      }).eq("id", plan.id);
    }
    if (!subscription.ok) {
      console.error("payment_plan_schedule_failed", JSON.stringify({
        registration_id: registrationId,
        plan_id: plan?.id ?? null,
        test_mode: testAuthorized,
        profile_ok: profile.ok,
        profile_message: profile.message,
        message: subscription.message,
      }));
    }
    if (!subscription.ok && !testAuthorized) {
      const maybeCreated = subscription.message.code === "gateway_unreachable" && Boolean(plan?.customerProfileId);
      await sendOpsAlert(
        `${programDefinition.chargeDescription} payment plan needs a schedule`,
        [
          `Registration ${registrationId} paid installment 1 (${formatMoney(firstInstallmentCents)}, transaction ${transactionId})`,
          `but the recurring schedule for the remaining ${installmentCount - 1} payments of ${formatMoney(installmentCents)}`,
          maybeCreated
            ? "may or may not have been created: the gateway stopped answering. FIRST look in Authorize.Net for a subscription on the profile below."
            : "was not created.",
          "",
          `Gateway message: ${subscription.message.code} ${subscription.message.description}`.trim(),
          plan?.customerProfileId
            ? `Customer profile: ${plan.customerProfileId} / payment profile ${plan.paymentProfileId}`
            : "No customer profile was created; build one from the transaction in the merchant interface.",
          "",
          maybeCreated
            ? `If none exists, create the ARB subscription from that profile, starting ${nextChargeOn}, then record its id on`
            : `Create the ARB subscription from that profile, starting ${nextChargeOn}, then record its id on`,
          "registration_payment_plans and run cfa-plan-sync.",
        ].join("\n"),
      );
    }
    welcomePlan = {
      installmentCount,
      firstAmount: formatMoney(firstInstallmentCents),
      installmentAmount: formatMoney(installmentCents),
      nextChargeOn,
      finalChargeOn,
      scheduled: subscription.ok,
    };
  }

  if (testAuthorized) {
    const voidResult = await voidIsConfirmed(config, transactionId);
    if (!voidResult.confirmed) {
      await admin.from("registrations").update({
        status: "enrollment_pending",
        failure_code: "void_pending",
        failure_message: "The production test charge succeeded, but its void requires retry.",
      }).eq("id", registrationId);
      return json({ error: "void_pending", registration_id: registrationId }, 202, origin);
    }
    const { error: cleanupError } = await admin.rpc("cfa_void_test_registration", {
      requested_registration_id: registrationId,
      requested_void_response: voidResult.summary,
    });
    if (cleanupError) {
      return json({ error: "void_cleanup_pending", registration_id: registrationId }, 202, origin);
    }
    return json({
      ok: true,
      test_mode: true,
      voided: true,
      registration_id: registrationId,
      transaction_id: transactionId,
      email_sent: false,
      plan_test: await cleanupPlanTest(),
    }, 200, origin);
  }

  if (isInstitutionCode(selectedOffer.code)) {
    const rawRosterToken = crypto.randomUUID().replaceAll("-", "")
      + crypto.randomUUID().replaceAll("-", "");
    const rosterTokenHash = await sha256(rawRosterToken);
    const rosterTokenExpiresAt = "2027-03-31T23:59:59Z";
    const { data: completionRows, error: completionError } = await admin.rpc(
      "cfa_complete_institution_registration",
      {
        requested_registration_id: registrationId,
        requested_gateway_transaction_id: transactionId,
        requested_gateway_response: summary,
        requested_roster_token_hash: rosterTokenHash,
        requested_token_expires_at: rosterTokenExpiresAt,
      },
    );
    if (completionError) {
      await admin.from("registrations").update({
        status: "enrollment_pending",
        gateway_transaction_id: transactionId,
        gateway_response: summary,
        failure_code: "institution_roster_failed",
        failure_message: "Payment succeeded, but the institution roster requires manual review.",
      }).eq("id", registrationId);
      return json({ error: "access_pending", registration_id: registrationId }, 202, origin);
    }

    const completion = Array.isArray(completionRows) ? completionRows[0] : completionRows;
    const rosterId = completion && typeof completion === "object"
      ? text((completion as JsonRecord).roster_id, 36)
      : "";
    const rosterUrl = `${productionOrigin}/register/starlight-rays-2026-2027/roster#${rawRosterToken}`;
    const confirmation = await sendInstitutionRosterConfirmation({
      email,
      firstName,
      organization,
      rosterUrl,
      seatLimit: selectedOffer.seat_count,
    });
    if (rosterId) {
      await admin.from("institution_rosters").update({
        confirmation_sent_at: confirmation.ok ? new Date().toISOString() : null,
        confirmation_error: confirmation.ok ? null : confirmation.error,
      }).eq("id", rosterId);
    }
    if (confirmation.ok) {
      await admin.from("registrations").update({
        welcome_sent_at: new Date().toISOString(),
      }).eq("id", registrationId);
    }

    await sendRegistrationNotice({
      program: programDefinition,
      offerName: selectedOffer.name,
      firstName,
      lastName,
      email,
      organization,
      seats: purchasedSeats,
      listAmountCents,
      discountCents,
      chargeAmountCents,
      couponCode: selectedCoupon?.code ?? null,
      automaticDiscountCode: selectedAutomaticDiscount?.code ?? null,
      automaticDiscountLabel: selectedAutomaticDiscount?.label ?? null,
      plan: welcomePlan,
      transactionId,
      registrationId,
    });

    await reportMetaPurchase(registrationId, chargeAmountCents, selectedOffer.name);

    return json({
      ok: true,
      institution: true,
      registration_id: registrationId,
      transaction_id: transactionId,
      email_sent: confirmation.ok,
      amount_cents: chargeAmountCents,
      coupon: selectedCoupon?.code ?? null,
      automatic_discount: selectedAutomaticDiscount?.code ?? null,
      roster_url: rosterUrl,
      redirect: null,
    }, 200, origin);
  }

  const redirectTo = Deno.env.get("LEARN_REDIRECT_URL")
    || `${productionOrigin}/learn/auth?next=/learn/starlight-rays-2026-2027`;
  // Every registration gets an identity record — the completion routine links
  // payment to a person through it. Only a portal program also gets a sign-in
  // link; nobody logs in to attend a residency in Keene.
  await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: lastName },
  });
  let signInUrl: URL | null = null;
  if (programDefinition.portal) {
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: "magiclink",
      email,
      options: {
        redirectTo,
        data: { first_name: firstName, last_name: lastName },
      },
    });
    if (linkError || !linkData.user || !linkData.properties?.hashed_token) {
      await admin.from("registrations").update({
        status: "enrollment_pending",
        gateway_transaction_id: transactionId,
        gateway_response: summary,
        failure_code: "auth_provisioning_failed",
        failure_message: "Payment succeeded, but portal access requires manual review.",
      }).eq("id", registrationId);
      return json({ error: "access_pending", registration_id: registrationId }, 202, origin);
    }
    signInUrl = new URL(`${productionOrigin}/learn/auth`);
    signInUrl.searchParams.set("token_hash", linkData.properties.hashed_token);
    signInUrl.searchParams.set("type", "email");
  }
  // A residency needs no link. If the identity above somehow failed, the
  // completion routine below raises and the registration parks in
  // enrollment_pending for a person to look at — the charge is never lost.

  const { error: completionError } = await admin.rpc("cfa_complete_registration", {
    requested_registration_id: registrationId,
    requested_gateway_transaction_id: transactionId,
    requested_gateway_response: summary,
  });
  if (completionError) {
    await admin.from("registrations").update({
      status: "enrollment_pending",
      gateway_transaction_id: transactionId,
      gateway_response: summary,
      failure_code: "enrollment_failed",
      failure_message: "Payment succeeded, but portal access requires manual review.",
    }).eq("id", registrationId);
    return json({ error: "access_pending", registration_id: registrationId }, 202, origin);
  }

  let emailSent = false;
  try {
    const purchasedSessions: WelcomeSession[] = selectedOffer.access_scope === "sessions"
      ? (offerSessionRows || [])
        .filter((row) => row.offer_id === selectedOffer.id)
        .map((row) => sessionById.get(row.session_id))
        .filter(Boolean)
        .sort((a, b) => String(a!.starts_at).localeCompare(String(b!.starts_at)))
        .map((session) => ({
          title: String(session!.title),
          startsAt: String(session!.starts_at),
          endsAt: session!.ends_at ? String(session!.ends_at) : null,
          zoomUrl: session!.zoom_url ? String(session!.zoom_url) : null,
        }))
      : [];
    const offerName = selectedCoupon
      ? `${selectedOffer.name} (coupon ${selectedCoupon.code}, ${selectedCoupon.percent_off}% off)`
      : selectedAutomaticDiscount
      ? `${selectedOffer.name} (${selectedAutomaticDiscount.label}, ${selectedAutomaticDiscount.percent_off}% off)`
      : selectedOffer.name;
    emailSent = programDefinition.freeEvent
      ? await sendFreeEventEmail({ email, firstName, program: programDefinition })
      : signInUrl
      ? await sendWelcomeEmail({
        email,
        firstName,
        offerName,
        amountCents: chargeAmountCents,
        transactionId,
        signInLink: signInUrl.toString(),
        sessions: purchasedSessions,
        plan: welcomePlan,
      })
      : await sendResidencyEmail({
        email,
        firstName,
        program: programDefinition.offerDetails?.[selectedOffer.code]
          ? { ...programDefinition, details: programDefinition.offerDetails[selectedOffer.code] }
          : programDefinition,
        offerName,
        amountCents: chargeAmountCents,
        transactionId,
        seats: purchasedSeats,
        participants,
        plan: welcomePlan,
      });
  } catch {
    emailSent = false;
  }
  if (emailSent) {
    await admin.from("registrations").update({ welcome_sent_at: new Date().toISOString() }).eq("id", registrationId);
  }

  // The staff notice never affects the registrant. A failure here is logged
  // and the registration still returns ok.
  if (!programDefinition.freeEvent) await sendRegistrationNotice({
    program: programDefinition,
    offerName: selectedOffer.name,
    firstName,
    lastName,
    email,
    organization,
    seats: purchasedSeats,
    listAmountCents,
    discountCents,
    chargeAmountCents,
    couponCode: selectedCoupon?.code ?? null,
    automaticDiscountCode: selectedAutomaticDiscount?.code ?? null,
    automaticDiscountLabel: selectedAutomaticDiscount?.label ?? null,
    plan: welcomePlan,
    transactionId,
    registrationId,
  });

  if (!programDefinition.freeEvent) {
    await reportMetaPurchase(registrationId, chargeAmountCents, selectedOffer.name);
  }

  return json({
    ok: true,
    registration_id: registrationId,
    transaction_id: transactionId,
    email_sent: emailSent,
    amount_cents: chargeAmountCents,
    coupon: selectedCoupon?.code ?? null,
    automatic_discount: selectedAutomaticDiscount?.code ?? null,
    plan: welcomePlan,
    seats: purchasedSeats,
    redirect: programDefinition.signedInRedirect,
  }, 200, origin);
});
