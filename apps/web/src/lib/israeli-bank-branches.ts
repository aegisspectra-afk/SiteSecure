export type BankBranch = { code: string; name: string; city: string; address: string };

type BranchTuple = [code: string, name: string, city: string, address: string];

const cache = new Map<string, Promise<BankBranch[]>>();

/** Lazy-loads the branch list of one bank (the JSON is a separate chunk, ~55KB for all banks). */
export function loadBankBranches(bankCode: string): Promise<BankBranch[]> {
  let hit = cache.get(bankCode);
  if (!hit) {
    hit = import("../data/il-bank-branches.json")
      .then((m) => {
        const all = m.default as unknown as Record<string, BranchTuple[]>;
        return (all[bankCode] ?? []).map(([code, name, city, address]) => ({ code, name, city, address }));
      })
      .catch((err) => {
        cache.delete(bankCode);
        throw err;
      });
    cache.set(bankCode, hit);
  }
  return hit;
}

const norm = (s: string) => s.toLowerCase().replace(/["'״׳\-–־.,]/g, " ").replace(/\s+/g, " ").trim();

/** Every whitespace-separated token must appear in code / name / city / address. */
export function filterBranches(branches: readonly BankBranch[], query: string): BankBranch[] {
  const tokens = norm(query).split(" ").filter(Boolean);
  if (tokens.length === 0) return [...branches];
  return branches.filter((b) => {
    const hay = norm(`${b.code} ${b.name} ${b.city} ${b.address}`);
    return tokens.every((t) => hay.includes(t));
  });
}

export const branchLabel = (b: BankBranch): string => `${b.code} · ${b.name}`;

// the source data sometimes ends an address with the placeholder "ללא" ("none")
const cleanAddress = (s: string) => s.replace(/(^|\s)ללא$/, "").trim();

export const branchDetail = (b: BankBranch): string =>
  [b.city, cleanAddress(b.address)].filter((x) => x && x !== b.name).join(" · ");
