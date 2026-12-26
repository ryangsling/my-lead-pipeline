import re

AFFIRMATIVE = re.compile(
    r"(?:yes(?: please| book it| i confirm| that s correct)?|i confirm|confirm|that s correct|correct|book it)"
)
EMERGENCY = re.compile(
    r"\b(?:emergency|sewage backup|sewage backing up|gas (?:smell|leak)|smell (?:of )?gas|flood(?:ing|ed)?)\b"
)
HUMAN = re.compile(
    r"\b(?:human|real person|live agent|speak (?:with|to) (?:the |a |an )?(?:owner|person|manager|someone)|transfer me)\b"
)


class CallFlow:
    def __init__(self):
        self.offers = {}
        self.pending = None
        self.confirmed = None
        self.urgent = None
        self.turn = 0
        self.topic = "general"

    def hear(self, text):
        self.turn += 1
        words = re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()
        if re.search(r"\b(?:price|pricing|cost|how much)\b", words):
            self.topic = "price"
        if EMERGENCY.search(words):
            self.urgent = "emergency"
        elif not self.urgent and HUMAN.search(words):
            self.urgent = "human_request"
        # Only the very next caller turn can accept an uninterrupted readback.
        self.confirmed = (
            self.pending if AFFIRMATIVE.fullmatch(words) and not self.urgent else None
        )
        self.pending = None

    def reset(self):
        self.confirmed = self.pending = None
        self.offers.clear()


def transcript(history):
    return [
        {"role": item.role, "content": item.text_content[:8000]}
        for item in history.items
        if item.type == "message"
        and item.role in ("assistant", "user")
        and item.text_content
    ]
