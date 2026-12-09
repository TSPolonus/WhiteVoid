# WhiteVoid — Nieskończona Tablica do Rysowania

**WhiteVoid** to lekka, nowoczesna aplikacja typu *infinite canvas* (nieskończona przestrzeń robocza) do swobodnego szkicowania, tworzenia notatek wizualnych, diagramów oraz współpracy na żywo z innymi osobami bezpośrednio w przeglądarce internetowej oraz w trybie PWA na tabletach i telefonach.

---

## Czym jest WhiteVoid i jak działa?

Aplikacja uruchamia się natychmiast w trybie lokalnym jako prywatna, nieskończona tablica zapisywana w pamięci przeglądarki — bez potrzeby zakładania konta ani konfiguracji serwerów. Wszystkie narysowane kreski, kształty i wstawione obrazy są traktowane jako niezależne obiekty wektorowe lub rastrowe, dzięki czemu możesz je w każdej chwili zaznaczać, przesuwać, obracać, skalować, duplikować, zmieniać ich kolejność warstw oraz precyzyjnie wycierać.

Gdy chcesz pracować z innymi osobami, jednym kliknięciem tworzysz pokój współpracy (**Lobby**) i udostępniasz wygenerowany kod lub link. Synchronizacja tablicy, ustawień wyglądu (tło, siatka), kursorów oraz wskaźnika laserowego odbywa się w czasie rzeczywistym za pośrednictwem bezpiecznego protokołu WebSocket (MQTT over WSS), automatycznie łącząc Cię z najszybszym dostępnym brokerem europejskim.

---

## Najważniejsze funkcje

### 1. Nieskończone płótno i nawigacja
- Płynne przesuwanie przestrzeni roboczej (*pan*) oraz przybliżanie/oddalanie (*zoom*).
- Szybki powrót do środka tablicy lub reset powiększenia do `100%`.
- Dostosowywane tło tablicy (jasne i ciemne motywy) oraz automatycznie kontrastująca siatka pomocnicza (kratka, kropki lub brak siatki) dopasowana do wybranego koloru tła.
- Możliwość przeciągania paska narzędzi na dół lub lewą stronę ekranu zarówno na komputerze, jak i na urządzeniach dotykowych.
- Na urządzeniach dotykowych (tablety i telefony): obsługa gestów dwoma palcami (szczypanie do zoomu, przesuwanie, szybkie cofnięcie stuknięciem dwoma palcami) oraz tryb **ochrony przed dłonią (Palm Rejection)** dla rysika.

### 2. Narzędzia do rysowania i prezentacji
- **Długopis (Pen):** gładkie, responsywne linie z możliwością wyboru koloru i grubości.
- **Zakreślacz (Highlighter):** półprzezroczyste podkreślanie fragmentów notatek i szkiców.
- **Gumka (Eraser):**
  - *Pędzel wycierający:* płynne ścieranie fragmentów linii, kształtów oraz obrazków — przerwanie obiektu gumką dzieli go na oddzielne, niezależne elementy.
  - *Całe linie:* natychmiastowe usuwanie całych napotkanych obiektów jednym ruchem.
- **Gotowe kształty i symbole matematyczne:**
  - *Podstawowe:* prostokąt, koło/elipsa, trójkąt, romb, gwiazda, sześciokąt, serce, dymek, linia prosta, strzałka, strzałka obustronna oraz **wielokąt foremny o dowolnej liczbie boków ($N$)**.
  - *Matematyczne:* **układ współrzędnych 2D**, **układ współrzędnych 2D z siatką kratkową**, **oś liczbowa**, **klamra do układów równań (`{`)**, **trójkąt prostokątny ($90^\circ$)**, **kąt z łukiem**, **parabola** oraz bryły 3D (**sześcian / prostopadłościan 3D** i **walec 3D** z przerywanymi krawędziami niewidocznymi).
