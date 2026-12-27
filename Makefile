# Flowform — Makefile
# Mengunduh dan membangun Alir versi terkunci (SHA-256 diverifikasi),
# lalu menjalankan uji, fuzz, benchmark, dan audit lisensi.
#
# Kelompok target (jalankan `make help`):
#   INTI    toolchain, uji inti, fuzz, skill, benchmark, audit, determinisme
#   CANGKANG  server HTTP lokal + MCP (satu biner: build/flowformd)
#   WEB     UI web (web/) dan ujinya
#   NATIVE  aplikasi native (native/) dan ujinya
SHELL := /bin/sh

ALIR_VERSION := 3.7.1
ALIR_SHA256  := 53e4a0a1fb330547d002006fafdc00fd5a87f66e4a4519f027eac5a2f2b22383
ALIR_URL     := https://github.com/manusiaeljj-oss/alir/releases/download/v$(ALIR_VERSION)/alir-$(ALIR_VERSION).tar.gz

CACHE_DIR    := .cache
TOOLCHAIN    := .toolchain
ALIR_ARCHIVE := $(CACHE_DIR)/alir-$(ALIR_VERSION).tar.gz
ALIR_DIR     := $(TOOLCHAIN)/alir-$(ALIR_VERSION)
ALIR_V3      := $(ALIR_DIR)/v3/build/alir-v3
FLOWFORM     := bin/flowform
CC           ?= cc
export CC

.PHONY: help all build \
        toolchain verify-alir test test-unit test-e2e test-fuzz test-skills test-mcp \
        bench audit-lisensi determinisme \
        shell \
        web web-data test-web test-web-browser \
        native test-native \
        clean distclean \
        ui-data test-ui test-browser

help:
	@echo "Flowform — target make"
	@echo ""
	@echo "INTI (bahasa Alir + CLI JSON)"
	@echo "  toolchain         unduh + verifikasi SHA-256 + bangun Alir $(ALIR_VERSION)"
	@echo "  test              uji inti + e2e + skill + web (API)"
	@echo "  test-unit | test-e2e | test-skills | test-fuzz | test-mcp"
	@echo "  bench             tulis docs/BENCH.md"
	@echo "  audit-lisensi     audit lisensi dependensi + font + data"
	@echo "  determinisme      cek hash keluaran contoh"
	@echo ""
	@echo "CANGKANG (HTTP lokal + MCP, build/flowformd)"
	@echo "  shell             bangun build/flowformd"
	@echo ""
	@echo "WEB (web/)"
	@echo "  web               bangun cangkang + web/data.json"
	@echo "  web-data          bangkitkan web/data.json"
	@echo "  test-web          uji API web (+ Playwright bila terpasang)"
	@echo "  test-web-browser  uji browser headless (Playwright wajib)"
	@echo ""
	@echo "NATIVE (native/; butuh SDL2 + GLES3/EGL, lihat native/README.md)"
	@echo "  native            bangun build/native/flowform-native"
	@echo "  test-native       build + headless + unit UI (+ render Xvfb)"
	@echo ""
	@echo "  clean | distclean"

all: toolchain shell

# ---------------------------------------------------------------- INTI

toolchain: $(ALIR_V3)

$(CACHE_DIR):
	@mkdir -p $(CACHE_DIR)

$(ALIR_ARCHIVE): | $(CACHE_DIR)
	@if [ ! -f $@ ]; then \
	  echo "mengunduh Alir $(ALIR_VERSION) ..."; \
	  curl -fsSL -o $@.tmp "$(ALIR_URL)" || { rm -f $@.tmp; exit 1; }; \
	  if ! printf '%s  %s\n' "$(ALIR_SHA256)" "$@.tmp" | sha256sum -c - >/dev/null 2>&1; then \
	    echo "sha256 TIDAK cocok untuk $@.tmp" >&2; rm -f $@.tmp; exit 1; \
	  fi; \
	  mv $@.tmp $@; \
	else \
	  printf '%s  %s\n' "$(ALIR_SHA256)" "$@" | sha256sum -c -; \
	fi

verify-alir: $(ALIR_ARCHIVE)
	@printf '%s  %s\n' "$(ALIR_SHA256)" "$(ALIR_ARCHIVE)" | sha256sum -c -

$(ALIR_V3): $(ALIR_ARCHIVE)
	@rm -rf "$(ALIR_DIR)"
	@mkdir -p "$(TOOLCHAIN)"
	@tar xzf "$(ALIR_ARCHIVE)" -C "$(TOOLCHAIN)"
	@$(MAKE) -C "$(ALIR_DIR)/v3" all CC="$(CC)" >/dev/null
	@"$(ALIR_V3)" --versi | grep -qi "alir $(ALIR_VERSION)" || { echo "versi compiler tidak cocok" >&2; exit 1; }
	@echo "toolchain siap: $(ALIR_V3) (CC=$(CC))"

build: toolchain shell
	@echo "siap: $(FLOWFORM) (CLI inti) dan build/flowformd (cangkang HTTP + MCP)"

test: toolchain test-unit test-e2e test-skills test-web
	@echo "semua uji (inti + web API) lulus"

test-unit: toolchain
	@sh tests/unit.sh

test-e2e: toolchain
	@sh tests/e2e.sh

test-fuzz: toolchain
	@sh tests/fuzz.sh

test-skills: toolchain
	@sh tests/skills.sh

test-mcp: toolchain shell web-data
	@sh tests/mcp/run.sh

bench: toolchain shell web-data
	@sh scripts/bench.sh

audit-lisensi:
	@sh scripts/audit-lisensi.sh

determinisme: toolchain
	@sh scripts/cek-determinisme.sh

# ------------------------------------------------------------- CANGKANG

shell: build/flowformd

build/flowformd: shell/flowformd.c shell/flowform_mcp.c
	@mkdir -p build
	$(CC) -std=c11 -O2 -Wall -Wextra -Werror shell/flowformd.c shell/flowform_mcp.c -o $@

# ------------------------------------------------------------------ WEB

web: shell web-data

web-data:
	@python3 scripts/gen-web-data.py

test-web: toolchain shell web-data
	@sh tests/web/run.sh

test-web-browser:
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright.mjs

# --------------------------------------------------------------- NATIVE

native:
	@sh native/build.sh

test-native: toolchain
	@sh native/tests/smoke.sh

# --------------------------------------------------------------- UMUM

clean:
	@rm -rf build .flowform

distclean: clean
	@rm -rf $(TOOLCHAIN) $(CACHE_DIR)

# Nama lama (sebelum pemisahan web/native), dipertahankan agar skrip lama tetap jalan.
ui-data: web-data
test-ui: test-web
test-browser: test-web-browser
