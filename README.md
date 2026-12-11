# CINEFILM

Minimalist kinetic cinema streaming app for **Windows (.exe)** and **Android (.apk)** powered by **LK21.de** (`https://lk21.de/`).

## Visual Identity

Designed with an architectural Swiss-editorial festival aesthetic rather than generic streaming templates:
- **3 Curated Minimalist Themes**: `A24 Volt` (Obsidian + Bone + Electric Chartreuse), `Criterion Paper` (Warm Alabaster Light + Ink + Vermilion), and `Midnight Cobalt` (Deep Marine + Tungsten Amber).
- **Kinetic Motion**: 650ms film-aperture curtain reveal, subtle Ken Burns spotlight stage, cursor-tracked 3D magnetic poster tilt, shared-layout spring navigation pills, and optional 35mm analog film grain.

## Features

- **Live LK21.de Engine**: Automatically starts from `https://lk21.de/`, resolves official active mirrors (`tv13.lk21official.cc`, fallback mirrors) and `nontondrama` for Series/Drakor.
- **Native Zero-CORS Transport**:
  - Windows `.exe`: Built-in local Electron HTTP bridge (`127.0.0.1`) with HLS `.m3u8` stream proxy, Referer header injection, `.pict` to `video/mp2t` MIME fix, and ad-script stripping.
  - Android `.apk`: Native `CapacitorHttp` transport directly on-device with hardware back-button support and orientation-safe video playback.
- **Full-Featured Cinema Player**:
  - Multi-server switcher (PlayCDN HLS, P2P, HydraX, Abyss, TurboVIP).
  - Native `hls.js` player with custom minimalist controls, playback speed (`0.5x–2x`), `-10s/+10s` skip, Picture-in-Picture, Fullscreen, keyboard shortcuts (`Space`, `F`, `M`, `ArrowLeft/Right`), and Auto-Next Episode.
  - Local `.srt` / `.vtt` subtitle uploader with automatic SRT-to-WebVTT conversion.
- **Discovery & Search**: Full-bleed spotlight carousel, category rails, Explore filter (Terbaru, Populer, Rating Tertinggi, Rilis Baru, Series/Drakor, 15+ Genres, 8 Countries, Release Years) with pagination, and instant `Ctrl+K` / `/` search overlay.
- **Personal Library & Portability**: Watchlist, Favorites, Watch History with resume progress bar, and cross-device JSON Backup Export/Import.
- **Mirror Diagnostics**: Built-in live ping & latency checker in Settings + custom Mirror / Cloudflare Worker Bridge override.

## Downloads

Pre-built binaries for all architectures are available on the [GitHub Releases](https://github.com/rottencheeseyummy/cinefilm/releases) page:

- **Windows**:
  - `Cinefilm-1.0.0-Windows-x64-Setup.exe` (Installer)
  - `Cinefilm-1.0.0-Windows-x64-Portable.exe` (64-bit Portable)
  - `Cinefilm-1.0.0-Windows-ia32-Portable.exe` (32-bit Portable)
- **Android**:
  - `Cinefilm-1.0.0-Android-universal.apk` (All devices)
  - `Cinefilm-1.0.0-Android-arm64-v8a.apk` (64-bit ARM)
  - `Cinefilm-1.0.0-Android-armeabi-v7a.apk` (32-bit ARM)
  - `Cinefilm-1.0.0-Android-x86_64.apk` (x86_64)

## Build from Source

```bash
npm install
npm run build:web
npm run build:exe   # Builds Windows Installer & Portable .exe
npm run build:apk   # Builds signed Android .apk (all ABIs + universal)
```
