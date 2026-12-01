import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

export default function NotFound() {
  return (
    <Card className="mx-auto mt-10 max-w-xl">
      <EmptyState
        mood="concerned"
        title="This record vanished into thin air."
        description="It does not exist or was removed. Even ghosts cannot find it."
        action={<ButtonLink href="/">Back to dashboard</ButtonLink>}
      />
    </Card>
  );
}
