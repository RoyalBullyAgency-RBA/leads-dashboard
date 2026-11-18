// #111: a Client's domains in the Client config module (src/lib/contacts.ts): each one's role, who
// owns it, who controls its DNS and where its mail is hosted, catch-all for a Facade domain, and
// its Client sites for the business details. Made-up names: real ones live only in the database.
import { describe, expect, it } from "vitest";
import {
  clientDomains,
  configHistory,
  domainName,
  domainProblem,
  type ConfigChangeRow,
  type DomainInput,
  type DomainRow,
} from "@/lib/contacts";

const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";

function domain(clientId: string, name: string, more: Partial<DomainRow> = {}): DomainRow {
  return {
    id: `${clientId}-${name}`,
    client_id: clientId,
    name,
    role: "client_site",
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
    ...more,
  };
}

describe("clientDomains", () => {
  it("shows catch-all on for a Facade domain, and none for a domain that is only a Client site", () => {
    const { domains } = clientDomains(
      [
        domain(FLYING_COW, "flyingcow.example"),
        domain(FLYING_COW, "flyingcowmail.example", { role: "facade_domain" }),
        domain(FLYING_COW, "flyingcowroofing.example", { role: "both" }),
      ],
      FLYING_COW,
    );
    expect(domains.map((d) => [d.name, d.role, d.catchAll])).toEqual([
      ["flyingcow.example", "Client site", null],
      ["flyingcowmail.example", "Facade domain", "on"],
      ["flyingcowroofing.example", "Client site and Facade domain", "on"],
    ]);
  });

  it("gives as the Client's Client sites its domains with a Client-site role, and only its own", () => {
    const { clientSites } = clientDomains(
      [
        domain(FLYING_COW, "flyingcowroofing.example", { role: "both" }),
        domain(FLYING_COW, "flyingcowmail.example", { role: "facade_domain" }),
        domain(FLYING_COW, "flyingcow.example"),
        domain(NU_SUNN, "nusunn.example"),
      ],
      FLYING_COW,
    );
    expect(clientSites).toEqual(["flyingcow.example", "flyingcowroofing.example"]);
  });

  it("gives a Client with no domain no Client sites, for its business details to say none yet", () => {
    const view = clientDomains([domain(NU_SUNN, "nusunn.example")], FLYING_COW);
    expect(view).toEqual({ domains: [], clientSites: [] });
  });

  it("says who owns each domain, who controls its DNS and where its mail is hosted, or none yet", () => {
    const { domains } = clientDomains(
      [
        domain(FLYING_COW, "flyingcow.example", {
          owner: "client",
          dns_control: "royal_bully",
          mail_host: "other",
          mail_company: "Google Workspace",
        }),
        domain(FLYING_COW, "flyingcowmail.example", { role: "facade_domain" }),
      ],
      FLYING_COW,
    );
    expect(domains.map((d) => [d.name, d.owner, d.dnsControl, d.mailHost])).toEqual([
      ["flyingcow.example", "the Client", "Royal Bully", "Google Workspace"],
      ["flyingcowmail.example", "None yet", "None yet", "None yet"],
    ]);
  });
});