- **Tekst (pisanie na klawiaturze):** bezpośrednie wpisywanie i edycja wieloliniowego tekstu w dowolnym miejscu tablicy (podwójne kliknięcie otwiera istniejący tekst do edycji) z wyborem koloru, rozmiaru czcionki (`14–72px`), pogrubienia, kursywy oraz kroju pisma (`Sans`, `Serif`, `Mono`).
- **Wskaźnik laserowy (Laser Pointer):** gładka, świecąca smuga do wskazywania elementów podczas prezentacji na żywo, która automatycznie zanika po określonym czasie.
- **Obrazy:** wstawianie grafik z dysku lub aparatu (przycisk umieszczony w pasku narzędzi zaraz po prawej stronie kalkulatora), ze schowka (`Ctrl+V`) lub metodą przeciągnij i upuść.
- **Wbudowany kalkulator (Prosty i Naukowy):** otwierany z paska narzędzi jako pływające okno wewnątrz tablicy, które można swobodnie przesuwać oraz powiększać/zmniejszać krawędziami i narożnikiem:
  - *Tryb Prosty:* klasyczne działania arytmetyczne, procenty, zmiana znaku, pamięć (`MC`, `MR`, `M+`, `M−`), kopiowanie wyniku i historia obliczeń.
  - *Tryb Naukowy (rozszerzony, funkcje jak w Photomath bez dodawania zdjęć):*
    - **Wizualny edytor wyrażeń matematycznych:** potęgi z edytowalnym wykładnikiem w indeksie górnym, ułamki piętrowe, wartość bezwzględna, logarytmy o dowolnej podstawie oraz pierwiastki 2., 3. i dowolnego stopnia $n$ z klikalnym polem do wpisania stopnia i wnętrza pierwiastka, a także tryb `DEG`/`RAD`, `2nd`, `S⇔D`, kroki obliczeń, trygonometria, `n!`, `nCr`, `nPr` i `mod`.
    - **Równania i układy równań dla wielu niewiadomych krok po kroku:** rozwiązywanie równań z `x` oraz dynamicznych układów równań (`2–5` równań z dowolną liczbą zmiennych, np. `x`, `y`, `z`, `w`, w tym z potęgami takimi jak $x^2$, $y^3$ i iloczynami zmiennych), wyposażone w pełną 5-kolumnową **klawiaturę naukową** (potęgi, ułamki piętrowe, pierwiastki dowolnego stopnia, funkcje trygonometryczne, logarytmy i zmienne `x, y, z, w`).
    - **Analiza i wykresy wielu funkcji $f(x), g(x), \dots$:** nakładanie do 5 funkcji na jeden wspólny, powiększany wykres z interaktywnym przesuwaniem i zoomowaniem myszką, szybkimi presetami zakresów (`[-5,5]`, `[-10,10]`, `[-2π,2π]`), przełącznikiem `Auto Y` / `Ręczny Y`, przyciskiem oka oraz klikalną legendą widoczności pod wykresem; automatycznie wyznacza wartość $f(x_0)$, pochodną $f'(x_0)$, całkę oznaczoną $\int_a^b f(x)\,dx$, miejsca zerowe oraz **punkty przecięcia wszystkich widocznych funkcji**, a jednym kliknięciem wrysowuje cały wykres na tablicę jako jeden obiekt.
    - **Wykresy okręgów (`Okręgi`):** bezpośrednie wpisywanie równań okręgów w postaci $(x - a)^2 + (y - b)^2 = r^2$, $(x - a)^2 + (y - b)^2 = 0$ lub ogólnej $x^2 + y^2 + Dx + Ey + F = 0$ z ikoną oka, powiększanym podglądem 1:1, obliczaniem środka, promienia, pola, obwodu, wzajemnego położenia i punktów przecięcia dwóch okręgów oraz wrysowywaniem na tablicę.
    - **Narzędzia liczbowe:** rozkład na czynniki pierwsze z listą dzielników, obliczanie `NWD` i `NWW` (algorytm Euklidesa), skracanie ułamków zwykłych oraz konwerter systemów liczbowych (`DEC` / `BIN` / `OCT` / `HEX`).

