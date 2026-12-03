<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
import { uploadImage, ApiError } from "@/api";

const props = defineProps<{
  modelValue: string | null;
}>();

const emit = defineEmits<{
  "update:modelValue": [value: string | null];
  transcript: [text: string];
}>();

interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  start(): void;
  stop(): void;
}

type RecognitionCtor = new () => Recognition;

const recording = ref(false);
const recognizing = ref(false);
const uploading = ref(false);
const error = ref("");
const speechSupported = ref(
  typeof window !== "undefined" &&
    Boolean(
      (window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition
    )
);

let recorder: MediaRecorder | null = null;
let stream: MediaStream | null = null;
let chunks: Blob[] = [];
let recognition: Recognition | null = null;

function stopStream() {
  stream?.getTracks().forEach((track) => track.stop());
  stream = null;
}

async function startRecording() {
  error.value = "";
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data);
    };
    recorder.onstop = async () => {
      recording.value = false;
      stopStream();
      const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
      if (blob.size < 500) {
        error.value = "录音太短，请重试";
        return;
      }
      uploading.value = true;
      try {
        const key = await uploadImage(blob, "audio");
        emit("update:modelValue", key);
      } catch (e) {
        error.value = e instanceof ApiError ? e.message : "录音上传失败";
      } finally {
        uploading.value = false;
      }
    };
    recorder.start();
    recording.value = true;
  } catch {
    error.value = "无法使用麦克风，请检查浏览器权限";
  }
}

function stopRecording() {
  recorder?.stop();
  recorder = null;
}

function startSpeech() {
  const ctor =
    (window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ||
    (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition;
  if (!ctor) {
    error.value = "当前浏览器不支持语音转文字，请用键盘输入";
    return;
  }
  error.value = "";
  recognition = new ctor();
  recognition.lang = "zh-CN";
  recognition.continuous = true;
  recognition.interimResults = false;
  recognition.onresult = (event) => {
    let text = "";
    for (let index = 0; index < event.results.length; index++) {
      text += event.results[index][0].transcript;
    }
    if (text.trim()) emit("transcript", text.trim());
  };
  recognition.onend = () => {
    recognizing.value = false;
  };
  recognition.onerror = () => {
    recognizing.value = false;
    error.value = "语音识别失败，请重试或手输";
  };
  recognition.start();
  recognizing.value = true;
}

function stopSpeech() {
  recognition?.stop();
  recognition = null;
  recognizing.value = false;
}

onBeforeUnmount(() => {
  stopRecording();
  stopSpeech();
  stopStream();
});
</script>

<template>
  <div class="audio-recorder">
    <div class="audio-actions">
      <button
        v-if="!recording"
        class="btn small"
        type="button"
        :disabled="uploading"
        @click="startRecording"
      >
        ● 录音
      </button>
      <button v-else class="btn small danger" type="button" @click="stopRecording">
        <span class="recording-dot" /> 停止录音
      </button>
      <button
        v-if="speechSupported"
        class="btn small"
        type="button"
        :class="{ active: recognizing }"
        @click="recognizing ? stopSpeech() : startSpeech()"
      >
        {{ recognizing ? "停止转写" : "语音转文字" }}
      </button>
      <button
        v-if="props.modelValue"
        class="btn ghost small"
        type="button"
        @click="emit('update:modelValue', null)"
      >
        删除录音
      </button>
      <span v-if="uploading" class="muted small">上传中…</span>
    </div>
    <audio v-if="props.modelValue" class="audio-player" :src="`/files/${props.modelValue}`" controls />
    <p v-if="error" class="error">{{ error }}</p>
  </div>
</template>
