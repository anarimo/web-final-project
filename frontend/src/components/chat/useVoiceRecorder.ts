"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function pickVoiceMimeType(): string {
  if (typeof MediaRecorder === "undefined") return "";
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

export function extForVoiceMime(mime: string): string {
  const m = (mime || "").toLowerCase();
  if (m.includes("mp4") || m.includes("mpeg")) return "m4a";
  if (m.includes("ogg")) return "ogg";
  return "webm";
}

export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const cancelledRef = useRef(false);

  const stopStream = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => {
    if (!isRecording) {
      setElapsedSec(0);
      return;
    }
    const t0 = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - t0) / 1000));
    }, 300);
    return () => clearInterval(id);
  }, [isRecording]);

  const start = useCallback(async () => {
    setError(null);
    cancelledRef.current = false;
    chunksRef.current = [];
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Запись голоса не поддерживается в этом браузере.");
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setError("Нет доступа к микрофону. Разрешите доступ в настройках браузера.");
      return;
    }
    streamRef.current = stream;
    const mime = pickVoiceMimeType();
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    recorderRef.current = rec;
    rec.ondataavailable = (e) => {
      if (e.data.size) chunksRef.current.push(e.data);
    };
    rec.start(200);
    setIsRecording(true);
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    const rec = recorderRef.current;
    if (!rec || rec.state === "inactive") {
      setIsRecording(false);
      stopStream();
      recorderRef.current = null;
      chunksRef.current = [];
      return;
    }
    rec.onstop = () => {
      chunksRef.current = [];
      recorderRef.current = null;
      setIsRecording(false);
      stopStream();
    };
    rec.stop();
  }, [stopStream]);

  const stop = useCallback((): Promise<Blob | null> => {
    return new Promise((resolve) => {
      cancelledRef.current = false;
      const rec = recorderRef.current;
      if (!rec || rec.state === "inactive") {
        setIsRecording(false);
        stopStream();
        recorderRef.current = null;
        resolve(null);
        return;
      }
      rec.onstop = () => {
        const mimeType = rec.mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mimeType });
        chunksRef.current = [];
        recorderRef.current = null;
        setIsRecording(false);
        stopStream();
        resolve(blob.size ? blob : null);
      };
      rec.stop();
    });
  }, [stopStream]);

  return { isRecording, elapsedSec, error, setError, start, stop, cancel };
}
