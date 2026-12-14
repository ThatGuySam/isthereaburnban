// @ts-nocheck -- bun test types are not installed.
import { expect, test } from "bun:test";
import { checkIsletaIndex, isletaRows } from "./isleta";
import { RuleChangedError } from "../statutory-fallback";

const index = `<p>Isleta Fire Department Assistance of Approved Burn Days</p>
<p>Executive Order 2026-01 Burn Ban</p>
<p>Executive Order 2026-03 Resciding Pueblo of Isleta Burn Ban</p>
<p>Executive Order 2025-04 Prohibition On Photography/Recording During Traditional Dances/Ceremonies</p>
<p>Executive Order &#8211; No swimming or fishing in the Rio Grande river</p>
<p>Community Fire Restrictions Update – Stage I</p><p>Burn Permits</p>
<a href="/wp-content/uploads/2026/06/GOV-ExecutiveOrderBurnBan-062926.pdf"></a>
<a href="/wp-content/uploads/2026/10/GOV-ExecutiveOrder2026-03RescidingBurnBan.pdf"><img alt=""></a>
<a href="/wp-content/uploads/2025/12/GOV-ExecutiveOrder-2025-04ProhibitionOnPhotographyRecording-12232025.pdf"></a>
<a href="/wp-content/uploads/2026/03/NAT-CommunityFireRestrictionsUpdate.jpg"></a>
<a href="/wp-content/uploads/2021/02/OSPD-BurnPermits-scaled.jpg"></a>`;

test("Isleta index tolerates unrelated news but detects unreviewed fire decisions and substitutions", async () => {
  await checkIsletaIndex("<p>Community news</p>" + index);
  for (const page of ["", index.replace("2026-03", "2026-04"), index + "<p>New open fire ban</p>",
    index.replace("/2026/10/", "/2026/11/"), index + '<a href="/burnban.pdf"></a>']) {
    await expect(checkIsletaIndex(page)).rejects.toBeInstanceOf(RuleChangedError);
  }
});

test("Isleta 2026-03 supersedes 02 and retains only a scoped permit requirement", () => {
  const now = new Date("2026-12-14T02:00:00Z");
  const rows = isletaRows("894858c2e83bdb7995aa7941bc983eaf566a644e481eccd54d89aa002aa5eb3c", now);
  expect(rows.map(r => r.fips)).toEqual(["35001","35053","35057","35061"]);
  expect(rows.every(r => r.scope === "part" && r.status === "restricted" && r.scopeNote.includes("Isleta"))).toBe(true);
  expect(() => isletaRows("f7161092ab36d9c970c86e9928fc916b85bf42efa3c8a9968fff2cc1405a2a34", now)).toThrow("changed");
});
