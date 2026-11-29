import { deletePushSubscription, savePushSubscription, type PushSubscriptionInput } from "@/app/actions";

/** Browser side of the push notifications (subscribe this device / turn it off). */
export type PushStatus = "unsupported" | "needs-install" | "denied" | "off" | "on";

const isIOS = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isStandalone = () =>
  matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function registration() {
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  return reg;
}

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function pushStatus(): Promise<PushStatus> {
  // iPhone only allows notifications for the app installed on the home screen
  if (isIOS() && !isStandalone()) return "needs-install";
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission !== "granted") return "off";
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return "off";
  // keep the server copy fresh (the account on this device may have changed)
  void savePushSubscription(sub.toJSON() as PushSubscriptionInput).catch(() => {});
  return "on";
}

/** Asks for permission and subscribes this device. Returns an error message, or null when it worked. */
export async function enablePush(publicKey: string | null): Promise<string | null> {
  if (!publicKey) return "As notificações ainda não foram configuradas no servidor.";
  if (isIOS() && !isStandalone()) return "No iPhone, instale o app na tela de início para receber notificações.";
  if (!supported()) return "Este navegador não recebe notificações.";
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    return permission === "denied"
      ? "As notificações foram bloqueadas. Libere nas configurações do navegador."
      : "Você não permitiu as notificações.";
  try {
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    const res = await savePushSubscription(sub.toJSON() as PushSubscriptionInput);
    return res.ok ? null : res.error;
  } catch {
    return "Não consegui ativar as notificações neste aparelho.";
  }
}

/** Unsubscribes this device (here and on the server). */
export async function disablePush() {
  if (!supported()) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await deletePushSubscription(sub.endpoint).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}
