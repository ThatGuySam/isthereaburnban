// Server side of the static pages: inject live status into prerendered county pages, and build sitemaps.
import countiesData from "../data/counties.json";
import cityStates from "../data/places-states.json";
import { cityRulesUrl } from "../shared/city-rules";
import { escapeHtml, heroStyle, placeStatus, renderCityHtml, renderStatusHtml, statusTheme } from "../shared/render";
import { STATES, STATE_BY_ABBR } from "../shared/states-fips";
import type { CityAnswer, CountyStatus, PlaceStatus, SnapshotData } from "../shared/types";
import { cityAnswer, cityRuleBoundary } from "./city-answer";
import { countyPath } from "./counties";
import { statusFor } from "./lookup";
import { statusCacheControl } from "./map-status";
import type { Env } from "./env";
import type { SnapshotReader } from "./snapshot";
import { latest } from "./snapshot-v2";
import { banTag, renderStateBans, stateBansBoundary, type StateBans } from "./state-summary";

type County = { fips: string; state: string; stateFips: string; name: string; slug: string };

const COUNTIES = countiesData as County[];
const BY_PATH = new Map(COUNTIES.map((c) => [`${c.state.toLowerCase()}/${c.slug}`, c]));

const PAGE_CACHE = "public, max-age=300";

function countyStatus(snapshot: SnapshotData, c: County): CountyStatus & { url: string } {
  return { ...statusFor(snapshot, c.fips), url: countyPath(c.fips) };
}

/** Collects a text node across chunks and replaces it once complete. */
class JsonLdDateModified {
  private buf = "";
  constructor(private readonly dateModified: string | undefined) {}
  text(chunk: Text) {
    this.buf += chunk.text;
    if (!chunk.lastInTextNode) {
      chunk.remove();
      return;
    }
    let out = this.buf;
    try {
      const data = JSON.parse(this.buf) as Record<string, unknown>;
      if (this.dateModified) data.dateModified = this.dateModified;
      out = JSON.stringify(data).replace(/</g, "\\u003c");
    } catch {
      /* leave the original JSON untouched */
    }
    chunk.replace(out, { html: true });
    this.buf = "";
  }
}

const COUNTY_BY_FIPS = new Map(COUNTIES.map((c) => [c.fips, c]));

/** Answer for the page, read from the <html> data attributes before the head streams by. */
type PageAnswer = { status: PlaceStatus; city?: CityAnswer; changed?: string };

function pageAnswer(snapshot: SnapshotData, fipsAttr: string, city: { name: string; id: string } | null): PageAnswer | null {
  const counties = fipsAttr.split(",").map((f) => COUNTY_BY_FIPS.get(f.trim())).filter((c): c is County => Boolean(c));
  if (!counties.length) return null;
  if (city) {
    const answer = cityAnswer({ ...city, counties: counties.map((c) => c.fips) }, () => snapshot);
    return { status: answer.status, city: answer, changed: latest(answer.reports.map((r) => r.statusChangedAt ?? undefined)) };
  }
  const list = counties.map((c) => countyStatus(snapshot, c));
  return { status: placeStatus(list), changed: latest(list.map((c) => c.statusChangedAt ?? undefined)) };
}

/** `Link` header pointing agents at the JSON for this page. */
function apiLink(path: string): string | null {
  const city = path.match(/^\/us\/([a-z]{2})\/city\/([a-z0-9-]+)\/$/);
  if (city) return `</api/v1/status?city=${city[2]}&state=${city[1].toUpperCase()}>; rel="alternate"; type="application/json"`;
  const m = path.match(/^\/us\/([a-z]{2})\/([a-z0-9-]+)\/$/);
  const c = m ? BY_PATH.get(`${m[1]}/${m[2]}`) : undefined;
  return c ? `</api/v1/status?fips=${c.fips}>; rel="alternate"; type="application/json"` : null;
}

