import { NextRequest, NextResponse } from "next/server"
import {
    assertShopEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { executeCampusPosCharge } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "shop.pos.charge")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const shopId = Number(body.shop_id || body.shopId || ctx.effectiveShopId)
        const scopeErr = assertShopEntityScope(ctx, shopId)
        if (scopeErr) return scopeErr

        const receipt = await executeCampusPosCharge({
            shopId,
            identifier: String(body.identifier || ""),
            items: Array.isArray(body.items) ? body.items : [],
            studentPin: body.student_pin || body.studentPin,
            authMethod: body.auth_method || body.authMethod,
            actorUserId: ctx.realUserId,
            actorEmail: ctx.activeProfile.email || ctx.realEmail,
            ipAddress: ctx.ipAddress,
        })
        return NextResponse.json({ success: true, receipt })
    } catch (err: any) {
        console.error("[POST /api/schools/pos/charge]", err)
        return NextResponse.json({ error: err.message || "Campus POS transaction declined." }, { status: 400 })
    }
}
