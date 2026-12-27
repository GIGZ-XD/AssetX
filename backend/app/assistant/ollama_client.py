import httpx

OLLAMA_BASE_URL = "http://127.0.0.1:11434"
DEFAULT_MODEL = "qwen2.5:1.5b"


class OllamaClient:
    def __init__(self, base_url: str = OLLAMA_BASE_URL, model: str = DEFAULT_MODEL, timeout: float = 30.0):
        self.base_url = base_url.rstrip("/")
        self.model = model
        self.timeout = timeout

    def check_status(self) -> dict:
        try:
            r = httpx.get(f"{self.base_url}/api/tags", timeout=2.5)
            if r.status_code != 200:
                return {"available": False, "model": self.model, "reason": f"HTTP {r.status_code}"}
            models = [m.get("name", "") for m in r.json().get("models", [])]
            has_model = any(self.model in m for m in models)
            return {
                "available": True,
                "model": self.model,
                "model_installed": has_model,
                "installed_models": models,
            }
        except Exception as exc:
            return {"available": False, "model": self.model, "reason": str(exc)}

    def chat_json(
        self,
        system_prompt: str,
        user_message: str,
        temperature: float = 0.1,
        json_schema: dict | None = None,
    ) -> str:
        payload = {
            "model": self.model,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_message},
            ],
            "stream": False,
            "keep_alive": -1,
            "format": json_schema if json_schema is not None else "json",
            "options": {
                "temperature": temperature,
                "num_ctx": 2048,
            },
        }
        r = httpx.post(f"{self.base_url}/api/chat", json=payload, timeout=self.timeout)
        r.raise_for_status()
        return r.json()["message"]["content"]


ollama_client = OllamaClient()
