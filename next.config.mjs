/** @type {import('next').NextConfig} */
const nextConfig = {
  // tests build into their own folder, so a page being looked at never loses its files
  distDir: process.env.NIGHT_DIST || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"], qualities: [75, 90] },
};
export default nextConfig;
