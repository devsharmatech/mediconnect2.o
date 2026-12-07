"use client";

import { use } from "react";
import HealthCompassArticleEditor from "@/components/admin/HealthCompassArticleEditor";

export default function EditHealthCompassArticlePage({ params }) {
  const { id } = use(params);
  return <HealthCompassArticleEditor articleId={id} />;
}
