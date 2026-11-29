import { NextRequest, NextResponse } from "next/server"
import { requireCapability } from "@/lib/auth/access-engine"
import { getParentSchoolPortalSnapshot } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const ctx = await requireCapability(req, "parent.portal.view")
    if (ctx instanceof NextResponse) return ctx

    try {
        const requestedParentId = ctx.isEffectiveBankStaff
            ? req.nextUrl.searchParams.get("parent_user_id") || undefined
            : undefined

        const snapshot = await getParentSchoolPortalSnapshot(ctx.effectiveOwnerUserId, {
            isAdmin: ctx.isEffectiveBankStaff,
            overrideParentUserId: requestedParentId,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        console.error("[GET /api/schools/parent-portal]", err)
        return NextResponse.json({ error: err.message || "Failed to load Family School Portal." }, { status: 500 })
    }
}
