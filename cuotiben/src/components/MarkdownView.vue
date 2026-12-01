<script setup lang="ts">
import { computed } from "vue";
import MarkdownIt from "markdown-it";
import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";

const props = defineProps<{ source: string }>();
const md = new MarkdownIt({ html: false, linkify: true, breaks: true });

function renderMath(source: string) {
  const formulas: Array<{ token: string; html: string }> = [];
  let index = 0;
  const stash = (tex: string, displayMode: boolean) => {
    const token = `@@KATEX_${index++}@@`;
    try {
      formulas.push({
        token,
        html: katex.renderToString(tex.trim(), { displayMode, throwOnError: false })
      });
    } catch {
      formulas.push({ token, html: tex });
    }
    return token;
  };

  let text = source ?? "";
  text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_match, tex) => stash(tex, true));
  text = text.replace(/\$([^$\n]+?)\$/g, (_match, tex) => stash(tex, false));

  let html = DOMPurify.sanitize(md.render(text));
  for (const formula of formulas) {
    html = html.split(formula.token).join(formula.html);
  }
  return html;
}

const html = computed(() => renderMath(props.source));
</script>

<template>
  <div class="markdown" v-html="html" />
</template>
