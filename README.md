# LinkCheck AI

A web-based network troubleshooting assistant for both everyday users and network engineers. The app provides a responsive chat interface and sends questions to OpenAI's Chat Completions API from the server. It does not scan or connect to a user's network.

## Requirements

- Node.js 18.18 or newer
- An OpenAI API key for live AI responses

## Run locally

Set the server environment variables before starting. For example, in PowerShell:

```powershell
$env:OPENAI_API_KEY = "your_api_key_here"
$env:OPENAI_MODEL = "gpt-4o-mini"
npm start
```

Then open `http://localhost:3000`. `.env.example` documents the supported variables; the server does not load `.env` files itself.

Keep API keys on the server and never add them to browser code or commit them.

## Use

- Choose **Everyday** for plain-language explanations or **Engineer** for more technical detail.
- Describe the symptom or choose a suggested prompt. The assistant will ask follow-up questions and explain diagnostic steps.
- Share only information you are authorized to discuss. Do not paste passwords, private keys, or sensitive network configuration.

If no API key is configured, the interface remains available and explains that AI chat needs setup.

## Test

```powershell
npm test
```
