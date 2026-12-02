import { createRouter, createWebHistory } from "vue-router";
import { useAuthStore } from "@/stores/auth";

export const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: "/login",
      name: "login",
      component: () => import("@/pages/LoginPage.vue"),
      meta: { public: true }
    },
    { path: "/", name: "questions", component: () => import("@/pages/QuestionListPage.vue") },
    {
      path: "/questions/new",
      name: "question-new",
      component: () => import("@/pages/QuestionNewPage.vue")
    },
    {
      path: "/captures",
      name: "captures",
      component: () => import("@/pages/CaptureListPage.vue")
    },
    {
      path: "/captures/new",
      name: "capture-new",
      component: () => import("@/pages/CaptureNewPage.vue")
    },
    {
      path: "/captures/:id",
      name: "capture-review",
      component: () => import("@/pages/CaptureReviewPage.vue")
    },
    {
      path: "/questions/:id",
      name: "question-detail",
      component: () => import("@/pages/QuestionDetailPage.vue")
    },
    { path: "/stats", name: "stats", component: () => import("@/pages/StatsPage.vue") },
    { path: "/review", name: "review", component: () => import("@/pages/ReviewPage.vue") },
    {
      path: "/practice/:id",
      name: "practice",
      component: () => import("@/pages/PracticePage.vue")
    },
    {
      path: "/questions/:id/variants",
      name: "variants",
      component: () => import("@/pages/VariantsPage.vue")
    },
    { path: "/me", name: "me", component: () => import("@/pages/SettingsPage.vue") },
    { path: "/settings", redirect: "/me" }
  ]
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();
  if (!auth.loaded) await auth.fetchMe();
  if (to.meta.public) return true;
  if (!auth.user) {
    return { path: "/login", query: { next: to.fullPath } };
  }
  return true;
});
