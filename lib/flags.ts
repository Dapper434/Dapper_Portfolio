// Switches for comparing and measuring. They only exist in test builds
// (NEXT_PUBLIC_TEST=1 npm run build); a normal build ignores them.
const TEST = process.env.NEXT_PUBLIC_TEST === "1";

export function flags() {
  if (!TEST) return { leaves: true, stats: false };
  const q = new URLSearchParams(window.location.search);
  return { leaves: q.get("leaves") !== "off", stats: q.has("stats") };
}
