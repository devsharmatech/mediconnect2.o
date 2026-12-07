import sql from "@/lib/db";
import { resolveCallerFromRequest } from "@/lib/layer1/authGuard";

let schemaInitialized = false;
let schemaInitPromise = null;

export const HC_WORKFLOW_STATES = [
  "draft",
  "submitted",
  "medical_review",
  "editorial_review",
  "seo_check",
  "approved",
  "scheduled",
  "published",
  "review_update",
  "archived",
];

export const HC_ROLE_PERMISSIONS = {
  super_admin: {
    label: "Super Admin",
    canCreate: true,
    canEditClinical: true,
    canEditSeo: true,
    canSubmit: true,
    canMedicalReview: true,
    canEditorialReview: true,
    canPublish: true,
    canManageMasters: true,
    canUploadMedia: true,
  },
  health_hub_editor: {
    label: "Health Hub Editor",
    canCreate: true,
    canEditClinical: true,
    canEditSeo: true,
    canSubmit: true,
    canMedicalReview: false, // Hard restriction: cannot bypass mandatory clinical review
    canEditorialReview: true,
    canPublish: true,
    canManageMasters: true,
    canUploadMedia: true,
  },
  medical_reviewer: {
    label: "Medical Reviewer",
    canCreate: false,
    canEditClinical: false,
    canEditSeo: false,
    canSubmit: false,
    canMedicalReview: true,
    canEditorialReview: false,
    canPublish: false, // Hard restriction: cannot publish unless separately granted editor permission
    canManageMasters: false,
    canUploadMedia: false,
  },
  doctor_contributor: {
    label: "Doctor Contributor",
    canCreate: true,
    canEditClinical: true,
    canEditSeo: false,
    canSubmit: true,
    canMedicalReview: false, // Hard restriction: cannot self-approve or publish directly
    canEditorialReview: false,
    canPublish: false,
    canManageMasters: false,
    canUploadMedia: true,
  },
  seo_marketing: {
    label: "SEO / Marketing",
    canCreate: false,
    canEditClinical: false, // Hard restriction: cannot change clinical meaning, reviewer, or approval
    canEditSeo: true,
    canSubmit: false,
    canMedicalReview: false,
    canEditorialReview: false,
    canPublish: false,
    canManageMasters: false,
    canUploadMedia: true,
  },
  read_only: {
    label: "Read-only",
    canCreate: false,
    canEditClinical: false,
    canEditSeo: false,
    canSubmit: false,
    canMedicalReview: false,
    canEditorialReview: false,
    canPublish: false,
    canManageMasters: false,
    canUploadMedia: false,
  },
};

