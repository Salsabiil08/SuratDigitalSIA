/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  serverExternalPackages: ['@sparticuz/chromium', 'puppeteer-core'],
  outputFileTracingIncludes: {
    '/surat/**': ['./node_modules/@sparticuz/chromium/bin/**/*','./node_modules/docx-preview/dist/docx-preview.min.js','./node_modules/jszip/dist/jszip.min.js'],
    '/api/dispositions/*/result': ['./node_modules/pdfjs-dist/package.json','./node_modules/pdfjs-dist/legacy/build/**/*'],
  },
};

export default nextConfig;

