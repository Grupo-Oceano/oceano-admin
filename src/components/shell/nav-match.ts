/** `exact`: only the href itself. `prefix`: the href and every path below it (a section and its detail pages). */
export type NavMatch = "exact" | "prefix";

const normalize = (path: string) =>
  path.length > 1 && path.endsWith("/") ? path.slice(0, -1) : path;

const within = (path: string, base: string) =>
  path === base || path.startsWith(`${base === "/" ? "" : base}/`);

/**
 * Whether a nav link is the current page. Trailing slashes don't matter. `alsoMatch` lists more sections
 * (prefix-matched) that belong to the link, e.g. request detail pages under the Reviews pill. Pure.
 */
export function isNavActive(
  pathname: string,
  href: string,
  match: NavMatch = "exact",
  alsoMatch: readonly string[] = [],
): boolean {
  const path = normalize(pathname);
  const target = normalize(href);
  if (match === "exact" ? path === target : within(path, target)) return true;
  return alsoMatch.some((extra) => within(path, normalize(extra)));
}
