"use client";
import { useState, useEffect } from "react";
import { authClient } from "../lib/auth";
export default function Notes() {
  const [notes, set] = useState<{ id: string; body: string }[]>([]),
    [user, setUser] = useState(""),
    [body, setBody] = useState(""),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!authClient) return;
    const { data } = authClient.auth.onAuthStateChange((_, s) =>
      setUser(s?.user.id || ""),
    );
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let active = true;
    set([]);
    if (authClient && user)
      authClient
        .from("research_notes")
        .select("id,body")
        .eq("user_id", user)
        .order("created_at", { ascending: false })
        .then((r) => {
          if (active) {
            set(r.data || []);
            setMsg(r.error ? "Research note storage is unavailable." : "");
          }
        });
    return () => {
      active = false;
    };
  }, [user]);
  if (!user) return null;
  return (
    <div className="panel">
      <h3>Private research notes</h3>
      <form
        className="toolbar"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!authClient || !body.trim()) return;
          setBusy(true);
          try {
            const r = await authClient
              .from("research_notes")
              .insert({ body: body.trim() })
              .select("id,body")
              .single();
            if (r.error || !r.data) setMsg("Unable to save note.");
            else {
              set((n) => [r.data, ...n]);
              setBody("");
              setMsg("Saved.");
            }
          } finally {
            setBusy(false);
          }
        }}
      >
        <textarea
          required
          maxLength={4000}
          aria-label="Research note"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <button disabled={busy}>Save note</button>
      </form>
      <p role="status">{msg}</p>
      {notes.map((n) => (
        <div key={n.id} className="listitem">
          <span>{n.body}</span>
          <button
            onClick={async () => {
              const r = await authClient!
                .from("research_notes")
                .delete()
                .eq("id", n.id);
              if (!r.error) set((list) => list.filter((x) => x.id !== n.id));
              else setMsg("Unable to remove note.");
            }}
          >
            Delete
          </button>
        </div>
      ))}
    </div>
  );
}
