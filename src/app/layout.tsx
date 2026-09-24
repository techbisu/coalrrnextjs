import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/shared/components/ui/toaster";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "COALRR | ECL Land Department",
  description: "Eastern Coalfields Limited — Land Department digital workflow platform for land acquisition, census recording, compensation R&R, and document management.",
  keywords: ["Eastern Coalfields", "ECL", "land acquisition", "coal mining", "compensation", "R&R", "workflow", "COALRR"],
  authors: [{ name: "Eastern Coalfields Limited" }],
  icons: {
    icon: "/logo.svg",
  },
  openGraph: {
    title: "COALRR | ECL Land Department",
    description: "Digital workflow platform for Eastern Coalfields Limited Land Department — proposals, projects, census, payrolls, and document management.",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "COALRR | ECL Land Department",
    description: "Digital workflow platform for Eastern Coalfields Limited Land Department.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover", // respect notched-device safe areas
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

import { getMessages, getLocale } from "next-intl/server";
import { LanguageProvider } from "@/localization/providers/LanguageProvider";
import { QueryProvider } from "@/providers/QueryProvider";
import { ThemeProvider } from "@/providers/ThemeProvider";
import { AuthProvider } from "@/core/authorization/providers/AuthProvider";
import { UiStateProvider } from "@/providers/UiStateProvider";
import { NetworkStatus } from "@/providers/NetworkStatus";
import { NuqsAdapter } from 'nuqs/adapters/next/app';
import { MasterDataPrefetcher } from '@/core/master-lookup/components/MasterDataPrefetcher';
export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const messages = await getMessages();
  const locale = await getLocale();

  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} font-sans antialiased bg-background text-foreground`}
      >
        <QueryProvider>
          <ThemeProvider>
            <AuthProvider>
              <MasterDataPrefetcher />
              <UiStateProvider>
              <LanguageProvider messages={messages} locale={locale}>
                <NuqsAdapter>
                  {children}
                </NuqsAdapter>

                <Toaster />
                <NetworkStatus />
              </LanguageProvider>
            </UiStateProvider>
          </AuthProvider>
          </ThemeProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
