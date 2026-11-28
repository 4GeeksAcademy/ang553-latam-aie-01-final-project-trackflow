import { AuthGuard } from "@/components/layout/AuthGuard";
import { PilotShell } from "@/components/layout/PilotShell";
import { OperationalSummary } from "@/components/dashboard/OperationalSummary";

export default function HomePage() {
  return (
    <AuthGuard>
      <PilotShell>
        <OperationalSummary />
      </PilotShell>
    </AuthGuard>
  );
}
