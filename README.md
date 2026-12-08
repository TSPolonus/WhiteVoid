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
- Dostosowywane tło tablicy (jasne i ciemne motywy) oraz siatka pomocnicza (kratka, kropki lub brak siatki).
- Na urządzeniach dotykowych (tablety i telefony): obsługa gestów dwoma palcami (szczypanie do zoomu, przesuwanie, szybkie cofnięcie stuknięciem dwoma palcami) oraz tryb **ochrony przed dłonią (Palm Rejection)** dla rysika.

### 2. Narzędzia do rysowania i prezentacji
- **Długopis (Pen):** gładkie, responsywne linie z możliwością wyboru koloru i grubości.
- **Zakreślacz (Highlighter):** półprzezroczyste podkreślanie fragmentów notatek i szkiców.
- **Gumka (Eraser):**
  - *Pędzel wycierający:* płynne ścieranie fragmentów linii, kształtów oraz obrazków — przerwanie obiektu gumką dzieli go na oddzielne, niezależne elementy.
  - *Całe linie:* natychmiastowe usuwanie całych napotkanych obiektów jednym ruchem.
- **Gotowe kształty:** prostokąt, koło/elipsa, trójkąt, romb, gwiazda, sześciokąt, serce, dymek, linia prosta, strzałka, strzałka obustronna oraz **wielokąt foremny o dowolnej liczbie boków ($N$)**.
- **Wskaźnik laserowy (Laser Pointer):** gładka, świecąca smuga do wskazywania elementów podczas prezentacji na żywo, która automatycznie zanika po określonym czasie.
- **Obrazy:** wstawianie grafik z dysku, aparatu, ze schowka (`Ctrl+V`) lub metodą przeciągnij i upuść.

### 3. Automatyczne rozpoznawanie kształtów (Auto-Shape Snap)
- Podczas rysowania **długopisem** narysuj odręcznie linię prostą, strzałkę, okrąg, trójkąt lub czworokąt (kwadrat, prostokąt, romb, równoległobok) i przytrzymaj końcówkę przez krótką chwilę bez odrywania.
- WhiteVoid automatycznie zamieni odręczny szkic w idealny kształt geometryczny i pozwoli od razu dopasować jego wierzchołki lub rozmiar przed puszczeniem rysika/myszy oraz po jego zakończeniu.

### 4. Zaznaczanie, edycja i transformacja obiektów
- Zaznaczanie pojedynczych obiektów lub zaznaczanie grupowe ramką.
- Przesuwanie, obrót o dowolny kąt za pomocą uchwytu lub skokowo o `90°`, duplikowanie, zmiana kolejności warstw (*Na wierzch* / *Pod spód*) oraz szybka zmiana koloru z paska zaznaczenia.
- Skalowanie narożnikami i bokami — przytrzymanie klawisza `Shift` na komputerze zachowuje dokładne proporcje obiektu.
- Dla okręgów: precyzyjna zmiana promienia (w pikselach) bezpośrednio w pływającym pasku narzędzi lub uchwytem na płótnie.

### 5. Współpraca na żywo (Lobby)
- Tworzenie nowego pokoju lub dołączanie za pomocą krótkiego kodu albo linku zaproszenia.
- Tryb tablicy **publicznej** lub **chronionej hasłem** ustalanym przez gospodarza.
- Automatyczne dopasowanie wyglądu tablicy (koloru tła i siatki) u wszystkich uczestników do stylu gospodarza po dołączeniu do lobby.
- Widoczne na żywo kursory innych uczestników wraz ze wskaźnikami poza ekranem, ułatwiającymi szybkie przeniesienie się w miejsce pracy innej osoby.
- Przycisk **Odśwież wszystko** dla gospodarza, pozwalający w razie potrzeby natychmiast zsynchronizować pełny stan tablicy wszystkim uczestnikom.

### 6. Historia zmian i eksport
- Pełne **Cofnij (`Ctrl+Z`)** i **Ponów (`Ctrl+Y`)** obejmujące rysowanie, przekształcanie, zmianę kolorów, gumkowanie (w tym dzielenie obiektów), wstawianie obrazów i czyszczenie tablicy.
- Eksport tablicy do plików **PNG**, wektorowego **SVG** oraz zapis/wczytanie projektu w formacie **JSON**.

---

## Autor i licencja

Twórcą aplikacji **WhiteVoid** jest **Polonus**. Szczegółowe informacje o licencji, wyłączeniu odpowiedzialności oraz użytych komponentach Open Source znajdują się w oknie **Informacje** (ikona `i` w prawym górnym rogu aplikacji).
