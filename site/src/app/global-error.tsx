"use client";
import { useEffect } from "react";
import { errorKind } from "@/lib/errorKind";
import { track } from "@/lib/track";

// Last resort when even the layout fails: a plain page with the salon's phone.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { track("error", errorKind(error, { crashed: true })); }, [error]);
  return (
    <html lang="el">
      <body style={{ fontFamily: "system-ui, sans-serif", background: "#faf5f3", color: "#60171D", display: "grid", placeItems: "center", minHeight: "100vh", margin: 0, textAlign: "center", padding: 16 }}>
        <div>
          <h1 style={{ fontWeight: 300, letterSpacing: ".2em", textTransform: "uppercase" }}>Emily Nail Bar</h1>
          <p>Κάτι πήγε στραβά. Something went wrong.</p>
          <p><a href="tel:+302130990353" style={{ color: "inherit" }}>+30 21 3099 0353</a></p>
          <button onClick={() => (errorKind(error, { crashed: true }) === "load" ? location.reload() : reset())} style={{ padding: "10px 20px", borderRadius: 999, border: "1px solid #60171D", background: "transparent", color: "inherit", cursor: "pointer" }}>Νέα προσπάθεια / Try again</button>
        </div>
      </body>
    </html>
  );
}
