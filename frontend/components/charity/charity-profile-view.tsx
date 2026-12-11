"use client";

import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { focusRing, Notice, PageHeader } from "./page-header";
import { fetchCharityProfile } from "./api/client";
import type { CharityProfile } from "./types";

const PREFERENCE_STORAGE_KEY = "foodloop-charity-preferences";
const FOOD_CATEGORIES = ["Dairy", "Produce", "Bakery", "Prepared Meals", "Frozen", "Pantry"];

function readSavedPreferences(fallback: string[]): string[] {
  try {
    const stored = window.localStorage.getItem(PREFERENCE_STORAGE_KEY);
    if (!stored) return fallback;
    const parsed: unknown = JSON.parse(stored);
    return Array.isArray(parsed) && parsed.every((value) => typeof value === "string")
      ? parsed.filter((category) => FOOD_CATEGORIES.includes(category))
      : fallback;
  } catch {
    return fallback;
  }
}

export function CharityProfileView() {
  const [profile, setProfile] = useState<CharityProfile | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let active = true;
    fetchCharityProfile()
      .then((value) => {
        if (active) {
          setProfile(value);
          setSelected(readSavedPreferences(value.acceptedCategories));
        }
      })
      .catch((reason) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load profile.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  function toggle(category: string) {
    setSaved(false);
    setSelected((current) => current.includes(category)
      ? current.filter((item) => item !== category)
      : [...current, category]);
  }

  function savePreferences() {
    try {
      window.localStorage.setItem(PREFERENCE_STORAGE_KEY, JSON.stringify(selected));
      setSaved(true);
    } catch {
      setError("Could not save preferences in this browser. Check your storage settings and try again.");
    }
  }

  if (loading) return <ProfileSkeleton />;
  if (error && !profile) return <StateBox title="Could not load charity profile" message={error} />;
  if (!profile) return <StateBox title="No profile found" message="A seeded charity profile is required for this demo." />;

  return (
    <div>
      <PageHeader title="Profile" subtitle="Your organization and the food you accept" />
      <div className="space-y-4">
        <Notice>Preferences are saved only in this browser. The current API contract has no endpoint to update the charity profile.</Notice>
        {error && <p role="alert" className="text-sm text-urgency-critical">{error}</p>}
        <Card className="rounded-xl p-5">
          <h2 className="text-base font-medium">Organization</h2>
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <Info label="Organization name" value={profile.name} />
            <Info label="Location" value={profile.location} />
            <Info label="Contact" value={profile.contactEmail} />
            <Info label="Charity ID" value={profile.charityId} mono />
          </dl>
        </Card>
        <Card className="rounded-xl p-5">
          <h2 className="text-base font-medium">Accepted food categories</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {FOOD_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={selected.includes(category)}
                onClick={() => toggle(category)}
                className={cn(
                  "h-8 whitespace-nowrap rounded-full border px-3 text-sm transition-colors",
                  focusRing,
                  selected.includes(category) ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-foreground hover:bg-muted",
                )}
              >
                {category}
              </button>
            ))}
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-4">
            <Button onClick={savePreferences}>Save preferences</Button>
            {saved && <span className="text-sm text-urgency-healthy" role="status">Preferences saved on this browser.</span>}
          </div>
        </Card>
      </div>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("mt-1 text-sm", mono && "font-mono")}>{value}</dd>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div role="status" aria-label="Loading profile" className="animate-pulse space-y-4">
      <div className="mb-6 h-12 w-64 rounded-md bg-muted" />
      <div className="h-40 rounded-xl bg-muted" />
      <div className="h-48 rounded-xl bg-muted" />
    </div>
  );
}

function StateBox({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="rounded-xl border border-urgency-critical/30 bg-urgency-critical-bg p-5">
      <div className="flex gap-2">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-urgency-critical" aria-hidden />
        <div><h2 className="font-medium text-urgency-critical">{title}</h2><p className="mt-1 text-sm text-foreground">{message}</p></div>
      </div>
    </div>
  );
}
