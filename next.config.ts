import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    return { beforeFiles: [{source:'/', destination:'/universe.html', missing:[{type:'query',key:'client_gallery'},{type:'query',key:'staff'},{type:'header',key:'user-agent',value:'.*AmorriDesktop.*'}]}], afterFiles:[], fallback:[] };
  },
  async headers() {
    return [
      { source: '/assets/:path*', headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }] },
      { source: '/:path*', headers: [
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' }
      ] },
      { source: '/workspace', headers: [{key:'X-Robots-Tag',value:'noindex, nofollow, noarchive'},{key:'Cache-Control',value:'private, no-store'}] },
      { source: '/delivery/:path*', headers: [
        { key: 'Referrer-Policy', value: 'no-referrer' },
        { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
      ] }
    ];
  }
};
export default nextConfig;
