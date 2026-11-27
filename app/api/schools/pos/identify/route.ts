import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { identifyStudentForPos } from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const result = await identifyStudentForPos({
            identifier: String(body.identifier || ""),
            shopId: body.shop_id ? Number(body.shop_id) : undefined,
            cartTotalKobo: body.cart_total_kobo ? Number(body.cart_total_kobo) : undefined,
        })
        return NextResponse.json({ success: true, ...result })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Student lookup failed." }, { status: 404 })
    }
}
