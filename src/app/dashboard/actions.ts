"use server";

// Blog Studio server actions. Every write checks the signed admin session cookie first and then
// uses the server-only service-role client, so the public anon key never needs write access.
// Errors are returned (not thrown) because Next.js hides thrown error messages in production.

import { cookies } from "next/headers";
import {
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  isAdminConfigured,
  passcodeMatches,
  verifySessionToken,
} from "@/lib/admin-auth";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { describeSupabaseError } from "@/lib/supabase";
import { blogPath, isUuid, slugify } from "@/lib/slug";

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; notice?: string }
  | { ok: false; error: string; sessionExpired?: boolean };

export interface BlogInput {
  title: string;
  summary: string;
  content: string;
  image_url: string | null;
  author: string;
  meta_title: string | null;
  meta_description: string | null;
  meta_keywords: string | null;
  slug: string;
}

const SESSION_EXPIRED: ActionResult<never> = {
  ok: false,
  error: "Your admin session has expired. Please log in again.",
  sessionExpired: true,
};

const BLOG_IMAGES_BUCKET = "blog-images";
const MAX_IMAGE_BYTES = 3 * 1024 * 1024;

async function isAdmin() {
  const cookieStore = await cookies();
  return verifySessionToken(cookieStore.get(SESSION_COOKIE)?.value);
}

function failure(err: unknown, fallback: string): ActionResult<never> {
  return { ok: false, error: describeSupabaseError(err, fallback) };
}

// ---------------------------------------------------------------- auth

export async function login(passcode: string): Promise<ActionResult> {
  if (!isAdminConfigured()) {
    return { ok: false, error: "Admin login isn't set up: ADMIN_PASSCODE is missing from the server's environment variables." };
  }
  if (typeof passcode !== "string" || !passcodeMatches(passcode)) {
    // Slow down repeated guessing
    await new Promise((r) => setTimeout(r, 800));
    return { ok: false, error: "Incorrect passcode. Please verify and try again." };
  }
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, createSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return { ok: true };
}

export async function logout(): Promise<ActionResult> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
  return { ok: true };
}

export async function hasAdminSession(): Promise<boolean> {
  return isAdmin();
}

// ---------------------------------------------------------------- blog posts

function cleanText(value: unknown, maxLength: number) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanBlogInput(input: BlogInput) {
  const blog = {
    title: cleanText(input.title, 300),
    summary: cleanText(input.summary, 1000),
    content: cleanText(input.content, 200_000),
    image_url: cleanText(input.image_url, 3_000_000) || null,
    author: cleanText(input.author, 120) || "Lali's Buildmart Admin",
  };
  const seo = {
    meta_title: cleanText(input.meta_title, 300) || null,
    meta_description: cleanText(input.meta_description, 500) || null,
    meta_keywords: cleanText(input.meta_keywords, 500) || null,
  };
  return { blog, seo };
}

// PostgREST reports an unknown column as PGRST204 (or Postgres 42703)
function isMissingColumnError(error: { code?: string; message?: string } | null) {
  return !!error && (error.code === "PGRST204" || error.code === "42703" || /column/i.test(error.message ?? ""));
}

