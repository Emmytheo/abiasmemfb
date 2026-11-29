import * as React from "react"
import { CapabilityGate } from "@/components/access/CapabilityGate"
import { SchoolOfficePortal } from "@/components/banking/school-manager/SchoolOfficePortal"

export const dynamic = "force-dynamic"

export default function ClientSchoolOfficePage() {
    return (
        <CapabilityGate require="school.office.view" title="School Management Office Access Required">
            <React.Suspense fallback={<div className="p-8 text-center text-xs text-muted-foreground">Loading School Management Offices...</div>}>
                <SchoolOfficePortal />
            </React.Suspense>
        </CapabilityGate>
    )
}
