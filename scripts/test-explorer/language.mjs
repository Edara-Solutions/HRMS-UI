const ignore = new Set(
  "a an and are as at be been by can could did do does doing for from given has have how i if in into is it its me my of on or our out please should show that the their then there these this to was we were what when where which who why will with would you your test tests tested testing check checks covered cover coverage case cases scenario scenarios already happens happen make verify verified verifies allow allows allowed whether".split(
    " ",
  ),
);
const families = [
  "login signin authenticate authentication logging logged",
  "logout signout logoff",
  "password passwords passphrase",
  "reset resetting recovery recover recovered forgot forgotten",
  "employee employees person people worker workers staff",
  "company companies tenant tenants",
  "permission permissions grant grants privilege privileges authorization authorize authorized",
  "deny denied refuse refuses refused reject rejects rejected rejection forbidden block blocked blocks prevent prevents disallow unauthorized",
  "delete deletes deleting deleted deletion remove removed removes removal",
  "duplicate duplicates repeated uniqueness unique conflict conflicting",
  "change changes changed changing update updates updating edit editing edits patch",
  "create creates creating creation add adds adding register registration",
  "expire expires expired expiry expiration",
  "invite invites invited invitation invitations inviting",
  "email emails mail messages",
  "revoke revokes revoked revocation",
  "role roles",
  "branch branches",
  "session sessions",
  "job jobs",
  "plan plans",
  "department departments",
  "notification notifications",
  "lead leads",
  "user users",
  "price prices pricing",
  "access accessible",
  "retry retries retried",
  "invalid malformed incorrect wrong",
  "active enabled",
  "disabled inactive",
  "link links",
  "limit limits throttling throttle throttled",
  "list lists listing listed",
  "display displays visible shows shown",
  "hide hidden hides conceal conceals",
];
const dictionary = new Map(
  families.flatMap((group) => group.split(" ").map((word) => [word, group.split(" ")[0]])),
);

export function concepts(text) {
  const words =
    text
      .replace(/([a-z])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .replace(/\b(?:log|sign)(?:s|ged|ging|ned|ning)?[\s-]+in\b/g, "login")
      .replace(/\b(?:log|sign)(?:s|ged|ging|ned|ning)?[\s-]+out\b/g, "logout")
      .replace(/\brate[- ]limit(?:ed|ing)?\b/g, "limit")
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  return [
    ...new Set(
      words.filter((word) => !ignore.has(word)).map((word) => dictionary.get(word) ?? word),
    ),
  ];
}

export function searchScore(test, query, words) {
  if (!query) return 1;
  if (test.index.includes(query)) return 100 + Number(test.title.toLowerCase().includes(query));
  if (!words.length) return 0;
  let hits = 0;
  let relevance = 0;
  for (const word of words) {
    if (test.terms.has(word)) {
      hits++;
      relevance += test.focus.has(word) ? 4 : 1;
    }
  }
  return hits >= Math.ceil(words.length * 0.75) ? relevance + hits * 2 : 0;
}
