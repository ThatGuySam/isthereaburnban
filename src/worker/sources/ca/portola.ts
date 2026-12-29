import type { DailyDecision } from "../lib/daily-status";
import { parseUsDate } from "../lib/dates";
import { extractHtml } from "../lib/html";
import { monitorPdf } from "../lib/pdf";
import { californiaDailySource } from "./daily";

const portolaPage = "https://www.nsaqmdca.gov/greater-portola-area-hub";
const heading = /^CURTAILMENT STATUS: Wood burning curtailment for the (\d{2})\/(\d{2}) season resumes (\d{1,2}\/\d{1,2}\/\d{4})\. (.+)$/i;
const sentence = /^(\d{1,2}\/\d{1,2}(?:(?:,\s*| and )\d{1,2}\/\d{1,2})*) (?:is|are) (NOT )?(?:a )?(?:wood burning )?curtailment days?\s*\./i;

// Rule 231 §§1.2.2, 3.1 and 3.7 define the Zone 1 boundary omitted in short notices.
const ruleUrl = "https://www.nsaqmdca.gov/files/4f1c6bbc5/Rule%2B231%2B-%2BWood%2BBurning%2Band%2BOpen%2BBurning.pdf";
const ruleDigest = "2acc54ed8accebef76c50b15c1e31709c148a8f10bfef01e130ac7ad4453ed44";
const shortNotice = /^(\d{1,2}\/\d{1,2}) is not a curtailment day however, (\d{1,2}\/\d{1,2}) and (\d{1,2}\/\d{1,2}) are not curtailment days\. (\d{1,2}\/\d{1,2}), and (\d{1,2}\/\d{1,2}) will be curtailment days\. Using an uncertified wood stove and outdoor residential burning will be prohibited at this time\. For information about the wood stove change out program please email [\w.]+@nsaqmdca\.gov or call [\d-]+ ext\. \d+\.$/i;
// December 27 wording. "Not forecasted" is a forecast, so those days are never reported as a decision to allow burning.
const DATES = String.raw`\d{1,2}\/\d{1,2}(?:(?:, and |, | and )\d{1,2}\/\d{1,2})*`;
const forecastNotice = new RegExp(`^(${DATES}) will be (?:a )?curtailment days?, using an uncertified wood stove and outdoor residential burning will be prohibited at this time\\. (${DATES}) (?:is|are) not forecasted for curtailment\\. For information about the wood stove change out program please email [\\w.]+@nsaqmdca\\.gov or call [\\d-]+ ext\\. \\d+\\.$`, "i");
const listed = (dates: string) => dates.split(/, and |, | and /);

export function portolaSource(readRule = async () => {
  const result = await monitorPdf(ruleUrl);
  return result.notModified ? undefined : result.document.sha256;
}) {
  return californiaDailySource({
    publisher: {
      id: "ca-portola-wood-curtailment", stack: "Streamline / HTML notice",
      sourceName: "Northern Sierra Air Quality Management District", sourceUrl: portolaPage, officialUrl: portolaPage,
    },
    counties: ["Plumas"], hours: [0, 9, 13, 17, 21],
    async read(input) {
      const { blocks, tables } = await extractHtml(input);
      const [notice, ...extra] = blocks.filter(({ tag, text }) => tag === "p" && text.startsWith("CURTAILMENT STATUS:"));
      const match = notice && heading.exec(notice.text);
      const seasonStart = match && parseUsDate(match[3]);
      if (!match || !seasonStart || extra.length) throw new Error("Portola: missing season or scope in curtailment notice");
      const year = Number(seasonStart.slice(0, 4));
      if (year % 100 !== Number(match[1]) || (year + 1) % 100 !== Number(match[2])) {
        throw new Error("Portola: changed curtailment season");
      }

      const groups: { dates: string[]; curtailed: boolean; forecast?: true }[] = [];
      const short = shortNotice.exec(match[4]);
      const forecast = forecastNotice.exec(match[4]);
      // These notices leave out the zone, so the page's table and the adopted rule both have to agree with them.
      const confirm = async (...expected: string[][]) => {
        const reports = tables.filter(({ rows }) => rows[0]?.[1] === "CURTAILMENT DAY?");
        if (reports.length !== 1 || reports[0].heading !== "Wood Stove Curtailment Status" ||
            JSON.stringify(reports[0].rows) !== JSON.stringify([["DATE", "CURTAILMENT DAY?"], ...expected])) {
          throw new Error("Portola: missing or conflicting curtailment table");
        }
        if (await readRule() !== ruleDigest) throw new Error("Portola: Zone 1 rule changed");
      };
      if (forecast && seasonStart === "2026-09-01") {
        const [curtailed, clear] = [listed(forecast[1]), listed(forecast[2])];
        await confirm([curtailed.join(", "), "YES"], [clear.join(", "), "NO"]);
        groups.push({ dates: curtailed, curtailed: true }, { dates: clear, curtailed: false, forecast: true });
      } else if (short && seasonStart === "2026-09-01") {
        const [, earlier, a, b, c, d] = short;
        await confirm([a + ", " + b, "NO"], [c + ", " + d, "YES"]);
        groups.push({ dates: [earlier, a, b], curtailed: false }, { dates: [c, d], curtailed: true });
      } else {
        const long = /^(.+?) Using uncertified wood stoves in the Nonattainment Area is prohibited at this time\. Outdoor residential burning in Zone 1 is also prohibited on a curtailment day\./i.exec(match[4]);
        if (!long) throw new Error("Portola: missing season or scope in curtailment notice");
        let remaining = long[1].trim();
        while (remaining) {
          const statement = sentence.exec(remaining);
          if (!statement) throw new Error("Portola: unrecognized dated curtailment notice");
          groups.push({ dates: statement[1].split(/,\s*| and /), curtailed: !statement[2] });
          remaining = remaining.slice(statement[0].length).trim();
        }
      }
      const decisions: DailyDecision[] = [];
      for (const group of groups) {
        for (const shortDate of group.dates) {
          const firstYear = parseUsDate(shortDate, year);
          const date = firstYear && firstYear >= seasonStart ? firstYear : parseUsDate(shortDate, year + 1);
          if (!date || date < seasonStart || date >= `${year + 1}-${seasonStart.slice(5)}`) {
            throw new Error("Portola: invalid curtailment date");
          }
          const outdoors = { date, county: "Plumas", scopeNote: "Zone 1 outside City of Portola, outdoor residential burning" };
          const indoors = { date, county: "Plumas", scopeNote: "Greater Portola Zone 1, uncertified wood stoves" };
          if (!group.curtailed) {
            const status = group.forecast ? "pending" : "allowed";
            decisions.push({ ...outdoors, status }, { ...indoors, status });
          } else {
            decisions.push({
              ...outdoors, status: "ban", label: "Zone 1 outdoor burn curtailment",
              note: "Rule 231 prohibits outdoor residential burning in Zone 1 on curtailment days. Check exceptions for cooking, recreation and ceremonial fires.",
            }, {
              ...indoors, status: "restricted", label: "Uncertified wood stoves prohibited on curtailment day",
              note: "Rule 231 limits wood heating in Zone 1. Check the district’s device, outage and hardship exceptions.",
            });
          }
        }
      }
      return decisions;
    },
  });
}

export const portolaCurtailment = portolaSource();
