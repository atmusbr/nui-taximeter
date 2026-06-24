<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { useDraggable, useElementBounding, useWindowSize } from "@vueuse/core";
import fetchNui from "@utils/fetchNui";
import registerTheme from "@utils/registerTheme";
import { theme } from "@stores/theme";
import { useNuiEvent } from "@composables/useNuiEvent";
import Plus from "@icons/Plus.vue";
import Minus from "@icons/Minus.vue";

const POSITION_KEY = "taximeter-position";

// Estado vindo do client.
const display = ref(false);
const focus = ref(false);
const driver = ref(false);
const started = ref(false);
const distance = ref(0);
const extras = ref(0);
const tariff = ref(1);

// Config (callback "Config").
const tariffs = ref([]);
const extraPrice = ref(0);

const grayscale = computed(() => theme.value.grayscale ?? false);
const tariffClamp = computed(() =>
  [1, 2, 3, 4].includes(tariff.value) ? tariff.value : 1,
);
const total = computed(
  () =>
    distance.value * (tariffs.value[tariffClamp.value - 1] ?? 1) + extras.value,
);

const format = (value) => value.toFixed(2).replace(".", ",");

function changeExtras(mode) {
  fetchNui("Extras", { Mode: mode });
}

function setTariff(number) {
  fetchNui("Tariff", { Number: number });
}

// --- Arraste do HUD ---
const draggableRef = ref(null);
const handleRef = ref(null);
const { width: winW, height: winH } = useWindowSize();
const { width: elW, height: elH } = useElementBounding(draggableRef);

const position = ref(loadPosition());

function loadPosition() {
  try {
    const saved = localStorage.getItem(POSITION_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (typeof parsed.x === "number" && typeof parsed.y === "number") {
        return parsed;
      }
    }
  } catch {
    /* ignora JSON inválido */
  }
  return {
    x: (window.innerWidth - 480) / 2,
    y: window.innerHeight - 192 - 64,
  };
}

const clamp = (value, max) => Math.min(Math.max(value, 0), max);

useDraggable(draggableRef, {
  handle: handleRef,
  onMove: ({ x, y }) => {
    const w = elW.value || 480;
    const h = elH.value || 192;
    position.value.x = clamp(x, winW.value - w);
    position.value.y = clamp(y, winH.value - h);
    localStorage.setItem(POSITION_KEY, JSON.stringify(position.value));
  },
});

// Mantém o HUD dentro da viewport ao redimensionar.
watch([winW, winH, elW, elH], () => {
  if (!elW.value || !elH.value) return;
  position.value.x = clamp(position.value.x, winW.value - elW.value);
  position.value.y = clamp(position.value.y, winH.value - elH.value);
});

// --- Eventos NUI ---
useNuiEvent("Display", (value) => (display.value = value));
useNuiEvent("Driver", (value) => (driver.value = value));
useNuiEvent("Focus", (value) => (focus.value = value));
useNuiEvent("Update", ({ Started, Distance, Extras, Tariff }) => {
  started.value = Started;
  distance.value = Distance;
  extras.value = Extras;
  tariff.value = Tariff;
});

onMounted(async () => {
  await registerTheme({
    main: {
      rgb: true,
      fromTo: true,
      hover: true,
      grayscaleCheck: true,
      default: "#5865f2",
    },
    mainText: { rgb: true, default: "#ffffff" },
  });

  fetchNui("Config").then((config) => {
    if (!config) return;
    tariffs.value = [
      config.Tariffs[0] ?? 1,
      config.Tariffs[1] ?? 2,
      config.Tariffs[2] ?? 3,
      config.Tariffs[3] ?? 4,
    ];
    extraPrice.value = config.ExtraPrice ?? 1;
  });
});
</script>

