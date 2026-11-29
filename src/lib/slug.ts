// URL slugs for blog posts: /blog/<slug>. Shared by the dashboard (live preview) and the server (validation).

export const SLUG_MAX_LENGTH = 80;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Post ids are UUIDs; anything else in /blog/<key> is treated as a slug. */
export function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

/** "Top 10 Hardware Brands (2026): Häfele & Yale" -> "top-10-hardware-brands-2026-hafele-and-yale" */
export function slugify(input: string) {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "") // strip accents: Häfele -> Hafele
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’]/g, "") // Lali's -> lalis
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/-+$/g, "");
}

/** Lighter clean-up while the admin types, so a trailing hyphen can still be typed. */
export function normalizeSlugInput(input: string) {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+/, "")
    .slice(0, SLUG_MAX_LENGTH);
}

export function blogPath(blog: { id: string; slug?: string | null }) {
  return `/blog/${blog.slug || blog.id}`;
}
