import { browserResource } from "@/lib/browser-resource";
import { fetchBlogPosts, type BlogPostListItem } from "@/lib/api";

export type BlogPostItem = {
  id: number;
  title: string;
  excerpt: string;
  slug: string;
  coverImage?: string;
  countrySlugs?: string[];
  tags?: string[];
  publishedAt?: string | null;
};

const publicPosts = new Map<string, () => Promise<BlogPostItem[]>>();
export function getPosts(lang: string): Promise<BlogPostItem[]> {
  if (typeof window === 'undefined') return loadPosts(lang);
  let resource = publicPosts.get(lang);
  if (!resource) { resource = browserResource(() => loadPosts(lang)); publicPosts.set(lang, resource); }
  return resource().catch(() => []);
}

async function loadPosts(lang: string): Promise<BlogPostItem[]> {
  try {
    const posts = await fetchBlogPosts({ lang });
    return (posts || []).map((post: BlogPostListItem) => ({
      id: post.id,
      title: post.title,
      excerpt: post.excerpt,
      slug: post.slug,
      coverImage: post.hero_image_url || undefined,
      tags: ["eu"],
      countrySlugs: undefined,
      publishedAt: post.published_at,
    }));
  } catch (error) {
    console.error("Failed to load blog posts for slider.", error);
    throw error;
  }
}
