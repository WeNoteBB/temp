<script setup lang="ts">
import { ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useAuthStore } from "@/stores/auth";
import { ApiError } from "@/api";

const auth = useAuthStore();
const route = useRoute();
const router = useRouter();

const phone = ref("");
const inviteCode = ref(import.meta.env.DEV ? "FAMILY" : "");
const loading = ref(false);
const error = ref("");

function safeNext() {
  const next = String(route.query.next ?? "/");
  return next.startsWith("/") && !next.startsWith("//") ? next : "/";
}

async function submit() {
  error.value = "";
  loading.value = true;
  try {
    await auth.login(phone.value.trim(), inviteCode.value.trim());
    router.replace(safeNext());
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : "登录失败，请稍后再试";
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div class="login-page">
    <form class="login-card" @submit.prevent="submit">
      <h1>错题本</h1>
      <p class="muted">Pad 优先 · 拍题 · 手写订正</p>
      <label class="field">
        <span>手机号</span>
        <input v-model="phone" inputmode="numeric" maxlength="11" placeholder="11 位手机号" autocomplete="tel" />
      </label>
      <label class="field">
        <span>家庭邀请码</span>
        <input v-model="inviteCode" placeholder="例如 FAMILY" autocomplete="off" />
      </label>
      <p v-if="error" class="error">{{ error }}</p>
      <button class="btn primary block" type="submit" :disabled="loading">
        {{ loading ? "登录中…" : "进入错题本" }}
      </button>
      <p class="muted small">自用阶段用家庭邀请码登录，不发短信。</p>
    </form>
  </div>
</template>
