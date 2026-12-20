# RetroStudio Pro Dev

Describe a script in plain English, get a **verified** RetroStudio import string.

1. Pick a provider (ChatGPT/OpenAI, Gemini, Groq, OpenRouter, or any OpenAI-compatible URL), paste your key, click **Load models**, pick one.
2. Type what you want. Click **Build**.
3. The AI writes Luau, the real Rust VisualSource compiler (WASM) converts it, and any `GAP`/`UNSUPPORTED` line is sent back to the AI until it compiles clean. You get the import string, plus a lossless round-trip check.

Keys live only in your browser and are sent per request to the provider you chose. Nothing is stored server-side.

## Extras
- **Edit existing scripts**: paste an import string, the AI decodes and modifies it.
- **Web research**: tick the box and the AI can search/read pages before coding (uses the VM if connected).
- **AI's own VM**: the app creates a Docker web service on your Render account from `retro-ai-vm` (free plan, headless Chrome, live view). It will never create a paid plan unless you confirm.
- **Engine tools**: decode any import string to Luau, or convert Luau yourself.

## Run
```
npm install
npm start      # http://localhost:3000
```
Deploy on Render as a Node web service (build `npm install`, start `npm start`).

## Limits (honest)
- Import strings are capped at 16,384 characters (about 120-150 blocks). Bigger requests are split into several scripts.
- "Builds" are scripts that create Parts with `Instance.new`. There is no public format for RetroStudio models or maps.
- The free VM has 512 MB RAM: heavy pages can time out, and sites behind Cloudflare may block it.
- A full live desktop needs a paid 2 GB Render plan.
