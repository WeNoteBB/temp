import { defineStore } from "pinia";
import { computed, ref } from "vue";

export type ThemeMode = "system" | "light" | "dark";

const STORAGE_KEY = "cb-theme";

function readMode(): ThemeMode {
  const value = localStorage.getItem(STORAGE_KEY);
  return value === "light" || value === "dark" || value === "system" ? value : "system";
}

export const useThemeStore = defineStore("theme", () => {
  const mode = ref<ThemeMode>(readMode());
  const systemDark = ref(window.matchMedia("(prefers-color-scheme: dark)").matches);

  const resolved = computed<"light" | "dark">(() => {
    if (mode.value === "system") return systemDark.value ? "dark" : "light";
    return mode.value;
  });

  function apply() {
    document.documentElement.dataset.theme = resolved.value;
    document.documentElement.dataset.themeMode = mode.value;
    document.documentElement.style.colorScheme = resolved.value;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", resolved.value === "dark" ? "#0d1117" : "#f6f7fb");
  }

  function setMode(next: ThemeMode) {
    mode.value = next;
    localStorage.setItem(STORAGE_KEY, next);
    apply();
  }

  function cycle() {
    setMode(mode.value === "system" ? "light" : mode.value === "light" ? "dark" : "system");
  }

  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (event) => {
    systemDark.value = event.matches;
    if (mode.value === "system") apply();
  });

  apply();

  return { mode, resolved, setMode, cycle, apply };
});
