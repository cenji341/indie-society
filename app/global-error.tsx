"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  console.error("Global error:", error);
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0E0E0D",
          color: "#F2EFE9",
          fontFamily: "system-ui, sans-serif",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <div>
          <h1 style={{ fontSize: "28px", marginBottom: "12px" }}>Indie Society couldn&apos;t load.</h1>
          <p style={{ color: "#8F8C84", marginBottom: "20px" }}>
            A critical error occurred while rendering the application.
          </p>
          <button
            type="button"
            onClick={reset}
            style={{
              background: "#D4AF37",
              color: "#0E0E0D",
              border: 0,
              padding: "10px 20px",
              borderRadius: "4px",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