export function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/['’"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Normalize structured body blocks and assign deterministic collision-safe anchor IDs.
 * Body blocks must never contain an H1 (article title is the sole H1); any accidental h1 is demoted to h2.
 */
export function normalizeBodyBlocks(rawBlocks) {
  const list = Array.isArray(rawBlocks) ? rawBlocks : [];
  const usedAnchors = new Map();
  const h2Anchors = [];
  let wordCount = 0;

  const blocks = list
    .filter((b) => b && typeof b === "object")
    .map((block, index) => {
      const type = String(block.type || "paragraph").toLowerCase();
      if (type === "heading" || type === "h1" || type === "h2" || type === "h3") {
        let level = Number(block.level || (type === "h3" ? 3 : 2));
        if (level === 1 || type === "h1") level = 2; // Enforce single H1 (title only)
        if (level !== 2 && level !== 3) level = 2;

        const text = String(block.text || block.content || "").trim();
        wordCount += text ? text.split(/\s+/).length : 0;

        const baseSlug = slugify(text) || `section-${index + 1}`;
        const seenCount = usedAnchors.get(baseSlug) || 0;
        usedAnchors.set(baseSlug, seenCount + 1);
        const anchorId = seenCount === 0 ? baseSlug : `${baseSlug}-${seenCount + 1}`;

        if (level === 2 && text) {
          h2Anchors.push({ anchor_id: anchorId, text, level: 2 });
        }

        return {
          id: block.id || `blk-${index + 1}`,
          type: "heading",
          level,
          text,
          anchor_id: anchorId,
        };
      }

      if (type === "list") {
        const items = Array.isArray(block.items)
          ? block.items.map((it) => String(it || "").trim()).filter(Boolean)
          : [];
        items.forEach((it) => {
          wordCount += it.split(/\s+/).length;
        });
        return {
          id: block.id || `blk-${index + 1}`,
          type: "list",
          style: block.style === "ordered" ? "ordered" : "unordered",
          items,
        };
      }

      if (type === "callout") {
        const title = String(block.title || "").trim();
        const text = String(block.text || block.content || "").trim();
        const variant = ["info", "warning", "care_seeking", "takeaway"].includes(block.variant)
          ? block.variant
          : "info";
        wordCount += (title + " " + text).trim().split(/\s+/).filter(Boolean).length;
        return {
          id: block.id || `blk-${index + 1}`,
          type: "callout",
          variant,
          title,
          text,
        };
      }

      if (type === "table") {
        const headers = Array.isArray(block.headers) ? block.headers.map(String) : [];
        const rows = Array.isArray(block.rows)
          ? block.rows.map((r) => (Array.isArray(r) ? r.map(String) : []))
          : [];
        return {
          id: block.id || `blk-${index + 1}`,
          type: "table",
          headers,
          rows,
        };
      }

      if (type === "image") {
        return {
          id: block.id || `blk-${index + 1}`,
          type: "image",
          url: String(block.url || "").trim(),
          alt: String(block.alt || "").trim(),
          caption: String(block.caption || "").trim(),
        };
      }

      if (type === "html") {
        let html = String(block.html || block.content || "").trim();
        // Demote any accidental <h1> to <h2>
        html = html.replace(/<h1(\b[^>]*)>/gi, "<h2$1>").replace(/<\/h1>/gi, "</h2>");
        // Inject deterministic anchor IDs onto <h2> tags for TOC
        html = html.replace(/<h2([^>]*)>([\s\S]*?)<\/h2>/gi, (_, attrs, inner) => {
          const plain = inner.replace(/<[^>]+>/g, "").trim();
          const baseSlug = slugify(plain) || `section-${index + 1}`;
          const seenCount = usedAnchors.get(baseSlug) || 0;
          usedAnchors.set(baseSlug, seenCount + 1);
          const anchorId = seenCount === 0 ? baseSlug : `${baseSlug}-${seenCount + 1}`;
          if (plain) {
            h2Anchors.push({ anchor_id: anchorId, text: plain, level: 2 });
          }
          const cleanAttrs = attrs.replace(/\s*id=["'][^"']*["']/gi, "");
          return `<h2 id="${anchorId}"${cleanAttrs}>${inner}</h2>`;
        });
        const plainWords = html.replace(/<[^>]+>/g, " ").trim();
        wordCount += plainWords ? plainWords.split(/\s+/).length : 0;
        return {
          id: block.id || `blk-${index + 1}`,
          type: "html",
          html,
        };
      }

      const text = String(block.text || block.content || "").trim();
      wordCount += text ? text.split(/\s+/).length : 0;
      return {
        id: block.id || `blk-${index + 1}`,
        type: type === "quote" ? "quote" : "paragraph",
        text,
      };
    });

  const readingTime = Math.max(1, Math.ceil(wordCount / 200));

  return {
    blocks,
    tocAnchors: h2Anchors.length >= 2 ? h2Anchors : [],
    readingTime,
  };
}

export async function ensureHealthCompassSchema() {
  if (schemaInitialized) return;
  if (schemaInitPromise) return schemaInitPromise;

  schemaInitPromise = (async () => {
    try {
      const check = await sql`SELECT to_regclass('public.hc_error_reports') AS tbl`;
      if (check[0]?.tbl) {
        schemaInitialized = true;
        return;
      }

      await sql`
        CREATE TABLE IF NOT EXISTS hc_categories (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          slug VARCHAR(80) UNIQUE NOT NULL,
          label VARCHAR(120) NOT NULL,
          description TEXT,
          canonical_route VARCHAR(160) NOT NULL,
          display_order INT DEFAULT 0,
          is_active BOOLEAN DEFAULT true,
          seo_title VARCHAR(180),
          seo_description TEXT,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_topics (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          slug VARCHAR(100) UNIQUE NOT NULL,
          label VARCHAR(120) NOT NULL,
          parent_topic_id UUID REFERENCES hc_topics(id) ON DELETE SET NULL,
          display_order INT DEFAULT 0,
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_authors (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          slug VARCHAR(120) UNIQUE NOT NULL,
          doctor_id UUID,
          display_name VARCHAR(150) NOT NULL,
          qualifications VARCHAR(200),
          specialty_role VARCHAR(150),
          short_bio TEXT,
          profile_image_url TEXT,
          verification_status VARCHAR(40) DEFAULT 'verified',
          verification_ref VARCHAR(160),
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_reviewers (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          user_id UUID,
          display_name VARCHAR(150) NOT NULL,
          credentials VARCHAR(200) NOT NULL,
          registration_verification_status VARCHAR(40) DEFAULT 'verified',
          verification_ref VARCHAR(160),
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_services (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          code VARCHAR(80) UNIQUE NOT NULL,
          display_label VARCHAR(140) NOT NULL,
          destination_url VARCHAR(255) NOT NULL,
          service_type VARCHAR(80) NOT NULL,
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_media_assets (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          s3_key TEXT NOT NULL,
          public_url TEXT NOT NULL,
          mime_type VARCHAR(100) NOT NULL,
          file_size BIGINT DEFAULT 0,
          alt_text TEXT,
          uploaded_by UUID,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_articles (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          title VARCHAR(250) NOT NULL,
          slug VARCHAR(200) UNIQUE NOT NULL,
          category_id UUID NOT NULL REFERENCES hc_categories(id),
          content_type VARCHAR(60) DEFAULT 'evergreen_article',
          dek TEXT NOT NULL,
          body_blocks JSONB NOT NULL DEFAULT '[]'::jsonb,
          toc_anchors JSONB NOT NULL DEFAULT '[]'::jsonb,
          featured_image_asset_id UUID REFERENCES hc_media_assets(id) ON DELETE SET NULL,
          featured_image_url TEXT,
          alt_text TEXT,
          author_id UUID REFERENCES hc_authors(id) ON DELETE SET NULL,
          medical_reviewer_id UUID REFERENCES hc_reviewers(id) ON DELETE SET NULL,
          requires_clinical_review BOOLEAN DEFAULT true,
          clinical_approval_valid BOOLEAN DEFAULT false,
          status VARCHAR(30) DEFAULT 'draft',
          is_featured BOOLEAN DEFAULT false,
          reading_time INT DEFAULT 3,
          revision INT DEFAULT 1,
          faqs JSONB NOT NULL DEFAULT '[]'::jsonb,
          references_list JSONB NOT NULL DEFAULT '[]'::jsonb,
          related_article_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          service_link_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          cta_enabled BOOLEAN DEFAULT false,
          cta_heading VARCHAR(180),
          cta_label VARCHAR(100),
          cta_service_id UUID REFERENCES hc_services(id) ON DELETE SET NULL,
          cta_placement VARCHAR(30) DEFAULT 'end',
          cta_campaign_id VARCHAR(80),
          utm_campaign VARCHAR(80),
          utm_source VARCHAR(80),
          utm_medium VARCHAR(80),
          primary_topic VARCHAR(120),
          related_entities JSONB NOT NULL DEFAULT '[]'::jsonb,
          search_intent VARCHAR(80),
          target_audience VARCHAR(120),
          language VARCHAR(20) DEFAULT 'en',
          evidence_source_type VARCHAR(80),
          seo_title VARCHAR(200),
          seo_description TEXT,
          og_image_url TEXT,
          last_fact_checked_at TIMESTAMPTZ,
          review_due_at TIMESTAMPTZ,
          reviewed_at TIMESTAMPTZ,
          scheduled_at TIMESTAMPTZ,
          published_at TIMESTAMPTZ,
          unpublished_reason TEXT,
          is_permanently_withdrawn BOOLEAN DEFAULT false,
          created_by UUID,
          created_at TIMESTAMPTZ DEFAULT NOW(),
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_article_topics (
          article_id UUID NOT NULL REFERENCES hc_articles(id) ON DELETE CASCADE,
          topic_id UUID NOT NULL REFERENCES hc_topics(id) ON DELETE CASCADE,
          PRIMARY KEY (article_id, topic_id)
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_workflow_audit (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          article_id UUID NOT NULL REFERENCES hc_articles(id) ON DELETE CASCADE,
          revision INT NOT NULL DEFAULT 1,
          actor_id UUID,
          actor_role VARCHAR(60),
          action VARCHAR(60) NOT NULL,
          previous_status VARCHAR(30),
          new_status VARCHAR(30),
          comment TEXT,
          clinical_meaning_changed BOOLEAN DEFAULT false,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_redirects (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          old_path VARCHAR(300) UNIQUE NOT NULL,
          new_path VARCHAR(300) NOT NULL,
          http_status INT DEFAULT 301,
          created_by UUID,
          is_active BOOLEAN DEFAULT true,
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_role_assignments (
          user_id UUID PRIMARY KEY,
          hc_role VARCHAR(40) NOT NULL,
          assigned_by UUID,
          updated_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      await sql`
        CREATE TABLE IF NOT EXISTS hc_error_reports (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          article_slug VARCHAR(200),
          page_url TEXT,
          reporter_email VARCHAR(180),
          issue_type VARCHAR(60) DEFAULT 'factual_error',
          details TEXT NOT NULL,
          status VARCHAR(30) DEFAULT 'open',
          created_at TIMESTAMPTZ DEFAULT NOW()
        );
      `;

      // Indexes
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_slug ON hc_articles(slug);`;
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_status ON hc_articles(status);`;
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_category ON hc_articles(category_id);`;
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_published_at ON hc_articles(published_at DESC);`;
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_author ON hc_articles(author_id);`;
      await sql`CREATE INDEX IF NOT EXISTS idx_hc_articles_fts ON hc_articles USING GIN (to_tsvector('english', COALESCE(title, '') || ' ' || COALESCE(dek, '')));`;

      // Seed the 6 mandatory categories
      const categories = [
        {
          slug: "health-news",
          label: "Health News",
          description: "Sourced medical and public-health developments distinguishing official advisories, published research, and emerging evidence.",
          canonical_route: "/health-compass/health-news",
          display_order: 1,
        },
        {
          slug: "health-awareness",
          label: "Health Awareness",
          description: "Medically reviewed condition explainers covering symptoms, risk factors, prevention, and when to seek care.",
          canonical_route: "/health-compass/health-awareness",
          display_order: 2,
        },
        {
          slug: "doctors-advice",
          label: "Doctor’s Advice",
          description: "Verified doctor-authored educational articles, clinical Q&As, and general FAQs.",
          canonical_route: "/health-compass/doctors-advice",
          display_order: 3,
        },
        {
          slug: "preventive-healthcare",
          label: "Preventive Healthcare",
          description: "Practical screening, vaccination, lifestyle, and preventive education guides.",
          canonical_route: "/health-compass/preventive-healthcare",
          display_order: 4,
        },
        {
          slug: "seasonal-health",
          label: "Seasonal Health",
          description: "Date-stamped guidance on AQI, heatwaves, dengue, influenza, and seasonal public-health advisories.",
          canonical_route: "/health-compass/seasonal-health",
          display_order: 5,
        },
        {
          slug: "community-health",
          label: "Community & Health Activities",
          description: "Factual reports on health camps, awareness drives, and community health initiatives.",
          canonical_route: "/health-compass/community-health",
          display_order: 6,
        },
      ];

      for (const c of categories) {
        await sql`
          INSERT INTO hc_categories (slug, label, description, canonical_route, display_order, is_active)
          VALUES (${c.slug}, ${c.label}, ${c.description}, ${c.canonical_route}, ${c.display_order}, true)
          ON CONFLICT (slug) DO NOTHING
        `;
      }

      // Seed initial Topic Master entries
      const topics = [
        { slug: "diabetes", label: "Diabetes", order: 1 },
        { slug: "hypertension", label: "Hypertension", order: 2 },
        { slug: "heart-health", label: "Heart Health", order: 3 },
        { slug: "respiratory-health", label: "Respiratory Health", order: 4 },
        { slug: "aqi", label: "AQI & Air Quality", order: 5 },
        { slug: "dengue", label: "Dengue", order: 6 },
        { slug: "influenza", label: "Influenza", order: 7 },
        { slug: "vaccination", label: "Vaccination", order: 8 },
        { slug: "nutrition", label: "Nutrition", order: 9 },
      ];

      for (const t of topics) {
        await sql`
          INSERT INTO hc_topics (slug, label, display_order, is_active)
          VALUES (${t.slug}, ${t.label}, ${t.order}, true)
          ON CONFLICT (slug) DO NOTHING
        `;
      }

      // Seed allow-listed MediConnect Service Master destinations
      const services = [
        {
          code: "cardio-connect",
          display_label: "Explore CardioConnect",
          destination_url: "/cardio-connect",
          service_type: "program",
        },
        {
          code: "lung-connect",
          display_label: "Explore LungConnect",
          destination_url: "/lung-connect",
          service_type: "program",
        },
        {
          code: "find-doctors",
          display_label: "Find Verified Doctors",
          destination_url: "/doctors",
          service_type: "consultation",
        },
        {
          code: "cardiologist-discovery",
          display_label: "Consult a Cardiologist",
          destination_url: "/doctors?specialty=Cardiology",
          service_type: "consultation",
        },
        {
          code: "pulmonologist-discovery",
          display_label: "Consult a Pulmonologist",
          destination_url: "/doctors?specialty=Pulmonology",
          service_type: "consultation",
        },
        {
          code: "general-physician",
          display_label: "Consult a General Physician",
          destination_url: "/doctors?specialty=General%20Physician",
          service_type: "consultation",
        },
        {
          code: "lab-tests",
          display_label: "Book Diagnostic Lab Tests",
          destination_url: "/services/lab-tests",
          service_type: "diagnostics",
        },
        {
          code: "nursing-care",
          display_label: "Request Home Nursing Care",
          destination_url: "/nursing-care",
          service_type: "nursing",
        },
      ];

      for (const s of services) {
        await sql`
          INSERT INTO hc_services (code, display_label, destination_url, service_type, is_active)
          VALUES (${s.code}, ${s.display_label}, ${s.destination_url}, ${s.service_type}, true)
          ON CONFLICT (code) DO NOTHING
        `;
      }

      schemaInitialized = true;
    } catch (err) {
      schemaInitPromise = null;
      throw err;
    }
  })();

  return schemaInitPromise;
}

export async function resolveHealthCompassActor(req, fallbackUserId = null) {
  const user = await resolveCallerFromRequest(req, fallbackUserId);
  if (!user) return null;

  await ensureHealthCompassSchema();

  const assigned = await sql`
    SELECT hc_role FROM hc_role_assignments WHERE user_id = ${user.id} LIMIT 1
  `.catch(() => []);

  let hcRole = assigned[0]?.hc_role || null;
  if (!hcRole) {
    if (user.role === "admin") hcRole = "super_admin";
    else if (user.role === "doctor") hcRole = "doctor_contributor";
    else hcRole = null;
  }

  if (!hcRole || !HC_ROLE_PERMISSIONS[hcRole]) {
    return null;
  }

  return {
    userId: user.id,
    systemRole: user.role,
    hcRole,
    permissions: HC_ROLE_PERMISSIONS[hcRole],
  };
}

export async function recordWorkflowAudit({
  articleId,
  revision = 1,
  actorId = null,
  actorRole = null,
  action,
  previousStatus = null,
  newStatus = null,
  comment = null,
  clinicalMeaningChanged = false,
}) {
  await sql`
    INSERT INTO hc_workflow_audit (
      article_id, revision, actor_id, actor_role, action,
      previous_status, new_status, comment, clinical_meaning_changed
    ) VALUES (
      ${articleId}, ${revision}, ${actorId}, ${actorRole}, ${action},
      ${previousStatus}, ${newStatus}, ${comment}, ${clinicalMeaningChanged}
    )
  `;
}
