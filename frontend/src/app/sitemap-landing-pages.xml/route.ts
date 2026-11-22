import { proxySitemap } from "@/lib/sitemap-proxy";
export async function GET() { return proxySitemap("landing-pages"); }
