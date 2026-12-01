"use client";

import { useEffect } from "react";
import { RotateCcw } from "lucide-react";
import { PhantomCallout } from "@/components/phantom/phantom-callout";
import { Button, ButtonLink } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto max-w-xl py-16">
      <PhantomCallout
        message={{
          mood: "concerned",
          title: "Something spooked the server.",
          body: "This page failed to load. Your data is safe. Try again, or head back to the dashboard.",
          steps: [],
        }}
      >
        <div className="mt-4 flex flex-wrap gap-2">
          <Button onClick={reset}>
            <RotateCcw className="size-4" aria-hidden /> Try again
          </Button>
          <ButtonLink href="/" variant="secondary">
            Back to dashboard
          </ButtonLink>
        </div>
        {error.digest && <p className="mt-3 font-mono text-[11px] text-slate-500">Reference: {error.digest}</p>}
      </PhantomCallout>
    </div>
  );
}
