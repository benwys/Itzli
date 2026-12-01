# Itzli — plan prac roju (true-swarm)

Źródło wymagań: [SPEC.md](SPEC.md). Konwencje wykonawców: [AGENTS.md](AGENTS.md).
Faza 0 (szkielet, kontrakty, konfiguracja, `showcase.md`) — wykonana przez koordynatora.

## Skład

| Worker | Harness / konto | Model, effort | Rola | Strumień |
|---|---|---|---|---|
| `claude-a` | Claude Code, konto A (`claude`) | Opus, xhigh | coder | **W1** rdzeń OFM (parser) |
| `chatgpt-a` | Codex, konto A (`cx-sol`) | gpt-6.2-sol, xhigh | coder | **W2** proces główny, system, pakowanie |
| `chatgpt-b` | Codex, konto B (`cx-sol-c`) | gpt-6.2-sol, xhigh (astra high — tylko eskalacja) | coder | **W3** widok czytania i kontroler |
| `agy-a` | Antigravity, konto A (`agy-neon`) | gemini-4-neon, xhigh | coder | **W4** motyw i wygląd |
| `agy-b` | Antigravity, konto B (`agy-neon-b`) | gemini-4-neon, xhigh | coder | **W5** powłoka UI, konspekt, widok źródła |
| `agy-c` | Antigravity, konto C (`agy-neon-c`) | gemini-4-neon, xhigh | coder | **W6** polecenia, wyszukiwanie, ustawienia, PDF, E2E |
| koordynator | ta sesja | — | coordinator | kontrakty, integracja, odbiór, weryfikacja końcowa |

Każdy worker pracuje w osobnym git worktree; broker scala `[done]` przez kolejkę z bramką
`pnpm -s typecheck && pnpm -s lint && pnpm -s test && pnpm -s build`.

## Fale
1. **Fala 1** — kamienie M1 wszystkich strumieni równolegle (praca na kontraktach z fazy 0, bez czekania na innych).
2. **Fala 2** — M2 (pełne funkcje). **Fala 3** — M3 + pełny pakiet E2E.
3. **Fala 4** — przegląd krzyżowy między rodzinami modeli, poprawki, kalibracja wizualna, odbiór koordynatora.

Każdy kamień kończy się `[done]` (zielona bramka) — kolejka scala go i przestawia worktree autora na głowę integracji,
więc praca innych dociera do każdego przy jego kolejnym scaleniu.

## Zadania

### T1 · W1 · `claude-a` — Rdzeń OFM
**Własność:** `src/renderer/core/markdown/**` (zmiany `types.ts` tylko addytywne, po zgodzie koordynatora),
`tests/unit/core/**`, `tests/fixtures/ofm/**`, `src/renderer/i18n/{en,pl}/core.ts`.
- **M1** — potok: frontmatter (YAML/JSON, błędy), markdown-it (CommonMark + GFM: tabele, przekreślenie, autolinki/linkify,
  HTML; `breaks` = `!strictLineBreaks`), podział na `Section[]` z mapowaniem linii (offset frontmattera), nagłówki
  (`data-heading`, slugi), listy (`span.list-bullet`), zadania (dowolny znak, `data-task`, `data-line`), bloki kodu
  (`pre.language-x > code`, bez podświetlania), sanityzacja DOMPurify (§4.3), klasyfikacja linków (§5.2.10), obrazy z rozmiarami
  i `assetUrl`, `countWords`, `headingSlug`.
- **M2** — rozszerzenia OFM: podświetlenia (+ kolory emoji), komentarze `%%` (w tym niezamknięty), callouty (typy, aliasy,
  ikony, zwijanie, metadane, zagnieżdżanie, nieznany typ), tagi, wikilinki nieaktywne i kotwice `[[#…]]`, osadzenia `![[…]]`
  (obraz/audio/wideo/nieobsługiwane, `\|` w tabelach), `^id`, przypisy (`[n]`, nazwane, inline, wielolinijkowe,
  `footnotesHtml` + mapa), matematyka (reguły `$`/`$$` → placeholdery), bloki mermaid (placeholder), HTML i iframe.
- **M3** — typy właściwości (§5.4), `cssclasses`, tagi z frontmattera, korpus `tests/fixtures/ofm/*.md` z oczekiwanym HTML
  + testy przypadków brzegowych (`%%` w kodzie, `$5 and $10`, `#1984`, zagnieżdżone płoty, `\|`), test wydajności 1 MB < 1,5 s.
- **Akceptacja:** cały §5.2 zgodnie z kontraktem §7.3 na `showcase.md`; testy jednostkowe każdej funkcji.

