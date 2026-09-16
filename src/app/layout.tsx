import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "@/shared/components/ui/toaster";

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

import { getMessages, getLocale } from "next-intl/server";
import { LanguageProvider } from "@/localization/providers/LanguageProvider";
import { QueryProvider } from "@/providers/QueryProvider";
import { AuthProvider } from "@/authorization/providers/AuthProvider";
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
        className="font-sans antialiased bg-background text-foreground"
      >
        <QueryProvider>
          <MasterDataPrefetcher />
          <AuthProvider>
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
        </QueryProvider>
      </body>
    </html>
  );
}
