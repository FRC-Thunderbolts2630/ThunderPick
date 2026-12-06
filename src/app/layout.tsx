import type { Metadata, Viewport } from "next";
import { inter, rethinkSans } from "@/app/ui/fonts";
import { Analytics } from "@vercel/analytics/react"
import Script from "next/script";
import "./globals.css";
import Providers from "@/app/providers";


export const metadata: Metadata = {
  title: 'ThunderPick - FRC Alliance Selection',
  description: 'Upload CSV data, create computed columns, and build your perfect FRC alliance picklist',
  metadataBase: new URL('https://quick-pick-psi.vercel.app/'),
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#090C12',
  colorScheme: 'dark',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="icon" href="/icon.png" sizes="any" />
      </head>
      <body
        className={`${inter.variable} ${rethinkSans.variable} font-sans antialiased dark bg-bg text-fg`}
      >
        <Script
          id="clarity-script"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              (function(c,l,a,r,i,t,y){
                  c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};
                  t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;
                  y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);
              })(window, document, "clarity", "script", "twr055bt3y");
            `,
          }}
        />
        <Analytics />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