### T2 · W2 · `chatgpt-a` — Proces główny, preload, system
**Własność:** `src/main/**`, `src/preload/**`, `tests/unit/main/**`, `electron-builder.yml`, `build/itzli.desktop`,
`scripts/**` (bez `scripts/icons/**`), `README.md`.
- **M1** — okna (1 okno = 1 plik, fokus istniejącego, ponowne użycie okna powitalnego, kaskada, geometria), jedna instancja
  + CLI (`--help`, `--version`, ścieżki względne, brak pliku → stan błędu), serwis dokumentu (UTF-8/BOM/EOL, ostrzeżenie > 5 MB,
  chokidar: zmiana/usunięcie z debounce 500 ms/powrót), ustawienia (JSON w userData, zapis atomowy, `.bak`, rozgłaszanie),
  ostatnie pliki, stan widoku (LRU 500), pełne IPC `ItzliApi`, utwardzenie (§4.3).
- **M2** — protokół `itzli-asset://` (tylko media, zakresy dla wideo), `findAsset`, `toggleTask` (patch linii, konflikt,
  zapis atomowy z EOL/BOM/uprawnieniami), dialogi (otwórz, zapisz PDF), `printToPdf` (rozmiar, orientacja, marginesy, skala,
  zakładki z nagłówków), `print`, `showItemInFolder`, schowek (tekst/obraz), `listSystemFonts` (`fc-list`), fragmenty CSS
  (lista, obserwacja, otwórz folder), i18n dialogów (en/pl). **Hak E2E:** przy `ITZLI_E2E=1` `openExternal` nie otwiera
  przeglądarki, tylko dopisuje URL do `globalThis.__itzliOpenedUrls` (proces główny).
- **M3** — pakowanie (`pnpm dist`: dir/AppImage/tar.gz), `build/itzli.desktop`, `scripts/install-local.sh [--set-default]`,
  `scripts/uninstall-local.sh`, `scripts/gen-large-fixture.ts` (1 MB → `tests/fixtures/generated/large.md`), README.
- **Akceptacja:** testy jednostkowe serwisu pliku (A-04 bajt w bajt z CRLF+BOM), ustawień, ostatnich, LRU, argv, walidacji
  ścieżek protokołu; strona main scenariuszy A-02, A-05, A-06, A-12.

### T3 · W3 · `chatgpt-b` — Widok czytania i kontroler
**Własność:** `src/renderer/view/**`, `tests/unit/view/**`, `src/renderer/styles/modules/view.css`,
`src/renderer/i18n/{en,pl}/view.ts`.
- **M1** — pełny `ViewController` (§7.4): montaż wg §7.3 (klasy z ustawień, `cssclasses`), ponowny render po zmianie pliku i
  ustawień z kotwiczeniem przewinięcia i zachowaniem zwinięć, przełączanie czytanie/źródło z synchronizacją linii,
  `scrollToLine/Heading/Anchor`, `reveal`, `foldAll/unfoldAll`, zapis i odtwarzanie `ViewState`, zdarzenia `view:*`.
- **M2** — post-procesory: tytuł inline, panel właściwości (§7.3.2, tryby), zwijanie nagłówków/list/calloutów (I-01–I-03),
  checkboxy przez `toggleTask` (I-04), linki/tagi/kotwice, obrazy (placeholdery, `findAsset`, zdalne), osadzenia
  nieobsługiwane, Prism + przycisk kopiowania (I-05), ikony.
- **M3** — MathJax i Mermaid (leniwe, motyw, błędy), popovery przypisów (I-06), podświetlenie celu (I-11), Ctrl+kółko (I-10),
  fokus/klawiatura (I-09), `selection:changed`, `prepareForPrint/restoreAfterPrint`.
- **Akceptacja:** testy jsdom (zwijanie, linia zadania, kotwice, algorytm kotwiczenia); A-03, A-04, A-05, A-09, A-10,
  A-14, A-15, A-16 (z W6).

### T4 · W4 · `agy-a` — Motyw i wygląd
**Własność:** `src/renderer/styles/*.css` (bez `index.css`), `src/renderer/ui/theme/**`, `src/renderer/assets/**`,
`build/icon.svg`, `build/icons/**`, `scripts/icons/**`, `tests/visual/**`, `tests/unit/theme/**`.
- **M1** — `tokens.css` (dokładne wartości z §7.5), `theme-light.css`/`theme-dark.css` (semantyka), `base.css` (chrom
  aplikacji, paski przewijania, zaznaczenie, focus, stosy czcionek), `markdown.css` (cała typografia widoku czytania i
  elementy §7.3.1).
- **M2** — `callouts.css`, `code.css` (Prism → `--code-*`, przycisk kopiowania), `properties.css`, `components.css`
  (przyciski, pola, przełączniki, listy, suwaki, menu, modale, prompt, komunikaty, tooltipy, popovery, ustawienia,
  `view-header`, `status-bar`, drzewo), `print.css` (jasny, bez UI, rozwinięte zwinięcia).
- **M3** — `ui/theme`: schemat (system/jasny/ciemny na żywo), akcent hex → `--accent-h/s/l`, czcionki, rozmiar, zoom
  (`api.window.setZoomLevel`), fragmenty CSS (A-19); ikona aplikacji (oryginalna, nie logo Obsidiana) SVG + PNG 16–512;
  `tests/visual/*.spec.ts` — zrzuty `showcase.md` jasny/ciemny do `test-results/visual/` (projekt Playwright `visual`).
