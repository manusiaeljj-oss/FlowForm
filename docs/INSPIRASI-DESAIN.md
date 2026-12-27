# Inspirasi desain UI Flowform

Dokumen ini mencatat referensi web yang dipakai untuk arah visual Rev9
“Graphite Signal”.

## Behance

| Proyek | Pembuat | Yang diambil |
|---|---|---|
| [Orbit — AI Agent Ops Desktop App UI UX](https://www.behance.net/gallery/256689847/Orbit-AI-Agent-Ops-Desktop-App-UI-UX) | Dude Studios | Kanvas near-black, aksen lime untuk status, kartu kaca tipis, angka metrik besar, label mono kecil, komposisi lapang. |
| [Signal AI Ops — Dashboard for teams running AI agents](https://www.behance.net/gallery/259557127/Signal-AI-Ops-Dashboard-for-teams-running-AI-agents) | Berkay Erdinc / BEY Agency | Palet graphite-violet, garis hairline, aksen indigo untuk seleksi, tipografi editorial pada merek, panel bertingkat dengan glow halus. |
| [AI Agent Workflow Dashboard UI](https://www.behance.net/gallery/260266773/AI-Agent-Workflow-Dashboard-UI) | Flowscale | Panel konfigurasi kanan yang rapat, kontrol segmented, slider ramping, tombol aksi violet, highlight node aktif. |
| [3D Diagnostix Dental CAD/CAM Portal UX Audit & Redesign](https://www.behance.net/gallery/259882197/3D-Diagnostix-Dental-CADCAM-Portal-UX-Audit-Redesign) | MOHAMED MAHER | Kepadatan tabel/daftar, status chip, alur kerja CAD yang terstruktur, dan aksesibilitas WCAG AA. |

## Dribbble

- Halaman pencarian Dribbble (`/search/...`, `/tags/...`) dilindungi AWS WAF
  sehingga tidak dapat diambil langsung dari lingkungan ini.
- Halaman publik [`https://dribbble.com/Feeds/shots`](https://dribbble.com/Feeds/shots)
  dapat diakses dan dipakai untuk melihat kategori *Web Design, Mobile, Print,
  Branding, Illustration, Animation, Product Design, Typography*.
- Yang diambil: whitespace lega, headline display besar, grid kartu rapi, dan
  kontras tipografi display vs metadata.

## Sintesis ke UI Flowform

- **Warna**: kanvas `#07090D`, panel `#0E1117`, kartu `#12161E`, garis `#1E2530`;
  aksen utama violet-indigo `#7C6CFF`, status verifikasi lime `#B6F36A`,
  warning amber `#F5B94C`, error `#FF7B7B`.
- **Tipografi**: Inter untuk UI, JetBrains Mono untuk angka/label teknis,
  dan tumpukan serif sistem (`Iowan Old Style`/Palatino/Georgia) untuk merek.
- **Material**: key/well/tray/card dari HorizonUI, glass tipis pada HUD dan
  toolbar viewport, bayangan halus tanpa glow berlebihan.
- **Motion**: token transitions.dev/transitions-ds, tombol press-and-hover,
  toast open/close, shimmer teks sibuk, number subtle change, badge pop.
- **Tidak ditiru**: konten fiktif, chat agen yang belum ada, atau klaim fitur
  yang belum tersedia; fitur rencana tetap berlabel “Rencana” dan nonaktif.
