# Dial C

**[Otwórz Dial C](https://bartorux.github.io/dial-c/)**

![Dial C w Chrome](img/cover.jpg)

Nazwa przypomina o jednej rzeczy: żeby receptura zadziałała, pokrętło symulacji filmu musi stać na **C**.

[English](README.md)

Styl kliszy na zdjęciu, receptury odczytywane ze screenshota i wgrywanie ich do aparatu Fujifilm po kablu.
Wszystko działa w przeglądarce. Zdjęcia i receptury nie są nigdzie wysyłane.

## Uruchomienie na komputerze

Otwórz `index.html` w Chrome lub Edge. Odczyt screenshota w tym trybie pobiera z internetu bibliotekę OCR.

## GitHub Pages

1. Załóż publiczne repozytorium z gałęzią `main` i wrzuć do niego całą zawartość tego folderu, razem z ukrytym folderem `.github`.
2. Settings, Pages, Source: **GitHub Actions**.
3. W zakładce Actions uruchom „Site and news” (Run workflow), jeśli nie ruszyło samo.
4. Strona będzie pod adresem `https://TWOJ-LOGIN.github.io/NAZWA-REPO/`.
5. Na iPhonie otwórz ją w Safari i wybierz Udostępnij, Do ekranu początkowego.

Po zmianie plików podnieś numer wersji na początku `sw.js`, żeby telefon pobrał nową wersję.

## Lista nowych receptur

Raz dziennie GitHub pobiera kanał RSS strony Fuji X Weekly i zapisuje same tytuły, daty i linki (`tools/nowosci.mjs`).
Ustawienia i zdjęcia zostają u autora, nie są kopiowane. Przy otwieraniu `index.html` z dysku lista się nie odświeża.
GitHub może wstrzymać codzienne uruchamianie, gdy w repozytorium długo nic się nie dzieje. Włączysz je ponownie w zakładce Actions.

## Co działa gdzie

| Funkcja | Chrome na komputerze | iPhone |
|---|---|---|
| Style na zdjęciu i zapis | tak | tak, do sprawdzenia na telefonie |
| Kamera na żywo | tak | tak, do sprawdzenia na telefonie |
| Receptura ze screenshota | tak | tak, do sprawdzenia na telefonie |
| Wgrywanie do aparatu | tak | nie, Safari nie obsługuje USB |

## Pliki RAW

- Plik `.RAF` otwierasz jak zwykłe zdjęcie. Wywołuje go przeglądarka (LibRaw), nic nie jest nigdzie wysyłane.
- Balans bieli i ekspozycja działają na danych RAW, a DR200 i DR400 korzystają z zapasu w jasnych partiach. Sam wygląd filmu to przybliżenie, nie procesor Fujifilm.
- Komputer dostaje pełną rozdzielczość, telefon połowę boku (ok. 6,5 Mpx z 26 Mpx). Korekty obiektywu zapisane w pliku nie są stosowane.
- Sprawdzone na razie tylko na sztucznych plikach. Gdy wywołanie się nie uda, aplikacja pokazuje JPG z wnętrza pliku.
- Źródła dekodera i skrypt budowania: `tools/raw/`.

## Aparat

Tryb połączenia w aparacie: **KONW. RAW/PRZYWR. KOPII USB** (po angielsku USB RAW CONV./BACKUP RESTORE).

- Zapis jest odblokowany dla X100VI, X-E5, X-S20, X-M5, X-T30 III, X-T50, X-T5, X-H2, X-H2S, GFX100 II, GFX100S II i GFX100RF. Pozostałe modele: tylko odczyt.
- Ta aplikacja nie była jeszcze sprawdzona na żadnym prawdziwym aparacie, tylko na symulowanym.
- Przed każdym zapisem powstaje kopia wszystkich slotów (plik JSON). Po zapisie aplikacja odczytuje ustawienia i porównuje je z wysłanymi. Przy błędzie próbuje przywrócić slot.
- X-T30 III, X-T50, X-E5 i X-M5: sloty C działają z pokrętłem symulacji na pozycji C. FS1–FS3 wpisuje się ręcznie, wartości podaje „Ściąga do FS”.
- Na pierwszy raz wybierz slot, na którym Ci nie zależy.

## Pliki

- `js/recipe.js`: style startowe i odczyt receptury z tekstu
- `js/engine.js`: wygląd filmów (tabela `LOOK`)
- `js/camera-usb.js`: komunikacja z aparatem i aparat testowy
- `js/i18n.js`: teksty po angielsku, polskie są w kodzie
- `js/app.js`: interfejs
- `style.css`: wygląd, kolory są na samej górze pliku

Projekt niezależny, niepowiązany z FUJIFILM Corporation. Nazwy symulacji filmów są znakami towarowymi ich właścicieli i opisują tu tylko ustawienia aparatu.
