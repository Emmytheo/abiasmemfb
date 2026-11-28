import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import { queryBankSuite } from "@/lib/banking/db-pool"
import { ensureSchoolManagerTables } from "@/lib/banking/school-manager-schema"
import {
    getCampusVendorSnapshot,
    resolveUserSchoolPersonas,
} from "@/lib/banking/school-persona-server"

export const dynamic = "force-dynamic"

export async function GET(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const shopIdParam = req.nextUrl.searchParams.get("shop_id")
        const snapshot = await getCampusVendorSnapshot({
            auth,
            requestedShopId: shopIdParam ? Number(shopIdParam) : undefined,
        })
        return NextResponse.json({ success: true, ...snapshot })
    } catch (err: any) {
        const status = err.message?.startsWith("Forbidden") ? 403 : 500
        return NextResponse.json({ error: err.message || "Failed to load Campus Vendor Portal." }, { status })
    }
}

/**
 * PATCH /api/schools/vendor -> Shop Owner live catalog management (add/edit items, prices, stock toggles).
 */
export async function PATCH(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        await ensureSchoolManagerTables()
        const { activePersona, personas } = await resolveUserSchoolPersonas(auth)
        const allowed = ["bank_superadmin", "bank_staff", "school_principal", "shop_owner"]
        if (!auth.isAdmin && !personas.some((p) => allowed.includes(p.officeRole))) {
            return NextResponse.json({ error: "Forbidden: Campus Shop Owner privileges required to modify catalog." }, { status: 403 })
        }
        if (activePersona?.officeRole === "shop_cashier") {
            return NextResponse.json({ error: "Cashier persona cannot edit menu prices or inventory." }, { status: 403 })
        }

        const body = await req.json().catch(() => ({}))
        const shopId = Number(body.shop_id || body.shopId || activePersona?.shopId)
        if (!shopId || !Array.isArray(body.catalog)) {
            return NextResponse.json({ error: "shop_id and catalog array are required." }, { status: 400 })
        }

        const sanitized = body.catalog.map((item: any, idx: number) => ({
            id: String(item.id || `item-${Date.now()}-${idx}`),
            name: String(item.name || "Item").trim(),
            category: String(item.category || "feeding"),
            priceKobo: Math.max(1000, Math.round(Number(item.priceKobo || 0))),
            sku: item.sku ? String(item.sku).trim().toUpperCase() : `SKU-${idx + 1}`,
            emoji: item.emoji ? String(item.emoji).slice(0, 4) : "🛍️",
            inStock: item.inStock !== false,
        }))

        const up = await queryBankSuite(
            `UPDATE public.bs_school_shops SET catalog = $1::jsonb, updated_at = NOW() WHERE id = $2 RETURNING *`,
            [JSON.stringify(sanitized), shopId]
        )

        return NextResponse.json({ success: true, shop: up.rows[0] })
    } catch (err: any) {
        return NextResponse.json({ error: err.message || "Failed to update shop menu catalog." }, { status: 400 })
    }
}
