# MotoTeoria — Budowanie Android (.apk / .aab) i publikacja w Google Play

- **Nazwa aplikacji**: `MotoTeoria`
- **Tytuł w Google Play**: `MotoTeoria: Prawo jazdy kat. A` (30 znaków)
- **`applicationId`**: `pl.softica.mototeoria`
- **Domena mediów (R2 CDN)**: `https://mototeoria-media.softica.pl`
- **Polityka prywatności**: `https://mototeoria.softica.pl/polityka-prywatnosci`
- **Oficjalne źródło pytań**: `https://www.gov.pl/web/infrastruktura/prawo-jazdy`

---

## 1. Szybki build testowego `.apk` (bez żadnych sekretów)

1. Na GitHubie wejdź w **Actions → `Build Android (MotoTeoria)` → Run workflow**.
2. Wybierz `build_type`: **`apk`** i kliknij **Run workflow**.
3. Po zakończeniu pobierz artefakt **`mototeoria-android-apk`**, rozpakuj i zainstaluj `.apk` na telefonie Android.

---

## 2. Jednorazowe przygotowanie klucza podpisu (`upload keystore`) pod `.aab` (Google Play)

Google Play wymaga podpisanego pliku `.aab` (przy włączonym **Play App Signing** ten klucz pełni rolę klucza *upload key* — trzymaj jego kopię w bezpiecznym miejscu, np. w menedżerze haseł).

### Krok A — Wygeneruj plik `.keystore` (Windows PowerShell / Linux / macOS)
*(Wymaga zainstalowanej Javy — narzędzie `keytool` jest w każdym JDK 17+.)*

```powershell
keytool -genkeypair -v -storetype PKCS12 `
  -keystore mototeoria-upload.keystore `
  -alias mototeoria-upload `
  -keyalg RSA -keysize 2048 -validity 10000
```

> **Uwaga:** Nigdy nie commituj pliku `mototeoria-upload.keystore` do repozytorium (jest zablokowany w `mobile/.gitignore`).

### Krok B — Zakoduj plik do Base64 (Windows PowerShell)
```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("mototeoria-upload.keystore")) | Set-Clipboard
```
*(Na Linux/macOS: `base64 -w 0 mototeoria-upload.keystore`)*

### Krok C — Dodaj 4 sekrety w GitHubie
**Settings → Secrets and variables → Actions → New repository secret**:

| Nazwa sekretu | Wartość |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Ciąg Base64 ze schowka (Krok B) |
| `ANDROID_KEYSTORE_PASSWORD` | Hasło magazynu kluczy podane w `keytool` |
| `ANDROID_KEYSTORE_ALIAS` | `mototeoria-upload` |
| `ANDROID_KEY_PASSWORD` | Hasło klucza (zwykle takie samo jak `ANDROID_KEYSTORE_PASSWORD`) |

### Krok D — Zbuduj podpisany `.aab`
1. Wejdź w **Actions → `Build Android (MotoTeoria)` → Run workflow**.
2. Wybierz `build_type`: **`aab`** i wpisz nowy `version_code` (np. `2`, musi być większy niż poprzedni wgrany do Play Console) oraz opcjonalnie `version_name` (np. `1.0.1`). Jeśli zostawisz te pola puste, build użyje wartości z `mobile/app.json`.
3. Pobierz gotowy plik `.aab` z artefaktu **`mototeoria-android-aab`** i wgraj do Google Play Console.

---

## 3. Gotowe materiały i teksty do Google Play Console

### Grafiki w `mobile/store-assets/`
- Ikona sklepu (`512×512 PNG`): `mobile/store-assets/play-icon-512.png`
- Baner główny (`1024×500 PNG`): `mobile/store-assets/feature-graphic-1024x500.png`
- Zrzuty ekranu: wykonaj 4–6 zrzutów na własnym telefonie (ekran pytania z filmem/zdjęciem, wyszukiwarka tematów, `JumpSheet`, `ProgressModal`).

### Teksty na kartę w sklepie (język: polski)

**Tytuł (30/30 zn.):**
```
MotoTeoria: Prawo jazdy kat. A
```

**Krótki opis (74/80 zn.):**
```
1 425 pytań kat. A ze zdjęciami, filmami, powtórkami i wyszukiwarką po tematach.
```

**Długi opis (do wklejenia):**
```
MotoTeoria to szybka, przejrzysta i w 100% darmowa aplikacja do nauki teorii na prawo jazdy kategorii A — bez reklam, bez logowania i bez ukrytych opłat.

Najważniejsze funkcje:
• Pełna baza 1 425 pytań kategorii A (część podstawowa i specjalistyczna, katalog 07.2026) wraz ze zdjęciami (z powiększaniem) i materiałami wideo.
• Inteligentna wyszukiwarka po słowach kluczowych, znakach drogowych (np. B-20) i tematach (np. policjant, tramwaj, przejście dla pieszych) z obsługą polskich odmian.
• Zakładki ułatwiające naukę: Wszystkie, Bez odpowiedzi, Podstawowe, Specjalistyczne, Do powtórki oraz Do wyjaśnienia.
• Natychmiastowa informacja zwrotna, automatyczne oznaczanie błędnych odpowiedzi do powtórki i statystyki skuteczności.
• Lokalny zapis postępu w pamięci urządzenia (SQLite) oraz eksport/import kopii zapasowej w formacie JSON (kompatybilny z wersją webową mototeoria.softica.pl).

WAŻNA INFORMACJA (ŹRÓDŁO DANYCH I BRAK POWIĄZANIA Z INSTYTUCJAMI PAŃSTWOWYMI):
MotoTeoria jest nieoficjalną aplikacją edukacyjną i nie jest powiązana z Ministerstwem Infrastruktury, Wojewódzkimi Ośrodkami Ruchu Drogowego (WORD) ani żadnym innym organem państwowym.

Pytania egzaminacyjne oraz materiały wizualne (kategoria A, stan katalogu: 07.2026) pochodzą z jawnej informacji publicznej udostępnianej przez Ministerstwo Infrastruktury na podstawie art. 51 ust. 2b ustawy o kierujących pojazdami. Oficjalne źródło danych:
https://www.gov.pl/web/infrastruktura/prawo-jazdy

Aplikacja ma wyłącznie charakter pomocniczy. Wiążącym źródłem wiedzy są zawsze aktualnie obowiązujące przepisy ustawy Prawo o ruchu drogowym.
```

### Deklaracje w Google Play Console
- **Status DSA (Trader / Non-Trader)**: **Non-Trader** (aplikacja w 100% darmowa, bez reklam i mikropłatności).
- **Polityka prywatności**: `https://mototeoria.softica.pl/polityka-prywatnosci`
- **Aplikacje rządowe (Government Apps)**: **Nie** (disclaimer + link `gov.pl` obecne zarówno w opisie, jak i wewnątrz aplikacji w zakładce *Postęp*).
- **Bezpieczeństwo danych (Data Safety)**: aplikacja nie zbiera ani nie udostępnia danych osobowych użytkowników.
- **Reklamy**: Nie zawiera reklam.
- **Dostęp do aplikacji**: Wszystkie funkcje dostępne bez ograniczeń i bez logowania.
- **Testy zamknięte (nowe konto osobiste)**: min. 12 testerów zapisanych przez 14 kolejnych dni przed wnioskiem o produkcję.
