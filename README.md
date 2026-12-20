# Elham Jemal portfolio + assistant

A responsive portfolio built from the supplied Figma export, with the uploaded portrait and a server-side AI assistant. The app uses vanilla JavaScript modules and one Express server for the API and static frontend.

## Run locally

Requirements: Node.js 20.11 or newer and npm.

1. Open a terminal in this directory.
2. Install dependencies with npm install.
3. Copy .env.example to .env.
4. Start the app with npm run dev.
5. Visit http://localhost:3000 or http://127.0.0.1:3000.

The assistant works without an API key. It uses the deterministic local responder until OPENAI_API_KEY is set. Keep .env local; it is ignored by git.

For a production process, use npm start. Run npm test for the focused API and assistant tests, npm run lint for ESLint, and npm run format to format the project.

## If the page does not open

- **Do not double-click index.html.** The page loads its data from the Node server, so it only works at http://localhost:3000 after you run npm run dev. Opening the file directly shows a notice with these steps.
- **Run npm install first** (once), and use Node.js 20.11 or newer. The start commands check both and tell you what is missing.
- **Delete any node_modules folder that came inside a zip** and run npm install again. Zipping can strip permissions and platform-specific files.
- **Port already in use?** Start on another port: PORT=3001 npm run dev, then open http://localhost:3001.
- **Blank or unstyled page in Safari or after an earlier run?** Older builds sent HTTPS-only headers on localhost. They are now sent only when NODE_ENV=production. If your browser still remembers the old behavior, clear the site data for localhost or try a private window.
- Fonts come from Google Fonts. Offline, the page still works and uses fallback fonts.

## Environment

| Variable                | Default                                 | Purpose                                                                                                                          |
| ----------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| PORT                    | 3000                                    | HTTP port; the host can set this at deploy time.                                                                                 |
| NODE_ENV                | development                             | Runtime mode.                                                                                                                    |
| ALLOWED_ORIGIN          | localhost and 127.0.0.1 on the app port | Comma-separated CORS allowlist. Development always permits both local hostnames; set the single public app origin when deployed. |
| TRUST_PROXY             | 0                                       | Set to 1 when one trusted reverse proxy sits in front of the app.                                                                |
| AI_PROVIDER             | openai                                  | Provider adapter selection.                                                                                                      |
| OPENAI_API_KEY          | blank                                   | Server-only key. A blank key uses the local fallback.                                                                            |
| OPENAI_MODEL            | gpt-6-luna                              | OpenAI model ID; change it if your account uses a different supported model.                                                     |
| OPENAI_BASE_URL         | https://api.openai.com/v1               | OpenAI-compatible Responses API base URL.                                                                                        |
| AI_TIMEOUT_MS           | 25000                                   | Provider request timeout.                                                                                                        |
| IP_RATE_LIMIT           | 20                                      | Chat requests per IP in the rate window.                                                                                         |
| SESSION_RATE_LIMIT      | 8                                       | Chat requests per session in the rate window.                                                                                    |
| RATE_WINDOW_MS          | 900000                                  | Rate-limit window, in milliseconds.                                                                                              |
| MAX_MESSAGE_LENGTH      | 2000                                    | Maximum characters per chat message.                                                                                             |
| MAX_CONVERSATION_LENGTH | 12                                      | Maximum messages accepted by the chat endpoint.                                                                                  |

