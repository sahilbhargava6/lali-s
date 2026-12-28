import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      // Admin blog studio: nothing there for search results
      disallow: '/dashboard',
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