export async function saveBlog(input: BlogInput, editingId: string | null): Promise<ActionResult<{ path: string }>> {
  if (!(await isAdmin())) return SESSION_EXPIRED;

  const { blog, seo } = cleanBlogInput(input);
  if (!blog.title || !blog.summary || !blog.content) {
    return { ok: false, error: "Please fill in the title, summary, and article content." };
  }

  // Empty slug field -> generate from the title
  const slug = slugify(cleanText(input.slug, 300) || blog.title);
  if (!slug) {
    return { ok: false, error: "Please enter a URL slug using letters or numbers." };
  }
  if (isUuid(slug)) {
    return { ok: false, error: "That URL slug looks like an article ID. Please choose a different slug." };
  }

  try {
    const supabase = getSupabaseAdmin();

    // Slugs must be unique. A missing column means the slug setup SQL hasn't been run yet.
    let slugSupported = true;
    let dupQuery = supabase.from("blogs").select("id").eq("slug", slug);
    if (editingId) dupQuery = dupQuery.neq("id", editingId);
    const { data: duplicates, error: dupError } = await dupQuery.limit(1);
    if (dupError) {
      if (!isMissingColumnError(dupError)) throw dupError;
      slugSupported = false;
    } else if (duplicates.length > 0) {
      return {
        ok: false,
        error: `Another article already uses the web address /blog/${slug}. Please change the URL slug, for example to "${slug}-2".`,
      };
    }

    const write = (row: Record<string, unknown>) =>
      editingId
        ? supabase.from("blogs").update(row).eq("id", editingId).select("id")
        : supabase.from("blogs").insert([row]).select("id");

    // Save everything; if optional columns (slug, SEO) don't exist yet, fall back to fewer fields
    const rows: Record<string, unknown>[] = [
      ...(slugSupported ? [{ ...blog, ...seo, slug }] : []),
      { ...blog, ...seo },
      blog,
    ];
    let result = await write(rows[0]);
    let saved = rows[0];
    for (const row of rows.slice(1)) {
      if (!isMissingColumnError(result.error)) break;
      result = await write(row);
      saved = row;
    }

    const { data, error } = result;
    if (error) {
      if (error.code === "23505") {
        return { ok: false, error: `Another article already uses the web address /blog/${slug}. Please change the URL slug.` };
      }
      throw error;
    }
    if (!data || data.length === 0) {
      return { ok: false, error: "That article no longer exists. It may have been deleted." };
    }

    const skipped = [!("slug" in saved) && "URL slug", !("meta_title" in saved) && "SEO fields"].filter(Boolean);
    const notice = skipped.length
      ? `Article saved, but the ${skipped.join(" and ")} could not be stored because the database is missing ${skipped.length > 1 ? "those columns" : "that column"}. Run the latest setup SQL in the Supabase SQL Editor.`
      : undefined;

    const savedSlug = "slug" in saved ? slug : null;
    return { ok: true, notice, data: { path: blogPath({ id: data[0].id, slug: savedSlug }) } };
  } catch (err) {
    return failure(err, "Failed to save blog post.");
  }
}

export async function deleteBlog(id: string): Promise<ActionResult> {
  if (!(await isAdmin())) return SESSION_EXPIRED;
  if (typeof id !== "string" || !id) return { ok: false, error: "Missing article id." };

  try {
    const { data, error } = await getSupabaseAdmin().from("blogs").delete().eq("id", id).select("id");
    if (error) throw error;
    if (!data || data.length === 0) return { ok: false, error: "That article was already deleted." };
    return { ok: true };
  } catch (err) {
    return failure(err, "Failed to delete post.");
  }
}

// ---------------------------------------------------------------- cover images

export async function uploadCoverImage(formData: FormData): Promise<ActionResult<{ url: string }>> {
  if (!(await isAdmin())) return SESSION_EXPIRED;

  const file = formData.get("file");
  if (!(file instanceof File) || !file.type.startsWith("image/")) {
    return { ok: false, error: "Please upload a valid image file (PNG, JPG, WebP)." };
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return { ok: false, error: "That image is too large. Please use an image under 3 MB." };
  }

  try {
    const supabase = getSupabaseAdmin();
    const ext = file.type === "image/webp" ? "webp" : file.type === "image/png" ? "png" : "jpg";
    const fileName = `blog-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const upload = () =>
      supabase.storage.from(BLOG_IMAGES_BUCKET).upload(fileName, file, { contentType: file.type, upsert: false });

    let { error } = await upload();
    // First upload on a fresh project: create the public bucket, then retry
    if (error && /bucket not found/i.test(error.message)) {
      const created = await supabase.storage.createBucket(BLOG_IMAGES_BUCKET, { public: true });
      if (created.error && !/already exists/i.test(created.error.message)) throw created.error;
      ({ error } = await upload());
    }
    if (error) throw error;

    const { data } = supabase.storage.from(BLOG_IMAGES_BUCKET).getPublicUrl(fileName);
    return { ok: true, data: { url: data.publicUrl } };
  } catch (err) {
    return failure(err, "Failed to upload the image.");
  }
}