The OpenAI adapter uses the Responses API with streaming and function tools. The model is configurable; see the [Responses API streaming guide](https://developers.openai.com/api/docs/guides/streaming-responses) and [function calling guide](https://developers.openai.com/api/docs/guides/function-calling).

## Architecture

    public/
      css/app.css             Design tokens, responsive layout, theme, and motion.
      images/elham-jemal.jpg  Portrait supplied with the assignment.
      js/app.js               Theme, responsive reveal, tilt, magnetic controls, modal.
      js/chat.js              SSE client, session history, chat states, and rich cards.
      js/dom.js               Safe DOM helpers and lightweight Markdown rendering.
      js/profile.js           Profile page rendering from the profile API.
      js/theme-init.js        Applies stored/system theme before the first paint.
    server/
      app.js                  Security middleware, API, static frontend, error handling.
      config.js               Environment configuration.
      data.js                 Startup loading and schema checks for knowledge files.
      routes/chat.js          Validation, per-IP/session limits, SSE orchestration.
      services/fallback-responder.js
      services/prompt.js      Builds the system instructions from current knowledge.
      services/providers/openai.js
      services/tools.js       Contact, skills, and project function implementations.
    data/
      profile.json            Exact display copy and project data from the Figma export.
      knowledge.json          Structured facts extracted from the resume.
      knowledge.md            Narrative resume knowledge for the assistant.
    tests/                    Fast endpoint, rate-limit, fallback, and tool tests.

The assistant sends only the most recent eight messages to the provider. The endpoint accepts at most twelve messages and caps each message at 2,000 characters by default. User input is validated as plain text and is never interpreted as HTML. The frontend renders links, bold text, and lists with DOM nodes and validates link protocols.

Provider secrets stay on the server. Provider errors are logged as event names and request metadata without prompt text, keys, or internal exception details. When the provider is unavailable or not configured, the local responder answers from the loaded knowledge files.

Rate limits use an in-process store so the project runs without additional services. When deploying multiple server replicas, use a shared rate-limit store or route a given visitor consistently to one replica. Set TRUST_PROXY=1 only when the hosting proxy is configured to overwrite forwarded IP headers.

## API reference

### GET /api/health

Returns a no-store health response, for example:

    {"status":"ok","assistant":"fallback"}

### GET /api/profile

Returns the public profile object used to render the page. The response is cached for five minutes.

### GET /api/projects

Returns the project list. Cached for five minutes.

### GET /api/projects/:id

Returns one project by ID (deepscope, creatoros, or conversa) or a 404 JSON error. Cached for five minutes when present.

### POST /api/chat

Request body:

    {
      "messages": [
        {"role":"user","content":"Tell me about DeepScope"}
      ],
      "sessionId":"a-session-id"
    }

The endpoint validates roles, message size, conversation size, session ID, and total request size. It responds as Server-Sent Events. The event stream uses JSON data with these event names:

| Event   | Payload                                                                  | Use                                               |
| ------- | ------------------------------------------------------------------------ | ------------------------------------------------- |
| status  | {"status":"thinking"}                                                    | Request started.                                  |
| token   | {"text":"..."}                                                           | Progressive assistant text.                       |
| card    | {"type":"project","project":{...}} or {"type":"contact","contact":{...}} | Structured contact/project data.                  |
| replace | {"text":"..."}                                                           | Replaces partial provider text when falling back. |
| error   | {"error":"timeout","message":"..."}                                      | Friendly interruption state.                      |
| done    | {"mode":"openai"} or {"mode":"fallback"}                                 | Completed response.                               |

A rate limit returns HTTP 429 JSON with error: rate_limited and retryAfterSeconds. The assistant can call get_contact_info(), list_projects(), get_project_details(id), and get_skills(); tool results come from the structured data files.

## Updating profile and assistant knowledge

- Edit data/profile.json to change public copy, skills, contact display fields, project cards, and project links.
- Edit data/knowledge.json for structured resume facts such as contact phone, full skill groups, experience, education, and project details.
- Edit data/knowledge.md for narrative facts and longer context.
- Restart the server. Startup validates the JSON files and uses them to build the provider instructions for each request.

Keep profile display copy and assistant knowledge aligned. profile.json is the source used on the page. The assistant receives both structured profile data and resume knowledge, with profile fields taking precedence for public page details.

## Design and motion

The design tokens in public/css/app.css are based on the Figma export: the warm ivory surface (#FCF9F5), near-black ink (#1C1C1A), olive primary (#333927), sage container (#4A503D), the dark palette, 4/8/12/16/24px radii, 4–32px gutters, and Playfair Display / Raleway / Source Code Pro type. The CSS maps light and dark token sets to semantic custom properties.

The page keeps the Figma’s max-width editorial layout, arched portrait, metrics strip, selected project cards, tool grid, engineering process, olive contact band, and footer. The theme follows the OS on first visit, then persists the visitor’s choice. The toggle uses View Transitions when supported and a scaled circular overlay otherwise.

Motion uses one easing curve (cubic-bezier(0.22, 1, 0.36, 1)) with 180ms control feedback, 300ms card hover, and 550–760ms entrances. The portrait tilts and shows glare only with a fine pointer. Reduced-motion preferences disable the entrance and ambient loops while keeping all controls and content available.

## Assumptions and source notes

- The design ZIP supplied HTML exports rather than separate screenshot files. I used its desktop, expanded-chat, and mobile layouts, copy, palette, and interaction text as the visual source.
- The three hero chips use the first three technologies in the Figma skill list: FastAPI, TypeScript, and Next.js. The full skill set remains in the Tools & Technologies section.
- The supplied photo replaces the export’s external hero portrait and is reused with a second crop in the About section.
- The resume headline reads “Full-Stack Engineer | Web Applications & AI Automation”; the Figma’s display role reads “Full-Stack Engineer & AI Automation”. The page follows the Figma wording. The detailed resume title “AI-Powered Document Research Platform” differs from the Figma’s “AI Document Research Platform”; the page follows the Figma wording.
- Set OPENAI_API_KEY to enable the hosted model. Until then, the chat uses the local knowledge fallback.

## Deployment

### Docker

Build and run:

    docker build -t elham-portfolio .
    docker run --rm -p 3000:3000 --env-file .env elham-portfolio

The image runs on Node 22 Alpine and serves the frontend and API from the same process.

### Railway or Render

1. Create a web service from this directory and select the included Dockerfile (or use a Node service with npm install and npm start).
2. Configure ALLOWED_ORIGIN to the deployed HTTPS origin and set TRUST_PROXY=1 if the platform uses a reverse proxy.
3. Add OPENAI_API_KEY and optionally OPENAI_MODEL. Without a key, the fallback is still available.
4. Use the platform-provided PORT. Check /api/health after deployment.

Do not commit .env, API keys, or provider logs containing user text.
