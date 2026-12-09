export default function robots() {
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/+$/, "") ||
    "https://mediconnect.fit";

  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [
          "/admin/",
          "/api/",
          "/chemist/",
          "/lab/",
          "/dashboard/",
          "/appointments/",
          "/profile/",
          "/settings/",
          "/digital-locker/",
          "/lab-reports/",
          "/heart-health-history/",
          "/heart-health-result/",
          "/respiratory-history/",
          "/lung-health-result/",
          "/coming-soon",
          "/doctor/login",
          "/doctor/overview",
          "/doctor/appointments",
          "/doctor/prescriptions",
          "/doctor/patients",
          "/doctor/payments",
          "/doctor/manage-slots",
          "/doctor/profile-settings",
          "/doctor/privacy-security",
          "/doctor/onboarding",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
    host: baseUrl,
  };
}
