# Itzli — specyfikacja v1.0

> **Itzli** (nahuatl: „obsydian”) — lekki czytnik pojedynczych plików Markdown, wiernie odwzorowujący
> **widok czytania (Reading view) Obsidiana**. Bez sejfów (vaultów), bez linkowania między notatkami, bez edytora.

| | |
|---|---|
| Wersja specyfikacji | 1.0 (2026-12-01) |
| Status | zatwierdzona do implementacji |
| Plan prac | [PLAN.md](PLAN.md) |
| Konwencje dla wykonawców | [AGENTS.md](AGENTS.md) |

Priorytety wymagań: **M** — must (blokuje v1), **S** — should (robimy w v1), **C** — could (po v1, tylko jeśli zostanie czas).
Wartości oznaczone **[kalibracja]** to wartości startowe nieopisane w oficjalnej dokumentacji Obsidiana — do dostrojenia wizualnego.

---

## 1. Cel i zakres

### 1.1 Cel
Otworzyć dowolny plik `.md` (dwuklik w menedżerze plików, `itzli plik.md`, przeciągnięcie, Ctrl+O) i zobaczyć go tak, jak w widoku
czytania Obsidiana (domyślny motyw, jasny/ciemny), z podstawowymi narzędziami czytania: konspekt, wyszukiwanie w pliku,
zwijanie, właściwości, licznik słów, widok źródła, eksport do PDF.

### 1.2 Zasady nadrzędne
1. **Wierność Obsidianowi > własne pomysły.** Gdy spec milczy, rozstrzyga zachowanie Obsidiana
   (dokumentacja: `github.com/obsidianmd/obsidian-help`, `github.com/obsidianmd/obsidian-developer-docs`).
2. **Jeden plik = jedno okno.** Brak vaulta, indeksu, grafu, kart.
3. **Czytnik, nie edytor.** Jedyny zapis do pliku: przełączenie checkboxa zadania (jak w widoku czytania Obsidiana).
4. **Offline.** Aplikacja nie wykonuje żądań sieciowych poza zasobami zawartymi w dokumencie (zdalne obrazy, iframe).
5. **Bez marki Obsidian.** Własna nazwa, ikona i teksty. Nie kopiujemy kodu, arkuszy CSS ani zasobów Obsidiana —
   wygląd odtwarzamy z publicznej dokumentacji zmiennych CSS i obserwacji. Nazwy klas/zmiennych CSS celowo zgodne z
   Obsidianem, żeby fragmenty CSS (snippety) pisane dla Obsidiana w dużej mierze działały.

### 1.3 Poza zakresem v1
- Vault, eksplorator plików, wyszukiwanie globalne, graf, backlinki, linki wychodzące, widok tagów, zakładki, szablony,
  notatki dzienne, Canvas, Bases, Publish, Sync, wtyczki i motywy społecznościowe (zostają fragmenty CSS).
- Edycja: Live Preview, edytowalny tryb źródła, edycja właściwości, Znajdź i zamień.
- Nawigacja między plikami: `[[Notatka]]` i `[tekst](inny.md)` są renderowane, ale nieaktywne (5.2.10).
- Transkluzja (`![[Notatka]]`, `![[Notatka#Nagłówek]]`, `![[Notatka#^blok]]`), osadzanie PDF/Canvas/wyników wyszukiwania.
- Karty, podział widoku, workspace'y, okna pop-out, Web viewer, Page preview linków.
- Konto, aktualizacje automatyczne, telemetria.
- macOS/Windows nie są celem v1 (kod nie powinien ich jednak blokować bez potrzeby).

## 2. Słownik
- **Widok czytania** — wyrenderowany dokument (odpowiednik Reading view).
- **Widok źródła** — surowy Markdown tylko do odczytu (odpowiednik Source mode bez edycji).
- **OFM** — Obsidian Flavored Markdown: CommonMark + GFM + LaTeX + rozszerzenia Obsidiana.
- **Sekcja** — blok najwyższego poziomu dokumentu (akapit, nagłówek, lista, tabela…) opakowany w `div.el-*`.
- **Linia źródła** — 0-indeksowany numer linii w oryginalnym pliku (wliczając frontmatter), po normalizacji EOL do `\n`.

## 3. Stos technologiczny

| Obszar | Wybór | Uzasadnienie |
|---|---|---|
| Powłoka | Electron (aktualna stabilna) | Ten sam silnik co Obsidian (Chromium) → identyczne CSS/fonty; `printToPDF`; X11 i Wayland |
| Język | TypeScript strict, ESM | |
| Build | electron-vite, pnpm | main/preload/renderer w jednym konfigu |
| UI | Vanilla TS + DOM (helper `el()`), bez frameworka | Mała powierzchnia UI, szybki start, łatwe odwzorowanie DOM Obsidiana |
| Parser | markdown-it + własne wtyczki OFM, markdown-it-footnote | `token.map` → mapowanie na linie źródła (checkboxy, przewijanie, zwijanie) |
| YAML | `yaml` | |
| Sanityzacja | DOMPurify | Obsidian również sanityzuje HTML |
| Matematyka | MathJax 3 (offline, w paczce) | Obsidian używa MathJax |
| Kod | Prism (języki w paczce) | Obsidian w widoku czytania używa Prism |
| Diagramy | Mermaid (import dynamiczny) | Jak w Obsidianie |
| Ikony | Lucide | Ten sam zestaw co Obsidian |
| Widok źródła | CodeMirror 6 (read-only) | Jak edytor Obsidiana |
| Obserwacja plików | chokidar | Obsługa zapisów atomowych edytorów |
| Testy | Vitest (+ jsdom), Playwright `_electron` | |
| Pakowanie | electron-builder: `dir`, AppImage, tar.gz; skrypt instalacji lokalnej (.desktop + MIME) | |

## 4. Architektura

### 4.1 Procesy i moduły
```
main (Node)                           preload (sandbox)            renderer (Chromium, sandbox)
├─ lifecycle, single-instance         └─ contextBridge →           ├─ core/markdown   czysty TS: Markdown → sekcje HTML + metadane
├─ windows (1 okno = 1 dokument)         window.itzli (ItzliApi)    ├─ view/           widok czytania (montaż + post-procesory DOM),
├─ files: odczyt, watch, patch linii                                │                  widok źródła (CM6), kontroler widoku, druk
├─ settings / recent / view-state                                   ├─ ui/             powłoka: nagłówek, konspekt, pasek stanu, ekran
├─ protocol itzli-asset:// (media)                                  │                  powitalny, menu, modale, paleta, wyszukiwanie,
├─ pdf (printToPDF), clipboard, shell                               │                  ustawienia
├─ cli (argv), snippets CSS                                         ├─ lib/            kontekst, zdarzenia, polecenia, i18n, ikony, dom
└─ security (CSP, nawigacja, uprawnienia)                           └─ styles/         tokeny motywu i CSS
```

### 4.2 Przepływ otwarcia pliku
1. main ustala ścieżkę (argv / `second-instance` / dialog / upuszczenie / ostatnie pliki).
2. Plik już otwarty → fokus jego okna. Inaczej: okno powitalne bez dokumentu jest używane ponownie, w przeciwnym razie nowe okno.
3. main czyta plik (UTF-8, zdejmuje BOM, zapamiętuje EOL, normalizuje do `\n`), uruchamia watcher, wysyła `DocumentEvent{type:'loaded'}`.
4. renderer: `renderMarkdown()` → montaż sekcji → post-procesory synchroniczne (linki, zwijanie, checkboxy, ikony, właściwości)
   → asynchroniczne/leniwe (Prism, MathJax, Mermaid, obrazy) → przywrócenie pozycji przewinięcia → `view:rendered`.
5. Zmiana na dysku → `DocumentEvent{type:'changed'}` → ponowny render z zachowaniem pozycji (kotwica: `data-line` najwyższej
   widocznej sekcji + przesunięcie w px) i stanów zwinięcia (klucz: linia źródła, z dopasowaniem tekstu nagłówka).

### 4.3 Bezpieczeństwo
- `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `webSecurity: true`; preload wystawia wyłącznie `ItzliApi`.
- CSP strony: `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https: http: itzli-asset:;
  media-src 'self' blob: itzli-asset: https:; font-src 'self' data:; frame-src https:; connect-src 'self' itzli-asset:; object-src 'none'`
  (w trybie dev dodatkowo serwer Vite).
- HTML dokumentu przechodzi przez DOMPurify: bez `<script>`, `<style>`, `<object>`, `<embed>`, `<form>`, atrybutów `on*`, URL `javascript:`;
  `<iframe>` tylko `https:` (gdy `allowIframes`) z wymuszonym `sandbox="allow-scripts allow-same-origin allow-popups allow-presentation"`.
- `will-navigate` blokowane; `setWindowOpenHandler` → odmowa + `shell.openExternal` dla http/https/mailto; żądania uprawnień odrzucane.
- `itzli-asset://` serwuje wyłącznie istniejące pliki o rozszerzeniach z listy mediów (5.2.11), ścieżki bezwzględne po normalizacji.
- Zapis do pliku wyłącznie przez `toggleTask` (weryfikacja oczekiwanej treści linii, zapis atomowy).

## 5. Wymagania funkcjonalne

