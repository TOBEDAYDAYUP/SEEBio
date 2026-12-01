import "./globals.css";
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
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
