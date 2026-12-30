
import { pipeline, env } from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1";

env.allowRemoteModels = true;
env.allowLocalModels = false;
env.useBrowserCache = true;

// Compact, instruction-tuned model.
// The model is downloaded only when the player first asks a question.
const MODEL_ID = "HuggingFaceTB/SmolLM2-360M-Instruct";

export function createLocalAdviser({ onStatus = () => {} } = {}) {
  let generator = null;
  let loadingPromise = null;
  let history = [];
  let unavailable = false;

  function status(message) {
    onStatus(message);
  }

  async function canRunSafely() {
    // WebGPU is required. We deliberately do not run a large model
    // on CPU because that can make weaker devices unresponsive.
    if (!navigator.gpu) return false;

    const memory = navigator.deviceMemory;
    const cores = navigator.hardwareConcurrency || 0;
    const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

    // Conservative safeguards.
    if (memory && memory < 6) return false;
    if (cores && cores < 4) return false;

    // On mobile, require a reported memory value before loading.
    // This avoids guessing whether the phone has enough RAM.
    if (isMobile && (!memory || memory < 6)) return false;

    try {
      const adapter = await navigator.gpu.requestAdapter({
        powerPreference: "low-power"
      });

      return !!adapter;
    } catch {
      return false;
    }
  }

  async function loadModel() {
    if (generator) return generator;
    if (unavailable) return null;
    if (loadingPromise) return loadingPromise;

    loadingPromise = (async () => {
      try {
        status("Checking device compatibility...");

        const compatible = await canRunSafely();

        if (!compatible) {
          unavailable = true;
          status("Fallback adviser — local AI is not suitable for this device");
          return null;
        }

        status("Downloading local AI model. This is only needed once...");

        generator = await pipeline(
          "text-generation",
          MODEL_ID,
          {
            device: "webgpu",
            dtype: "q4f16",

            progress_callback: (progress) => {
              if (progress.status === "progress") {
                const amount = Number(progress.progress);

                if (Number.isFinite(amount)) {
                  status(
                    `Downloading local AI: ${Math.round(amount)}%`
                  );
                }
              } else if (progress.status === "done") {
                status("Preparing local AI...");
              }
            }
          }
        );

        status("Local AI ready");
        return generator;

      } catch (error) {
        console.warn("WORLDSTATE local AI unavailable:", error);

        generator = null;
        unavailable = true;

        status("Fallback adviser — local AI could not start");
        return null;
      } finally {
        loadingPromise = null;
      }
    })();

    return loadingPromise;
  }

  async function ask(message, gameContext) {
    const model = await loadModel();

    if (!model) return null;

    const systemMessage = `
You are WORLDSTATE, an adviser inside a political and economic
simulation game.

Give practical, balanced advice to the player acting as head of
government.

Use the supplied game statistics. Do not invent statistics,
events, policies, or diplomatic relationships.

Explain likely economic, political, social and diplomatic trade-offs.
Distinguish uncertainty from certainty.

Keep answers concise and understandable.
Do not claim that you can change the game. The game engine controls
all simulation outcomes.

CURRENT GAME INFORMATION:
${JSON.stringify(gameContext)}
`;

    const messages = [
      { role: "system", content: systemMessage },
      ...history.slice(-4),
      { role: "user", content: message.slice(0, 1000) }
    ];

    try {
      status("Local AI is thinking...");

      const result = await model(messages, {
        max_new_tokens: 120,
        do_sample: true,
        temperature: 0.65,
        repetition_penalty: 1.1
      });

      const generated = result?.[0]?.generated_text;

      const reply = Array.isArray(generated)
        ? generated[generated.length - 1]?.content
        : generated;

      if (!reply || typeof reply !== "string") {
        throw new Error("The model returned an empty response.");
      }

      history.push(
        { role: "user", content: message.slice(0, 1000) },
        { role: "assistant", content: reply }
      );

      history = history.slice(-8);

      status("Local AI active");
      return reply.trim();

    } catch (error) {
      console.warn("WORLDSTATE generation failed:", error);

      generator = null;
      unavailable = true;

      status("Fallback adviser — local AI stopped");
      return null;
    }
  }

  return {
    ask,

    resetConversation() {
      history = [];
    }
  };
}
