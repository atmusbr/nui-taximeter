/**
 * Mock de ambiente NUI (FiveM) para rodar o taxímetro no navegador no dev.
 *
 * Fora do jogo não existe `GetParentResourceName`, o `fetch` para
 * `https://<resource>/<callback>` não resolve, e o client nunca dispara os
 * `SendNUIMessage`. Este módulo simula tudo isso e ainda mantém um taxímetro
 * "vivo" (distância correndo) para teste visual. Todo o corpo fica atrás de
 * `import.meta.env.DEV && isBrowser()`, então em produção (`vite build`) vira
 * código morto e some do bundle, e dentro do CEF do FiveM não ativa.
 */
import isBrowser from "@utils/isBrowser";

if (import.meta.env.DEV && isBrowser()) {
  const THEME_URL = "https://atmusbr.github.io/theme.json";
  const BACKGROUND_URL = "https://atmusbr.github.io/background-vehicle.jpg";
  const FAVICON_URL = "https://atmusbr.github.io/favicon.png";

  // 1) Stub do resource name (usado por fetchNui/registerTheme).
  if (typeof window.GetParentResourceName !== "function") {
    window.GetParentResourceName = () => "taximeter";
  }

  // --- Estado simulado do taxímetro ---
  const config = { Tariffs: [2.5, 3.0, 3.5, 4.0], ExtraPrice: 5 };
  const state = { Started: false, Distance: 0, Extras: 0, Tariff: 1 };
  let timer = null;

  const send = (Action, Payload) =>
    window.postMessage({ Action, Payload }, "*");

  const pushUpdate = () => send("Update", { ...state });

  const tick = () => {
    if (!state.Started) return;
    state.Distance = +(state.Distance + 0.2).toFixed(2);
    pushUpdate();
  };
  const startMeter = () => {
    if (timer) return;
    timer = setInterval(tick, 1000);
  };
  const stopMeter = () => {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };

  // 2) Intercepta as chamadas NUI (https://<resource>/<callback>).
  const realFetch = window.fetch.bind(window);
  let themeCache = null;

  const getTheme = async () => {
    if (themeCache) return themeCache;
    try {
      const res = await realFetch(THEME_URL);
      themeCache = await res.json();
    } catch (err) {
      console.warn("[mock] falha ao buscar theme.json, usando defaults", err);
      themeCache = {};
    }
    return themeCache;
  };

  const callbacks = {
    Theme: () => getTheme(),
    Config: () => config,
    Start: () => {
      state.Started = true;
      startMeter();
      pushUpdate();
      return {};
    },
    Stop: () => {
      state.Started = false;
      stopMeter();
      pushUpdate();
      return {};
    },
    Reset: () => {
      state.Started = false;
      state.Distance = 0;
      state.Extras = 0;
      stopMeter();
      pushUpdate();
      return {};
    },
    Tariff: (body) => {
      state.Tariff = body.Number ?? 1;
      pushUpdate();
      return {};
    },
    Extras: (body) => {
      if (body.Mode === "Add") state.Extras += config.ExtraPrice;
      else if (body.Mode === "Remove")
        state.Extras = Math.max(0, state.Extras - config.ExtraPrice);
      pushUpdate();
      return {};
    },
  };

  window.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : (input?.url ?? "");
    const match = /^https?:\/\/(?:taximeter|vrp|nui-fallback)\/(.+)$/.exec(url);
    if (!match) return realFetch(input, init);

    const method = match[1];
    let body = {};
    try {
      if (init?.body) body = JSON.parse(init.body);
    } catch {
      /* corpo não-JSON, ignora */
    }
    const handler = callbacks[method];
    const data = handler ? await handler(body) : {};
    return new Response(JSON.stringify(data ?? {}), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };

  // 3) Favicon + fundo (simula a cena do jogo atrás da NUI transparente).
  const applyAssets = () => {
    let icon = document.querySelector("link[rel~='icon']");
    if (!icon) {
      icon = document.createElement("link");
      icon.rel = "icon";
      document.head.appendChild(icon);
    }
    icon.href = FAVICON_URL;

    const s = document.body.style;
    s.backgroundImage = `url("${BACKGROUND_URL}")`;
    s.backgroundSize = "cover";
    s.backgroundPosition = "center";
    s.backgroundRepeat = "no-repeat";
  };
  if (document.body) applyAssets();
  else document.addEventListener("DOMContentLoaded", applyAssets);

  // 4) Helpers para testar pelo console (window.nui).
  window.nui = {
    send,
    display: (v = true) => send("Display", v),
    driver: (v = true) => send("Driver", v),
    focus: (v = true) => send("Focus", v),
    update: (patch = {}) => {
      Object.assign(state, patch);
      pushUpdate();
    },
  };

  const seed = () => {
    send("Display", true);
    send("Driver", true);
    send("Focus", false);
    pushUpdate();

    console.log(
      [
        "%c[mock] Helpers de teste (window.nui):",
        "  nui.display(true|false)              // mostra/esconde o HUD",
        "  nui.driver(true|false)               // modo motorista (controles)",
        "  nui.focus(true|false)                // foco (esconde a dica F3)",
        "  nui.update({ Distance: 10 })         // injeta estado no taxímetro",
        "  nui.send('Action', payload)          // evento NUI cru",
      ].join("\n"),
      "font-weight:bold",
    );
  };

  // Espera o mount/listeners (useNuiEvent registra no onMounted).
  setTimeout(seed, 50);
}
