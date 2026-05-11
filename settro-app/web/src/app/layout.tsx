import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans, Outfit } from "next/font/google";
import { ThemeProvider } from "next-themes";
import { AuthKitProvider } from "@workos-inc/authkit-nextjs/components";
import { AcquisitionBridge } from "@/components/acquisition/AcquisitionBridge";
import { WorkOSBrowserBridge } from "@/components/providers/WorkOSBrowserBridge";
import "@/styles/globals.css";

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Settro - AI-Powered Restaurant Ordering",
  description: "AI takes orders via text, DMs, and missed calls—no staff needed",
  icons: {
    icon: "/favicon.png",
  },
};

const GOOGLE_TAG_ID = "G-WXK986D1G7";
const GOOGLE_TAG_BOOTSTRAP = `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
gtag('config', '${GOOGLE_TAG_ID}');
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${outfit.variable} ${plusJakarta.variable}`} suppressHydrationWarning>
      <head>
        <script async src={`https://www.googletagmanager.com/gtag/js?id=${GOOGLE_TAG_ID}`}></script>
        <script dangerouslySetInnerHTML={{ __html: GOOGLE_TAG_BOOTSTRAP }} />
      </head>
      <body className="font-sans antialiased">
        <AuthKitProvider>
          <WorkOSBrowserBridge>
            <Suspense fallback={null}>
              <AcquisitionBridge />
            </Suspense>
            <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false}>
              {children}
            </ThemeProvider>
          </WorkOSBrowserBridge>
        </AuthKitProvider>
      </body>
    </html>
  );
}
