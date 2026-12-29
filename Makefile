# Flowform — Makefile
# Mengunduh dan membangun Alir versi terkunci (SHA-256 diverifikasi),
# lalu menjalankan uji, fuzz, benchmark, dan audit lisensi.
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

.PHONY: all toolchain verify-alir build shell web-data ui-data test test-unit test-e2e test-cli test-resep test-fuzz test-skills \
        test-web test-web-browser test-ui test-browser test-mcp bench audit-lisensi determinisme clean distclean native test-native

all: toolchain shell

toolchain: $(ALIR_V3)

shell: build/flowformd

build/flowformd: shell/flowformd.c shell/flowform_mcp.c shell/flowform_murni.c shell/flowform_murni.h shell/flowform_pratinjau.c shell/flowform_pratinjau.h
	@mkdir -p build
	$(CC) -std=c11 -O2 -Wall -Wextra -Werror shell/flowformd.c shell/flowform_mcp.c shell/flowform_murni.c shell/flowform_pratinjau.c -o $@

# Web (antarmuka peramban di web/)
web-data:
	@python3 scripts/gen-web-data.py

ui-data: web-data   # alias lama

test-web-browser:
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_agen.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_fase47.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_ux_poles.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_chat_streaming.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_screens_botol.mjs
	@UI_REQUIRE_PLAYWRIGHT=1 node tests/web/playwright_status_bar.mjs

test-browser: test-web-browser   # alias lama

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
	@echo "siap: $(FLOWFORM) (CLI inti) dan build/flowformd (cangkang HTTP Fase 2)"

test: toolchain test-unit test-e2e test-skills test-cli test-resep test-web
	@echo "semua uji (inti + CLI + UI API) lulus"

test-unit: toolchain
	@sh tests/unit.sh

test-e2e: toolchain
	@sh tests/e2e.sh

test-cli: toolchain shell
	@python3 tests/cli_ramah.py

test-resep: toolchain
	@python3 tests/resep.py

test-fuzz: toolchain
	@sh tests/fuzz.sh

test-skills: toolchain shell
	@sh tests/skills.sh

test-web: toolchain shell web-data
	@sh tests/web/run.sh

test-ui: test-web   # alias lama

native:
	@sh native/build.sh

test-native: toolchain
	@sh native/tests/smoke.sh

test-mcp: toolchain shell web-data
	@sh tests/mcp/run.sh

bench: toolchain shell web-data
	@sh scripts/bench.sh

audit-lisensi:
	@sh scripts/audit-lisensi.sh

determinisme: toolchain
	@sh scripts/cek-determinisme.sh

clean:
	@rm -rf build .flowform

distclean: clean
	@rm -rf $(TOOLCHAIN) $(CACHE_DIR)
