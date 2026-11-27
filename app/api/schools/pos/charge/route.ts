import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { executeCampusPosCharge } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const receipt = await executeCampusPosCharge({
            shopId: Number(body.shop_id || body.shopId),
            identifier: String(body.identifier || ""),
            items: Array.isArray(body.items) ? body.items : [],
            studentPin: body.student_pin || body.studentPin,
            authMethod: body.auth_method || body.authMethod,
            actorUserId: auth.userId,
            actorEmail: auth.email,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, receipt })
    } catch (err: any) {
        console.error("[POST /api/schools/pos/charge]", err)
        return NextResponse.json({ error: err.message || "Campus POS transaction declined." }, { status: 400 })
    }
}
