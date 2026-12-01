"use client";
import { useState } from "react";
import { authClient } from "../lib/auth";
export default function Interpret({ question }: { question: string }) {
  const [text, set] = useState(""),
    [busy, setBusy] = useState(false);
  if (!authClient || process.env.NEXT_PUBLIC_AI_ENABLED !== "true") return null;
  return (
    <section>
      <button
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const { data } = await authClient!.auth.getSession();
            if (!data.session) {
              set("Sign in to generate an interpretation.");
              return;
            }
            const r = await fetch("/api/interpret", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: "Bearer " + data.session.access_token,
              },
              body: JSON.stringify({ question }),
            });
            const reply = await r.json();
            set(reply.answer || reply.error);
          } catch {
            set("Unable to reach the interpretation service.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Generating…" : "Generate interpretation"}
      </button>
      {text && <p role="status">{text}</p>}
    </section>
  );
}