- **Akceptacja:** `showcase.md` wizualnie zbliżony do domyślnego motywu Obsidiana w obu schematach; wszystkie klasy §7.3
  ostylowane; kontrast AA tekstu UI.

### T5 · W5 · `agy-b` — Powłoka UI, konspekt, widok źródła
**Własność:** `src/renderer/ui/{shell,components,source,outline,statusbar,welcome,contextmenu,drop}/**`,
`src/renderer/styles/modules/{shell,source,outline,statusbar,welcome,contextmenu,drop}.css`,
`src/renderer/i18n/{en,pl}/shell.ts`, `tests/unit/shell/**`.
- **M1 (priorytet — W6 z tego korzysta)** — `ui/components`: prawdziwe `UiServices` (komunikaty z akcją, menu z klawiaturą,
  ikonami, zaznaczeniem i etykietami skrótów, pozycjonowanie w oknie; modale z pułapką fokusu; prompt z nawigacją i
  podświetleniem dopasowań; tooltipy) — przypisz `ctx.ui` w `ui/shell`; układ §5.13/§7.3.3 (nagłówek `katalog / nazwa`,
  przyciski: widok, konspekt, menu ⋯ z poleceniami), pasek „plik usunięty/błąd”, panel boczny (szerokość i widoczność w ustawieniach).
- **M2** — konspekt (§5.6), pasek stanu (§5.8, odmiana pl), ekran powitalny (F-05), nakładka upuszczania (`getPathForFile`),
  menu kontekstowe (I-08).
- **M3** — widok źródła (§5.5): CM6 read-only, podświetlanie Markdown w stylu Obsidiana, numery linii, zawijanie, szerokość,
  API linii; rejestracja przez `ctx.view.registerSourceView`.
- **Akceptacja:** A-08 (z W3), A-09, A-18; obsługa klawiatury w menu/modalach/prompcie.

### T6 · W6 · `agy-c` — Polecenia, wyszukiwanie, ustawienia, PDF, E2E
**Własność:** `src/renderer/ui/{commands,search,palette,switcher,settings,pdf}/**`,
`src/renderer/styles/modules/{search,palette,switcher,settings,pdf}.css`, `src/renderer/i18n/{en,pl}/{commands,settings}.ts`,
`tests/unit/tools/**`, `tests/e2e/**` (bez `helpers.ts` — zmiany przez koordynatora), `tests/fixtures/e2e/**`.
- **M1** — polecenia i skróty (§5.9), paleta (rozmyte dopasowanie, ostatnio użyte w `settings.commandHistory`), przełącznik
  ostatnich plików (Ctrl+Shift+O), wyszukiwanie w dokumencie (§5.7: indeks węzłów tekstowych + CSS Custom Highlight API,
  „Aa”, `ctx.view.reveal`, przeliczanie po `view:rendered`; w źródle `@codemirror/search`).
- **M2** — modal ustawień (§5.10, wszystkie kategorie, fragmenty CSS, lista skrótów, O programie), eksport PDF (§5.12:
  modal, `pickPdfPath` → `view.prepareForPrint` → `printToPdf` → `restoreAfterPrint` → komunikat „Pokaż w folderze”),
  zoom i rozmiar czcionki (polecenia, `settings.zoomLevel`).
- **M3** — pakiet E2E A-01…A-20 (`tests/e2e`, headless, osobny `userData` na test, hak `__itzliOpenedUrls` od W2).
- **Akceptacja:** A-07, A-11, A-12, A-13, A-17, A-19, A-20 oraz cały pakiet E2E zielony na zintegrowanym buildzie.

## Zależności i komunikacja
| Para | Temat |
|---|---|
| W1 ↔ W3 | szczegóły DOM sekcji (§7.3), mapa przypisów, placeholdery math/mermaid |
| W3 ↔ W5 | rejestracja widoku źródła, `view:*`, synchronizacja linii |
| W5 ↔ W6 | `UiServices` (prompt, modal, menu), przyciski nagłówka ↔ polecenia |
| W2 ↔ W6 | hak E2E, przepływ PDF, ostatnie pliki |
| W4 ↔ wszyscy | klasy z §7.3, tokeny w `styles/modules/*.css` |

Zmiany kontraktów (`src/shared/**`, `src/renderer/lib/**`, `core/markdown/types.ts`, konfiguracje, `package.json`) — tylko
koordynator, na prośbę `@coordinator` z konkretnym diffem.

## Fala 4 — przegląd krzyżowy (inna rodzina niż autor)
| Recenzent | Przegląda |
|---|---|
| `claude-a` (Anthropic) | W2 (main), W5 (powłoka) |
| `chatgpt-a` (OpenAI) | W4 (motyw), W6 (narzędzia, E2E) |
| `chatgpt-b` (OpenAI) | W1 (rdzeń OFM) |
| `agy-a` (Google) | W3 (widok czytania) |

Na końcu koordynator: pełny E2E, budżety wydajności (§6), `pnpm dist`, `install-local.sh`, przegląd zgodności z §5.