### 3. Automatyczne rozpoznawanie kształtów (Auto-Shape Snap)
- Podczas rysowania **długopisem** narysuj odręcznie linię prostą, strzałkę, okrąg, trójkąt lub czworokąt (kwadrat, prostokąt, romb, równoległobok) i przytrzymaj końcówkę przez krótką chwilę bez odrywania.
- WhiteVoid automatycznie zamieni odręczny szkic w idealny kształt geometryczny i pozwoli od razu dopasować jego wierzchołki lub rozmiar przed puszczeniem rysika/myszy oraz po jego zakończeniu.

### 4. Zaznaczanie, edycja i transformacja obiektów
- Zaznaczanie pojedynczych obiektów lub zaznaczanie grupowe ramką — zaznaczoną grupę można chwycić i przesuwać w dowolnym miejscu jej pola roboczego (nie trzeba trafiać w konkretną linię).
- **Grupowanie i rozgrupowywanie (`Grupuj` / `Rozgrupuj`, `Ctrl+G` / `Ctrl+Shift+G`):** trwałe łączenie wielu zaznaczonych obiektów (kresek, kształtów, obrazków i tekstu) w jeden wspólny obiekt z ciągłym obramowaniem.
- Jednoczesne **skalowanie i obrót całych grup** (zarówno płynnie uchwytem wokół wspólnego środka grupy, jak i skokowo o `90°`), a także duplikowanie, zmiana kolejności warstw (*Na wierzch* / *Pod spód*) oraz szybka zmiana koloru z paska zaznaczenia.
- Skalowanie narożnikami i bokami — przytrzymanie klawisza `Shift` zachowuje dokładne proporcje pojedynczych obiektów i całych grup (oraz przyciąga obrót co `15°`).
- Dla okręgów: precyzyjna zmiana promienia (w pikselach) bezpośrednio w pływającym pasku narzędzi lub uchwytem na płótnie.

### 5. Współpraca na żywo (Lobby)
- Tworzenie nowego pokoju (wymagające wcześniejszego podania **nicku hosta**, zapisywanego na stałe na urządzeniu) lub dołączanie przez innych uczestników za pomocą krótkiego kodu albo linku zaproszenia.
- **Uprawnienia wyłącznie dla Hosta:** zmiana ustawień dostępu (pokój publiczny / hasło) oraz wyglądu tablicy (kolor tła, siatka) należy wyłącznie do twórcy lobby; uczestnicy widzą w oknie lobby tylko kod/link zaproszenia, liczbę osób oraz przycisk **Synchronizuj**.
- Automatyczne dopasowanie wyglądu tablicy (koloru tła i siatki) u wszystkich uczestników do stylu gospodarza po dołączeniu do lobby.
- Widoczne na żywo kursory innych uczestników wraz ze wskaźnikami poza ekranem, ułatwiającymi szybkie przeniesienie się w miejsce pracy innej osoby.
- Tryb **Solo z automatycznym zapisem (IndexedDB):** wszystkie rysunki, kształty, teksty oraz dodane zdjęcia HD pozostają zapisane lokalnie po odświeżeniu strony.
- Automatyczna dezaktywacja pustego lobby po **12 godzinach** braku aktywności uczestników.
- Przycisk **Odśwież wszystko** dla gospodarza oraz przycisk **Synchronizuj** dla uczestników, pozwalające natychmiast pobrać aktualny stan tablicy w razie brakujących linii lub zdjęć.

### 6. Historia zmian i eksport
- Pełne **Cofnij (`Ctrl+Z`)** i **Ponów (`Ctrl+Y`)** obejmujące rysowanie, przekształcanie, zmianę kolorów, gumkowanie (w tym dzielenie obiektów), wstawianie obrazów i czyszczenie tablicy.
- Eksport tablicy do plików **PNG**, wektorowego **SVG** oraz zapis/wczytanie projektu w formacie **JSON**.

---

## Autor i licencja

Twórcą aplikacji **WhiteVoid** jest **Polonus**. Szczegółowe informacje o licencji, wyłączeniu odpowiedzialności oraz użytych komponentach Open Source znajdują się w oknie **Informacje** (ikona `i` w prawym górnym rogu aplikacji).
