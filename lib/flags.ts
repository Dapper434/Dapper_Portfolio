// Switches for comparing and measuring. They only exist in test builds
// (NEXT_PUBLIC_TEST=1 npm run build); a normal build ignores them.
const TEST = process.env.NEXT_PUBLIC_TEST === "1";

export function flags() {
  if (!TEST) return { leaves: false, stats: false, drawer: false, cars: false };
  const q = new URLSearchParams(window.location.search);
  return { leaves: q.get("leaves") === "on", stats: q.has("stats"), drawer: q.has("drawer"), cars: q.get("road") === "cars" };
}
