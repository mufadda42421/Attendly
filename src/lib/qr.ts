import "server-only";
import QRCode from "qrcode";
import { appUrl } from "./email";

/** Render a QR code as a PNG data URL. */
export async function qrDataUrl(text: string, size = 420): Promise<string> {
  return QRCode.toDataURL(text, {
    width: size,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

export function checkinUrl(token: string): string {
  return appUrl(`/checkin/${token}`);
}

export async function qrForToken(token: string): Promise<{ url: string; dataUrl: string }> {
  const url = checkinUrl(token);
  return { url, dataUrl: await qrDataUrl(url) };
}
