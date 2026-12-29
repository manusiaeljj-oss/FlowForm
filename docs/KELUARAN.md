# Format keluaran dan validasi (Fase 1)

Semua koordinat internal dan STL/OBJ dalam **mm**, tangan kanan, **Z ke atas**
(ADR 0002). GLB dalam **meter**, **Y ke atas**.

| Format | Berkas (perintah `ekspor`) | Isi | Validasi uji |
|---|---|---|---|
| STL biner | `mesh.stl` (juga `bangun`) | header 80 B, uint32 jumlah segitiga, 50 B/segitiga float32 LE + attr 0 | `scripts/validasi_ekspor.py stl-bin`: ukuran, float berhingga, tepi tertutup & berorientasi, volume float32 |
| Normal sidecar | `mesh.nrm` (ditulis `bangun`) | `FFNRM1\0\0` + uint32 LE jumlah segitiga + 9 float32 LE/segitiga (normal gradien SDF per sudut, urutan STL, mm Z-atas) | tes e2e: header, ukuran, normal satuan; disajikan web lewat `/api/normal` |
| STL ASCII | `mesh_ascii.stl` | `solid`/`facet normal`/`vertex`/`endsolid` | hitung facet/vertex, struktur dasar |
| OBJ | `mesh.obj` | `v x y z`, `vn x y z` (normal gradien SDF), dan `f a//a b//b c//c` (1-indeks), tanpa `vt`/material | indeks dalam rentang, `vn` satuan dan jumlahnya = jumlah `v`, segitiga non-degenerat |
| GLB | `mesh.glb` | glTF 2.0: 1 mesh, 1 primitive, POSITION + NORMAL float32 VEC3 + indices uint32 SCALAR, buffer 1 | `scripts/validasi_ekspor.py glb`: header, chunk JSON/BIN, padding 4 B, tipe accessor, `min`/`max` cocok dengan data float32, NORMAL satuan, indeks valid |

## GLB — pemetaan sumbu dan satuan

```text
gltf_x =  x_mm * 0.001
gltf_y =  z_mm * 0.001
gltf_z = -y_mm * 0.001
```

- Indeks `uint32` (componentType 5125), mode 4 (TRIANGLES).
- BufferView 0: posisi, byteOffset 0, target 34962 (ARRAY_BUFFER).
- BufferView 1: normal, byteOffset `nv*12`, target 34962 (ARRAY_BUFFER).
- BufferView 2: indeks, byteOffset `nv*24`, target 34963 (ELEMENT_ARRAY_BUFFER).
- Normal dipetakan dengan rotasi sumbu yang sama seperti posisi
  (`nx, nz, -ny`) dan berasal dari gradien SDF (beda hingga tengah) di setiap
  titik mesh; STL tetap memakai normal facet segitiga.
- Chunk JSON diisi spasi hingga kelipatan 4; chunk BIN sudah kelipatan 4
  (posisi 12 B/titik, normal 12 B/titik, indeks 12 B/segitiga).
  `buffers[0].byteLength` = panjang BIN.
- `min`/`max` accessor POSITION dihitung dari nilai yang sudah dibulatkan ke
  float32 (`f32_dari_bit(f32_bit(v))`) agar cocok persis dengan data biner.

## Batasan validasi

- Pemvalidasi glTF resmi (mis. `gltf-validator`) tidak dibundel dan tidak
  dijalankan di CI; pembaca uji sendiri di atas memeriksa struktur minimal
  yang dipakai. Bila nanti pemvalidasi resmi tersedia di lingkungan CI,
  jalankan sebagai pemeriksaan tambahan tanpa mengubah berkas.
- GLB tidak menyertakan material, tekstur, atau animasi; normal per titik
  disertakan dari gradien SDF. Viewport web memuat STL + `mesh.nrm` lewat
  `/api/normal` dan memakai normal gradien SDF tersebut; bila sidecar tidak
  tersedia, web jatuh ke `computeVertexNormals`.
- STL ASCII menulis float dengan `float_cetak` (desimal terpendek round-trip
  binary64); STL biner memakai float32.
- Semua nilai yang ditulis harus berhingga; overflow float32 (`f32_bit` di
  luar rentang) menjadi panic runtime Alir (kode keluar 70), bukan berkas
  rusak diam-diam.

## Pratinjau MCP (Fase 9)

Perangkat MCP `pratinjau` menulis PNG isometrik 640×480 RGB 8-bit ke
`.flowform/pratinjau/mesh.png` dari `.flowform/mcp/keluaran/mesh.stl`
(hasil `bangun` terakhir). Renderer C memakai rasterisasi segitiga + z-buffer +
Lambert dengan aritmetika bilangan bulat tetap dan encoder PNG stored-DEFLATE
sendiri, sehingga byte-identik antar-komputer (hash PNG diuji GCC == Clang).
Batas ukuran berkas 2 MiB; tidak ada argumen jalur.
