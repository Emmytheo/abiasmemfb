import { NextRequest, NextResponse } from "next/server"
import { requireAuthenticatedUser } from "@/lib/auth/server-guard"
import {
    issueStudentCredential,
    updateCredentialStatus,
} from "@/lib/banking/school-manager-engine"

export const dynamic = "force-dynamic"

export async function POST(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const cred = await issueStudentCredential({
            studentId: Number(body.student_id || body.studentId),
            credentialType: body.credential_type || "nfc_card",
            tagUid: body.tag_uid || body.tagUid,
            displayLabel: body.display_label || body.displayLabel,
            revokeExistingSameType: Boolean(body.revoke_existing_same_type),
            actorUserId: auth.userId,
            actorEmail: auth.email,
            isAdmin: auth.isAdmin,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, credential: cred }, { status: 201 })
    } catch (err: any) {
        console.error("[POST /api/schools/credentials]", err)
        return NextResponse.json({ error: err.message || "Failed to issue student NFC/tag credential." }, { status: 400 })
    }
}

export async function PATCH(req: NextRequest) {
    const auth = await requireAuthenticatedUser(req)
    if (auth instanceof NextResponse) return auth

    try {
        const body = await req.json().catch(() => ({}))
        const credentialId = Number(body.credential_id || body.credentialId)
        const status = body.status
        if (!credentialId || !["active", "frozen", "lost", "revoked"].includes(status)) {
            return NextResponse.json({ error: "Valid credential_id and status are required." }, { status: 400 })
        }
        const credential = await updateCredentialStatus({
            credentialId,
            status,
            actorUserId: auth.userId,
            actorEmail: auth.email,
            isAdmin: auth.isAdmin,
            ipAddress: auth.ipAddress,
        })
        return NextResponse.json({ success: true, credential })
    } catch (err: any) {
        console.error("[PATCH /api/schools/credentials]", err)
        return NextResponse.json({ error: err.message || "Failed to update credential." }, { status: 400 })
    }
}
