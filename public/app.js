const form = document.querySelector("#chat-form");
const input = document.querySelector("#message-input");
const sendButton = document.querySelector("#send-button");
const welcome = document.querySelector("#welcome");
const conversation = document.querySelector("#conversation");
const statusLabel = document.querySelector("#status-label");
const statusDot = document.querySelector("#status-dot");
const messages = [];
let mode = "everyday";
let sending = false;

async function checkStatus() {
  try {
    const response = await fetch("/api/status");
    if (!response.ok) throw new Error("Status request failed");
    const status = await response.json();
    statusLabel.textContent = status.configured ? "AI ready" : "AI setup needed";
    statusDot.classList.toggle("ready", status.configured);
    statusDot.classList.toggle("needs-setup", !status.configured);
  } catch {
    statusLabel.textContent = "Connection unavailable";
    statusDot.classList.add("needs-setup");
  }
}

function addMessage(role, text, isError) {
  const message = document.createElement("article");
  message.className = `message message-${role}${isError ? " message-error" : ""}`;
  const avatar = document.createElement("span");
  avatar.className = role === "user" ? "message-avatar user-avatar" : "message-avatar assistant-avatar";
  avatar.textContent = role === "user" ? "You" : "LC";
  const body = document.createElement("div");
  body.className = "message-body";
  const label = document.createElement("div");
  label.className = "message-label";
  label.textContent = role === "user" ? "You" : "LinkCheck AI";
  const content = document.createElement("p");
  content.className = "message-content";
  content.textContent = text;
  body.append(label, content);
  message.append(avatar, body);
  conversation.append(message);
  conversation.scrollTop = conversation.scrollHeight;
  return content;
}

function setMode(nextMode) {
  mode = nextMode;
  document.querySelectorAll(".mode-option").forEach((button) => {
    const selected = button.dataset.mode === mode;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
}

async function sendMessage(text) {
  if (sending || !text.trim()) return;
  sending = true;
  welcome.hidden = true;
  conversation.hidden = false;
  const userText = text.trim();
  messages.push({ role: "user", content: userText });
  addMessage("user", userText, false);
  input.value = "";
  input.style.height = "auto";
  sendButton.disabled = true;
  sendButton.classList.add("sending");

  const loadingText = addMessage("assistant", "Thinking through this with you…", false);
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ messages, mode })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "The request could not be completed.");
    loadingText.textContent = result.reply;
    messages.push({ role: "assistant", content: result.reply });
  } catch (error) {
    loadingText.textContent = error.message || "Could not reach the AI service. Please try again.";
    loadingText.closest(".message").classList.add("message-error");
    messages.pop();
  } finally {
    sending = false;
    sendButton.disabled = false;
    sendButton.classList.remove("sending");
    input.focus();
    conversation.scrollTop = conversation.scrollHeight;
  }
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  sendMessage(input.value);
});

input.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    form.requestSubmit();
  }
});

input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
});

document.querySelectorAll(".mode-option").forEach((button) => {
  button.addEventListener("click", () => setMode(button.dataset.mode));
});

document.querySelectorAll(".suggestion").forEach((button) => {
  button.addEventListener("click", () => sendMessage(button.dataset.prompt));
});

document.querySelector("#new-chat").addEventListener("click", () => {
  messages.length = 0;
  conversation.replaceChildren();
  conversation.hidden = true;
  welcome.hidden = false;
  input.value = "";
  input.focus();
});

checkStatus();
