import { CapabilityGate } from "@/components/access/CapabilityGate"
import { ParentSchoolPortal } from "@/components/banking/school-manager/ParentSchoolPortal"

export const dynamic = "force-dynamic"

export default function ClientSchoolManagerPage() {
    return (
        <CapabilityGate require="parent.portal.view" title="Parent Family & School Hub Restricted">
            <ParentSchoolPortal />
        </CapabilityGate>
    )
}
