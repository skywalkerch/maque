export type EmbedProvider =
  | "youtube"
  | "vimeo"
  | "loom"
  | "bilibili"
  | "figma"
  | "drawio"
  | "pdf"
  | "audio"
  | "video"
  | "netease"
  | "spotify"
  | "soundcloud"
  | "google"
  | "web"
  | "bookmark";

export type EmbedRenderMode =
  | "iframe"
  | "audio"
  | "video"
  | "pdf"
  | "bookmark";

export interface EmbedResolution {
  provider: EmbedProvider;
  kind: "embed" | "bookmark";
  iframeSrc: string;
  label: string;
  renderMode: EmbedRenderMode;
}

function isHost(url: URL, domain: string) {
  const hostname = url.hostname.toLowerCase();
  return hostname === domain || hostname.endsWith(`.${domain}`);
}

function getYouTubeId(url: URL) {
  if (isHost(url, "youtu.be")) {
    return url.pathname.split("/").filter(Boolean)[0] ?? "";
  }
  if (url.pathname.includes("/shorts/")) {
    return url.pathname.split("/shorts/")[1]?.split("/")[0] ?? "";
  }
  if (url.pathname.includes("/live/")) {
    return url.pathname.split("/live/")[1]?.split("/")[0] ?? "";
  }
  if (url.pathname.includes("/embed/")) {
    return url.pathname.split("/embed/")[1]?.split("/")[0] ?? "";
  }
  return url.searchParams.get("v") ?? "";
}

function getBilibiliEmbed(url: URL) {
  const queryBvid = url.searchParams.get("bvid") ?? "";
  const pathBvid = url.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/)?.[1] ?? "";
  const bvid = queryBvid || pathBvid;
  const queryAid = url.searchParams.get("aid") ?? "";
  const pathAid =
    url.pathname.match(/\/video\/av(\d+)/i)?.[1] ?? "";
  const aid = queryAid || pathAid;
  if (!bvid && !/^\d+$/.test(aid)) return "";
  const rawPage = url.searchParams.get("page") ?? url.searchParams.get("p") ?? "1";
  const page = /^\d+$/.test(rawPage) ? rawPage : "1";
  const media = bvid
    ? `bvid=${encodeURIComponent(bvid)}`
    : `aid=${encodeURIComponent(aid)}`;
  return `https://player.bilibili.com/player.html?${media}&page=${page}&high_quality=1`;
}

function getVimeoEmbed(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  const index = parts.findIndex((part) => /^\d{5,}$/.test(part));
  if (index < 0) return "";
  const id = parts[index];
  const next = parts[index + 1] ?? "";
  const hash = /^[A-Za-z0-9]{6,}$/.test(next) ? next : "";
  return `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ""}`;
}

