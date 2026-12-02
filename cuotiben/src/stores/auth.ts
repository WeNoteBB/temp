import { defineStore } from "pinia";
import type { User } from "@shared/types";
import { api } from "@/api";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    user: null as User | null,
    loaded: false
  }),
  actions: {
    async fetchMe() {
      try {
        this.user = await api.get<User>("/me");
      } catch {
        this.user = null;
      } finally {
        this.loaded = true;
      }
    },
    async login(phone: string, password: string) {
      this.user = await api.post<User>("/auth/login", { phone, password });
      this.loaded = true;
    },
    async logout() {
      try {
        await api.post("/auth/logout");
      } finally {
        this.user = null;
      }
    }
  }
});
