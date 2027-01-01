// Shared contract between the data Worker, the API, the MCP tools and the Astro pages.
// Keep this file the single source of truth for status shapes.

/**
 * ban          - source reports an active burn ban for this county
 * restricted   - partial / activity-specific / permit restrictions (e.g. ozone alert, permits required)
 * none         - feed reports no temporary order within its defined reporting scope
 * unknown      - county status is unconfirmed. NEVER show "Nope" for this.
 */
export type BanStatus = "ban" | "restricted" | "none" | "unknown";

export type FireWeatherAlert = {
  event: string;
  headline: string;
  onset: string | null;
  expires: string | null; // CAP message expiry
  ends: string | null; // expected end of the weather event
  url: string;
  sender: string;
};

export type RuleReview = { reviewedAt: string; reviewBy: string };

export type EvidenceTiming = {
  checked: string | null; // last successful source check, if known
  staleMs?: number; // publisher-specific maximum time since that check
  dropAfterMs?: number; // publisher-specific public reporting cutoff (see shared/evidence.ts)
  ruleReview?: RuleReview; // reviewed recurring rule used during a live-source outage
  validFrom?: string; // start instant for a dated or scheduled decision
  validUntil?: string; // exclusive end instant for that decision
  lastAttemptedAt?: string;
  sourceCheckFailed?: true;
  sourceFailedSince?: string;
  openToday?: true; // the publisher allows burning today. A failed later check withdraws it (see shared/evidence.ts)
};

export type SourceOutage = {
  sourceId: string;
  sourceName: string;
  officialUrl: string;
  sourceFailedSince: string;
  lastAttemptedAt: string;
};

export type CountyStatus = EvidenceTiming & {
  fips: string; // 5-digit county FIPS, string with leading zeros
  state: string; // "OK"
  county: string; // "Tulsa County"
  status: BanStatus;
  label: string; // normalized human-readable description
  since: string | null; // issuer-provided effective date or timestamp
  firstSeenAt?: string | null; // when we first recorded a report for this county
  statusChangedAt?: string | null; // when we last observed a change to the published answer
  expires: string | null; // ISO date if the source gives one (MS)
  sourceUpdated: string | null; // ISO, source's own update/edit time if exposed
  sourceName: string; // "Oklahoma Forestry Services"
  sourceUrl: string; // retrieved publication, when available
  officialUrl: string; // issuing order, agency report, or official directory
  note?: string; // scope caveat, e.g. "County bans cover unincorporated areas"
  scope?: "county" | "part" | "state";
  scopeNote?: string;
  standing?: true; // ongoing, activity-specific rule
  scopedBan?: true; // explicit ban in part of the county
  withheld?: true; // on an "unknown" report: the publisher has a notice here we could not read or date. It rules out "Nope" (sources/lib/withheld.ts)
  countyProhibited?: true; // the publisher says this burning is prohibited across the whole county
  sourceId?: string;
  issuerFor?: string; // aggregator reporting the same county order
  documentId?: string; // independently verified issuer document or notice
  conflict?: { kind: "issuer" | "degraded"; reports: [ConflictReport, ConflictReport] };
  sourceOutages?: SourceOutage[];
  /** Broader report when a scoped order supplies the headline. */
  countywide?: Pick<CountyStatus, "status" | "label" | "checked" | "sourceId" | "sourceName" | "sourceUpdated" | "officialUrl">;
  orders?: ScopedOrder[];
  alerts?: FireWeatherAlert[];
};

export type CountyReport = Omit<CountyStatus, "fips" | "state" | "county" | "firstSeenAt" | "statusChangedAt" | "countywide" | "orders" | "alerts" | "conflict" | "sourceOutages">;
export type StoredCountyStatus = CountyStatus & {
  candidates?: CountyReport[];
  /** A reviewed local rule in this county can't be confirmed right now, so "no burn ban" can't be the county's answer. */
  localRuleLost?: true;
};
export type ConflictReport = EvidenceTiming & Pick<CountyReport, "status" | "label" | "note" | "since" | "expires" |
  "sourceId" | "sourceName" | "sourceUpdated" | "sourceUrl" | "officialUrl" | "scopeNote" | "documentId">;

export type ScopedOrder = Pick<CountyStatus, "status" | "label" | "note" | "since" | "expires" |
  "sourceId" | "sourceName" | "sourceUpdated" | "officialUrl" | "standing" | "scopedBan" | "countyProhibited" | "withheld"> & EvidenceTiming & {
  sourceUrl?: string;
  scope: "part" | "county" | "state";
  scopeNote: string;
};

/** A reviewed state rule that supports city answers. It never enters a county decision, count or map. */
export type CityRule = { counties: string[]; rule: CountyReport };

/** Snapshot-only timing for local restrictions that can outlast the warning. */
export type FireWeatherOrder = ScopedOrder & { checked: string; retainAfter?: string; carried?: true };

export type FireWeatherReport = {
  fips: string;
  alerts: FireWeatherAlert[];
  orders?: Omit<FireWeatherOrder, "checked">[];
};

export type SourceFailure = "transport" | "blocked" | "moved" | "gone" | "stale-http" | "stale-report" | "too-large" | "rule-changed" | "roster" | "code" | "parse";

