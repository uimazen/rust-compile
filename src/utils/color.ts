const FALLBACK_PALETTE = [
  "#38BDF8",
  "#F59E0B",
  "#A78BFA",
  "#34D399",
  "#FB7185",
  "#60A5FA",
];

function deterministicAccent(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return FALLBACK_PALETTE[Math.abs(hash) % FALLBACK_PALETTE.length];
}

export async function extractAccentColor(imageUrl: string | null, seed: string): Promise<string> {
  if (!imageUrl) return deterministicAccent(seed);

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    const timeout = window.setTimeout(() => resolve(deterministicAccent(seed)), 900);

    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve(deterministicAccent(seed));
          return;
        }
        ctx.drawImage(img, 0, 0, 24, 24);
        const { data } = ctx.getImageData(0, 0, 24, 24);

        let rSum = 0;
        let gSum = 0;
        let bSum = 0;
        let count = 0;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const sat = max === 0 ? 0 : (max - min) / max;
          if (sat > 0.28 && max > 85 && max < 245) {
            rSum += r;
            gSum += g;
            bSum += b;
            count++;
          }
        }

        if (count < 4) {
          resolve(deterministicAccent(seed));
          return;
        }

        const rAvg = Math.min(240, Math.round(rSum / count) + 20);
        const gAvg = Math.min(240, Math.round(gSum / count) + 20);
        const bAvg = Math.min(245, Math.round(bSum / count) + 20);
        resolve(
          `#${rAvg.toString(16).padStart(2, "0")}${gAvg.toString(16).padStart(2, "0")}${bAvg
            .toString(16)
            .padStart(2, "0")}`
        );
      } catch {
        resolve(deterministicAccent(seed));
      }
    };

    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(deterministicAccent(seed));
    };

    img.src = imageUrl;
  });
}