### 5.1 Pliki i okna
| ID | Wymaganie | P |
|---|---|---|
| F-01 | Otwieranie: argumenty CLI (`itzli a.md b.md` → okno na plik; ścieżki względne wzgl. CWD), dialog Ctrl+O (filtry: Markdown `md markdown mdown mkd mkdn mdwn mdtxt mdtext`, Tekst `txt`, Wszystkie pliki), upuszczenie pliku na okno (otwiera w tym oknie), ostatnie pliki. | M |
| F-02 | Jedna instancja: kolejne `itzli plik.md` przekazuje pliki działającej instancji (`second-instance`, z jej CWD). | M |
| F-03 | Okno na dokument; plik już otwarty → fokus okna. Ctrl+N — nowe okno (ekran powitalny), Ctrl+W — zamknij okno, Ctrl+Q — zakończ. Zamknięcie ostatniego okna kończy aplikację. | M |
| F-04 | Tytuł okna `<nazwa bez rozszerzenia> — Itzli`; okno bez dokumentu: `Itzli`. | M |
| F-05 | Ekran powitalny: ikona i nazwa, przycisk „Otwórz plik…” (Ctrl+O), lista ostatnich plików (nazwa, katalog z `~`, usuń pozycję ×, „Wyczyść listę”), podpowiedź o przeciąganiu. | M |
| F-06 | Ostatnie pliki: maks. 20, najnowszy na górze, brakujące pliki oznaczone (wyszarzone, nieotwieralne). Modal „Ostatnie pliki…” (Ctrl+Shift+O) z filtrem rozmytym w stylu quick switchera Obsidiana. | M / S (modal) |
| F-07 | Obserwacja pliku: zmiana → ponowny render ≤ 300 ms bez skoku przewinięcia i z zachowaniem zwinięć. Usunięcie/przeniesienie (po 500 ms ciszy) → pasek ostrzeżenia nad treścią (treść pozostaje), akcje „Zamknij okno”, „Otwórz inny plik…”; ponowne pojawienie się pliku → automatyczne wczytanie i zniknięcie paska. | M |
| F-08 | Stan per plik (klucz: ścieżka bezwzględna, LRU 500 wpisów): pozycja przewinięcia (linia + offset), ostatni widok (czytanie/źródło). Przywracany przy ponownym otwarciu (ustawienie `restoreViewState`). | S |
| F-09 | Geometria okna (rozmiar, pozycja, maksymalizacja) zapamiętywana globalnie; nowe okna przesunięte kaskadowo o 24 px. | S |
| F-10 | Kodowanie: UTF-8 (BOM zdejmowany przy odczycie, zachowany przy zapisie), EOL LF/CRLF zachowany przy zapisie, niepoprawne bajty → znak zastępczy. Plik > 5 MB → komunikat ostrzegawczy, renderujemy. Błąd odczytu → komunikat w oknie z „Spróbuj ponownie”. | M |
| F-11 | Integracja z systemem: `itzli.desktop` (`Exec=itzli %F`, `MimeType=text/markdown;text/x-markdown;`, `Categories=Office;Viewer;Utility;`), ikona hicolor (SVG + PNG 16–512), `scripts/install-local.sh [--set-default]` (instalacja do `~/.local`, wrapper `~/.local/bin/itzli`, opcjonalnie `xdg-mime default`), `uninstall-local.sh`. | M |
| F-12 | `itzli --help`, `itzli --version`; nieistniejąca ścieżka → okno z komunikatem błędu (bez crasha). | S |

### 5.2 Renderowanie OFM (widok czytania)
Bazowo CommonMark + GFM. Każda sekcja najwyższego poziomu → `div.el-*` z `data-line` (kontrakt DOM: 7.3).

