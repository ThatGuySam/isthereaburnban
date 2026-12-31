# New Jersey local rule captures

Captured November 26, 2026, from 11:43 to 11:51 UTC. Requests used the project status-checker user agent. The HTML fixtures keep the published rule sections and omit unrelated HTML. The three smaller PDFs are complete responses.

Bergen's PDF has 53 scanned pages. The reviewed sections cover cooking on PDF page 9 and campground fires on page 26. Union's § 115-7 starts on PDF page 227. For each of these documents, the validated GET and HEAD returned the same strong ETag. The header fixtures keep the content type, ETag and Last-Modified used to identify the reviewed editions. The scheduled check uses HEAD for those PDFs and GET for the other documents.

| Fixture | Request URL |
| --- | --- |
| `atlantic-county-parks.html` | https://ecode360.com/8929971 |
| `bergen-county-parks.headers.json` | https://bergencountynj.gov/wp-content/uploads/2026/04/Parks-ordinance-25-45-2026.pdf |
| `burlington-county-parks.pdf` | https://www.burlingtoncountynj.gov/DocumentCenter/View/4781 |
| `camden-pennsauken-burning.html` | https://ecode360.com/30413628 |
| `cape-may-ocean-city-burning.html` | https://www.ocnj.us/departments/fire/FireandRescueServices |
| `cumberland-bridgeton-burning.html` | https://ecode360.com/6903694 |
| `essex-county-parks.html` | https://ecode360.com/36412926 |
| `gloucester-county-parks.pdf` | https://www.gloucestercountynj.gov/DocumentCenter/View/1193/Park-Rules-PDF |
| `hudson-union-city-burning.html` | https://ecode360.com/45712863 |
| `hudson-west-new-york-burning.html` (captured 2026-12-27 15:45:07 UTC) | https://ecode360.com/38387022 |
| `hunterdon-county-parks.html` | https://www.co.hunterdon.nj.us/1206/Rules-Regulations |
| `mercer-hopewell-burning.html` | https://ecode360.com/36093257 |
| `middlesex-woodbridge-burning.html` | https://ecode360.com/35052984 |
| `monmouth-county-parks.pdf` | https://www.co.monmouth.nj.us/documents/132/general-rules-and-regs-january-2024-web.pdf |
| `morris-county-parks.html` | https://www.morriscountynj.gov/Departments/Sheriff/Patrol-Division/Park-Rules-and-Regulations |
| `ocean-stafford-burning.html` | https://ecode360.com/11378438 |
| `passaic-west-milford-burning.html` | https://ecode360.com/26805123 |
| `salem-city-burning.html` | https://ecode360.com/12295821 |
| `somerset-bernards-burning.html` | https://ecode360.com/36762225 |
| `sussex-sparta-burning.html` | https://ecode360.com/35835846 |
| `union-county-parks.headers.json` | https://ucnj.org/commissioners/wp-content/uploads/sites/29/2026/04/Laws-of-Union-County-2026.pdf |
| `union-county-parks.pdf` (December 13, 2026, `f3c2656`) | [Union County Code § 115-7, pp. 227–228](https://ucnj.org/commissioners/wp-content/uploads/sites/29/2026/04/Laws-of-Union-County-2026.pdf#page=227) · The December 29 archive check covered A–E. The parser checks the entire PDF. |
| `warren-liberty-burning.html` | https://ecode360.com/14154687 |
