# Indeks dokumen

Dokumen dikelompokkan per bagian. Keputusan arsitektur (ADR) bersifat catatan
historis; perubahan setelahnya dicatat sebagai "Catatan <tanggal>" di akhir ADR.

## Umum

| Dokumen | Isi |
|---|---|
| [`KELAYAKAN.md`](KELAYAKAN.md) | tabel janji README vs kenyataan, status per fase (dengan bukti) |
| [`ALIR-FEEDBACK.md`](ALIR-FEEDBACK.md) | bug dan kebutuhan bahasa Alir yang ditemukan lewat Flowform |
| [`INSPIRASI-DESAIN.md`](INSPIRASI-DESAIN.md) | referensi inspirasi desain UI |
| [`adr/0001-arsitektur-dan-cangkang.md`](adr/0001-arsitektur-dan-cangkang.md) | arsitektur inti + cangkang, alternatif yang ditolak |
| [`adr/0004-kebijakan-lisensi.md`](adr/0004-kebijakan-lisensi.md) | kebijakan lisensi dependensi dan data |
| [`adr/0005-model-keamanan-dan-batas-jalur.md`](adr/0005-model-keamanan-dan-batas-jalur.md) | model keamanan dan batas jalur |

## Inti (geometri, CLI)

| Dokumen | Isi |
|---|---|
| [`adr/0002-satuan-sumbu-determinisme.md`](adr/0002-satuan-sumbu-determinisme.md) | satuan, sumbu, determinisme |
| [`adr/0003-format-desain-dan-param.md`](adr/0003-format-desain-dan-param.md) | format desain dan konvensi `@param` |
| [`KODE-GALAT.md`](KODE-GALAT.md) | kode galat dan kode keluar CLI/API |
| [`TOLERANSI.md`](TOLERANSI.md), [`KETEBALAN.md`](KETEBALAN.md), [`KELUARAN.md`](KELUARAN.md) | toleransi ukur, tebal dinding, format keluaran |
| [`BENCH.md`](BENCH.md) | benchmark (dibangkitkan `make bench`) |

## Web dan cangkang HTTP

| Dokumen | Isi |
|---|---|
| [`../web/README.md`](../web/README.md) | menjalankan UI web, API, uji |
| [`adr/0006-cangkang-http-dan-ui.md`](adr/0006-cangkang-http-dan-ui.md) | cangkang HTTP dan UI |
| [`../web/UI-REFERENSI.md`](../web/UI-REFERENSI.md) | acuan visual dan keputusan desain UI |
| [`adr/0009-plugin-komunitas-ui-dan-efek-listrik.md`](adr/0009-plugin-komunitas-ui-dan-efek-listrik.md) | plugin komunitas UI (modul ES lokal tepercaya, bukan sandbox), referensi barang, efek listrik |
| [`ui-konsep.jpg`](ui-konsep.jpg) | gambar konsep (hasil generator; acuan tata letak saja) |

## MCP dan agen

| Dokumen | Isi |
|---|---|
| [`adr/0008-server-mcp.md`](adr/0008-server-mcp.md) | rancangan server MCP dan pemasangan agen |
| [`KEAMANAN.md`](KEAMANAN.md) | model ancaman dan batas pertahanan MCP (bukan sandbox) |
| [`EVAL-AGEN.md`](EVAL-AGEN.md) | evaluasi agen (demo OpenCode) |
| [`../tests/mcp/README.md`](../tests/mcp/README.md) | uji MCP |

## Native (eksperimen)

| Dokumen | Isi |
|---|---|
| [`../native/README.md`](../native/README.md) | build, uji, porting Android |
| [`adr/0007-native-cad-sdl.md`](adr/0007-native-cad-sdl.md) | keputusan aplikasi native (SDL2, GLES3, seed v0.2) |
