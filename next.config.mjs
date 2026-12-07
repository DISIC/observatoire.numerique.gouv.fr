import { withPayload } from '@payloadcms/next/withPayload';

// URL absolues des médias renvoyées par Payload quand serverURL est défini
const getPublicOrigin = () => {
	const url = process.env.NEXT_PUBLIC_SERVER_URL || process.env.NEXTAUTH_URL;
	if (!url) return null;
	try {
		return new URL(url);
	} catch {
		return null;
	}
};
const publicOrigin = getPublicOrigin();

/** @type {import('next').NextConfig} */
const nextConfig = {
	reactStrictMode: true,
	poweredByHeader: false,
	images: {
		minimumCacheTTL: 604800,
		...(publicOrigin
			? {
					remotePatterns: [
						{
							protocol: publicOrigin.protocol.replace(':', ''),
							hostname: publicOrigin.hostname,
							...(publicOrigin.port ? { port: publicOrigin.port } : {}),
							pathname: '/api/payload-media/**'
						}
					]
			  }
			: {})
	},
	async headers() {
		return [
			{
				source: '/:path*',
				headers: [
					{ key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
					{ key: 'X-Frame-Options', value: 'SAMEORIGIN' },
					{ key: 'X-Content-Type-Options', value: 'nosniff' },
					{ key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
					{
						key: 'Permissions-Policy',
						value: 'camera=(), microphone=(), geolocation=()'
					},
					...(process.env.NODE_ENV === 'production'
						? [
								{
									key: 'Strict-Transport-Security',
									value: 'max-age=31536000; includeSubDomains'
								}
						  ]
						: [])
				]
			}
		];
	},
	i18n: {
		locales: ['fr'],
		defaultLocale: 'fr'
	},
	webpack: (config, { isServer }) => {
		config.module.rules.push({
			test: /\.woff2$/,
			type: 'asset/resource'
		});

		return config;
	},
	transpilePackages: ['@codegouvfr/react-dsfr', 'tss-react']
};

export default withPayload(nextConfig);