/** State page: the counts, check times and county list are in the HTML, so nothing depends on a script. */
async function handleStatePage(st: string, asset: Response, headers: Headers, snapshots: SnapshotReader): Promise<Response> {
  let bans: StateBans | undefined;
  let html: string | null = null;
  let boundary = 0;
  try {
    const result = await snapshots.bans(st);
    bans = result.data;
    html = renderStateBans(st, bans, "sourceChecks" in result ? result.sourceChecks : {});
    if (html) boundary = stateBansBoundary(bans, result.nextBoundary, Date.now());
  } catch (error) {
    console.error("State report counts unavailable", st, error);
  }
  headers.set("cache-control", statusCacheControl(boundary));
  const page = new Response(asset.body, { status: asset.status, headers });
  // The page as built already says the counts are unavailable.
  if (!html || !bans) return page;
  const summary = html;
  const rewriter = new HTMLRewriter().on("[data-ban-summary]", {
    element(el) {
      el.setInnerContent(summary, { html: true });
    },
  });
  const tags = new Map(bans.counties.map((row) => [row.fips, banTag(row)]));
  if (tags.size) {
    // Naming each listed county keeps the handler off the rest, which cuts the time added for Texas.
    rewriter.on([...tags.keys()].map((fips) => `a[data-fips="${fips}"]`).join(","), {
      element(el) {
        const tag = tags.get(el.getAttribute("data-fips") ?? "");
        if (tag) el.append(tag, { html: true });
      },
    });
  }
  return rewriter.transform(page);
}

export async function handlePage(request: Request, env: Env, snapshots: SnapshotReader): Promise<Response> {
  const url = new URL(request.url);
  // Static assets handle trailing-slash redirects (/us/ok/tulsa-county -> /us/ok/tulsa-county/) and 404s.
  const asset = await env.ASSETS.fetch(request);
  const type = asset.headers.get("content-type") ?? "";
  if (asset.status !== 200 || !type.includes("text/html")) return asset;

  const headers = new Headers(asset.headers);
  headers.delete("etag");
  headers.delete("content-length");
  const statePage = url.pathname.match(/^\/us\/([a-z]{2})\/$/)?.[1].toUpperCase();
  if (statePage && STATE_BY_ABBR[statePage]) return handleStatePage(statePage, asset, headers, snapshots);
  const link = apiLink(url.pathname);
  if (link) headers.append("link", link);
  const state = url.pathname.split("/")[2]?.toUpperCase();
  const snapshot = link && state && STATE_BY_ABBR[state] ? await snapshots.state(state) : null;

  const now = Date.now();
  const nextBoundary = snapshots.nextBoundary();
  headers.set("cache-control", snapshot ? statusCacheControl(nextBoundary, now) : PAGE_CACHE);
  let answer: PageAnswer | null = null;
  let ldFor: JsonLdDateModified | undefined;

  // The title and description are left as built. Search engines can show an old copy for weeks, so
  // they never carry the live answer.
  const rewriter = new HTMLRewriter()
    .on("html", {
      element(el) {
        const fips = el.getAttribute("data-answer-fips");
        // data-city is "Name, ST". A page without its Census ID can't claim any city's rule.
        const city = el.getAttribute("data-city")?.replace(/, [A-Z]{2}$/, "");
        if (fips && snapshot) answer = pageAnswer(snapshot, fips, city ? { name: city, id: el.getAttribute("data-place-id") ?? "" } : null);
      },
    })
    .on('meta[name="theme-color"]', {
      element(el) {
        if (answer) el.setAttribute("content", statusTheme(answer.status).color);
      },
    })
    .on('script[data-ld="WebPage"]', {
      text(chunk) {
        // Delegate lazily: the answer (and its change date) is known by the time the head's scripts stream by.
        ldFor ??= new JsonLdDateModified(answer?.changed);
        ldFor.text(chunk);
      },
    })
    .on("[data-hero]", {
      element(el) {
        if (!answer) return;
        el.setAttribute("data-status", answer.status);
        el.setAttribute("style", heroStyle(answer.status));
      },
    })
    .on("[data-status-slot]", {
      element(el) {
        const c = COUNTY_BY_FIPS.get(el.getAttribute("data-fips") ?? "");
        if (!c || !snapshot) return;
        const until = answer?.city ? Math.min(nextBoundary, cityRuleBoundary(snapshot, now)) : nextBoundary;
        if (Number.isFinite(until)) el.setAttribute("data-answer-until", String(until));
        if (answer?.city) {
          el.setInnerContent(renderCityHtml(answer.city, cityRulesUrl(url.pathname), now), { html: true });
          return;
        }
        el.setInnerContent(renderStatusHtml(countyStatus(snapshot, c), { relativeTimeBase: now }), { html: true });
      },
    });

  return rewriter.transform(new Response(asset.body, { status: asset.status, headers }));
}

