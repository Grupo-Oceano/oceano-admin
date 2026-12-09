/**
 * RockyPoint.net staff roles (RPN 10 matrix). `moderator`: review partners and listings, Escapia keying,
 * read the directory and inquiries. `admin`: all of that plus the plans editor (and, in phase B, refunds,
 * credits and manual tiers). Owners get `owner` from `siteRoleOf`; their site token carries `admin`.
 * The RPN API enforces the role; these checks are UX and defence in depth.
 */
export const RPN_SITE = "rpn";

/** May open admin-only RPN screens and run admin-only RPN actions. */
export const rpnIsAdmin = (role: string | null | undefined): boolean =>
  role === "admin" || role === "owner";