function getGoogleEmbed(url: URL) {
  const path = url.pathname;
  const documentMatch = path.match(
    /^\/(document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/,
  );
  if (documentMatch) {
    const [, type, id] = documentMatch;
    if (type === "presentation") {
      return `https://docs.google.com/presentation/d/${id}/embed?start=false&loop=false&delayms=3000`;
    }
    return `https://docs.google.com/${type}/d/${id}/preview`;
  }
  const driveMatch = path.match(/^\/file\/d\/([A-Za-z0-9_-]+)/);
  if (driveMatch) {
    return `https://drive.google.com/file/d/${driveMatch[1]}/preview`;
  }
  return "";
}

const AUDIO_EXTENSION = /\.(mp3|wav|ogg|m4a|flac|aac|opus)(?:$|[?#])/i;
const VIDEO_EXTENSION = /\.(mp4|webm|ogv|mov|m3u8)(?:$|[?#])/i;

function getNeteaseEmbedUrl(url: URL) {
  if (url.pathname.replace(/\/+$/, "") === "/outchain/player") {
    return url.toString();
  }
  const hashRoute = url.hash
    .replace(/^#\/?/, "")
    .split("?")[0]
    .replace(/\/+$/, "");
  const pathRoute = url.pathname.replace(/^\/+|\/+$/g, "");
  const route = hashRoute || pathRoute;
  if (route !== "song" && !/^song\/\d+$/.test(route)) return "";
  const fromSearch = url.searchParams.get("id");
  const fromHash = new URLSearchParams(
    url.hash.includes("?") ? url.hash.slice(url.hash.indexOf("?") + 1) : "",
  ).get("id");
  const fromPath = url.pathname.match(/\/song\/(\d+)/)?.[1];
  const id = fromHash || fromSearch || fromPath || "";
  if (!/^\d+$/.test(id)) return "";
  return `https://music.163.com/outchain/player?type=2&id=${id}&auto=0&height=66`;
}

function getSpotifyEmbed(url: URL) {
  const parts = url.pathname.split("/").filter(Boolean);
  const supportedTypes = [
    "track",
    "album",
    "playlist",
    "episode",
    "artist",
    "show",
  ];
  const typeIndex = parts.findIndex((part) =>
    supportedTypes.includes(part.toLowerCase()),
  );
  if (typeIndex < 0) return "";
  const type = parts[typeIndex].toLowerCase();
  const id = parts[typeIndex + 1];
  if (
    !id ||
    !/^[A-Za-z0-9]+$/.test(id)
  ) {
    return "";
  }
  return `https://open.spotify.com/embed/${type}/${id}`;
}

function resolveBookmark(label: string): EmbedResolution {
  return {
    provider: "bookmark",
    kind: "bookmark",
    iframeSrc: "",
    label,
    renderMode: "bookmark",
  };
}

export function resolveEmbed(
  rawUrl: string,
  preference: "auto" | "embed" | "bookmark" = "auto",
): EmbedResolution {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return {
      provider: "bookmark",
      kind: "bookmark",
      iframeSrc: "",
      label: "无效链接",
      renderMode: "bookmark",
    };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return {
      provider: "bookmark",
      kind: "bookmark",
      iframeSrc: "",
      label: "仅支持 http/https 链接",
      renderMode: "bookmark",
    };
  }

  if (preference === "bookmark") {
    return resolveBookmark("网页书签");
  }

  const youtubeId =
    isHost(url, "youtube.com") ||
    isHost(url, "youtu.be") ||
    isHost(url, "youtube-nocookie.com")
    ? getYouTubeId(url)
    : "";
  if (youtubeId) {
    return {
      provider: "youtube",
      kind: "embed",
      iframeSrc: `https://www.youtube.com/embed/${encodeURIComponent(youtubeId)}`,
      label: "YouTube 视频",
      renderMode: "iframe",
    };
  }

  if (isHost(url, "vimeo.com")) {
    const vimeoEmbed = getVimeoEmbed(url);
    if (vimeoEmbed) {
      return {
        provider: "vimeo",
        kind: "embed",
        iframeSrc: vimeoEmbed,
        label: "Vimeo 视频",
        renderMode: "iframe",
      };
    }
  }

  if (isHost(url, "loom.com")) {
    const loomMatch = url.pathname.match(/\/(?:share|embed)\/([A-Za-z0-9]+)/);
    if (loomMatch) {
      return {
        provider: "loom",
        kind: "embed",
        iframeSrc: `https://www.loom.com/embed/${loomMatch[1]}`,
        label: "Loom 视频",
        renderMode: "iframe",
      };
    }
  }

  const bilibiliEmbed = isHost(url, "bilibili.com")
    ? getBilibiliEmbed(url)
    : "";
  if (bilibiliEmbed) {
    return {
      provider: "bilibili",
      kind: "embed",
      iframeSrc: bilibiliEmbed,
      label: "哔哩哔哩视频",
      renderMode: "iframe",
    };
  }

  if (isHost(url, "figma.com")) {
    return {
      provider: "figma",
      kind: "embed",
      iframeSrc: `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url.toString())}`,
      label: "Figma 设计稿",
      renderMode: "iframe",
    };
  }

  if (isHost(url, "docs.google.com") || isHost(url, "drive.google.com")) {
    const googleEmbed = getGoogleEmbed(url);
    if (googleEmbed) {
      return {
        provider: "google",
        kind: "embed",
        iframeSrc: googleEmbed,
        label: "Google 文档",
        renderMode: "iframe",
      };
    }
  }

  const pathname = url.pathname.toLowerCase();

  if (isHost(url, "music.163.com")) {
    const neteaseEmbed = getNeteaseEmbedUrl(url);
    if (neteaseEmbed) {
      return {
        provider: "netease",
        kind: "embed",
        iframeSrc: neteaseEmbed,
        label: "网易云音乐",
        renderMode: "iframe",
      };
    }
  }

  if (isHost(url, "spotify.com")) {
    const spotifyEmbed = getSpotifyEmbed(url);
    if (spotifyEmbed) {
      return {
        provider: "spotify",
        kind: "embed",
        iframeSrc: spotifyEmbed,
        label: "Spotify 音乐",
        renderMode: "iframe",
      };
    }
  }

  if (isHost(url, "soundcloud.com")) {
    return {
      provider: "soundcloud",
      kind: "embed",
      iframeSrc: `https://w.soundcloud.com/player/?url=${encodeURIComponent(url.toString())}&color=%2300b96b&auto_play=false&hide_related=true&show_comments=false&show_user=true&show_reposts=false&visual=true`,
      label: "SoundCloud 音频",
      renderMode: "iframe",
    };
  }

  if (
    pathname.endsWith(".drawio") ||
    pathname.endsWith(".drawio.svg") ||
    pathname.endsWith(".drawio.xml") ||
    pathname.endsWith(".dio")
  ) {
    return {
      provider: "drawio",
      kind: "embed",
      iframeSrc: `https://viewer.diagrams.net/?lightbox=1&highlight=0000ff&edit=_blank&layers=1&nav=1&url=${encodeURIComponent(url.toString())}`,
      label: "Draw.io 图表",
      renderMode: "iframe",
    };
  }

  if (isHost(url, "diagrams.net") || isHost(url, "drawio.com")) {
    return {
      provider: "drawio",
      kind: "embed",
      iframeSrc: url.toString(),
      label: "Draw.io 图表",
      renderMode: "iframe",
    };
  }

  if (pathname.endsWith(".pdf")) {
    return {
      provider: "pdf",
      kind: "embed",
      iframeSrc: url.toString(),
      label: "PDF 文档",
      renderMode: "pdf",
    };
  }

  if (AUDIO_EXTENSION.test(pathname)) {
    return {
      provider: "audio",
      kind: "embed",
      iframeSrc: "",
      label: "音频",
      renderMode: "audio",
    };
  }

  if (VIDEO_EXTENSION.test(pathname)) {
    return {
      provider: "video",
      kind: "embed",
      iframeSrc: "",
      label: "视频",
      renderMode: "video",
    };
  }

  if (preference === "embed") {
    return {
      provider: "web",
      kind: "embed",
      iframeSrc: url.toString(),
      label: "网页嵌入",
      renderMode: "iframe",
    };
  }

  return resolveBookmark("网页书签");
}

export function getEmbedDomain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
