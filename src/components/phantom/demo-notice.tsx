import { FlaskConical } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

/** Required label on anything produced by Demo mode [video-inspection-workflow 5.5]. */
export function DemoNotice({
  what = "findings",
  className,
  sample = false,
}: {
  what?: string;
  className?: string;
  sample?: boolean;
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/[0.07] px-4 py-3 text-sm",
        className,
      )}
    >
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-amber-300" aria-hidden />
      <p className="text-amber-100/90">
        <span className="font-semibold text-amber-200">{sample ? "Sample data." : "Demo mode."}</span>{" "}
        {sample
          ? `These ${what} and images are illustrations loaded for demonstration. They were not produced by AI analysis.`
          : `These ${what} are simulated${what === "findings" ? " sample results attached to real frames from your video" : ""}. No AI analysis was performed.`}{" "}
        <Link
          href="/settings"
          className="font-medium text-amber-200 underline decoration-amber-300/40 underline-offset-2 hover:text-white"
        >
          Configure an AI provider
        </Link>
      </p>
    </div>
  );
}
