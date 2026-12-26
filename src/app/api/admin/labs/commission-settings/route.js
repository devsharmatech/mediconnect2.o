import sql from "@/lib/db";
import { NextResponse } from "next/server";
import { getCommissionSettings } from "@/lib/labCommissionHelper";
import { getLabPlatformConfig } from "@/lib/lab/schema";

export const dynamic = "force-dynamic";

// GET /api/admin/labs/commission-settings (read-only historical view preserved)
export async function GET() {
  try {
    const [data, cfg] = await Promise.all([getCommissionSettings(), getLabPlatformConfig()]);
    return NextResponse.json({
      success: true,
      commissions_frozen: !cfg.commissions_enabled,
      message: !cfg.commissions_enabled
        ? "Historical read-only commission tiers. New lab commissions are disabled."
        : undefined,
      data,
    });
  } catch (error) {
    console.error("[Commission Settings GET] Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PUT /api/admin/labs/commission-settings — frozen when commissions_enabled = false
export async function PUT(req) {
  try {
    const cfg = await getLabPlatformConfig();
    if (!cfg.commissions_enabled) {
      return NextResponse.json(
        {
          success: false,
          code: "COMMISSIONS_FROZEN",
          error: "Diagnostic commission updates are disabled. Historical records are preserved read-only.",
        },
        { status: 409 }
      );
    }

    const body = await req.json();

    if (Array.isArray(body.settings)) {
      for (const item of body.settings) {
        if (item.category_key && item.commission_percentage !== undefined) {
          await sql`
            UPDATE lab_commission_settings
            SET 
              commission_percentage = ${parseFloat(item.commission_percentage)},
              updated_at = NOW()
            WHERE category_key = ${item.category_key};
          `;
        }
      }
    } else if (body.category_key && body.commission_percentage !== undefined) {
      await sql`
        UPDATE lab_commission_settings
        SET 
          commission_percentage = ${parseFloat(body.commission_percentage)},
          updated_at = NOW()
        WHERE category_key = ${body.category_key};
      `;
    } else {
      return NextResponse.json(
        { success: false, error: "Invalid payload. Provide settings array or category_key + commission_percentage." },
        { status: 400 }
      );
    }

    const updated = await getCommissionSettings();
    return NextResponse.json({
      success: true,
      message: "Commission settings updated successfully.",
      data: updated,
    });
  } catch (error) {
    console.error("[Commission Settings PUT] Error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
