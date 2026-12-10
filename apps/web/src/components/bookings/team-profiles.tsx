"use client";

import { useRef, useState, type FormEvent } from "react";
import { useMe } from "@/components/me-context";
import { Button, Card, ErrorNote, Loading, inputClass } from "@/components/ui";
import { api, uploadPhoto } from "@/lib/api";
import { useApi } from "@/lib/use-api";
import { confirmAction } from "@/lib/dialog";

export interface Profile {
  user_id: string;
  email: string;
  display_name: string | null;
  role: string;
  public_name: string | null;
  title: string | null;
  bio: string;
  photo_url: string | null;
  specialties: string[];
  visible: boolean;
  position: number;
  has_profile: boolean;
  services: string[];
}

export function Avatar({ src, name, size = "size-12" }: { src: string | null; name: string; size?: string }) {
  if (src) {
    // Team photos are uploaded or linked by the business, so they aren't optimized through next/image.
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt={name} className={`${size} shrink-0 rounded-full object-cover`} />;
  }
  return (
    <span className={`${size} flex shrink-0 items-center justify-center rounded-full bg-slate-100 font-semibold text-slate-500 uppercase`}>
      {name.slice(0, 1)}
    </span>
  );
}

export function TeamProfiles({ businessId, manager }: { businessId: string; manager: boolean }) {
  const path = `/businesses/${businessId}/staff-profiles`;
  const { data: profiles, error, reload } = useApi<Profile[]>(path);
  const { me } = useMe();
  const [editing, setEditing] = useState<string>();

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!profiles) return <Loading />;

  return (
    <Card
      title="Team profiles"
      description="How your team appears on your store's Our team page and when customers choose who to book. Staff can edit their own."
    >
      <ul className="divide-y divide-slate-100">
        {profiles.map((p) => {
          const canEdit = manager || p.user_id === me?.id;
          const shown = p.public_name ?? (p.display_name ?? p.email).split(/[ @]/)[0];
          return (
            <li key={p.user_id} className="py-4">
              {editing === p.user_id ? (
                <ProfileForm
                  businessId={businessId}
                  path={path}
                  profile={p}
                  onDone={() => {
                    setEditing(undefined);
                    reload();
                  }}
                />
              ) : (
                <div className="flex flex-wrap items-start gap-4">
                  <Avatar src={p.photo_url} name={shown} />
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">
                      {shown}
                      {p.title && <span className="font-normal text-slate-500"> · {p.title}</span>}
                    </p>
                    <p className="text-xs text-slate-400">
                      {p.display_name ?? p.email} · {p.role}
                      {p.user_id === me?.id && " (you)"}
                    </p>
                    {p.has_profile ? (
                      <>
                        {p.bio && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{p.bio}</p>}
                        {p.specialties.length > 0 && (
                          <p className="mt-2 flex flex-wrap gap-1">
                            {p.specialties.map((s) => (
                              <span key={s} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                                {s}
                              </span>
                            ))}
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="mt-1 text-sm text-slate-400">No profile yet, so not on the Our team page.</p>
                    )}
                    <p className="mt-2 text-xs text-slate-500">
                      {p.services.length ? `Books: ${p.services.join(", ")}` : "Not on any service yet (choose under Services → Who does it)."}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    {!p.visible && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500">Hidden: not bookable online</span>}
                    {p.has_profile && p.visible && <span className="rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">On your store</span>}
                    {canEdit && (
                      <button onClick={() => setEditing(p.user_id)} className="text-sm font-medium text-indigo-600 hover:text-indigo-500">
                        {p.has_profile ? "Edit profile" : "Create profile"}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function ProfileForm({ businessId, path, profile, onDone }: { businessId: string; path: string; profile: Profile; onDone: () => void }) {
  const firstName = (profile.display_name ?? "").split(" ")[0];
  const [publicName, setPublicName] = useState(profile.public_name ?? "");
  const [title, setTitle] = useState(profile.title ?? "");
  const [bio, setBio] = useState(profile.bio);
  const [photo, setPhoto] = useState(profile.photo_url);
  const [specialties, setSpecialties] = useState(profile.specialties.join(", "));
  const [visible, setVisible] = useState(profile.visible);
  const [position, setPosition] = useState(String(profile.position));
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      await api(`${path}/${profile.user_id}`, {
        method: "PUT",
        body: JSON.stringify({
          public_name: publicName,
          title,
          bio,
          photo_url: photo,
          specialties: specialties.split(",").map((s) => s.trim()).filter(Boolean),
          visible,
          position: Number(position) || 0,
        }),
      });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function removeProfile() {
    if (!(await confirmAction("Take this person off your store's Our team page?"))) return;
    await api(`${path}/${profile.user_id}`, { method: "DELETE" });
    onDone();
  }

  const label = "block text-sm font-medium text-slate-700";
  return (
    <form onSubmit={save} className="space-y-4 rounded-lg bg-slate-50 p-4 ring-1 ring-slate-200">
      <div className="flex items-center gap-4">
        <Avatar src={photo} name={publicName || firstName || "?"} size="size-20" />
        <div className="space-y-1">
          <button type="button" disabled={uploading} onClick={() => input.current?.click()} className="text-sm font-semibold text-indigo-600 hover:text-indigo-500">
            {uploading ? "Uploading…" : photo ? "Change photo" : "Upload a photo"}
          </button>
          {photo && (
            <button type="button" onClick={() => setPhoto(null)} className="block text-sm text-slate-500 hover:text-red-600">
              Remove photo
            </button>
          )}
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              setUploading(true);
              setError(undefined);
              try {
                setPhoto(await uploadPhoto(businessId, file));
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setUploading(false);
              }
            }}
          />
          <p className="text-xs text-slate-500">A friendly, square photo works best.</p>
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className={label}>
          Name customers see
          <input maxLength={60} value={publicName} onChange={(e) => setPublicName(e.target.value)} placeholder={firstName || "e.g. Ana"} className={`mt-1 ${inputClass}`} />
        </label>
        <label className={label}>
          Title
          <input maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Senior stylist" className={`mt-1 ${inputClass}`} />
        </label>
      </div>
      <label className={label}>
        About
        <textarea rows={3} maxLength={1500} value={bio} onChange={(e) => setBio(e.target.value)} placeholder="Experience, style, what you love doing" className={`mt-1 ${inputClass}`} />
      </label>
      <label className={label}>
        Specialties (separate with commas)
        <input value={specialties} onChange={(e) => setSpecialties(e.target.value)} placeholder="Balayage, Curly hair, Bridal" className={`mt-1 ${inputClass}`} />
      </label>
      <div className="flex flex-wrap items-center gap-6">
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} /> Show on the store and take online bookings
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700">
          Order on page
          <input type="number" min={0} max={1000} value={position} onChange={(e) => setPosition(e.target.value)} className="w-20 rounded-md border-0 px-2 py-1 ring-1 ring-slate-300" />
        </label>
      </div>
      <ErrorNote>{error}</ErrorNote>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || uploading}>
          {busy ? "Saving…" : "Save profile"}
        </Button>
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        {profile.has_profile && (
          <button type="button" onClick={removeProfile} className="ml-auto text-sm text-slate-400 hover:text-red-600">
            Remove from Our team page
          </button>
        )}
      </div>
    </form>
  );
}
