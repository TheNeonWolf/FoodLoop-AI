"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Check, Mail, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
    <div className="space-y-5">
      <div>
        <p className="text-sm font-medium text-emerald-700">Charity workspace</p>
        <h1 className="text-2xl font-semibold">Profile &amp; preferences</h1>
      </div>
      <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        Preferences are saved only in this browser. The current API contract has no endpoint to update the charity profile.
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      <Card>
        <CardHeader><CardTitle>Organization</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Info icon={<Check />} label="Organization name" value={profile.name} />
          <Info icon={<MapPin />} label="Location" value={profile.location} />
          <Info icon={<Mail />} label="Contact" value={profile.contactEmail} />
          <div className="sm:col-span-2">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Charity ID</span>
            <p className="mt-1 font-mono text-sm">{profile.charityId}</p>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Accepted food categories</CardTitle></CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-2">
            {FOOD_CATEGORIES.map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={selected.includes(category)}
                onClick={() => toggle(category)}
                className={selected.includes(category)
                  ? "rounded-full border border-emerald-700 bg-emerald-700 px-3 py-1.5 text-sm text-white"
                  : "rounded-full border px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"}
              >
                {selected.includes(category) && <Check className="mr-1 inline h-3.5 w-3.5" />}
                {category}
              </button>
            ))}
          </div>
          <div className="mt-5 flex items-center gap-3">
            <Button onClick={savePreferences}>Save preferences</Button>
            {saved && <span className="text-sm text-emerald-700" role="status">Preferences saved on this browser.</span>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <span className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">{icon}{label}</span>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-8 w-64 animate-pulse rounded bg-slate-200" />
      <div className="h-40 animate-pulse rounded-xl bg-slate-200" />
      <div className="h-48 animate-pulse rounded-xl bg-slate-200" />
    </div>
  );
}

function StateBox({ title, message }: { title: string; message: string }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5">
      <div className="flex gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 text-red-700" />
        <div><h2 className="font-semibold text-red-900">{title}</h2><p className="mt-1 text-sm text-red-800">{message}</p></div>
      </div>
    </div>
  );
}