export type RouteHealth = { id: string; status: "ok" | "unavailable" | "changed" | "reviewed" | "invalid" };
export type SourceHealth = {
  routes?: RouteHealth[];
  structureChangedAt?: string;
  conflictsWith?: string[];
  id: string; // "ok", "tx", ...
  state: string;
  ok: boolean;
  checked: string; // compatibility alias for the source check time
  lastAttemptedAt?: string | null;
  lastSuccessfulAt?: string | null;
  failedSince?: string;
  staleMs?: number;
  dropAfterMs?: number;
  ruleReview?: RuleReview;
  ruleChanged?: true;
  error?: string;
  failure?: SourceFailure;
  counties: number; // distinct counties with a mapped report
  bans: number;
  /** Full feeds can supply explicit negatives within their scope. Positive-only omissions stay unknown. */
  mode: "full" | "positive-only" | "manual";
  scope?: CountyStatus["scope"];
  officialUrl?: string;
  /** "fire-weather" feeds alerts. "city-rule" is a statewide rule that only city answers read. */
  product?: "fire-weather" | "city-rule";
};

/** Last verified temporary orders, carried through upstream outages and omissions. */
export type VerifiedOrder = {
  source: string;
  scope: string;
  document?: string;
  start?: string;
  /** Last instant the latest read covers. For many sources this is our own freshness limit, not the publisher's end date. */
  end?: string;
  /** The end date the publisher gives, when it gives one. Only a move of this date is an extension. */
  expires?: string;
  /** Source of the issuer record that last listed the order, when that isn't `source`. */
  via?: string;
  /** Labels of the limits in force, without dates or clock times. */
  terms?: string[];
  /** A good check left it out: while its last window still ran ("withdrawn") or after that window ("missing"). */
  absent?: "withdrawn" | "missing";
  /** The publisher still has the notice, but nobody can confirm it since its window ran out. */
  unread?: true;
  status: "ban" | "restricted";
};

export type EndedRule = { sourceId: string; fips: string; scopeNote: string; until: string };

export type SnapshotData = {
  generated: string; // ISO
  /** keyed by 5-digit FIPS; counties missing here are "unknown" */
  counties: Record<string, StoredCountyStatus>;
  sources: SourceHealth[];
  /** fips -> ISO time the status last changed (persisted across snapshots, used for sitemap lastmod) */
  changed: Record<string, string>;
  /** Normalized source revisions used to publish this snapshot. */
  sourceVersions?: Record<string, string>;
  verifiedOrders?: Record<string, VerifiedOrder[]>;
  /** Weather evidence used to decorate county results at read time. */
  fireWeather?: Record<string, { alerts: FireWeatherAlert[]; orders?: FireWeatherOrder[] }>;
  weatherChecked?: string;
  cityRules?: CityRule[];
  /** Reviewed local rules whose last report ended before anyone read the publisher again. Only city answers read them. */
  endedRules?: EndedRule[];
  /** Read-time boundary of evidence replaced by a weather projection. */
  nextBoundary?: number;
};

/** Legacy aggregate and the merge engine's working shape. */
export type Snapshot = SnapshotData & { version: 1 };

export type Coverage = "live" | "restrictions" | "directory";

export type StateDirectoryEntry = {
  abbr: string;
  name: string;
  coverage: Coverage; // live = we have a county status feed; restrictions = permit/danger/land-manager feed; directory = link only
  publisher: string; // "Oklahoma Forestry Services"
  officialUrl: string; // human page
  extraUrls?: { label: string; url: string }[];
  notes: string; // one or two plain sentences on who issues bans there and at what level
};

/** A revision-pinned map of known county answers. An omitted FIPS is unknown. */
export type MapStatus = {
  revision: string;
  expiresAt: number; // UTC epoch milliseconds
  counties: Partial<Record<string, Exclude<BanStatus, "unknown">>>;
};

export type PlaceStatus = BanStatus | "depends";

type ReportSource = Pick<CountyStatus, "status" | "scopeNote" | "note" | "checked" | "since" | "expires" | "sourceId" | "sourceName" | "sourceUrl" | "officialUrl" |
  "sourceCheckFailed" | "sourceFailedSince" | "lastAttemptedAt">;

/** What one county's reports say about a city. */
export type CityReport = ReportSource & {
  fips: string;
  state: string;
  county: string;
  url: string; // county page path
  /** city = its own rule; county = a county, district or state report that covers the city; outside = normally only land outside city limits; none = nothing held */
  basis: "city" | "county" | "outside" | "none";
  sentence: string;
  statusChangedAt?: string | null;
  sourceOutages?: SourceOutage[];
  others: (ReportSource & { kind: "also applies" | "might apply" | "outside the city" | "county report" | "state rule"; sentence: string })[];
};

/** A city's own answer. County rows can be headed by another town's order, so they can't stand in for it. */
export type CityAnswer = { status: PlaceStatus; sentence: string; reports: CityReport[] };

export type LookupResult = {
  answer: PlaceStatus;
  nextChangeAt?: number; // next known decision boundary, UTC epoch milliseconds
  generated: string | null; // publication time, if we looked up county status
  query: { zip?: string; lat?: number; lon?: number; fips?: string; city?: string; state?: string; here?: true };
  /** set for city= lookups: the matched incorporated place and its page (or its county page when it has none) */
  place?: { name: string; state: string; url: string; counties: string[]; localRulesUrl?: string };
  /** set for city= lookups: the answer for the city itself. `answer` repeats its status; `results` stays the county rows. */
  city?: CityAnswer;
  /** true if a ZIP touches more than one county; UI should ask the user to pick */
  ambiguous: boolean;
  /** An approximate result contains county candidates pending confirmation. */
  approximate: boolean;
  matchedZip?: string;
  approximationReason?: string;
  results: (CountyStatus & { url: string })[]; // url = canonical county page path, e.g. /us/ok/tulsa-county/
  disclaimer: string;
};