// ---------- Sitemaps ----------

/** Site-wide pages listed first in /sitemaps/core.xml (state hubs and city indexes follow). Also used by scripts/indexnow.ts. */
export const CORE_PATHS = ["/", "/map/", "/us/", "/developers/", "/data/"];

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8"?>\n';

function xml(body: string, status = 200): Response {
  return new Response(XML_HEAD + body, {
    status,
    headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}

function urlEntry(loc: string, lastmod?: string): string {
  return `<url><loc>${escapeHtml(loc)}</loc>${lastmod ? `<lastmod>${escapeHtml(lastmod)}</lastmod>` : ""}</url>`;
}

/** [[slug, county FIPS[]]] for a state's city pages (static asset from src/pages/data/cities/[st].json.ts). */
async function cityRows(env: Env, st: string): Promise<[string, string[]][]> {
  const res = await env.ASSETS.fetch(new Request(`https://assets.local/data/cities/${st.toLowerCase()}.json`));
  return res.ok ? ((await res.json()) as [string, string[]][]) : [];
}

/** /sitemap.xml (index), /sitemaps/core.xml, /sitemaps/<st>.xml (counties + cities). lastmod only when a status change is known. */
const CITY_STATES = new Set(cityStates);

export async function handleSitemap(request: Request, env: Env, snapshots: SnapshotReader): Promise<Response> {
  const url = new URL(request.url);
  const origin = (env.SITE_URL || url.origin).replace(/\/+$/, "");
  const path = url.pathname;

  if (path === "/sitemap.xml") {
    const changed = await snapshots.lastChanged();
    const entries = [`<sitemap><loc>${escapeHtml(`${origin}/sitemaps/core.xml`)}</loc></sitemap>`];
    for (const s of STATES) {
      const last = changed[s.abbr];
      entries.push(
        `<sitemap><loc>${escapeHtml(`${origin}/sitemaps/${s.abbr.toLowerCase()}.xml`)}</loc>${last ? `<lastmod>${escapeHtml(last)}</lastmod>` : ""}</sitemap>`,
      );
    }
    return xml(`<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</sitemapindex>`);
  }

  if (path === "/sitemaps/core.xml") {
    const cityIndexes = STATES.filter((s) => CITY_STATES.has(s.abbr)).map((s) => `/us/${s.abbr.toLowerCase()}/city/`);
    const paths = [...CORE_PATHS, ...STATES.map((s) => `/us/${s.abbr.toLowerCase()}/`), ...cityIndexes];
    return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths.map((p) => urlEntry(origin + p)).join("")}</urlset>`);
  }

  const m = path.match(/^\/sitemaps\/([a-z]{2})\.xml$/);
  if (m && STATE_BY_ABBR[m[1].toUpperCase()]) {
    const st = m[1];
    const [snapshot, cities] = await Promise.all([snapshots.state(st.toUpperCase(), { checks: false, weather: false }), cityRows(env, st)]);
    const changed = snapshot.changed ?? {};
    const entries = COUNTIES.filter((c) => c.state.toLowerCase() === st)
      .sort((a, b) => a.slug.localeCompare(b.slug))
      .map((c) => urlEntry(`${origin}/us/${st}/${c.slug}/`, changed[c.fips]));
    // City pages change when any county they sit in changes.
    for (const [slug, fips] of cities) {
      entries.push(urlEntry(`${origin}/us/${st}/city/${slug}/`, latest(fips.map((f) => changed[f]))));
    }
    return xml(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`);
  }

  return xml("<error>not found</error>", 404);
}
