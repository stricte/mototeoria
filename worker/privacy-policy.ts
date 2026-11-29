export const PRIVACY_POLICY_UPDATED_AT = "29 listopada 2026 r.";

export const PRIVACY_POLICY_HTML = `<!doctype html>
<html lang="pl">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#020617" />
    <title>Polityka prywatności — MotoTeoria</title>
    <style>
      :root {
        color-scheme: dark;
      }
      * {
        box-sizing: border-box;
      }
      body {
        margin: 0;
        min-height: 100vh;
        background: #020617;
        color: #e2e8f0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
        line-height: 1.65;
        padding: 24px 16px 48px;
      }
      main {
        max-width: 760px;
        margin: 0 auto;
        background: #0f172a;
        border: 1px solid #1e293b;
        border-radius: 16px;
        padding: 28px 24px;
      }
      .badge {
        display: inline-block;
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.04em;
        text-transform: uppercase;
        color: #fbbf24;
        background: rgba(245, 158, 11, 0.12);
        border: 1px solid rgba(245, 158, 11, 0.3);
        border-radius: 999px;
        padding: 4px 10px;
        margin-bottom: 12px;
      }
      h1 {
        margin: 0 0 8px;
        font-size: 26px;
        line-height: 1.25;
        color: #f8fafc;
      }
      .meta {
        margin: 0 0 24px;
        font-size: 14px;
        color: #94a3b8;
      }
      h2 {
        margin: 26px 0 10px;
        font-size: 18px;
        color: #f8fafc;
        border-bottom: 1px solid #1e293b;
        padding-bottom: 6px;
      }
      p {
        margin: 0 0 12px;
        color: #cbd5e1;
      }
      ul {
        margin: 0 0 12px;
        padding-left: 20px;
        color: #cbd5e1;
      }
      li {
        margin-bottom: 6px;
      }
      a {
        color: #fbbf24;
        text-decoration: underline;
        text-underline-offset: 2px;
      }
      a:hover {
        color: #fcd34d;
      }
      .notice {
        margin: 20px 0;
        padding: 14px 16px;
        background: rgba(245, 158, 11, 0.08);
        border: 1px solid rgba(245, 158, 11, 0.25);
        border-radius: 12px;
        color: #fde68a;
        font-size: 14px;
      }
      .notice strong {
        color: #fef3c7;
      }
      code {
        font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
        font-size: 0.92em;
        background: #1e293b;
        color: #f8fafc;
        padding: 2px 6px;
        border-radius: 6px;
      }
      footer {
        margin-top: 28px;
        padding-top: 16px;
        border-top: 1px solid #1e293b;
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 12px;
        font-size: 14px;
        color: #94a3b8;
      }
    </style>
  </head>
  <body>
    <main>
      <div class="badge">MotoTeoria · kat. A</div>
      <h1>Polityka prywatności</h1>
      <p class="meta">
        Dotyczy aplikacji mobilnej Android <strong>MotoTeoria</strong> (<code>pl.softica.mototeoria</code>)
        oraz wersji webowej <code>mototeoria.softica.pl</code>. Ostatnia aktualizacja: ${PRIVACY_POLICY_UPDATED_AT}.
      </p>

      <h2>1. Brak zbierania danych osobowych</h2>
      <p>
        Aplikacja <strong>MotoTeoria</strong> została zaprojektowana z poszanowaniem prywatności.
        Nie wymaga zakładania konta ani logowania, nie wyświetla reklam, nie używa zewnętrznych narzędzi
        analitycznych ani śledzących plików cookie i nie zbiera żadnych danych osobowych użytkowników.
      </p>

      <h2>2. Dane przechowywane lokalnie na urządzeniu</h2>
      <p>
        Wszystkie dane związane z nauką są zapisywane wyłącznie w lokalnej pamięci Twojego urządzenia
        (baza SQLite w aplikacji Android lub IndexedDB w przeglądarce internetowej):
      </p>
      <ul>
        <li>historia udzielonych odpowiedzi i statystyki postępu,</li>
        <li>własne oznaczenia pytań (<em>Do powtórki</em>, <em>Do wyjaśnienia</em>),</li>
        <li>ostatnio wybrany filtr, pozycja w katalogu oraz aktywne wyszukiwanie.</li>
      </ul>
      <p>
        Dane te nie są przesyłane na serwery twórcy aplikacji. Możesz je w dowolnym momencie
        wyeksportować do pliku JSON (kopia zapasowa) lub trwale usunąć w ustawieniach postępu w aplikacji
        albo poprzez odinstalowanie aplikacji.
      </p>

      <h2>3. Połączenia sieciowe i podmioty trzecie</h2>
      <ul>
        <li>
          <strong>Cloudflare (hosting aplikacji i mediów):</strong> aplikacja łączy się przez szyfrowane
          połączenie HTTPS z domenami <code>mototeoria-media.softica.pl</code> (Cloudflare R2 CDN) oraz
          <code>mototeoria.softica.pl</code> wyłącznie w celu pobierania plików aplikacji oraz publicznych
          zdjęć i filmów przypisanych do pytań egzaminacyjnych. W ramach standardowej komunikacji
          internetowej (HTTP/CDN) infrastruktura Cloudflare technicznie przetwarza adres IP urządzenia
          oraz podstawowe nagłówki żądania w celu dostarczenia plików i ochrony przed nadużyciami.
        </li>
        <li>
          <strong>Google Play (Android Vitals):</strong> w przypadku aplikacji pobranej ze sklepu Google Play,
          firma Google może zbierać zanonimizowane dane diagnostyczne o awariach i wydajności aplikacji
          zgodnie z ustawieniami prywatności Twojego urządzenia Android i polityką prywatności Google.
        </li>
      </ul>

      <h2>4. Źródło pytań i nota informacyjna</h2>
      <div class="notice">
        <strong>Ważna informacja:</strong> MotoTeoria jest <strong>nieoficjalną aplikacją edukacyjną</strong>
        i nie jest powiązana z Ministerstwem Infrastruktury, Wojewódzkimi Ośrodkami Ruchu Drogowego (WORD)
        ani żadnym innym organem państwowym.
      </div>
      <p>
        Pytania egzaminacyjne oraz materiały wizualne (kategoria A, stan katalogu: <strong>07.2026</strong>)
        pochodzą z publicznej bazy udostępnianej przez Ministerstwo Infrastruktury jako informacja publiczna
        na podstawie art. 51 ust. 2b ustawy o kierujących pojazdami. Oficjalne źródło danych:
        <a href="https://www.gov.pl/web/infrastruktura/prawo-jazdy" rel="noopener noreferrer" target="_blank">
          https://www.gov.pl/web/infrastruktura/prawo-jazdy
        </a>.
      </p>
      <p>
        Aplikacja ma wyłącznie charakter pomocniczy. Wiążącym źródłem wiedzy są zawsze aktualnie
        obowiązujące przepisy ustawy Prawo o ruchu drogowym.
      </p>

      <h2>5. Kontakt i zmiany polityki</h2>
      <p>
        W sprawach dotyczących prywatności lub zgłoszeń błędów w aplikacji możesz skontaktować się
        z twórcą poprzez adres kontaktowy podany na karcie aplikacji w sklepie Google Play lub
        w repozytorium projektu.
      </p>
      <p>
        W przypadku istotnych zmian w sposobie działania aplikacji niniejsza polityka zostanie
        zaktualizowana wraz z nową datą na górze strony.
      </p>

      <footer>
        <span>MotoTeoria (<code>pl.softica.mototeoria</code>)</span>
        <a href="/">Wróć do aplikacji webowej</a>
      </footer>
    </main>
  </body>
</html>
`;
