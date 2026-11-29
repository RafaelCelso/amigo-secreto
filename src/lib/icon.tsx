import { ImageResponse } from "next/og";

/** App icon: a gold card with a "?" on a blue tile. Rendered to PNG at any size. */
export function renderIcon(size: number, maskable = false) {
  const pad = maskable ? size * 0.2 : size * 0.1;
  const card = size - pad * 2;
  return new ImageResponse(
    (
      <div
        style={{
          width: size,
          height: size,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(180deg,#2d6fd0,#0f3577)",
          borderRadius: maskable ? 0 : size * 0.22,
        }}
      >
        <div
          style={{
            width: card * 0.72,
            height: card,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            background: "linear-gradient(160deg,#ffe066,#f5a417 60%,#b7790f)",
            border: `${Math.max(2, size * 0.03)}px solid #1b1530`,
            borderRadius: card * 0.12,
            transform: "rotate(-8deg)",
            color: "#1b1530",
            fontSize: card * 0.62,
            fontWeight: 900,
          }}
        >
          ?
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}

/**
 * Notification badge (Android status bar): only the alpha channel is used, so it's a white
 * silhouette of the app icon (tilted card with a "?") on a transparent background.
 */
export function renderBadge(size = 96) {
  return new ImageResponse(
    (
      <div style={{ width: size, height: size, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <div
          style={{
            width: size * 0.6,
            height: size * 0.84,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: `${size * 0.08}px solid #fff`,
            borderRadius: size * 0.12,
            transform: "rotate(-8deg)",
            color: "#fff",
            fontSize: size * 0.56,
            fontWeight: 900,
          }}
        >
          ?
        </div>
      </div>
    ),
    { width: size, height: size },
  );
}
