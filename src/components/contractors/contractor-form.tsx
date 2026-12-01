"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/field";
import { api, jsonInit } from "@/lib/api-client";

export function ContractorForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const payload = Object.fromEntries(new FormData(formEl));
    setBusy(true);
    setError(null);
    try {
      await api("/api/contractors", jsonInit("POST", payload));
      formEl.reset();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add contractor.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <Field label="Contact name" htmlFor="c-name"><Input id="c-name" name="name" required maxLength={80} /></Field>
      <Field label="Company" htmlFor="c-company"><Input id="c-company" name="company" required maxLength={120} /></Field>
      <Field label="Trade" htmlFor="c-trade"><Input id="c-trade" name="trade" required maxLength={60} placeholder="Electrical" /></Field>
      <Field label="Email" htmlFor="c-email"><Input id="c-email" name="email" type="email" required maxLength={200} /></Field>
      <FormError message={error} />
      <Button type="submit" disabled={busy}>
        <Plus className="size-4" aria-hidden /> Add contractor
      </Button>
    </form>
  );
}