describe("domainProblem", () => {
  const clients = [
    { id: FLYING_COW, name: "Flying Cow Roofing" },
    { id: NU_SUNN, name: "Nu Sunn" },
  ];
  const rows = [domain(NU_SUNN, "nusunn.example"), domain(FLYING_COW, "flyingcow.example")];
  const typed = (name: string, more: Partial<DomainInput> = {}): DomainInput => ({
    name,
    role: "client_site",
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
    ...more,
  });

  it("refuses a domain name another Client already has, naming that Client", () => {
    expect(domainProblem(typed("NuSunn.example"), rows, clients, FLYING_COW)).toBe(
      "nusunn.example is already Nu Sunn's domain.",
    );
  });

  it("refuses a domain name the Client already has", () => {
    expect(domainProblem(typed("flyingcow.example"), rows, clients, FLYING_COW)).toBe(
      "flyingcow.example is already Flying Cow Roofing's domain.",
    );
  });

  it("takes the name a domain already has when that domain is the one being changed", () => {
    expect(
      domainProblem(
        typed("flyingcow.example", { owner: "client" }),
        rows,
        clients,
        FLYING_COW,
        `${FLYING_COW}-flyingcow.example`,
      ),
    ).toBeNull();
  });

  it("takes a new domain name written as an address, and refuses one that isn't a domain", () => {
    expect(
      domainProblem(typed("https://www.FlyingCowRoofing.example/"), rows, clients, FLYING_COW),
    ).toBeNull();
    expect(domainName("https://www.FlyingCowRoofing.example/")).toBe(
      "www.flyingcowroofing.example",
    );
    expect(domainProblem(typed(""), rows, clients, FLYING_COW)).toBe("Type a domain name.");
    expect(domainProblem(typed("flying cow"), rows, clients, FLYING_COW)).toBe(
      "That isn't a domain name, such as flyingcow.com.",
    );
  });

  // Review 1, F1: History says another company by its name, so it can't read as a fixed choice.
  it("refuses another company named as one of the choices, whatever its case or spacing", () => {
    expect(
      domainProblem(
        typed("new.example", { owner: "other", owner_company: "Royal  bully" }),
        rows,
        clients,
        FLYING_COW,
      ),
    ).toBe("Royal  bully is one of the choices: pick it instead of Another company.");
    expect(
      domainProblem(
        typed("new.example", { dns_control: "other", dns_company: "THE CLIENT" }),
        rows,
        clients,
        FLYING_COW,
      ),
    ).toBe("THE CLIENT is one of the choices: pick it instead of Another company.");
    expect(
      domainProblem(
        typed("new.example", { mail_host: "other", mail_company: "none yet" }),
        rows,
        clients,
        FLYING_COW,
      ),
    ).toBe("none yet is one of the choices: pick it instead of Another company.");
    expect(
      domainProblem(
        typed("new.example", { owner: "other", owner_company: "Royal Bully Hosting" }),
        rows,
        clients,
        FLYING_COW,
      ),
    ).toBeNull();
  });

  it("refuses another company that isn't named", () => {
    expect(
      domainProblem(
        typed("new.example", { dns_control: "other", dns_company: " " }),
        rows,
        clients,
        FLYING_COW,
      ),
    ).toBe("Name the company that controls its DNS.");
    expect(domainProblem(typed("new.example", { owner: "other" }), rows, clients, FLYING_COW)).toBe(
      "Name the company that owns it.",
    );
    expect(
      domainProblem(typed("new.example", { mail_host: "other" }), rows, clients, FLYING_COW),
    ).toBe("Name the company that hosts its mail.");
  });
});

describe("configHistory of a domain", () => {
  const entry = (
    id: number,
    field: string,
    change: ConfigChangeRow["change"],
    before: string | null,
    after: string | null,
  ): ConfigChangeRow => ({
    id,
    client_id: FLYING_COW,
    table_name: "client_domains",
    row_id: "d1",
    field,
    change,
    before,
    after,
    changed_by: "stefan@example.com",
    changed_at: "2026-11-05T18:00:00Z",
  });

  it("says a domain was added, changed field by field and removed, as the database logs it", () => {
    const added =
      "flyingcow.example (Client site; owner: Royal Bully; DNS: none yet; mail: none yet)";
    const history = configHistory(
      [
        entry(1, "domain", "added", null, added),
        entry(
          2,
          "domain_role",
          "changed",
          "flyingcow.example (Client site)",
          "flyingcow.example (Client site and Facade domain)",
        ),
        entry(
          3,
          "domain_owner",
          "changed",
          "flyingcow.example (Royal Bully)",
          "flyingcow.example (the Client)",
        ),
        entry(
          4,
          "domain_dns",
          "changed",
          "flyingcow.example (none yet)",
          "flyingcow.example (Cloudflare)",
        ),
        entry(
          5,
          "domain_mail",
          "changed",
          "flyingcow.example (none yet)",
          "flyingcow.example (Royal Bully)",
        ),
        entry(6, "domain", "changed", "flyingcow.example", "flyingcowroofing.example"),
        entry(7, "domain", "removed", added.replace("flyingcow", "flyingcowroofing"), null),
      ],
      FLYING_COW,
    );
    expect(history.map((h) => h.what).reverse()).toEqual([
      `Domain added: ${added}`,
      "Domain role changed from flyingcow.example (Client site) to flyingcow.example (Client site and Facade domain)",
      "Domain owner changed from flyingcow.example (Royal Bully) to flyingcow.example (the Client)",
      "Domain DNS control changed from flyingcow.example (none yet) to flyingcow.example (Cloudflare)",
      "Domain mail host changed from flyingcow.example (none yet) to flyingcow.example (Royal Bully)",
      "Domain changed from flyingcow.example to flyingcowroofing.example",
      `Domain removed: ${added.replace("flyingcow", "flyingcowroofing")}`,
    ]);
  });
});
