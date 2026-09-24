"use client"

import { ThemeProvider as NextThemesProvider } from "next-themes"

/**
 * Dark/light theme provider (next-themes, class strategy matching the
 * `.dark` scope in globals.css). Default is light — the enterprise look —
 * but the user's explicit choice is persisted and respected on reload.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
    >
      {children}
    </NextThemesProvider>
  )
}
