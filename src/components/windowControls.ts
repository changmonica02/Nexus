type TabletNavigator = Pick<Navigator, "userAgent" | "platform" | "maxTouchPoints"> & {
  standalone?: boolean;
};

// iPadOS can request the desktop site and identify as a Mac. Safari tabs
// already have browser chrome between the web content and window controls.
export function needsIPadInset(device: TabletNavigator, standalone: boolean) {
  const ipad = /iPad/.test(device.userAgent) ||
    (device.platform === "MacIntel" && device.maxTouchPoints > 1 && !/iPhone|iPod/.test(device.userAgent));
  return ipad && (standalone || device.standalone === true);
}

export function observeWindowControls() {
  const media = window.matchMedia?.("(display-mode: standalone)");
  const root = document.documentElement;
  const update = () => root.toggleAttribute("data-ipad-app", needsIPadInset(navigator, !!media?.matches));
  update();
  media?.addEventListener?.("change", update);
  return () => {
    media?.removeEventListener?.("change", update);
    root.removeAttribute("data-ipad-app");
  };
}
