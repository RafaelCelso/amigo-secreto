/**
 * Captures the browser's install prompt before React loads (it can fire very early), so the banner can use it later.
 * Rendered inline in <head> by the root layout; read by InstallBanner.
 */
export const INSTALL_PROMPT_SCRIPT = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.__bip=e;dispatchEvent(new Event("bip"))});addEventListener("appinstalled",function(){window.__bip=null;window.__installed=true;dispatchEvent(new Event("bip"))});`;
