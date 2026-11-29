import type { Metadata } from 'next';
import { cache } from 'react';
import { permanentRedirect } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import { isUuid } from '@/lib/slug';
import { ArrowLeft, Calendar, User, BookOpen } from 'lucide-react';
import Link from 'next/link';
import ArticleContent from '@/components/ArticleContent';

export const dynamic = 'force-dynamic';

interface Blog {
  id: string;
  title: string;
  summary: string;
  content: string;
  image_url: string;
  author: string;
  created_at: string;
  meta_title?: string;
  meta_description?: string;
  meta_keywords?: string;
  slug?: string | null;
}

// The route segment is /blog/<key>: the post's URL slug, or its id (older links and posts saved before slugs)
interface PageProps {
  params: Promise<{ id: string }>;
}

// Shared by generateMetadata and the page so each request queries the database once
const getBlog = cache(async (key: string): Promise<Blog | null> => {
  const { data } = await supabase
    .from('blogs')
    .select('*')
    .eq(isUuid(key) ? 'id' : 'slug', key)
    .maybeSingle();
  return data;
});

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const blog = await getBlog(id);

  if (!blog) {
    return {
      title: "Article Not Found | Lali's Buildmart",
      description: "The requested article could not be found.",
    };
  }

  const title = blog.meta_title?.trim() || `${blog.title} | Lali's Buildmart`;
  const description = blog.meta_description?.trim() || blog.summary;
  const keywords = blog.meta_keywords 
    ? blog.meta_keywords.split(',').map((k: string) => k.trim()) 
    : undefined;

  return {
    title,
    description,
    keywords,
    authors: [{ name: blog.author || "Lali's Buildmart Admin" }],
    openGraph: {
      title,
      description,
      type: 'article',
      publishedTime: blog.created_at,
      authors: [blog.author || "Lali's Buildmart Admin"],
      images: blog.image_url ? [{ url: blog.image_url }] : [],
    },
    twitter: {
      card: blog.image_url ? 'summary_large_image' : 'summary',
      title,
      description,
      images: blog.image_url ? [blog.image_url] : [],
    },
  };
}

export default async function BlogDetail({ params }: PageProps) {
  const { id } = await params;
  const blog = await getBlog(id);

  // Old id-based link to a post that now has a slug: send visitors (and Google) to the slug address
  if (blog?.slug && isUuid(id)) {
    permanentRedirect(`/blog/${blog.slug}`);
  }

  if (!blog) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center pt-28 pb-12 px-4">
        <div className="bg-white border border-slate-100 p-8 rounded-3xl max-w-md w-full shadow-lg text-center">
          <BookOpen className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <h3 className="text-xl font-bold text-[#111111] mb-2">Article Not Found</h3>
          <p className="text-gray-500 text-sm mb-6">
            The blog post you are looking for does not exist or may have been deleted by the administrator.
          </p>
          <Link
            href="/blog"
            className="inline-flex items-center justify-center gap-2 bg-[#D22027] hover:bg-[#b01920] text-white px-6 py-3 rounded-full font-bold text-sm transition-colors shadow-lg shadow-red-500/20"
          >
            <ArrowLeft className="w-4 h-4" /> Back to Blog Feed
          </Link>
        </div>
      </div>
    );
  }

  return (
    <article className="w-full min-h-screen bg-slate-50 pt-24 md:pt-28 pb-16 md:pb-20">
      <div className="max-w-4xl mx-auto px-4 md:px-8">
        
        {/* Navigation Back Link */}
        <Link 
          href="/blog" 
          className="inline-flex items-center gap-2 text-sm font-bold text-[#D22027] hover:underline mb-6 md:mb-8"
        >
          <ArrowLeft className="w-4 h-4" /> Back to Articles
        </Link>

        {/* Hero Card */}
        <div className="bg-white rounded-[1.5rem] sm:rounded-[2rem] md:rounded-[2.5rem] overflow-hidden shadow-2xl border border-slate-100">
          
          {/* Header Image - Only rendered if an image exists */}
          {blog.image_url ? (
            <div className="h-56 sm:h-[300px] md:h-[450px] w-full relative bg-slate-100">
              <img 
                src={blog.image_url} 
                alt={blog.title} 
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent"></div>
            </div>
          ) : null}

          {/* Meta & Title */}
          <div className="px-5 py-6 sm:px-8 sm:py-8 md:p-12 border-b border-slate-100">
            <div className="flex flex-wrap gap-x-4 gap-y-2 items-center text-xs font-bold text-gray-500 mb-4 md:mb-6 uppercase tracking-wider">
              <div className="flex items-center gap-1.5">
                <User className="w-4 h-4 text-gray-400" />
                <span>{blog.author || "Lali's Buildmart Admin"}</span>
              </div>
              <span>•</span>
              <div className="flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-gray-400" />
                <span>
                  {new Date(blog.created_at).toLocaleDateString("en-US", {
                    month: "long",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </div>
            </div>

            <h1 className="text-2xl sm:text-3xl md:text-5xl font-black text-[#111111] leading-tight tracking-tight break-words">
              {blog.title}
            </h1>

            <p className="mt-4 md:mt-6 text-gray-500 text-base md:text-lg font-semibold leading-relaxed border-l-4 border-[#D22027] pl-4">
              {blog.summary}
            </p>
          </div>

          {/* Main Body Content */}
          <div className="px-5 py-8 sm:px-8 sm:py-10 md:p-12">
            <ArticleContent content={blog.content} />
          </div>

          {/* Footer Call to Action */}
          <div className="px-5 py-8 sm:px-8 md:px-12 bg-slate-900 text-white flex flex-col md:flex-row items-center justify-between gap-6 border-t border-slate-800 text-center md:text-left">
            <div>
              <h4 className="font-black text-lg md:text-xl">Need materials for your project?</h4>
              <p className="text-sm text-gray-400 mt-1">Get in touch with Lali's Buildmart for priority bulk order quotes.</p>
            </div>
            <Link 
              href="/contact" 
              className="w-full sm:w-auto text-center bg-[#D22027] text-white px-8 py-3.5 rounded-full font-bold text-sm hover:bg-[#b01920] transition-colors shadow-lg shadow-red-500/20 shrink-0"
            >
              Get Free Quote
            </Link>
          </div>

        </div>

      </div>
    </article>
  );
}
