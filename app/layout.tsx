import { Inter, Newsreader } from "next/font/google";
import "./globals.css";
import "./theme.css";
import { AuthProvider } from "../components/ClerkShell";
import { ThemeProvider } from "../components/Theme";

const serif = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-serif",
  display: "swap",
});
const sans = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

// Apply the preference before first paint, including on statically generated pages.
const initialTheme = `(()=>{let mode="system";try{mode=localStorage.getItem("seebio-theme")}catch{}document.documentElement.dataset.theme=mode==="dark"||mode==="light"?mode:(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light")})();`;
export const metadata = {
  metadataBase: new URL(
    process.env.SITE_ORIGIN ||
      (process.env.VERCEL_URL
        ? "https://" + process.env.VERCEL_URL
        : "https://seebio-research-workspace.cottonbough32.chatgpt.site"),
  ),
  title: "SEEBIO | Biopharmaceutical Research",
  description:
    "Explore pharmaceutical assets, clinical evidence, disease demand and company fundamentals.",
  icons: { icon: "/brand/favicon.svg", apple: "/brand/app-icon.png" },
  openGraph: { images: ["/brand/social.png"] },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${serif.variable} ${sans.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: initialTheme }} />
      </head>
      <body>
        <AuthProvider billing={process.env.BILLING_ENABLED === "true"}>
          <ThemeProvider>{children}</ThemeProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
