import { NextRequest, NextResponse } from "next/server"
import {
    assertShopEntityScope,
    requireCapability,
} from "@/lib/auth/access-engine"
import { identifyStudentForPos } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const ctx = await requireCapability(req, "shop.pos.identify")
    if (ctx instanceof NextResponse) return ctx

    try {
        const body = await req.json().catch(() => ({}))
        const shopId = body.shop_id ? Number(body.shop_id) : ctx.effectiveShopId || undefined
        const scopeErr = assertShopEntityScope(ctx, shopId)
        if (scopeErr) return scopeErr

        const result = await identifyStudentForPos({
            identifier: String(body.identifier || ""),
            shopId,
            cartTotalKobo: body.cart_total_kobo ? Number(body.cart_total_kobo) : undefined,
        })
        return NextResponse.json({ success: true, ...result })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Student lookup failed." }, { status: 404 })
    }
}
