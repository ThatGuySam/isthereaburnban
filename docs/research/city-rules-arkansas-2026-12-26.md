# Arkansas city burning rules: stopped at the capability check

**No city rules were researched. 0 of 15 cities have a confirmed rule.** This cloud session's network settings block city websites, so no official page could be opened. The brief said to stop in that case. There are no drafts and no JSON file, because there is no evidence to put in them.

- **Checked:** December 27, 2026, about 05:30 UTC
- **Do not use the search leads below on the site.** They come from search summaries. Nobody has read the pages.

## What was tried

| Tool | Result | Refused by |
| --- | --- | --- |
| Shell (`curl`) | 17 of 17 failed | Network settings |
| Built-in web reader | 2 of 2 failed | Most likely network settings |
| Web search | Worked | Not blocked |

The environment ("Default") allows package registries and connector hosts only. Its list of extra allowed hosts is empty. No site returned a response, so we don't yet know whether any city site would refuse an automated reader.

**Shell.** All 17 connections failed at the proxy. The log printed a reason for only five, marked * below: "HTTP 403 (this session's network settings don't allow this host)". It cut off the other reasons. Some addresses were guesses and may not exist.

- **Little Rock:** www.littlerock.gov (tried twice)
- **Texarkana:** www.texarkanaar.gov, ci.texarkana.ar.us, arkansas.texarkana.gov, www.txkusa.org
- **El Dorado:** www.goeldorado.com, www.eldoradoar.gov, www.cityofeldoradoar.com
- **Hope:** www.hopearkansas.net, www.hopeusa.com
- **Beebe:** www.beebeark.org*, www.beebear.gov*
- **State and code sites:** www.arkansas.gov, www.agriculture.arkansas.gov*, library.municode.com*, law.justia.com*

**Web reader.** www.littlerock.gov and www.beebeark.org both gave `getaddrinfo ENOTFOUND`. The tool says this means the host is outside the allowed network or doesn't exist. Search lists pages on both, so the network settings are the likely cause.

The other ten cities were not tried.

## Addresses search turned up

Unread leads for the next attempt. None was opened.

| City | Address to try |
| --- | --- |
| Little Rock | [Fees and permits](https://littlerock.gov/city-administration/city-departments/fire-department/fees-permits) |
| Texarkana | [Fire department](https://www.texarkanaar.gov/departments/fire.php) |
| El Dorado | [Fire marshal](https://eldoradofirear.gov/need-an-inspection) |
| Beebe | [Fire department](https://www.beebeark.org/page/fire-department) |
| Fort Smith | [Fire ordinances](https://www.fortsmithar.gov/government/departments/fire/fire-ordinances) |
| Bella Vista | [Burn permit](https://www.bellavistaar.gov/i_want_to/apply_for/controlled_burn_permit.php) |
| Searcy | [Fire department](https://www.cityofsearcy.org/fire-department) |
| State | [Open burning](https://adeq.state.ar.us/air/compliance/yardwaste.aspx) |

- One search for Hope found no official city site.
- Search for Texarkana mostly returned Texarkana, Texas. Its rules don't apply here.
- Beebe appears under both beebeark.org and beebeark.gov. Check which is current.

## To unblock this

Use either one, then run the same brief again:

1. **Broader network access** for the environment that runs the research. This suits the job because most of the 15 cities' addresses aren't known yet.
2. **Named hosts** under Allowed domains. Start with the addresses above plus library.municode.com and ecode360.com. More will be needed as cities are found.

Steps: [network access settings](https://code.claude.com/docs/en/cloud-environments#network-access). "Default" is shared by other work, so a separate environment for research would keep the wider access contained.

## Still open

Everything in the brief, including whether an Arkansas statute settles if a county judge's burn ban reaches inside cities. That was not checked.
