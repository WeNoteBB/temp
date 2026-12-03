<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import { useThemeStore } from "@/stores/theme";

const route = useRoute();
const theme = useThemeStore();
const isPublic = computed(() => route.meta.public === true);
const themeIcon = computed(() => (theme.resolved === "dark" ? "☾" : "☀"));
</script>

<template>
  <router-view v-if="isPublic" />
  <div v-else class="app-shell">
    <header class="topbar">
      <router-link class="brand" to="/">错题本</router-link>
      <nav class="main-nav">
        <router-link to="/">错题本</router-link>
        <router-link to="/me">我的</router-link>
      </nav>
      <div class="user-box">
        <button
          class="btn ghost small icon-btn"
          type="button"
          :aria-label="`切换主题，当前${theme.resolved === 'dark' ? '深色' : '浅色'}`"
          @click="theme.cycle"
        >
          {{ themeIcon }}
        </button>
      </div>
    </header>
    <main class="page">
      <router-view />
    </main>
  </div>
</template>
