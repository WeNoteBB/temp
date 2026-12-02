<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const isPublic = computed(() => route.meta.public === true);

async function logout() {
  await auth.logout();
  router.push("/login");
}
</script>

<template>
  <router-view v-if="isPublic" />
  <div v-else class="app-shell">
    <header class="topbar">
      <router-link class="brand" to="/">错题本</router-link>
      <nav class="main-nav">
        <router-link to="/">错题本</router-link>
        <router-link to="/captures/new">拍题</router-link>
        <router-link to="/review">复习</router-link>
        <router-link to="/stats">统计</router-link>
        <router-link to="/settings">设置</router-link>
      </nav>
      <div class="user-box">
        <span>{{ auth.user?.phone }}</span>
        <button class="btn ghost small" type="button" @click="logout">退出</button>
      </div>
    </header>
    <main class="page">
      <router-view />
    </main>
  </div>
</template>