<template>
  <Transition name="zoom">
    <div
      v-if="display"
      ref="draggableRef"
      :class="[
        'absolute w-[30rem] bg-default rounded-lg px-4 pb-4 pt-8 grid gap-2 overflow-hidden',
        driver ? 'grid-cols-5 h-48' : 'grid-cols-4 h-40',
      ]"
      :style="{ left: `${position.x}px`, top: `${position.y}px` }"
    >
      <!-- Dica de interação -->
      <Transition name="fade">
        <div
          v-if="driver && !focus"
          :class="[
            'absolute top-0 right-0 h-4 px-2.5 text-xs z-10 pointer-events-none',
            grayscale ? 'bg-white text-from' : 'bg-main text-mainText',
          ]"
        >
          Pressione <strong>F3</strong> para interagir
        </div>
      </Transition>

      <!-- Alça de arraste -->
      <div
        ref="handleRef"
        :class="[
          'absolute top-0 left-0 w-full h-4',
          grayscale ? 'stripped-grayscale' : 'stripped',
        ]"
      ></div>

      <!-- Ajuste de extras (driver) -->
      <div class="flex items-stretch gap-2 pt-5">
        <template v-if="driver">
          <button
            class="flex-1 bg-white/10 rounded-md text-xs py-1 px-2 font-semibold transition-colors hover:bg-white/20 flex items-center justify-center"
            @click="changeExtras('Remove')"
          >
            <Minus class="w-3 h-3 min-w-3" />
          </button>
          <button
            class="flex-1 bg-white/10 rounded-md text-xs py-1 px-2 font-semibold transition-colors hover:bg-white/20 flex items-center justify-center"
            @click="changeExtras('Add')"
          >
            <Plus class="w-3 h-3 min-w-3" />
          </button>
        </template>
      </div>

      <!-- EXTRAS -->
      <div class="flex flex-col">
        <p class="text-xs text-center font-semibold h-5">EXTRAS</p>
        <div
          :class="[
            'flex-1 rounded-md font-digital flex items-center justify-center text-xl border overflow-hidden',
            grayscale
              ? 'bg-white/20 border-white/30'
              : 'bg-main/20 border-main/75',
          ]"
        >
          {{ format(extras) }}
        </div>
      </div>

      <!-- TOTAL -->
      <div class="col-span-2 row-span-2 flex flex-col">
        <p class="text-xs text-center font-semibold h-5">TOTAL</p>
        <div
          :class="[
            'flex-1 rounded-md font-digital flex items-center justify-center text-4xl border overflow-hidden',
            grayscale
              ? 'bg-white/20 border-white/30'
              : 'bg-main/20 border-main/75',
          ]"
        >
          {{ format(total) }}
        </div>
      </div>

      <!-- Controles (driver) -->
      <div v-if="driver" class="flex flex-col gap-2 row-span-3 pt-5">
        <button
          class="flex-1 bg-white/20 rounded-md text-xs py-1 px-2 font-semibold transition-colors hover:bg-white/30 disabled:opacity-50 disabled:hover:bg-white/20 disabled:cursor-not-allowed"
          :disabled="started"
          @click="!started && fetchNui('Start')"
        >
          {{ total > 0 ? "Continuar" : "Iniciar" }}
        </button>
        <button
          class="flex-1 bg-white/20 rounded-md text-xs py-1 px-2 font-semibold transition-colors hover:bg-white/30 disabled:opacity-50 disabled:hover:bg-white/20 disabled:cursor-not-allowed"
          :disabled="!started"
          @click="started && fetchNui('Stop')"
        >
          Parar
        </button>
        <button
          class="flex-1 bg-white/20 rounded-md text-xs py-1 px-2 font-semibold transition-colors hover:bg-white/30 disabled:opacity-50 disabled:hover:bg-white/20 disabled:cursor-not-allowed"
          :disabled="started || total <= 0"
          @click="!started && total > 0 && fetchNui('Reset')"
        >
          Reiniciar
        </button>
      </div>

      <!-- DISTÂNCIA -->
      <div class="flex flex-col">
        <p class="text-xs text-center font-semibold h-5">DISTÂNCIA</p>
        <div
          :class="[
            'flex-1 rounded-md font-digital flex items-center justify-center text-xl border overflow-hidden',
            grayscale
              ? 'bg-white/20 border-white/30'
              : 'bg-main/20 border-main/75',
          ]"
        >
          {{ format(distance) }}
        </div>
      </div>

      <!-- TARIFA -->
      <div class="flex flex-col">
        <p class="text-xs text-center font-semibold h-5">TARIFA</p>
        <div
          :class="[
            'flex-1 rounded-md font-digital flex items-center justify-center text-xl border overflow-hidden',
            grayscale
              ? 'bg-white/20 border-white/30'
              : 'bg-main/20 border-main/75',
          ]"
        >
          {{ tariffClamp }}
        </div>
      </div>

      <!-- Seletor de tarifa (driver) -->
      <template v-if="driver">
        <button
          v-for="n in 4"
          :key="n"
          :class="[
            'rounded-md text-xs py-1 px-2 font-semibold transition-colors border',
            tariffClamp === n
              ? 'bg-white/20 border-white/30'
              : 'bg-white/10 hover:bg-white/20 border-transparent',
          ]"
          @click="setTariff(n)"
        >
          T{{ n }}
        </button>
      </template>
    </div>
  </Transition>
</template>