**5.2.1 Akapity i łamanie linii (M).** Domyślnie (`strictLineBreaks = false`, jak w Obsidianie) pojedynczy znak nowej linii
w akapicie → `<br>`. Po włączeniu „Ścisłego łamania linii” → CommonMark (miękkie łamanie; `<br>` tylko przy 2 spacjach na końcu
lub `\`). Wielokrotne spacje i puste linie zwijają się; `&nbsp;` i `<br>` działają.

**5.2.2 Nagłówki (M).** ATX `#`–`######` i Setext. `h1–h6` mają `data-heading` (czysty tekst) i unikalne `id` (slug).
Nagłówki z surowego HTML nie trafiają do konspektu.

**5.2.3 Formatowanie inline (M).** `**`/`__` pogrubienie, `*`/`_` kursywa, `***`/`___` oba, `~~` przekreślenie (`<del>`),
`==` podświetlenie (`<mark>`). **(S)** Kolorowe podświetlenie: emoji 🔴🟠🟡🟢🔵🟣 tuż po otwierającym `==` →
`<mark class="highlight-red|orange|yellow|green|blue|purple">` bez emoji.

**5.2.4 Cytaty (M).** `>` z zagnieżdżaniem; blockquote, którego pierwsza linia to `[!typ]`, jest calloutem (5.2.14).

**5.2.5 Listy (M).** `-`/`*`/`+`; `1.`/`1)` z atrybutem `start`; zagnieżdżanie mieszane, wcięcia tabem i spacjami; listy
luźne/ciasne wg CommonMark. Punktor listy nieuporządkowanej jako `span.list-bullet` (mała kropka w stylu Obsidiana).
Prowadnice wcięć (ustawienie `showIndentationGuides`, domyślnie wł.).

**5.2.6 Zadania (M).** `- [ ]` niezrobione; dowolny inny znak w nawiasach (`x`, `X`, `-`, `?`, `>`, …) = zrobione
(`is-checked`), znak w `data-task`. Zrobione: przekreślenie + kolor wyciszony. Zadania także w listach numerowanych.
Klik → 5.3.4.

**5.2.7 Linie poziome (M).** ≥ 3 × `*`, `-` lub `_` (także rozdzielone spacjami).

**5.2.8 Kod (M).** Inline (pojedyncze i wielokrotne backticki). Bloki: ``` i `~~~` (≥ 3), zagnieżdżanie przez dłuższy
płot lub inny znak; wcięcie 4 spacje/tab. Podświetlanie Prism (języki: 7.6) z aliasami; nieznany język → zwykły tekst
z klasą `language-<x>`. Długie linie zawijane (`--code-white-space: pre-wrap`). Przycisk kopiowania (5.3.5).

**5.2.9 Tabele (M).** GFM: wyrównanie `:--` / `:-:` / `--:`, markdown inline w komórkach, `\|` w komórkach (również
wewnątrz `[[a\|b]]` i `![[obraz.png\|200]]`). Szerokie tabele przewijane poziomo w obrębie sekcji.

**5.2.10 Linki (M).**
- Zewnętrzne `[t](https://…)`, autolinki `<https://…>`, gołe URL-e i `www.` (GFM) → `a.external-link`; klik → przeglądarka
  systemowa (tylko `http`, `https`, `mailto`). Inne schematy (`obsidian://`, `file://`, …) → nieaktywne z podpowiedzią adresu.
  Najechanie na link zewnętrzny → podpowiedź z URL (Electron nie ma paska stanu przeglądarki).
- URL ze spacjami: `%20` lub `<…>`.
- Kotwice w dokumencie (aktywne): `[t](#Nagłówek)`, `[t](#Nag%C5%82%C3%B3wek)`, `[t](#nagłówek-slug)` (styl GitHub),
  `[[#Nagłówek]]`, `[[#Nagłówek#Podnagłówek]]`, `[[#^id-bloku]]` → przewinięcie do celu z rozwinięciem zwiniętych przodków
  i krótkim podświetleniem. Brak celu → komunikat „Nie znaleziono nagłówka/bloku”.
- Linki do innych notatek i plików — **renderowane, nieaktywne**: `[[Notatka]]`, `[[Notatka|alias]]` (tekst = alias),
  `[[Notatka#Nagłówek]]` (tekst „Notatka > Nagłówek”), `[[Notatka#^id]]`, `[t](inny.md)`, `[t](./plik.pdf)` →
  `span.internal-link.is-disabled`, podpowiedź „Linki między plikami są wyłączone”.

**5.2.11 Obrazy i media (M; audio/wideo S).**
- `![alt](ścieżka|url)`; rozmiar: `![alt|100](…)` (szerokość, proporcje zachowane), `![alt|100x145](…)` (szer. × wys.),
  `![100](…)` (sama liczba = szerokość).
- `![[obraz.png]]`, `![[obraz.png|300]]`, `![[obraz.png|300x200]]`.
- Ścieżki lokalne: względem katalogu dokumentu (dekodowanie `%20`), bezwzględne dozwolone. `![[nazwa]]` bez `/`, gdy brak pliku
  obok dokumentu → **(S)** wyszukiwanie po nazwie w katalogu dokumentu i podkatalogach (głębokość ≤ 3, ≤ 5000 wpisów).
- Obrazy: `avif bmp gif jpeg jpg png svg webp`. Audio (`<audio controls>`): `flac m4a mp3 ogg wav 3gp`.
  Wideo (`<video controls>`): `mkv mov mp4 ogv webm`.
- Zdalne obrazy (http/https) ładowane, gdy `loadRemoteImages` (domyślnie wł.); wyłączone → placeholder z adresem.
- Plik nieznaleziony / błąd ładowania → placeholder `„nazwa” — nie znaleziono pliku`.
- Inne osadzenia (`![[Notatka]]`, `![[x.pdf]]`, `![[x.canvas]]`, `![[x#Nagłówek]]`) → nieaktywny placeholder
  „Osadzanie nie jest obsługiwane: <cel>”.
- `max-width: 100%`, `loading="lazy"`, wyrównanie do lewej (inline, jak w Obsidianie).

**5.2.12 Przypisy (M; popover S).** `[^1]` i `[^nazwa]` (numerowane kolejno wg pierwszego odwołania), definicje wielolinijkowe
(kontynuacja wcięta ≥ 2 spacje), inline `^[tekst]`. Odwołanie: `sup.footnote-ref` z tekstem `[n]` **[kalibracja]**.
Sekcja przypisów na końcu dokumentu (separator, lista numerowana, `↩︎` powrót). Klik w odwołanie → przewinięcie do definicji,
`↩︎` → powrót. **(S)** Najechanie na odwołanie (również inline) → popover z wyrenderowaną treścią przypisu (Obsidian ≥ 1.6.1),
opóźnienie ~300 ms.

**5.2.13 Komentarze (M).** `%%inline%%` (również przez kilka linii akapitu) i blokowe (linia zaczynająca się `%%` do
najbliższego `%%`, mogą obejmować puste linie) → nie renderowane. Niezamknięty komentarz blokowy ukrywa resztę dokumentu.
Tekst za zamykającym `%%` renderuje się normalnie. `%%` w kodzie lub poprzedzone `\` jest literalne. `<!-- -->` też ukryte.

**5.2.14 Callouty (M).**
- `> [!typ] Tytuł` (typ bez rozróżniania wielkości liter). Domyślny tytuł = identyfikator typu z wielkiej litery (`[!tldr]` → „Tldr”).
  Tytuł obsługuje markdown inline. Callout bez treści (sam tytuł) dozwolony.
- `[!typ]+` — zwijalny, rozwinięty; `[!typ]-` — zwijalny, zwinięty; bez znaku — niezwijalny. Klik w tytuł zwijalnego przełącza.
- Zagnieżdżanie (`> > [!typ]`); treść: pełny markdown (listy, kod, tabele, matematyka, callouty).
- `[!typ|meta]` → `data-callout-metadata="meta"` (bez dodatkowego znaczenia).
- Nieznany typ → wygląd `note`, ale `data-callout` zachowuje oryginalny typ (stylowalny fragmentami CSS).
- Typy, aliasy, ikony (Lucide) i kolory (ikony i kolory **[kalibracja]** — dokumentacja Obsidiana ich nie podaje):

| Typ | Aliasy | Ikona | Kolor |
|---|---|---|---|
| note | — | `pencil` | blue |
| abstract | summary, tldr | `clipboard-list` | cyan |
| info | — | `info` | blue |
| todo | — | `circle-check` | blue |
| tip | hint, important | `flame` | cyan |
| success | check, done | `check` | green |
| question | help, faq | `circle-help` | yellow |
| warning | caution, attention | `triangle-alert` | orange |
| failure | fail, missing | `x` | red |
| danger | error | `zap` | red |
| bug | — | `bug` | red |
| example | — | `list` | purple |
| quote | cite | `quote` | szary `158, 158, 158` |

**5.2.15 Tagi (M).** `#tag`, `#zagnieżdżony/tag`; znaki: litery Unicode, cyfry, `_`, `-`, `/`, emoji; musi zawierać ≥ 1 znak
niebędący cyfrą (`#1984` nie jest tagiem); `#` na początku słowa (początek linii, biały znak lub interpunkcja przed nim); nie
w kodzie ani URL-ach. Render: `a.tag` z tekstem `#tag`; klik → wyszukiwanie w dokumencie frazy `#tag` (5.7).

**5.2.16 Matematyka (M).** MathJax 3 (TeX). `$…$` inline (bez spacji tuż po otwierającym i przed zamykającym `$`; zamykający
`$` nie bezpośrednio przed cyfrą), `$$…$$` blokowe (wielolinijkowe, także w listach, calloutach, cytatach). `\$` → dolar.
Błąd składni → wyróżniony tekst źródła z komunikatem MathJax, bez psucia reszty. Leniwe typesetowanie (IntersectionObserver),
wymuszane przed eksportem PDF. Kolor = kolor tekstu, wzory blokowe wyśrodkowane, przewijanie poziome przy przepełnieniu.

**5.2.17 Mermaid (M).** Blok ```` ```mermaid ```` → diagram SVG; motyw `default` (jasny) / `dark` (ciemny), przebudowa po zmianie
motywu; `securityLevel: 'strict'`; błąd → komunikat błędu w miejscu diagramu, reszta dokumentu działa. Moduł ładowany tylko
gdy dokument zawiera diagram. `class X internal-link` — bez akcji.

**5.2.18 HTML (M).** HTML blokowy i inline po sanityzacji (4.3); markdown wewnątrz bloków HTML nie jest przetwarzany.
Działają m.in. `u s sub sup kbd mark span[style] div[class] details/summary br img table audio video iframe` (iframe — 4.3).

**5.2.19 Identyfikatory bloków (M).** `^id` (`A–Z a–z 0–9 -`) na końcu akapitu/elementu listy albo w osobnej linii po bloku →
ukryte; cel zapisany w `data-block-id` (dla `[[#^id]]`).

**5.2.20 Tytuł inline (M).** Nazwa pliku bez rozszerzenia nad treścią, styl H1 (`.inline-title`); ustawienie
`showInlineTitle` (domyślnie wł.). Nie trafia do konspektu.

**5.2.21 `cssclasses` (M).** Wartość właściwości `cssclasses` (lista lub string) → klasy na `.markdown-preview-view`
i `.markdown-source-view`.

**5.2.22 Escapowanie (M).** `\` przed interpunkcją ASCII (CommonMark), m.in. `\#`, `\|`, `\=`, `\^`, `\$`, `\%`, `1\.`.

**5.2.23 Kierunek tekstu (S).** `dir="auto"` na blokach tekstowych (RTL).

### 5.3 Interakcje w widoku czytania
| ID | Wymaganie | P |
|---|---|---|
| I-01 | **Zwijanie nagłówków**: wskaźnik (chevron) w marginesie po lewej nagłówka — widoczny przy najechaniu, stale widoczny gdy zwinięty; klik ukrywa sekcje do następnego nagłówka tego samego lub wyższego poziomu. Ustawienie `foldHeading` (wł.). Polecenia „Zwiń wszystko” / „Rozwiń wszystko” (nagłówki i listy). | M |
| I-02 | **Zwijanie list**: elementy z podlistą mają wskaźnik obok punktora; zwinięty punktor wyróżniony (`--list-marker-color-collapsed`). Ustawienie `foldIndent` (wł.). | M |
| I-03 | **Callouty zwijalne**: klik w tytuł przełącza, chevron obraca się. | M |
| I-04 | **Checkboxy**: klik przełącza `[ ]` → `[x]`, dowolny inny znak → `[ ]` (UI zmienia się od razu). Zapis tylko zmienionej linii przez `toggleTask` (weryfikacja oczekiwanej treści linii; konflikt → brak zapisu, komunikat, ponowne wczytanie), zachowanie EOL/BOM i uprawnień, zapis atomowy (plik tymczasowy w tym samym katalogu + rename). Ustawienie `allowTaskToggle` (wł.); wył. → checkboxy nieaktywne. Plik tylko do odczytu → komunikat i cofnięcie. | M |
| I-05 | **Kopiowanie kodu**: przycisk w prawym górnym rogu bloku kodu (ikona `copy`, podpowiedź „Kopiuj”), widoczny przy najechaniu; kopiuje surowy kod; stan „Skopiowano” przez 1,5 s. | M |
| I-06 | **Popover przypisu** — 5.2.12. | S |
| I-07 | **Zaznaczanie i kopiowanie** tekstu; Ctrl+A zaznacza treść dokumentu (nie UI). | M |
| I-08 | **Menu kontekstowe** (własne menu DOM w stylu Obsidiana): zaznaczenie → Kopiuj; zawsze → Zaznacz wszystko, Znajdź w dokumencie; link zewnętrzny → Otwórz link, Kopiuj adres linku; blok kodu → Kopiuj kod; obraz → Kopiuj obraz (S), Pokaż w menedżerze plików (lokalny, S). | M |
| I-09 | **Klawiatura**: strzałki, PgUp/PgDn, Spacja/Shift+Spacja, Home/End, Ctrl+Home/End przewijają treść (fokus na widoku po otwarciu). | M |
| I-10 | **Ctrl+kółko myszy**: rozmiar czcionki tekstu ±1 px (zakres 10–30 px). | M |
| I-11 | **Podświetlenie celu**: po skoku (konspekt, kotwica, przypis, wyszukiwanie) cel krótko podświetlony (`is-flashing`, ~1 s). | S |

### 5.4 Właściwości (frontmatter) (M)
- Wykrywanie: `---` w pierwszej linii pliku, zamknięcie `---` (lub `...`); treść YAML albo obiekt JSON. Błędny YAML → panel
  z ostrzeżeniem „Niepoprawne właściwości” + surowy YAML (bez crasha).
- Ustawienie `propertiesInDocument`: **Widoczne** (domyślnie) / **Ukryte** / **Źródło** (surowy YAML jako blok kodu `yaml`).
- Panel „Właściwości” pod tytułem inline, zwijalny (stan pamiętany globalnie), tylko do odczytu; pusty frontmatter → brak panelu.
  Wiersz: ikona typu + nazwa + wartość.
- Typy (wnioskowane, w tej kolejności): klucz `tags` → **tagi** (pigułki `#tag`, klik = wyszukiwanie w dokumencie);
  `aliases` → lista; `cssclasses` → lista; boolean → **checkbox** (nieaktywny); liczba → **liczba**; `YYYY-MM-DD` → **data**
  (format lokalny); `YYYY-MM-DDTHH:mm[:ss]` → **data i czas**; tablica → **lista** (pigułki); `null`/pusty → pusta wartość
  (placeholder „Pusto”); obiekt → tekst JSON; reszta → **tekst** (bez interpretacji markdown; URL-e klikalne; `"[[x]]"` →
  nieaktywny link jak 5.2.10).
- Ikony typów (Lucide) **[kalibracja]**: tekst `text`, lista `list`, liczba `binary`, checkbox `square-check`, data `calendar`,
  data i czas `clock`, tagi `tags`, aliasy `forward`, cssclasses `paintbrush`.

### 5.5 Widok źródła (M)
- Ctrl+E lub przycisk w nagłówku przełącza Czytanie ↔ Źródło. Ustawienie `defaultView`: Czytanie (domyślnie) / Źródło.
- CodeMirror 6, tylko do odczytu: podświetlanie składni Markdown w stylu Obsidiana (znaczniki formatowania wyciszone,
  nagłówki pogrubione i powiększone, kod monospace), czcionka tekstu z ustawień, czytelna szerokość linii, zawijanie linii,
  opcjonalne numery linii (`showLineNumbers`, domyślnie wył.), zaznaczanie i kopiowanie.
- Przełączenie zachowuje linię źródła na górze ekranu (w obie strony).
- Wyszukiwanie (5.7), konspekt (klik przewija do linii) i licznik słów działają również tutaj.

### 5.6 Konspekt (M)
- Prawy panel boczny „Konspekt”: drzewo nagłówków h1–h6 najwyższego poziomu dokumentu, jak w Obsidianie (bez nagłówków
  wewnątrz cytatów, calloutów i list oraz bez frontmattera, kodu, komentarzy i nagłówków HTML); wcięcie wg
  poziomu; węzły z dziećmi zwijalne; przycisk „Zwiń/rozwiń wszystko”.
- Klik → przewinięcie do nagłówka (rozwinięcie zwiniętych przodków) + podświetlenie (I-11).
- **(S)** Aktywny nagłówek (sekcja na górze ekranu) wyróżniony podczas przewijania.
- Pokaż/ukryj: przycisk w nagłówku widoku i polecenie; szerokość zmieniana przeciąganiem (180–600 px); oba stany pamiętane
  (domyślnie widoczny, 280 px). Brak nagłówków → „Brak nagłówków”.
- **(C)** Pole filtra.

### 5.7 Wyszukiwanie w dokumencie (M)
- Ctrl+F → pasek u góry widoku: pole, licznik `3 / 17` (lub „Brak wyników”), poprzedni/następny, zamknij. Enter = następny,
  Shift+Enter = poprzedni, Esc = zamknij i zdejmij podświetlenia. Ponowne Ctrl+F zaznacza tekst pola; zaznaczony w dokumencie
  tekst staje się frazą.
- Bez rozróżniania wielkości liter; **(S)** przełącznik „Aa” (rozróżniaj wielkość liter).
- Przeszukiwany jest widoczny tekst widoku czytania (tytuł inline, właściwości w trybie Widoczne, treść, przypisy), w tym zwinięte
  sekcje i callouty — przejście do trafienia rozwija je. Pomijane: elementy UI (wskaźniki zwijania, przyciski kopiowania).
- Podświetlenia przez CSS Custom Highlight API (`::highlight(search-match)`, `::highlight(search-match-current)`) — bez
  modyfikacji DOM. Przewinięcie do bieżącego trafienia wyśrodkowuje je.
- Po przerenderowaniu dokumentu (zmiana pliku) wyniki przeliczane z zachowaniem frazy i możliwie bieżącego indeksu.
- W widoku źródła ten sam pasek steruje wyszukiwaniem w CM6.

### 5.8 Pasek stanu (M)
- Prawy dolny róg (pływający, jak w Obsidianie): „N słów · M znaków” (pl z odmianą liczebników: 1 słowo, 2–4 słowa, 5+ słów;
  en: `N words · M characters`). **(S)** Przy zaznaczeniu tekstu — liczniki zaznaczenia.
- Liczenie (zbliżone do Obsidiana): tekst widoczny w widoku czytania bez frontmattera i tytułu inline; słowo = ciąg liter/cyfr
  (Unicode, z apostrofami i łącznikami wewnątrz); znaki CJK liczone pojedynczo jako słowa; znaki = wszystkie znaki poza znakami
  nowej linii.
- Ustawienie `showStatusBar` (domyślnie wł.).

### 5.9 Polecenia, paleta i skróty (M)
- Rejestr poleceń (id, nazwa i18n, domyślne skróty, warunek dostępności, akcja). Paleta **Ctrl+P**: modal u góry ekranu,
  rozmyte dopasowanie z podświetleniem trafień, skróty wyświetlane po prawej, ostatnio użyte na górze, ↑/↓, Enter, Esc.

| Skrót | Polecenie |
|---|---|
| Ctrl+O | Otwórz plik… |
| Ctrl+Shift+O | Ostatnie pliki… |
| Ctrl+N | Nowe okno |
| Ctrl+W | Zamknij okno |
| Ctrl+Q | Zakończ |
| Ctrl+E | Przełącz widok czytania / źródła |
| Ctrl+F | Znajdź w dokumencie |
| Ctrl+P | Paleta poleceń |
| Ctrl+, | Ustawienia |
| Ctrl+= / Ctrl++ / Ctrl+- / Ctrl+0 | Powiększ / Pomniejsz / Rzeczywisty rozmiar (zoom interfejsu) |
| Ctrl+R, F5 | Wczytaj plik ponownie |
| F11 | Pełny ekran |
| Ctrl+Shift+I | Narzędzia deweloperskie (dostępne także w wersji produkcyjnej — pomocne przy fragmentach CSS) |
| Esc | Zamknij pasek wyszukiwania / modal / menu / popover |

Bez domyślnego skrótu (paleta, menu ⋯): Eksportuj do PDF…, Drukuj… (C), Zwiń wszystko, Rozwiń wszystko, Pokaż/ukryj konspekt,
Zwiększ/Zmniejsz/Resetuj rozmiar czcionki, Przełącz motyw jasny/ciemny, Przełącz czytelną długość linii, Przełącz ścisłe łamanie
linii, Pokaż w menedżerze plików, Kopiuj ścieżkę pliku, Otwórz folder fragmentów CSS, Przeładuj fragmenty CSS, O programie.
**(C)** Edycja skrótów w ustawieniach (v1: lista tylko do odczytu).

### 5.10 Ustawienia (M)
Modal w stylu Obsidiana (lewa nawigacja kategorii, wiersze `setting-item`: nazwa + opis po lewej, kontrolka po prawej). Zmiany
natychmiastowe, zapis do `~/.config/Itzli/settings.json`, rozgłaszane do wszystkich okien. Plik z błędnymi/nieznanymi kluczami
→ wartości domyślne dla błędnych pól, bez crasha.

| Kategoria | Klucz | Kontrolka | Wartości | Domyślnie |
|---|---|---|---|---|
| Ogólne | `language` | lista | `auto` / `pl` / `en` | `auto` (wg locale systemu) |
| Ogólne | `restoreViewState` | przełącznik | | wł. |
| Ogólne | `showStatusBar` | przełącznik | | wł. |
| Czytanie | `defaultView` | lista | `reading` / `source` | `reading` |
| Czytanie | `readableLineLength` | przełącznik | | wł. |
| Czytanie | `strictLineBreaks` | przełącznik | | wył. |
| Czytanie | `propertiesInDocument` | lista | `visible` / `hidden` / `source` | `visible` |
| Czytanie | `showInlineTitle` | przełącznik | | wł. |
| Czytanie | `foldHeading` | przełącznik | | wł. |
| Czytanie | `foldIndent` | przełącznik | | wł. |
| Czytanie | `showIndentationGuides` | przełącznik | | wł. |
| Czytanie | `allowTaskToggle` | przełącznik | | wł. |
| Czytanie | `showLineNumbers` | przełącznik (widok źródła) | | wył. |
| Czytanie | `loadRemoteImages` | przełącznik | | wł. |
| Czytanie | `allowIframes` | przełącznik | | wł. |
| Wygląd | `theme` | lista | `system` / `light` / `dark` | `system` |
| Wygląd | `accentColor` | kolor + reset | `#rrggbb` / `null` | `null` = `hsl(258 88% 66%)` |
| Wygląd | `fontSize` | suwak | 10–30 px | 16 |
| Wygląd | `interfaceFont`, `textFont`, `monospaceFont` | pole tekstowe z podpowiedziami czcionek systemowych (S) | nazwa | `""` = stos domyślny |
| Wygląd | `zoomLevel` | suwak | −3 … +5 (krok 0,5; poziom Electron) | 0 |
| Wygląd | `enabledSnippets` | lista fragmentów CSS z przełącznikami + „Otwórz folder”, „Przeładuj” | nazwy plików | `[]` |
| Skróty | — | lista poleceń i skrótów (tylko do odczytu) | | |
| O programie | — | wersja Itzli, Electron/Chromium, licencje zależności | | |
| (ukryte) | `outline.visible`, `outline.width`, `propertiesCollapsed`, `pdf.*` | pamiętane z UI | | `true`, `280`, `false`, 5.12 |

### 5.11 Wygląd (M)
- Domyślny motyw odwzorowuje Obsidiana (jasny i ciemny): `body.theme-light|theme-dark`, zmienne CSS o nazwach Obsidiana (7.5).
- Akcent: `--accent-h/s/l` + pochodne `--color-accent`, `--color-accent-1`, `--color-accent-2`.
- `theme: system` podąża na żywo za `prefers-color-scheme`.
- **Fragmenty CSS**: `~/.config/Itzli/snippets/*.css`; lista z przełącznikami w ustawieniach, „Otwórz folder”, „Przeładuj”; zmiany
  plików wykrywane automatycznie; wstrzykiwane po stylach aplikacji (w kolejności alfabetycznej).
- Cienkie paski przewijania w stylu Obsidiana (`--scrollbar-*`). Minimalne animacje; `prefers-reduced-motion` respektowane.

### 5.12 Eksport do PDF (M) i druk (C)
- „Eksportuj do PDF…” (paleta, menu ⋯) → modal z opcjami jak w Obsidianie: Dołącz nazwę pliku jako tytuł (wł.), Rozmiar strony
  (A3, A4, A5, Legal, Letter, Tabloid; domyślnie A4), Orientacja pozioma (wył.), Marginesy (Domyślne / Minimalne / Brak;
  domyślnie Domyślne), Skala % (10–100; domyślnie 100). Opcje pamiętane. Potem dialog zapisu (domyślnie `<nazwa>.pdf` obok pliku).
- Eksport zawsze w stylu jasnym (jak Obsidian), bez UI, z rozwiniętymi zwinięciami i calloutami, z wyrenderowanymi wszystkimi
  diagramami i wzorami, właściwości wg ustawienia, zakładki PDF z nagłówków (`generateDocumentOutline`), aktywne linki zewnętrzne.
- Sukces → komunikat z akcją „Pokaż w folderze”; błąd → komunikat z treścią błędu. Stan widoku po eksporcie przywrócony.
- **(C)** „Drukuj…” — systemowe okno druku, te same style.

### 5.13 Układ okna (M)
```
┌──────────────────────────────────────────────────────────────────────────┐
│ nagłówek widoku          katalog / Nazwa pliku          [</>|📖] [≡] [⋯] │
├────────────────────────────────────────────────────┬─────────────────────┤
│ [pasek: plik usunięty]  [pasek wyszukiwania]       │ Konspekt            │
│        ┌──────── czytelna szerokość ───────┐       │  ▾ Nagłówek 1       │
│        │ Tytuł inline                       │       │     Nagłówek 2      │
│        │ ▾ Właściwości                      │       │                     │
│        │ treść…                             │       │                     │
├────────────────────────────────────────────────────┴─────────────────────┤
│                                               123 słów · 456 znaków      │
└──────────────────────────────────────────────────────────────────────────┘
```
- Natywna ramka okna, ukryty natywny pasek menu (skróty obsługuje renderer). **(C)** ramka ukryta z własnymi przyciskami.
- Nagłówek widoku: wyśrodkowany tytuł `katalog / nazwa` (katalog wyciszony, podpowiedź = pełna ścieżka); po prawej przyciski ikon:
  przełącznik widoku (w czytaniu ikona `code-xml` → źródło, w źródle `book-open` → czytanie), konspekt (`list-tree`), więcej (`ellipsis`).
- Menu „Więcej opcji” (⋯): Widok czytania / Widok źródła (aktywny zaznaczony), Znajdź…, Eksportuj do PDF…, Wczytaj ponownie,
  Zwiń wszystko, Rozwiń wszystko, Pokaż w menedżerze plików, Kopiuj ścieżkę, Ustawienia.
- Komunikaty (notices) w prawym górnym rogu: 4 s (błędy 8 s), klik zamyka, opcjonalny przycisk akcji.
- Przeciąganie pliku nad okno → nakładka „Upuść, aby otworzyć”.

### 5.14 Internacjonalizacja (M)
- Wszystkie teksty UI przez `t(klucz, zmienne)`; języki `en` i `pl`; wybór z ustawienia lub `app.getLocale()` (`pl*` → pl,
  inaczej en); zmiana języka bez restartu aplikacji (dopuszczalne przeładowanie okna).
- Domyślne tytuły calloutów nie są tłumaczone (jak w Obsidianie).

## 6. Wymagania niefunkcjonalne
- **Wydajność** (współczesny laptop, build produkcyjny):
  - zimny start do pierwszego wyrenderowania pliku 100 KB ≤ 1,5 s; nowe okno w działającej instancji ≤ 500 ms;
  - plik 1 MB (`tests/fixtures/generated/large.md`) — render ≤ 1,5 s bez Mermaid/MathJax; po renderze brak zadań > 100 ms
    podczas przewijania;
  - ponowny render po zmianie pliku 100 KB ≤ 300 ms;
  - Mermaid, MathJax, CodeMirror i języki Prism spoza podstawowego zestawu ładowane dynamicznie, nie blokują pierwszego renderu;
  - pamięć okna z dokumentem 100 KB ≤ 250 MB RSS (orientacyjnie).
- **Odporność**: błąd jednego post-procesora (zły diagram, zły wzór) nie psuje reszty widoku; nieobsłużone wyjątki rendererów
  logowane + komunikat; uszkodzone pliki konfiguracyjne → wartości domyślne.
- **Dostępność**: obsługa klawiatury w całym UI (Tab, strzałki w menu/palecie/konspekcie), role ARIA, widoczny focus, kontrast
  tekstu UI wg WCAG AA.
- **Platforma**: Linux x64 (Arch — cel główny), X11 i Wayland.
- **Jakość**: TS strict, bez `any` bez uzasadnienia, ESLint + Prettier, testy jednostkowe dla każdej logiki niebędącej czystą wizualizacją.
- **Licencje**: wyłącznie zależności permisywne (MIT/ISC/BSD/Apache-2.0; DOMPurify MPL-2.0/Apache-2.0). Brak kodu i zasobów Obsidiana.

## 7. Kontrakty
Po fazie 0 źródłem prawdy jest kod w `src/shared/` i `src/renderer/lib/`; zmiany kontraktów wyłącznie przez koordynatora (PLAN.md).

### 7.1 API preload (`window.itzli: ItzliApi`)
```ts
interface DocumentPayload { path: string; fileName: string; name: string; dir: string; content: string;
  eol: '\n' | '\r\n'; hasBom: boolean; mtimeMs: number; size: number }
type DocumentEvent =
  | { type: 'loaded'; doc: DocumentPayload; viewState: ViewState | null }
  | { type: 'changed'; doc: DocumentPayload }
  | { type: 'deleted'; path: string }
  | { type: 'error'; path: string; message: string };
interface ViewState { scrollLine: number; scrollOffset: number; mode: 'reading' | 'source'; updatedAt: number }
interface TaskToggleRequest { path: string; line: number; expectedLine: string; newLine: string }
type TaskToggleResult = { ok: true; mtimeMs: number } | { ok: false; reason: 'conflict' | 'readonly' | 'io'; message: string };
interface PdfExportOptions { pageSize: 'A3'|'A4'|'A5'|'Legal'|'Letter'|'Tabloid'; landscape: boolean;
  margin: 'default'|'minimal'|'none'; downscalePercent: number; includeFileName: boolean }
interface RecentFile { path: string; name: string; dir: string; openedAt: number; exists: boolean }
interface SnippetInfo { name: string; css: string }

interface ItzliApi {
  getInitialState(): Promise<InitialState>;          // windowId, doc|null, viewState, settings, locale, platform, appVersion, versions, snippetsDir
  onDocument(cb: (e: DocumentEvent) => void): Unsubscribe;
  openFileDialog(opts?: { newWindow?: boolean }): Promise<void>;
  openPath(path: string, opts?: { newWindow?: boolean }): Promise<void>;
  reloadDocument(): Promise<void>;
  toggleTask(req: TaskToggleRequest): Promise<TaskToggleResult>;
  findAsset(docPath: string, name: string): Promise<string | null>;   // S: wyszukiwanie ![[nazwa]] w podkatalogach
  getRecentFiles(): Promise<RecentFile[]>; removeRecentFile(path: string): Promise<void>; clearRecentFiles(): Promise<void>;
  getSettings(): Promise<Settings>; updateSettings(patch: SettingsPatch): Promise<Settings>;
  onSettingsChanged(cb: (s: Settings) => void): Unsubscribe;
  saveViewState(path: string, state: ViewState): void;
  listSnippets(): Promise<SnippetInfo[]>; onSnippetsChanged(cb: (s: SnippetInfo[]) => void): Unsubscribe; openSnippetsFolder(): Promise<void>;
  pickPdfPath(defaultName: string): Promise<string | null>;
  printToPdf(path: string, opts: PdfExportOptions): Promise<{ ok: true } | { ok: false; message: string }>;
  print(): Promise<void>;                              // C
  openExternal(url: string): Promise<boolean>;          // tylko http/https/mailto
  showItemInFolder(path: string): Promise<void>;
  clipboardWriteText(text: string): Promise<void>;
  clipboardWriteImage(src: string): Promise<void>;      // S
  listSystemFonts(): Promise<string[]>;                 // S (fc-list)
  window: { newWindow(): void; close(): void; quit(): void; toggleFullscreen(): void; toggleDevTools(): void;
            setZoomLevel(level: number): void; getZoomLevel(): number };
}
```
URL zasobu lokalnego: `itzli-asset://local/<encodeURIComponent(ścieżka bezwzględna)>` — funkcja `assetUrl()` w `src/shared/paths.ts`.

### 7.2 Rdzeń renderowania (`renderer/core/markdown`)
```ts
interface RenderOptions {
  strictLineBreaks: boolean; loadRemoteImages: boolean; allowIframes: boolean;
  docDir: string;                                           // do rozwiązywania ścieżek lokalnych
}
interface RenderResult {
  frontmatter: Frontmatter | null;
  sections: Section[];                     // kolejność dokumentu, bez frontmattera
  footnotesHtml: string | null;            // sekcja przypisów → .mod-footer
  footnotes: Record<string, string>;       // id przypisu ('1', '2', …) → HTML treści (popovery)
  headings: HeadingInfo[];
  stats: { words: number; characters: number };
  features: { math: boolean; mermaid: boolean; code: boolean; tasks: boolean; embeds: boolean };
}
interface Section { kind: string; className: string; lineStart: number; lineEnd: number; level?: 1|2|3|4|5|6;
  headingId?: string; blockId?: string; html: string }       // html już zsanityzowany
interface HeadingInfo { level: 1|2|3|4|5|6; text: string; id: string; line: number }
interface Frontmatter { raw: string; lineStart: 0; lineEnd: number; format: 'yaml' | 'json';
  data: Record<string, unknown> | null; error: string | null; properties: Property[]; cssclasses: string[]; tags: string[] }
interface Property { key: string; type: PropertyType; value: unknown }
type PropertyType = 'text'|'list'|'number'|'checkbox'|'date'|'datetime'|'tags'|'aliases'|'cssclasses'|'empty'|'object';
function renderMarkdown(source: string, opts: RenderOptions): RenderResult;   // synchroniczna, deterministyczna
function countWords(text: string): { words: number; characters: number };
function headingSlug(text: string, used: Set<string>): string;
```

### 7.3 Kontrakt DOM widoku czytania
Klasy celowo zgodne z Obsidianem. Rdzeń (W1) generuje treść sekcji; post-procesory (W3) dodają elementy oznaczone „+W3”.
```html
<div class="markdown-reading-view">
  <div class="markdown-preview-view markdown-rendered is-readable-line-width allow-fold-headings allow-fold-lists
              show-indentation-guide show-properties {cssclasses}">
    <div class="markdown-preview-sizer markdown-preview-section">
      <div class="mod-header">
        <div class="inline-title" dir="auto">Nazwa pliku</div>
        <div class="metadata-container">…</div>                       <!-- 7.3.2; tryb „Źródło”: div.el-pre.frontmatter-source -->
      </div>
      <div class="el-p" data-line="7"><p dir="auto">…</p></div>          <!-- sekcje -->
      …
      <div class="mod-footer"><section class="footnotes">…</section></div>
    </div>
  </div>
</div>
```

#### 7.3.1 Sekcje i elementy
| Element | Markup |
|---|---|
| Sekcja | `div.el-{p,h1..h6,ul,ol,blockquote,pre,table,hr,div}` + `data-line="<lineStart>"` (+ `data-block-id`) |
| Nagłówek | `<h2 data-heading="Tekst" id="slug" dir="auto">…</h2>`; +W3: `div.heading-collapse-indicator.collapse-indicator.collapse-icon[data-icon=chevron-down]` jako pierwsze dziecko; zwinięty: sekcja `.is-collapsed`, ukryte sekcje `.fold-hidden` |
| Lista | `<ul class="has-list-bullet"><li data-line="N" dir="auto"><span class="list-bullet"></span>…</li></ul>`; `<ol start="3">`; +W3: `div.list-collapse-indicator.collapse-indicator.collapse-icon` w `li` z podlistą; zwinięty: `li.is-collapsed` |
| Zadanie | `<ul class="contains-task-list"><li class="task-list-item [is-checked]" data-task="x" data-line="N"><input type="checkbox" class="task-list-item-checkbox" data-line="N" [checked]>…</li></ul>` (bez `span.list-bullet`) |
| Kod | `<pre class="language-ts"><code class="language-ts">…</code></pre>`; +W3: tokeny Prism, `button.copy-code-button` w `pre` |
| Mermaid | `<div class="block-language-mermaid"><pre class="mermaid-source"><code>…</code></pre></div>`; +W3: zastąpione `div.mermaid` z SVG lub `div.mermaid-error` |
| Matematyka | inline `<span class="math math-inline">TeX</span>`, blok `<div class="math math-block">TeX</div>` (sekcja `el-div`); +W3: wynik MathJax, klasa `is-loaded` |
| Callout | `<div class="callout [is-collapsible] [is-collapsed]" data-callout="warning" data-callout-fold="+|-|" data-callout-metadata="…"><div class="callout-title" dir="auto"><div class="callout-icon" data-icon="triangle-alert"></div><div class="callout-title-inner">Tytuł</div>[<div class="callout-fold" data-icon="chevron-down"></div>]</div>[<div class="callout-content">…</div>]</div>` (sekcja `el-div`) |
| Podświetlenie | `<mark>`, `<mark class="highlight-red">` |
| Tag | `<a href="#tag/sub" class="tag" data-tag="tag/sub">#tag/sub</a>` |
| Link zewn. | `<a href="https://…" class="external-link" rel="noopener nofollow" target="_blank">…</a>` |
| Kotwica | `<a href="#Nagłówek" class="internal-link" data-href="#Nagłówek">…</a>` (`[[#^id]]` → `data-href="#^id"`) |
| Link nieaktywny | `<span class="internal-link is-unresolved is-disabled" data-href="Notatka#Nagłówek">Notatka > Nagłówek</span>`; inny schemat: `<span class="external-link is-disabled" data-href="obsidian://…">` |
| Obraz | `<img src="URL" alt="alt" [width] [height] data-src="oryginalna-ścieżka" loading="lazy">` |
| Osadzenie | `<span class="internal-embed media-embed image-embed|audio-embed|video-embed" data-embed-src="obraz.png">` + `img`/`audio`/`video`; nieobsługiwane: `<span class="internal-embed file-embed mod-unsupported" data-embed-src="Notatka"></span>` (+W3: tekst i18n); nieznaleziony: `.mod-empty` (+W3) |
| Przypis | `<sup class="footnote-ref" id="fnref-1" data-footnote-id="1"><a href="#fn-1" class="footnote-link">[1]</a></sup>`; sekcja: `<section class="footnotes"><hr class="footnotes-sep"><ol><li id="fn-1" class="footnote-item" data-line="N"><p>… <a href="#fnref-1" class="footnote-backref footnote-link">↩︎</a></p></li></ol></section>` (kolejne odwołania: `fnref-1-2`) |
| Ikony | Każdy `[data-icon]` wypełniany SVG Lucide przez `hydrateIcons(root)` (`lib/icons.ts`) |

#### 7.3.2 Właściwości
```html
<div class="metadata-container [is-collapsed]">
  <div class="metadata-properties-heading" tabindex="0">
    <div class="collapse-indicator collapse-icon" data-icon="chevron-down"></div>
    <div class="metadata-properties-title">Właściwości</div>
  </div>
  <div class="metadata-content"><div class="metadata-properties">
    <div class="metadata-property" data-property-key="tags" data-property-type="tags">
      <div class="metadata-property-key"><span class="metadata-property-icon" data-icon="tags"></span>
        <span class="metadata-property-key-text">tags</span></div>
      <div class="metadata-property-value">
        <!-- tekst/liczba: div.metadata-property-value-text[.mod-number|.is-empty];
             lista/aliasy/cssclasses/tagi: div.multi-select-container > div.multi-select-pill[.is-tag] > div.multi-select-pill-content;
             checkbox: input.metadata-input-checkbox[type=checkbox][disabled]; data: <time datetime="…">…</time> -->
      </div>
    </div>
  </div></div>
</div>
```

#### 7.3.3 Powłoka aplikacji
| Element | Klasy |
|---|---|
| body | `theme-light`/`theme-dark`, `is-linux`, `is-focused` (okno ma fokus) |
| Korzeń | `div.app-container > div.workspace > (div.workspace-split.mod-root > div.workspace-leaf.mod-active > div.workspace-leaf-content[data-type=markdown][data-mode=preview|source]) + div.workspace-split.mod-right-split` |
| Nagłówek widoku | `div.view-header > div.view-header-left + div.view-header-title-container (div.view-header-title-parent, span.view-header-breadcrumb-separator, div.view-header-title) + div.view-actions > button.clickable-icon.view-action[aria-label]` |
| Treść | `div.view-content > [div.file-banner] [div.document-search-container] div.markdown-reading-view / div.markdown-source-view.mod-cm6` |
| Panel boczny | `div.workspace-split.mod-right-split > div.workspace-leaf-resize-handle + div.outline` |
| Drzewo konspektu | `div.tree-item[.is-collapsed] > div.tree-item-self.is-clickable[.is-active] (div.tree-item-icon.collapse-icon, div.tree-item-inner) + div.tree-item-children` |
| Pasek stanu | `div.status-bar > div.status-bar-item.plugin-word-count` |
| Wyszukiwanie | `div.document-search-container > div.document-search > input.document-search-input + div.document-search-count + div.document-search-buttons > button.document-search-button` |
| Modal | `div.modal-container > div.modal-bg + div.modal > div.modal-close-button + div.modal-title + div.modal-content` |
| Paleta / przełącznik | `div.modal-container > div.prompt > div.prompt-input-container > input.prompt-input; div.prompt-results > div.suggestion-item[.is-selected] (span.suggestion-highlight, kbd.suggestion-hotkey)` |
| Menu | `div.menu > div.menu-item[.is-disabled][.is-checked] (div.menu-item-icon, div.menu-item-title) / div.menu-separator` |
| Ustawienia | `div.modal.mod-settings > div.vertical-tab-header (div.vertical-tab-nav-item[.is-active]) + div.vertical-tab-content > div.setting-item (div.setting-item-info > div.setting-item-name + div.setting-item-description; div.setting-item-control)` |
| Kontrolki | `div.checkbox-container[.is-enabled]` (przełącznik), `select.dropdown`, `input.slider[type=range]`, `button.mod-cta`, `input[type=text]` |
| Komunikaty | `div.notice-container > div.notice[.mod-error|.mod-warning]` |
| Popover / tooltip | `div.popover.hover-popover > div.markdown-preview-view.markdown-rendered`; `div.tooltip` |
| Ekran powitalny | `div.welcome-screen` (+ `.welcome-recent-list > .welcome-recent-item`) |
| Nakładka upuszczania | `div.drop-overlay` |

### 7.4 Kontekst i zdarzenia renderera (`renderer/lib`)
- `AppContext`: `api`, `events`, `commands`, `settings` (klient z cache: `get()`, `update(patch)`, `onChange`), `i18n` (`t`),
  `layout` (sloty DOM), `view` (`ViewController`), `doc` (`current()`).
- `ViewController` (W3): `getMode()/setMode()`, `scrollToLine(line)`, `scrollToHeading(id)`, `reveal(node)` (rozwija przodków),
  `foldAll()/unfoldAll()`, `getRenderResult()`, `getReadingRoot()`, `getTopLine()`, `prepareForPrint(opts)/restoreAfterPrint()`.
- Szyna zdarzeń (typowana): `doc:loaded`, `doc:changed`, `doc:deleted`, `doc:error`, `view:rendered {result}`, `view:modeChanged`,
  `view:activeHeading {id}`, `view:scroll`, `search:open {query?}`, `settings:changed`, `notice {message, kind, timeout?, action?}`.
- Rejestr poleceń: `register({ id, name: () => string, hotkeys?, when?, run })`, `run(id)`, `list()`; dyspozytor skrótów
  w `lib/hotkeys.ts`. Każdy moduł UI eksportuje `install(ctx)`, wywoływane przez `renderer/main.ts` (faza 0).

### 7.5 Tokeny motywu
Źródło wartości: dokumentacja zmiennych CSS Obsidiana (developer docs) — tam, gdzie podaje wartości; reszta **[kalibracja]**.

**Kolory bazowe** (jasny / ciemny):
`--color-base-00 #ffffff/#1c1c1c`, `-05 #fcfcfc/#212121`, `-10 #fafafa/#232323`, `-20 #f6f6f6/#282828`, `-25 #efefef/#2e2e2e`,
`-30 #e4e4e4/#333333`, `-35 #dadada/#3f3f3f`, `-40 #bdbdbd/#555555`, `-50 #ababab/#666666`, `-60 #707070/#999999`,
`-70 #5c5c5c/#b3b3b3`, `-100 #222222/#dadada`; `--mono-0 white/black`, `--mono-100 black/white`.

**Paleta rozszerzona** (jasny / ciemny): `--color-red #e93147/#fb464c`, `--color-orange #ec7500/#e9973f`,
`--color-yellow #e0ac00/#e0de71`, `--color-green #08b94e/#44cf6e`, `--color-cyan #00bfbc/#53dfdd`, `--color-blue #086ddd/#027aff`,
`--color-purple #7852ee/#a882ff`, `--color-pink #d53984/#fa99cd` (+ warianty `-rgb` dla zgodności ze snippetami; nowy kod używa
`color-mix(in oklch, var(--color-x) N%, transparent)`).

**Akcent**: `--accent-h: 258; --accent-s: 88%; --accent-l: 66%`; `--color-accent: hsl(var(--accent-h), var(--accent-s), var(--accent-l))`;
`--color-accent-1/-2` — jaśniejsze warianty (hover/active) **[kalibracja]**.

**Typografia**: `--font-text-size: 16px` (z ustawień), `--font-smallest: 0.8em`, `--font-smaller: 0.875em`, `--font-small: 0.933em`,
`--font-ui-smaller: 12px`, `--font-ui-small: 13px`, `--font-ui-medium: 15px`, `--font-ui-large: 20px`, wagi `--font-thin 100` …
`--font-black 900`, `--line-height-normal: 1.5`, `--line-height-tight: 1.3`. Stosy czcionek **[kalibracja]**:
`--font-default: ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif, "Apple Color Emoji", "Noto Color Emoji"`,
`--font-monospace-default: ui-monospace, SFMono-Regular, "Cascadia Mono", "JetBrains Mono", "Roboto Mono", "DejaVu Sans Mono", "Liberation Mono", Menlo, Consolas, monospace`.

**Odstępy, promienie, obramowania, ikony, warstwy** (wartości z dokumentacji): `--size-2-1..3: 2/4/6px`, `--size-4-1..18: 4/8/12/16/20/24/32/36/48/64/72px`;
`--radius-s 4px, -m 8px, -l 12px, -xl 16px`; `--border-width: 1px`; `--icon-xs 14px, -s 16px, -m 18px, -l 18px, -xl 32px`
(obrys 2/2/1.75/1.75/1.25px); warstwy `--layer-cover 5, -sidedock 10, -status-bar 15, -popover 30, -modal 50, -notice 60, -menu 65, -tooltip 70`.

**Semantyka i elementy** **[kalibracja]**:
- tła: `--background-primary: base-00`, `--background-primary-alt: base-10`, `--background-secondary: base-20`,
  `--background-modifier-border: base-30`, `-border-hover: base-35`, `-border-focus: base-40`, `--background-modifier-hover: mono-100 @ 7,5%`;
- tekst: `--text-normal: base-100`, `--text-muted: base-70`, `--text-faint: base-50`, `--text-accent: color-accent`,
  `--text-on-accent: white`, `--text-error: color-red`, `--text-selection: accent @ 20–25%`, `--text-highlight-bg: rgba(255, 208, 0, 0.4)`;
- interakcja: `--interactive-normal: base-00 / base-30`, `--interactive-hover: base-10 / base-35`, `--interactive-accent: color-accent`;
- nagłówki: `--h1-size 1.802em, --h2 1.602em, --h3 1.424em, --h4 1.266em, --h5 1.125em, --h6 1em`; wagi `h1 700, h2–h6 600`;
  interlinia `h1–h2 1.2, h3 1.3, h4 1.4, h5–h6 1.5`; `--inline-title-*` = h1; `--p-spacing: 1rem`; `--heading-spacing: calc(var(--p-spacing) * 2.5)`;
- `--file-line-width: 700px`, `--file-margins: var(--size-4-8)`;
- linki: `--link-color: text-accent`, `--link-decoration: underline`, `--link-external-color: text-accent`, `--link-unresolved-opacity: 0.7`;
- tagi: `--tag-size: font-smaller`, `--tag-color: text-accent`, `--tag-background: accent @ 10%` (hover 20%), `--tag-padding-x: 0.65em`,
  `--tag-padding-y: 0.25em`, `--tag-radius: 2em`;
- kod: `--code-background: background-primary-alt`, `--code-size: font-smaller`, `--code-radius: radius-s`, `--code-white-space: pre-wrap`,
  `--code-normal: text-normal`, `--code-comment: text-faint`, `--code-function: color-yellow`, `--code-important: color-orange`,
  `--code-keyword: color-pink`, `--code-operator: color-red`, `--code-property: color-cyan`, `--code-punctuation: text-muted`,
  `--code-string: color-green`, `--code-tag: color-red`, `--code-value: color-purple`;
- cytat: `--blockquote-border-thickness: 2px`, `--blockquote-border-color: interactive-accent`;
- callout: `--callout-padding: size-4-3 size-4-3 size-4-3 size-4-6`, `--callout-radius: radius-s`, `--callout-title-weight: font-semibold`,
  `--callout-border-width: 0`, tło = kolor typu @ 10%, tytuł i ikona w kolorze typu;
- listy: `--list-indent: 2.25em`, `--list-spacing: 0.075em`, `--list-marker-color: text-faint`, `--list-marker-color-hover: text-muted`,
  `--list-marker-color-collapsed: text-accent`, `--list-bullet-size: 0.3em`, `--indentation-guide-color: mono-100 @ 12%`;
- checkbox: `--checkbox-size: 15px`, `--checkbox-radius: radius-s`, `--checkbox-color: interactive-accent`,
  `--checkbox-border-color: text-faint`, `--checklist-done-decoration: line-through`, `--checklist-done-color: text-muted`;
- tabela: `--table-border-width: 1px`, `--table-border-color: background-modifier-border`, `--table-header-weight: font-semibold`;
- `--hr-color: background-modifier-border`, `--hr-thickness: 2px`; `--footnote-size: font-smaller`;
- `--metadata-label-width: 9em`, `--metadata-label-font-size` / `--metadata-input-font-size: font-ui-small`.

### 7.6 Języki Prism (w paczce)
`markup/html/xml/svg, css, clike, javascript/js, typescript/ts, jsx, tsx, json/json5, bash/sh/shell/zsh, python/py, java, c, cpp/c++,
csharp/cs, go, rust/rs, ruby/rb, php, sql, yaml/yml, toml, ini, markdown/md, diff, docker/dockerfile, kotlin/kt, swift, lua, perl, r,
scala, haskell/hs, latex/tex, makefile, powershell/ps1, nginx, graphql, regex, dart, elixir, erlang, clojure, groovy, objectivec/objc,
ocaml, matlab, nix, zig, vim, http, protobuf, julia, fsharp, hcl/terraform, properties, csv`.
Podstawowy zestaw (JS/TS/JSON/bash/python/css/markup/yaml/markdown/diff) ładowany od razu, reszta dynamicznie.

### 7.7 Pliki konfiguracyjne (`~/.config/Itzli/`)
`settings.json`, `recent.json`, `view-state.json`, `window-state.json`, `snippets/*.css`. Każdy z polem `version`; zapis atomowy;
odczyt odporny na uszkodzenia (kopia `.bak` + wartości domyślne).

## 8. Struktura repozytorium i własność
```
itzli/
├─ SPEC.md PLAN.md AGENTS.md CLAUDE.md README.md
├─ package.json electron.vite.config.ts electron-builder.yml tsconfig*.json eslint.config.js .prettierrc vitest.config.ts playwright.config.ts
├─ build/                    ikony, itzli.desktop                                  (W2; ikona: W4)
├─ scripts/                  install-local.sh, uninstall-local.sh, gen-large-fixture.ts (W2)
├─ src/
│  ├─ shared/                api.ts, types.ts, settings.ts, ipc.ts, paths.ts      (faza 0; zmiany: koordynator)
│  ├─ main/                  proces główny                                         (W2)
│  ├─ preload/               most contextBridge                                    (W2)
│  └─ renderer/
│     ├─ index.html, main.ts bootstrap                                            (faza 0)
│     ├─ lib/                context, events, commands, hotkeys, i18n, icons, dom, settings-client (faza 0; rozwój: właściciel wg PLAN)
│     ├─ core/markdown/      parser OFM                                            (W1)
│     ├─ view/               kontroler, widok czytania, post-procesory, druk      (W3); view/source/ (W5)
│     ├─ ui/                 shell/, outline/, statusbar/, welcome/, menu/, modal/, notice/ (W5); commands/, palette/, search/, settings/, pdf/ (W6)
│     ├─ i18n/{en,pl}/       pliki per przestrzeń nazw (core, view, shell, commands, settings) — właściciel przestrzeni
│     └─ styles/             tokens.css, theme-*.css, markdown.css, callouts.css, code.css, properties.css, components.css, print.css (W4);
│                            styles/modules/*.css — układ modułów (właściciel modułu, wyłącznie tokeny W4, bez twardych kolorów)
└─ tests/
   ├─ fixtures/              showcase.md (koordynator/W4), ofm/*.md + oczekiwane HTML (W1), e2e/*.md (W6), generated/ (gitignore)
   ├─ unit/                  testy jednostkowe — właściciel modułu
   └─ e2e/                   Playwright _electron (W6)
```

## 9. Testy i kryteria akceptacji

### 9.1 Poziomy testów
- **Jednostkowe (Vitest)**: rdzeń OFM (fixture `.md` → oczekiwany HTML znormalizowany + asercje celowane), frontmatter i typy,
  liczenie słów, slugi; post-procesory DOM (jsdom): zwijanie, obliczanie nowej linii zadania, klasyfikacja linków, popover;
  main: patch linii z konfliktem, zachowanie EOL/BOM, zapis atomowy, ustawienia (domyślne, migracja, uszkodzony plik), ostatnie
  pliki, LRU stanu, parsowanie argv, walidacja ścieżek protokołu.
- **E2E (Playwright `_electron`)**: scenariusze A-01…A-20 poniżej, uruchamiane na buildzie (`pnpm build && pnpm test:e2e`).
- **Wizualne**: zrzuty `showcase.md` (jasny i ciemny, 1280×900) zapisywane jako artefakty do przeglądu porównawczego z Obsidianem.

### 9.2 Scenariusze akceptacyjne
| ID | Scenariusz | Oczekiwanie |
|---|---|---|
| A-01 | `itzli showcase.md` | okno z tytułem `showcase — Itzli`, tytuł inline, właściwości, wszystkie elementy 5.2 wyrenderowane |
| A-02 | Drugie `itzli other.md` przy działającej instancji | nowe okno w tym samym procesie; ponowne `itzli showcase.md` → fokus istniejącego okna |
| A-03 | Callout `[!faq]-` | zwinięty; klik w tytuł rozwija; ikona i kolor typu question |
| A-04 | Klik checkboxa `- [ ] a` (plik w katalogu tymczasowym) | plik zawiera `- [x] a`, reszta bajtów identyczna (również CRLF + BOM) |
| A-05 | Zewnętrzna modyfikacja pliku przy przewiniętym widoku | treść odświeżona ≤ 300 ms, pozycja zachowana (±1 sekcja) |
| A-06 | Usunięcie i ponowne utworzenie pliku | pasek ostrzeżenia, potem automatyczne wczytanie |
| A-07 | Ctrl+F „lorem” | licznik `1 / N`, Enter przechodzi dalej, trafienie w zwiniętej sekcji ją rozwija, Esc czyści |
| A-08 | Ctrl+E | widok źródła z tą samą linią na górze; ponownie Ctrl+E — powrót |
| A-09 | Klik w nagłówek w konspekcie | widok przewinięty do nagłówka, nagłówek podświetlony |
| A-10 | Zwijanie nagłówka i listy | sekcje ukryte do kolejnego nagłówka tego samego/wyższego poziomu; podlista ukryta |
| A-11 | Ustawienia: motyw Ciemny | `body.theme-dark` we wszystkich oknach, trwałe po restarcie |
| A-12 | Eksport PDF (A4) | plik zaczyna się od `%PDF`, > 10 KB, zawiera tekst nagłówków (pdf-parse lub `pdftotext`) |
| A-13 | Ctrl+P → „Przełącz widok” | polecenie wykonane, ostatnio użyte na górze przy kolejnym otwarciu |
| A-14 | Klik linku `https://…` | `openExternal` wywołane (mock w E2E), okno nie nawigowało |
| A-15 | Klik `[[Inna notatka]]` | brak akcji, podpowiedź o wyłączonych linkach |
| A-16 | `[x](#Nagłówek z spacjami)` i `[[#^blok]]` | przewinięcie do celu |
| A-17 | Ctrl+kółko, Ctrl+=, Ctrl+0 | zmiana rozmiaru czcionki / zoomu, reset |
| A-18 | Ekran powitalny | lista ostatnich plików, otwarcie z listy, usunięcie pozycji |
| A-19 | Fragment CSS w `snippets/` + włączenie | styl zastosowany natychmiast, wyłączenie cofa |
| A-20 | Język `en` ↔ `pl` | teksty UI przełączone |

### 9.3 Definicja ukończenia (zadanie)
`pnpm typecheck && pnpm lint && pnpm test` zielone; testy E2E dotyczące funkcji zielone; przegląd przez wykonawcę z innej
rodziny modeli bez uwag blokujących; scalenie do `main` bez konfliktów; wymagania M z odpowiedniej sekcji spełnione.

## 10. Ryzyka
| Ryzyko | Mitygacja |
|---|---|
| Rozbieżności wizualne względem Obsidiana (brak oficjalnych wartości) | Tokeny w jednym miejscu (W4), zrzuty porównawcze `showcase.md`, kalibracja na końcu |
| Konflikty scalania przy 6 wykonawcach | Własność plików (rozdz. 8), kontrakty z fazy 0, `install(ctx)` per moduł, przestrzenie nazw i18n per właściciel |
| Wydajność dużych plików (MathJax/Mermaid) | Leniwe ładowanie i typesetowanie, IntersectionObserver, budżety z rozdz. 6 |
| Edge-case'y parsera OFM (komentarze, `$`, tagi) | Korpus fixture W1 + testy przypadków brzegowych z dokumentacji Obsidiana |
| Zapis checkboxa niszczący plik | Patch jednej linii z weryfikacją, zapis atomowy, testy bajt-w-bajt (A-04) |
