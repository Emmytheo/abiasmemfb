import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { getParentSchoolPortalSnapshot } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const requestedParentId = auth.isAdmin
            ? req.nextUrl.searchParams.get("parent_user_id") || undefined
            : undefined
        const snapshot = await getParentSchoolPortalSnapshot(auth.userId, {
            isAdmin: auth.isAdmin,
            overrideParentUserId: requestedParentId,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        console.error("[GET /api/schools/parent-portal]", err)
        return NextResponse.json({ error: err.message || "Failed to load Family School Portal." }, { status: 500 })
    }
}
