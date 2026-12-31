export function isMockUpdatePreview() {
  return (
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).has("mockUpdate")
  );
}

export function previewNextVersion() {
  const current =
    typeof __MAQUE_VERSION__ === "string" ? __MAQUE_VERSION__ : "0.0.0";
  const [major, minor] = current.split(".").map((part) => Number(part) || 0);
  return `${major}.${minor + 1}.0`;
}

export function previewUpdateAsset(version: string) {
  const userAgent =
    typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (userAgent.includes("Mac")) {
    return {
      name: `maque-${version}_universal.dmg`,
      installKind: "dmg",
    };
  }
  if (userAgent.includes("Linux")) {
    return {
      name: `maque_${version}_amd64.AppImage`,
      installKind: "appimage",
    };
  }
  return {
    name: `maque-${version}_x64-setup.exe`,
    installKind: "nsis",
  };
}
