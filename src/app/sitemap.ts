import type { MetadataRoute } from 'next';
import { supabase } from '@/lib/supabase';
import { blogPath } from '@/lib/slug';
import { SITE_URL } from '@/lib/site';

// Rebuilt at most once an hour, so new blog posts appear without a redeploy
export const revalidate = 3600;

const PAGES: { path: string; changeFrequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; priority: number }[] = [
  { path: '/', changeFrequency: 'weekly', priority: 1 },
  { path: '/products', changeFrequency: 'weekly', priority: 0.9 },
  { path: '/projects', changeFrequency: 'monthly', priority: 0.8 },
  { path: '/blog', changeFrequency: 'daily', priority: 0.8 },
  { path: '/about', changeFrequency: 'monthly', priority: 0.7 },
  { path: '/contact', changeFrequency: 'yearly', priority: 0.7 },
  { path: '/privacy', changeFrequency: 'yearly', priority: 0.2 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.2 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages: MetadataRoute.Sitemap = PAGES.map(({ path, changeFrequency, priority }) => ({
    url: path === '/' ? SITE_URL : `${SITE_URL}${path}`,
    changeFrequency,
    priority,
  }));

  // If the blog database is unreachable, still serve the main pages
  const { data, error } = await supabase
    .from('blogs')
    .select('id, slug, created_at')
    .order('created_at', { ascending: false });
  if (error) {
    console.error('sitemap: could not load blog posts:', error.message);
    return pages;
  }

  const posts: MetadataRoute.Sitemap = (data ?? []).map((blog) => ({
    url: `${SITE_URL}${blogPath(blog)}`,
    lastModified: blog.created_at,
    changeFrequency: 'monthly',
    priority: 0.6,
  }));

  return [...pages, ...posts];
}
