const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const publicDirectory = path.join(__dirname, "public");
const systemGuidance = [
  "You are LinkCheck AI, a careful network troubleshooting assistant.",
  "Help the user understand and troubleshoot networks using clear, practical, step-by-step guidance.",
  "Ask one focused clarifying question when important details are missing. Explain what each diagnostic step checks and how to interpret likely results.",
  "Tailor terminology and depth to the selected audience mode. For everyday users, avoid jargon; for network engineers, include relevant protocol and diagnostic detail.",
  "Use plain text with short paragraphs and numbered steps; avoid Markdown formatting.",
  "Only recommend diagnostics on networks and devices the user owns or is authorized to manage. Do not provide instructions for unauthorized access, credential capture, evasion, exploitation, or disruption.",
  "Never ask for passwords, private keys, or other secrets. Remind users to redact public IPs, account details, and sensitive configuration before sharing.",
  "Do not claim to have tested or inspected the user's network. Be explicit about uncertainty and recommend contacting an administrator or ISP when appropriate."
].join(" ");

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  response.end(JSON.stringify(data));
}

function readJson(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let tooLarge = false;
    request.on("data", (chunk) => {
      if (tooLarge) return;
      body += chunk;
      if (Buffer.byteLength(body) > 32_000) {
        tooLarge = true;
        body = "";
        reject(Object.assign(new Error("Request body is too large"), { statusCode: 413 }));
      }
    });
    request.on("end", () => {
      if (tooLarge) return;
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(Object.assign(new Error("Request body must be valid JSON"), { statusCode: 400 }));
      }
    });
    request.on("error", reject);
  });
}

function validateChatInput(body) {
  if (!body || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 20) {
    return "Send between 1 and 20 conversation messages.";
  }
  if (!["everyday", "engineer"].includes(body.mode)) {
    return "Choose either everyday or engineer mode.";
  }
  for (const message of body.messages) {
    if (
      !message ||
      !["user", "assistant"].includes(message.role) ||
      typeof message.content !== "string" ||
      message.content.trim().length === 0 ||
      message.content.length > 6_000
    ) {
      return "Each message must have a valid role and contain 1 to 6000 characters.";
    }
  }
  if (body.messages[0].role !== "user" || body.messages[body.messages.length - 1].role !== "user") {
    return "Conversation must begin and end with a user message.";
  }
  return null;
}

async function handleChat(request, response, config) {
  let body;
  try {
    body = await readJson(request);
  } catch (error) {
    if (error.statusCode) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    sendJson(response, 400, { error: "Could not read the request body." });
    return;
  }

  const validationError = validateChatInput(body);
  if (validationError) {
    sendJson(response, 400, { error: validationError });
    return;
  }
  if (!config.apiKey) {
    sendJson(response, 503, { error: "AI chat is not configured yet. Add OPENAI_API_KEY to the server environment and restart the app." });
    return;
  }

  const audience = body.mode === "engineer"
    ? "The user is a network engineer. Use concise technical language and include relevant protocol-level detail."
    : "The user prefers accessible, jargon-free explanations. Define technical terms as they arise.";
  const messages = [
    { role: "system", content: `${systemGuidance} ${audience}` },
    ...body.messages.map(({ role, content }) => ({ role, content: content.trim() }))
  ];

  let providerResponse;
  try {
    providerResponse = await config.fetchImpl("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.4
      }),
      signal: AbortSignal.timeout(45_000)
    });
  } catch (error) {
    console.error("Chat provider request failed:", error.message);
    sendJson(response, 502, { error: "The AI service could not be reached. Please try again shortly." });
    return;
  }

  if (!providerResponse.ok) {
    console.error(`Chat provider returned HTTP ${providerResponse.status}.`);
    sendJson(response, 502, { error: "The AI service could not complete that request. Check the server's API configuration and try again." });
    return;
  }

  let result;
  try {
    result = await providerResponse.json();
  } catch {
    sendJson(response, 502, { error: "The AI service returned an unreadable response. Please try again." });
    return;
  }
  const content = result.choices && result.choices[0] && result.choices[0].message && result.choices[0].message.content;
  if (typeof content !== "string" || content.trim().length === 0) {
    sendJson(response, 502, { error: "The AI service returned an empty answer. Please try again." });
    return;
  }
  sendJson(response, 200, { reply: content.trim() });
}

function createServer(options = {}) {
  const config = {
    apiKey: options.apiKey === undefined ? process.env.OPENAI_API_KEY : options.apiKey,
    model: options.model || process.env.OPENAI_MODEL || "gpt-4o-mini",
    fetchImpl: options.fetchImpl || fetch
  };

  return http.createServer((request, response) => {
    const requestUrl = new URL(request.url, "http://localhost");
    if (request.method === "GET" && requestUrl.pathname === "/api/status") {
      sendJson(response, 200, { configured: Boolean(config.apiKey) });
      return;
    }
    if (request.method === "POST" && requestUrl.pathname === "/api/chat") {
      handleChat(request, response, config).catch((error) => {
        console.error("Unexpected chat request error:", error);
        if (!response.headersSent) {
          sendJson(response, 500, { error: "An unexpected server error occurred. Please try again." });
        }
      });
      return;
    }
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed." });
      return;
    }

    const files = {
      "/": ["index.html", "text/html; charset=utf-8"],
      "/app.js": ["app.js", "text/javascript; charset=utf-8"],
      "/styles.css": ["styles.css", "text/css; charset=utf-8"]
    };
    const file = files[requestUrl.pathname];
    if (!file) {
      sendJson(response, 404, { error: "Not found." });
      return;
    }
    fs.readFile(path.join(publicDirectory, file[0]), (error, content) => {
      if (error) {
        console.error("Could not read public asset:", error.message);
        sendJson(response, 500, { error: "The app could not load this page." });
        return;
      }
      response.writeHead(200, {
        "Content-Type": file[1],
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'self'; connect-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:"
      });
      response.end(content);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const server = createServer();
  server.listen(port, () => {
    console.log(`LinkCheck AI is available at http://localhost:${port}`);
  });
}

module.exports = { createServer, validateChatInput };
