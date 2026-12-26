from livekit.agents import inference, llm, stt, tts


def pipeline(config):
    speech = [inference.STT(model=m, language="en") for m in config["stt"]]
    models = [inference.LLM(model=m) for m in config["llm"]]
    voices = [
        inference.TTS(**entry, disable_system_default_fallback=True)
        for entry in config["tts"]
    ]
    return {
        "stt": stt.FallbackAdapter(speech, max_retry_per_stt=0),
        "llm": llm.FallbackAdapter(models, max_retry_per_llm=0),
        "tts": tts.FallbackAdapter(voices, max_retry_per_tts=0),
    }


def observe(config, components):
    """Track explicit SDK availability changes by configured chain entry."""
    states = {}

    def attach(layer, adapter):
        instances = getattr(adapter, f"_{layer}_instances")

        def changed(event):
            index = instances.index(getattr(event, layer))
            item = config[layer][index]
            identity = item if isinstance(item, dict) else {"model": item}
            states[layer, index] = {
                "layer": layer,
                **identity,
                "state": "healthy" if event.available else "failed",
            }

        adapter.on(layer + "_availability_changed", changed)

    for layer, adapter in components.items():
        attach(layer, adapter)
    return states


def usage_report(config, usage, states):
    models = []
    health = dict(states)
    for entry in usage.model_usage:
        layer = entry.type.removesuffix("_usage")
        if layer not in ("stt", "llm", "tts"):
            continue
        models.append(
            {
                "layer": layer,
                "model": entry.model,
                "provider": entry.provider,
                "seconds": getattr(entry, "audio_duration", 0),
                "input": getattr(entry, "input_tokens", 0),
                "output": getattr(entry, "output_tokens", 0),
                "characters": getattr(entry, "characters_count", 0),
            }
        )
        matches = []
        for i, item in enumerate(config[layer]):
            identity = item if isinstance(item, dict) else {"model": item}
            model = identity["model"]
            if entry.model in (model, model.split("/")[-1]):
                matches.append((i, identity))
        if len(matches) == 1:
            i, identity = matches[0]
            health.setdefault(
                (layer, i), {"layer": layer, **identity, "state": "healthy"}
            )
    return {"models": models, "health": list(health.values())}
