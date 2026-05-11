"use client";

export default function GlobalError() {
  return (
    <html lang="en">
      <body>
        <main
          style={{
            minHeight: "100vh",
            display: "grid",
            placeItems: "center",
            padding: "2rem",
            fontFamily: "system-ui, sans-serif",
            background: "#050816",
            color: "#f8fafc",
          }}
        >
          <div style={{ maxWidth: "32rem", textAlign: "center" }}>
            <h1 style={{ fontSize: "1.875rem", fontWeight: 700, marginBottom: "0.75rem" }}>
              Something went wrong
            </h1>
            <p style={{ lineHeight: 1.6, color: "#cbd5e1" }}>
              The page hit an unexpected error. Please refresh and try again.
            </p>
          </div>
        </main>
      </body>
    </html>
  );
}
