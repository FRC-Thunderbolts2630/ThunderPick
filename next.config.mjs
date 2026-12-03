/** @type {import('next').NextConfig} */
const nextConfig = {
    // QA builds use a separate folder so they don't clobber a running `pnpm dev`.
    distDir: process.env.NEXT_DIST_DIR || '.next',
    async redirects() {
        // The old Statbotics /event pages were removed; send old links to the picklist.
        return [
            { source: '/event', destination: '/picklist', permanent: false },
            { source: '/event/:path*', destination: '/picklist', permanent: false },
        ];
    },
};

export default nextConfig;
