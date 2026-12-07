export default function robots() {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "https://mediconnect.fit";

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/admin/", "/api/", "/doctor/", "/chemist/", "/lab/"],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
