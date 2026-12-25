/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the voice service that serves Leonardo's approved voice. */
  readonly VITE_LEONARDO_TTS_ENDPOINT?: string;
  /**
   * URL opcional al modelo `.onnx` de la voz argentina neuronal
   * (`es_AR-daniela-high`, Piper/ONNX). Sin esta variable se usa la URL
   * pública por defecto de `rhasspy/piper-voices` en Hugging Face
   * (ver `DEFAULT_ES_AR_VOICE_URL` en `voiceEngine.ts`).
   */
  readonly VITE_PIPER_ES_AR_VOICE_URL?: string;
  /**
   * URL opcional a la configuración `.onnx.json` correspondiente. Sin esta
   * variable se usa la URL pública por defecto equivalente.
   */
  readonly VITE_PIPER_ES_AR_VOICE_CONFIG_URL?: string;
  /**
   * Base URL opcional del servicio remoto de voz argentina (`POST /v1/tts`).
   * Vacío por defecto en local. El build de Pages usa
   * https://pausa-mia-voz-ar.fly.dev. Sólo se usa tras consentimiento explícito
   * en la UI (visible en es-AR si el endpoint está configurado; sin endpoint,
   * el aviso aparece sólo cuando Piper local no está disponible o falla).
   */
  readonly VITE_ARGENTINE_TTS_ENDPOINT?: string;
  /** Con 'true' la web muestra el paquete de pausas (docs/PAQUETE.md). */
  readonly VITE_PACKS_ENABLED?: string;
  /**
   * Carpeta con el modelo que revisa el sentido de lo escrito, en el dispositivo
   * (ver `docs/MODELO_DE_SENTIDO.md`). Vacío por defecto: apagado.
   */
  readonly VITE_MEANING_MODEL_URL?: string;
  /** Con 'true', el modelo sólo corre con `?probar-ayuda` en la dirección. */
  readonly VITE_MEANING_MODEL_ONLY_TESTS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
