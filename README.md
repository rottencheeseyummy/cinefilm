# CINEFILM v1.1.0

Minimalist kinetic cinema streaming app for **Windows (.exe)**, **Android (.apk)**, and **Android TV / Google TV** powered by **Klik21**, **LK21.de**, and **Global Cinema Failover**.

## Visual Identity

- **3 Curated Minimalist Themes**: `A24 Volt` (Obsidian + Bone + Electric Chartreuse), `Criterion Paper` (Warm Alabaster Light + Ink + Vermilion), and `Midnight Cobalt` (Deep Marine + Tungsten Amber).
- **Kinetic Motion**: 650ms film-aperture curtain reveal, subtle Ken Burns spotlight stage, cursor-tracked 3D magnetic poster tilt, shared-layout spring navigation pills, and optional 35mm analog film grain.

## Features

- **Multi-Source Engine (`Auto: Klik21 -> LK21.de -> Global`)**:
  - **Klik21 (Primary Fast Source)**: Live daily 2026 updates (`klikxxi.app` + auto-discovered active mirrors via `Website.json`), TV Series, Drakor, Anime, Sub Indo, and clean multi-server players (`StreamAsia Clean HD`, `Hexload`, `Voe`, `LuPlay`).
  - **LK21.de**: Direct `https://lk21.de/` + `nontondrama` with PlayCDN HLS & P2P/HydraX support.
  - **Global Cinema Failover**: Cinemeta live catalog + 6 verified embed servers (`VidSrc NL`, `NontonGo Sub Indo`, `Embed.su`, `VidSrc To`, `2Embed`, `VidSrc Net`).
- **Android TV / Google TV Ready**:
  - Native Leanback launcher support (`LEANBACK_LAUNCHER` + bespoke 320x180 TV Banner `tv_banner.png`).
  - Full spatial D-Pad / TV Remote control navigation (`ArrowUp/Down/Left/Right`, `OK/Enter`, `Back`, `MediaPlayPause`, `Rewind/FastForward`) with high-contrast Volt focus rings and overscan-safe padding.
  - Native Android hardware fullscreen video `WebChromeClient` (`onShowCustomView` / `onHideCustomView`).
- **Zero-Blank Windows `.exe` Player**:
  - Serves UI from a real local HTTP origin (`127.0.0.1`) instead of `file://` and strips restrictive `X-Frame-Options` / `frame-ancestors` headers while injecting valid `Referer` headers so embedded video players load reliably without blank black screens.
- **Full Library & Controls**: Watchlist, Favorites, Watch History + Resume Progress, `.srt`/`.vtt` Subtitle Upload, Playback Speed (`0.5x–2x`), PiP, JSON Backup Export/Import, and Mirror Latency Diagnostics.

## Downloads

Pre-built binaries for all versions are on the [GitHub Releases](https://github.com/rottencheeseyummy/cinefilm/releases) page:

- **Windows**: `x64-Setup.exe`, `x64-Portable.exe`, `ia32-Portable.exe`, `Windows-Portable.exe`
- **Android & Android TV**: `Android-TV-universal.apk`, `Android-TV-arm64-v8a.apk`, `Android-TV-armeabi-v7a.apk`, `Android-TV-x86_64.apk`
