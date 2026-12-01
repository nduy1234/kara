import { SearchX } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <Card>
      <EmptyState icon={SearchX} title="Not found" description="This record does not exist or was removed." action={<ButtonLink href="/">Back to dashboard</ButtonLink>} />
    </Card>
  );
}
