export const dynamic = "force-dynamic";
export const runtime = "nodejs";

import sql from "@/lib/db";
import { success, failure } from "@/lib/response";
import { corsHeaders } from "@/lib/cors";
import {
  ensureHealthCompassSchema,
  resolveHealthCompassActor,
  recordWorkflowAudit,
} from "@/lib/healthCompass";

export async function OPTIONS() {
  return new Response("OK", { headers: corsHeaders });
}

export async function POST(req, { params }) {
  try {
    const actor = await resolveHealthCompassActor(req);
    if (!actor || (!actor.permissions.canMedicalReview && !actor.permissions.canEditorialReview)) {
      return failure("Forbidden: Reviewer privileges required.", null, 403, { headers: corsHeaders });
    }
    await ensureHealthCompassSchema();
    const { id } = await params;
    const body = await req.json();
    const decision = String(body.decision || "").toLowerCase();
    const comment = String(body.comment || "").trim();

    if (!["approve", "reject"].includes(decision)) {
      return failure("decision must be 'approve' or 'reject'.", null, 400, { headers: corsHeaders });
    }
    if (decision === "reject" && !comment) {
      return failure("Rejection reason/comment is required.", null, 400, { headers: corsHeaders });
    }

    const rows = await sql`SELECT * FROM hc_articles WHERE id = ${id} LIMIT 1`;
    if (rows.length === 0) {
      return failure("Article not found.", null, 404, { headers: corsHeaders });
    }
    const article = rows[0];

    // Prevent doctor contributor from self-approving
    if (actor.hcRole === "doctor_contributor") {
      return failure("Doctor contributors cannot self-approve.", null, 403, { headers: corsHeaders });
    }

    if (article.status === "medical_review" && !actor.permissions.canMedicalReview) {
      return failure("Mandatory clinical review cannot be bypassed by non-medical roles.", null, 403, { headers: corsHeaders });
    }

    let nextStatus = article.status;
    let clinicalApprovalValid = article.clinical_approval_valid;
    let reviewedAt = article.reviewed_at;
    let medicalReviewerId =
      body.medical_reviewer_id !== undefined
        ? body.medical_reviewer_id === ""
          ? null
          : body.medical_reviewer_id
        : article.medical_reviewer_id;

    if (decision === "reject") {
      nextStatus = "draft";
      clinicalApprovalValid = false;
    } else {
      if (["medical_review", "submitted", "review_update"].includes(article.status)) {
        clinicalApprovalValid = true;
        reviewedAt = new Date().toISOString();
        nextStatus = "approved";
      } else if (["editorial_review", "seo_check"].includes(article.status)) {
        if (article.requires_clinical_review && !article.clinical_approval_valid) {
          return failure("Clinical approval is required before editorial approval.", null, 400, { headers: corsHeaders });
        }
        nextStatus = "approved";
      } else {
        return failure(`Cannot review article in '${article.status}' state.`, null, 400, { headers: corsHeaders });
      }
    }

    const [updated] = await sql`
      UPDATE hc_articles
      SET
        status = ${nextStatus},
        clinical_approval_valid = ${clinicalApprovalValid},
        reviewed_at = ${reviewedAt},
        medical_reviewer_id = ${medicalReviewerId},
        updated_at = NOW()
      WHERE id = ${id}
      RETURNING *
    `;

    await recordWorkflowAudit({
      articleId: id,
      revision: article.revision,
      actorId: actor.userId,
      actorRole: actor.hcRole,
      action: decision === "approve" ? "REVIEW_APPROVE" : "REVIEW_REJECT",
      previousStatus: article.status,
      newStatus: nextStatus,
      comment: comment || `Reviewed at revision ${article.revision}`,
    });

    return success(`Article ${decision}d.`, updated, 200, { headers: corsHeaders });
  } catch (error) {
    console.error("POST review error:", error);
    return failure("Failed to record review.", error.message, 500, { headers: corsHeaders });
  }
}
